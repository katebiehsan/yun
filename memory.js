/* Gedächtnis und Präferenzen. Beides liegt auf dem Gerät und geht als Text mit deinen Fragen mit.
   Standard: Yún merkt sich Bleibendes selbst und zeigt es unter der Antwort mit "Rückgängig".
   Mit "Vorher fragen" bleibt es beim Vorschlag, gespeichert wird erst nach einem Tipp.
   In Projekten gibt es ein eigenes Projekt-Gedächtnis (project: { name, account, get(), set(text) }). */
import { el, row, group, heading, foot, field, openPage, pageOpen, confirmRow } from "./ui.js";
import { getKv, setKv, setKvQuiet, watchKv } from "./db.js";
import { searchOn, toggleSearch } from "./chatsearch.js";

const LIMITS = { profil: 1375, notizen: 2200, wuensche: 1500, projekt: 2200, datei: 2200 };
const MAX_FILES = 30, MAX_REGELN = 12, MAX_ARCHIV = 80;
const NAMES = { profil: "Profil", notizen: "Notizen", wuensche: "Präferenzen", projekt: "Projekt-Gedächtnis", datei: "Gedächtnisdatei" };
const label = (memo) => memo.ziel === "datei" ? memo.datei : (NAMES[memo.ziel] || "Notizen");
const REMEMBER = "aql.remember", USE = "aql.memuse", ASK = "aql.memask";
const MAX_PROPOSALS = 3;
/* Schlüssel, Passwörter, Konto- und Kartennummern gehören nie ins Gedächtnis */
const SECRET = /sk-[a-z0-9_-]{12,}|\b(?:passwort|kennwort|password|pin)\s*(?:ist|:|=)\s*\S+|\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}|\b(?:\d[ -]?){13,19}\b/i;

const flach = (t) => String(t).toLowerCase().replace(/[\s.!]+/g, " ").trim();
const kennung = (s) => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
/* Zwei Stände desselben Eintrags (iPhone und iPad haben beide geändert): Texte zeilenweise vereinen, sonst gilt der neuere. Nichts geht verloren, Doppeltes räumt lernen.js auf. */
export function mergeMemory(mine, theirs) {
  if (typeof mine.text !== "string" || mine.art === "regel" || mine.art === "archiv") return (theirs.ts || 0) > (mine.ts || 0) ? theirs : mine;
  const old = (theirs.ts || 0) <= (mine.ts || 0) ? [theirs, mine] : [mine, theirs], have = new Set(old[1].text.split("\n").map(flach));
  const more = old[0].text.split("\n").filter((l) => l.trim() && !have.has(flach(l)));
  return { ...old[1], text: [old[1].text.replace(/\s+$/, ""), ...more].filter((x) => x.trim()).join("\n") };
}
const num = (n) => n.toLocaleString("de-DE");
const merged = (current, { text, ersetzt }) => {
  if (ersetzt && current.includes(ersetzt)) return current.replace(ersetzt, () => text);
  return current.trim() ? `${current.replace(/\s+$/, "")}\n${text}` : text;
};

export function createMemory() {
  /* files: Gedächtnisdateien nach Thema { name, desc, text, ts }. Mit jeder Frage gehen nur Name und
     Beschreibung mit; den Inhalt liest das Modell bei Bedarf (gedaechtnis_lesen). Die alten Notizen
     werden beim ersten Start zur Datei "Allgemein"; das alte Feld bleibt als Sicherung gespeichert. */
  const data = { profil: "", notizen: "", wuensche: "", files: [], regeln: [], archiv: [], ts: {} };
  /* Alles zusammen als Liste von Einträgen mit id im Bereich "gedaechtnis": so gleicht abgleich.js es zwischen Geräten ab.
     Die alten Felder (memory, prefs, memfiles) werden weiter mitgeschrieben und dienen als Sicherung. */
  const items = () => [
    ...["profil", "wuensche"].filter((k) => data[k] || data.ts[k]).map((k) => ({ id: k, art: k, text: data[k], ts: data.ts[k] || 0 })),
    ...data.files.filter((x) => x.text.trim() || x.desc.trim()).map((x) => ({ id: x.id, art: "datei", name: x.name, desc: x.desc, text: x.text, ts: x.ts || 0 })),
    ...data.regeln, ...data.archiv,
  ];
  const mirror = () => setKv("gedaechtnis", items());
  const fileId = (name) => { const base = `f-${kennung(name.trim().toLowerCase())}`; let id = base, i = 2; while (data.files.some((x) => x.id === id)) id = `${base}-${i++}`; return id; };
  function takeItems(list) {
    for (const k of ["profil", "wuensche"]) { if (dirty.has(k)) continue; const x = list.find((i) => i.id === k); data[k] = String(x?.text || ""); data.ts[k] = x?.ts || 0; }
    const old = new Map(data.files.map((x) => [x.id, x]));   /* dieselben Objekte behalten: eine offene Seite zeigt darauf */
    data.files = list.filter((i) => i.art === "datei" && i.name).map((i) => Object.assign(old.get(i.id) || {}, { id: i.id, name: String(i.name), desc: String(i.desc || ""), text: String(i.text || ""), ts: i.ts || 0 }));
    data.regeln = list.filter((i) => i.art === "regel" && i.text); data.archiv = list.filter((i) => i.art === "archiv" && i.text);
  }
  let loaded = false, timer = 0, dirty = new Set(), status = null;
  const ready = Promise.all([getKv("memory"), getKv("prefs"), getKv("memfiles"), getKv("gedaechtnis")]).then(async ([m, p, f, all]) => {
    data.profil = String(m?.profil || ""); data.notizen = String(m?.notizen || "");
    data.wuensche = String(p || "");
    data.files = Array.isArray(f) ? f.filter((x) => x && x.name).map((x) => ({ name: String(x.name), desc: String(x.desc || ""), text: String(x.text || ""), ts: x.ts || Date.now() })) : [];
    for (const x of data.files) x.id = fileId(x.name);
    loaded = true;
    if (Array.isArray(all)) { takeItems(all); return; }
    if (!Array.isArray(f) && data.notizen.trim()) {
      data.files = [{ name: "Allgemein", desc: "Was Yún sich sonst gemerkt hat", text: data.notizen, ts: Date.now() }];
      data.files[0].id = fileId("Allgemein");
      await setKv("memfiles", data.files);
    }
    if (items().length) await mirror();
  }).catch(() => {});
  watchKv("gedaechtnis", async (list) => {
    if (!Array.isArray(list)) return;
    await ready; takeItems(list);
    await setKvQuiet("prefs", data.wuensche); await setKvQuiet("memory", { profil: data.profil, notizen: data.notizen }); await setKvQuiet("memfiles", data.files);
  });
  const fileOf = (name) => data.files.find((x) => x.name.toLowerCase() === String(name || "").trim().toLowerCase());
  const saveFiles = async () => { for (const x of data.files) x.id ||= fileId(x.name); await setKv("memfiles", data.files); await mirror(); };

  const on = () => { try { return localStorage.getItem(REMEMBER) !== "0"; } catch { return true; } };
  const use = () => { try { return localStorage.getItem(USE) !== "0"; } catch { return true; } };
  const ask = () => { try { return localStorage.getItem(ASK) === "1"; } catch { return false; } };
  /* Lesen und Schreiben je Ziel; "projekt" liegt im Projekt selbst */
  const read = (ziel, project, datei) => ziel === "projekt" ? String(project?.get() || "") : ziel === "datei" ? (fileOf(datei)?.text || "") : data[ziel];
  async function store(ziel, text, project, datei, desc) {
    if (ziel === "projekt") { if (!project) throw new Error("Dieser Chat gehört zu keinem Projekt."); await project.set(text); return; }
    if (ziel === "datei") {
      let f = fileOf(datei);
      if (!f) {
        if (!text.trim()) return;
        if (data.files.length >= MAX_FILES) throw new Error(`Höchstens ${MAX_FILES} Gedächtnisdateien.`);
        f = { name: String(datei).trim().slice(0, 40), desc: String(desc || "").trim().slice(0, 140), text: "", ts: 0 };
        data.files.push(f);
      }
      const before = { ...f };
      f.text = text; f.ts = Date.now(); if (desc && !f.desc) f.desc = String(desc).trim().slice(0, 140);
      try { await saveFiles(); } catch (e) { Object.assign(f, before); throw e; }
      return;
    }
    const before = data[ziel];
    data[ziel] = text;
    try { await write(new Set([ziel])); } catch (e) { data[ziel] = before; throw e; }
  }
  async function write(keys) {
    await ready;
    if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu.");
    if (keys.has("wuensche")) await setKv("prefs", data.wuensche);
    if (keys.has("profil") || keys.has("notizen")) await setKv("memory", { profil: data.profil, notizen: data.notizen });
    for (const k of keys) if (k !== "notizen") data.ts[k] = Date.now();
    await mirror();
  }
  async function flush() {
    clearTimeout(timer);
    if (!dirty.size) return;
    const keys = dirty; dirty = new Set();
    try { await write(keys); if (status) status.textContent = "Gespeichert."; }
    catch (e) { for (const k of keys) dirty.add(k); if (status) status.textContent = `Nicht gespeichert: ${e.message}`; }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  addEventListener("pagehide", flush);

  function editor(key, placeholder, rows) {
    const count = foot(""), tell = () => { count.textContent = `${num(data[key].length)} von ${num(LIMITS[key])} Zeichen`; };
    const box = field({ value: data[key], placeholder, label: NAMES[key], max: LIMITS[key], rows, onInput: (v) => {
      data[key] = v; dirty.add(key); tell(); status.textContent = "";
      clearTimeout(timer); timer = setTimeout(flush, 400);
    } });
    box.input.disabled = !loaded;
    tell();
    return [group(box), count];
  }
  const ago = (ts) => {
    const m = Math.round((Date.now() - (ts || 0)) / 60000);
    if (m < 1) return "gerade eben"; if (m < 60) return `vor ${m} Min.`;
    const h = Math.round(m / 60); if (h < 24) return `vor ${h} Std.`;
    const d = Math.round(h / 24); if (d === 1) return "gestern"; if (d < 14) return `vor ${d} Tagen`;
    const w = Math.round(d / 7); return w < 9 ? `vor ${w} Wochen` : `vor ${Math.round(d / 30)} Monaten`;
  };
  /* Liste der Themen wie in Claudes Gedächtnisdateien: Name, Beschreibung, wann zuletzt geändert */
  function fileList() {
    const rows = [...data.files].sort((a, b) => (b.ts || 0) - (a.ts || 0)).map((f) => {
      const r = row({ title: f.name, sub: f.desc || `${num(f.text.length)} Zeichen`, chevron: true, onClick: () => showFile(f) });
      r.querySelector("span").append(el("small.when", { text: `Aktualisiert ${ago(f.ts)}` }));
      return r;
    });
    const add = row({ lead: "plus", title: "Neues Thema", cls: "act", onClick: () => {
      if (!loaded) return;
      let n = "Neues Thema", i = 2; while (fileOf(n)) n = `Neues Thema ${i++}`;
      const f = { name: n, desc: "", text: "", ts: Date.now() }; data.files.push(f); showFile(f);
    } });
    add.disabled = !loaded || data.files.length >= MAX_FILES;
    return group(...rows, add);
  }
  function showFile(f) {
    let t = 0;
    const count = foot(""), tell = () => { count.textContent = `${num(f.text.length)} von ${num(LIMITS.datei)} Zeichen`; };
    const save = () => { clearTimeout(t); t = setTimeout(() => saveFiles().then(() => { note.textContent = "Gespeichert."; }, (e) => { note.textContent = `Nicht gespeichert: ${e.message}`; }), 400); };
    const note = foot(""); note.setAttribute("aria-live", "polite");
    const name = field({ value: f.name, placeholder: "Name des Themas", label: "Name", max: 40, onInput: (v) => {
      const n = v.trim(); if (!n || (fileOf(n) && fileOf(n) !== f)) { note.textContent = n ? "Den Namen gibt es schon." : "Name fehlt."; return; }
      f.name = n; f.ts = Date.now(); note.textContent = ""; save();
    } });
    const desc = field({ value: f.desc, placeholder: "Eine Zeile: was darin steht", label: "Beschreibung", max: 140, onInput: (v) => { f.desc = v; f.ts = Date.now(); save(); } });
    const body = field({ value: f.text, placeholder: "Was Yún zu diesem Thema weiß.", label: "Inhalt", max: LIMITS.datei, rows: 10, onInput: (v) => { f.text = v; f.ts = Date.now(); tell(); save(); } });
    tell();
    const del = confirmRow({ title: "Thema löschen", again: "Wirklich löschen?", onConfirm: async () => {
      data.files = data.files.filter((x) => x !== f); clearTimeout(t); await saveFiles().catch(() => {}); showPage();
    } });
    openPage(f.name, [heading("Name", true), group(name), heading("Beschreibung"), group(desc), foot("Nur diese Zeile geht mit jeder Frage mit."), heading("Inhalt"), group(body), count, note, group(del)], {
      back: () => {},
      close: async () => {
        clearTimeout(t);
        if (!f.text.trim() && !f.desc.trim()) data.files = data.files.filter((x) => x !== f);   /* leeres neues Thema nicht behalten */
        await saveFiles().catch(() => {});
        if (!pageOpen()) showPage();   /* Schließen heißt hier: zurück zur Gedächtnis-Seite */
      },
    });
  }
  let pageBack = null;
  async function showPage(from) {
    if (from !== undefined) pageBack = from;
    await ready;
    const shared = await import("./worker.js").then((w) => w.syncOn(), () => false);
    status = foot(loaded ? "" : "Speicher nicht erreichbar. Bitte Yún neu öffnen.");
    status.setAttribute("aria-live", "polite");
    const using = row({ lead: "brain", title: "Gedächtnis in Antworten nutzen", sub: "Präferenzen und Profil gehen mit jeder Frage mit, Themen bei Bedarf", onClick: () => {
      try { localStorage.setItem(USE, use() ? "0" : "1"); } catch {}
      using.setAttribute("aria-checked", String(use()));
    } });
    using.setAttribute("role", "switch"); using.setAttribute("aria-checked", String(use()));
    using.append(el("i.sw"));
    const auto = row({ lead: "bookmark", title: "Aus Chats merken", sub: "Yún merkt sich Bleibendes aus deinen Chats und zeigt es unter der Antwort", onClick: () => {
      try { localStorage.setItem(REMEMBER, on() ? "0" : "1"); } catch {}
      auto.setAttribute("aria-checked", String(on()));
    } });
    auto.setAttribute("role", "switch"); auto.setAttribute("aria-checked", String(on()));
    auto.append(el("i.sw"));
    const asking = row({ lead: "hand-raised", title: "Vorher fragen", sub: "Erst nach deinem Tipp speichern", onClick: () => {
      try { localStorage.setItem(ASK, ask() ? "0" : "1"); } catch {}
      asking.setAttribute("aria-checked", String(ask()));
    } });
    asking.setAttribute("role", "switch"); asking.setAttribute("aria-checked", String(ask()));
    asking.append(el("i.sw"));
    const search = row({ lead: "magnifyingglass", title: "Alte Chats durchsuchen", sub: "Yún darf in früheren Chats nachsehen. Gefundene Auszüge gehen mit an das Modell", onClick: () => search.setAttribute("aria-checked", String(toggleSearch())) });
    search.setAttribute("role", "switch"); search.setAttribute("aria-checked", String(searchOn()));
    search.append(el("i.sw"));
    openPage("Gedächtnis", [
      heading("Präferenzen", true),
      ...editor("wuensche", "Wie soll Yún antworten? Zum Beispiel: kurz, mit Beispiel in Java.", 4),
      heading("Profil"),
      ...editor("profil", "Wer du bist: Studium, Arbeit, Wissensstand.", 6),
      heading("Themen"),
      fileList(),
      foot("Mit jeder Frage gehen nur Name und Beschreibung mit. Den Inhalt liest Yún nur, wenn die Frage zum Thema passt."),
      group(row({ lead: "graduationcap", title: "Gelernt", sub: aktiv(data.regeln.map((r) => r.skill)).length ? `${aktiv(data.regeln.map((r) => r.skill)).length} Regeln aus deinen Rückmeldungen` : "Regeln aus deinen Rückmeldungen und Aufgeräumtes", chevron: true, onClick: showLernen })),
      status,
      group(using, auto, asking, search),
      foot(`${shared ? "Liegt auf deinen Geräten und in deinem Cloudflare-Konto" : "Alles bleibt auf diesem Gerät"} und geht als Text mit deinen Fragen an OpenRouter. Je voller, desto teurer jede Frage.`),
    ], { close: flush, back: pageBack });
  }

  /* ---------- Gelernte Regeln und Archiv (lernen.js) ---------- */
  const aktiv = (skills = []) => data.regeln.filter((r) => r.state === "aktiv" && (!r.skill || skills.includes(r.skill)));
  const regelText = (skills) => { const l = use() ? aktiv(skills) : []; return l.length ? `Gelernt aus Rückmeldungen des Nutzers:\n${l.map((r) => `- ${r.text}`).join("\n")}` : ""; };
  async function setRegel(id, patch) { data.regeln = data.regeln.map((r) => (r.id === id ? { ...r, ...patch, ts: Date.now() } : r)); await mirror(); }
  async function lerneRegel({ text, grund, geprueft, ersetzt, skill }) {
    if (SECRET.test(text) || data.regeln.some((r) => r.state === "aktiv" && flach(r.text) === flach(text))) return null;
    const alt = data.regeln.find((r) => r.id === ersetzt && r.state === "aktiv"), voll = !alt && data.regeln.filter((r) => r.state === "aktiv").length >= MAX_REGELN;
    const state = geprueft === false || voll ? "verworfen" : ask() ? "vorschlag" : "aktiv";
    const r = { id: `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, art: "regel", text, grund, state, geprueft: geprueft === true, fehl: 0, ts: Date.now(), ...(skill ? { skill } : {}), ...(alt ? { statt: alt.id } : {}) };
    if (alt && state === "aktiv") data.regeln = data.regeln.map((x) => (x === alt ? { ...x, state: "ersetzt", ts: Date.now() } : x));
    const rest = data.regeln.filter((x) => !["aktiv", "vorschlag"].includes(x.state)).slice(-20);
    data.regeln = [...data.regeln.filter((x) => ["aktiv", "vorschlag"].includes(x.state) || rest.includes(x)), r];
    await mirror(); return r;
  }
  /* Eine Regel, die zweimal nicht gewirkt hat, kostet nur Platz */
  async function verletzt(ids) {
    const hit = data.regeln.filter((r) => ids.includes(r.id) && r.state === "aktiv"); if (!hit.length) return;
    data.regeln = data.regeln.map((r) => (hit.includes(r) ? { ...r, fehl: (r.fehl || 0) + 1, state: (r.fehl || 0) >= 1 ? "wirkungslos" : "aktiv", ts: Date.now() } : r));
    await mirror();
  }
  const zeilen = () => [["profil", "Profil", data.profil], ...data.files.map((x) => [x.id, x.name, x.text])]
    .flatMap(([quelle, wo, text]) => text.split("\n").filter((l) => l.trim()).map((l) => ({ quelle, wo, text: l })));
  async function archiviere(list) {
    let n = 0;
    for (const z of list) {
      const f = data.files.find((x) => x.id === z.quelle), have = z.quelle === "profil" ? data.profil : f?.text;
      const lines = have?.split("\n") || [], k = lines.indexOf(z.text); if (k < 0) continue;
      lines.splice(k, 1);
      if (f) { f.text = lines.join("\n"); f.ts = Date.now(); } else { data.profil = lines.join("\n"); data.ts.profil = Date.now(); }
      data.archiv.push({ id: `w-${Date.now().toString(36)}${n++}`, art: "archiv", text: z.text, quelle: z.quelle, wo: z.wo, wegen: z.wegen, ts: Date.now() });
    }
    data.archiv = data.archiv.slice(-MAX_ARCHIV);
    if (n) { await setKv("memory", { profil: data.profil, notizen: data.notizen }); await saveFiles(); }
    return n;
  }
  async function zurueckholen(a) {
    if (a.quelle === "profil") { data.profil = merged(data.profil, { text: a.text }); data.ts.profil = Date.now(); await setKv("memory", { profil: data.profil, notizen: data.notizen }); }
    else {
      let f = data.files.find((x) => x.id === a.quelle) || fileOf(a.wo);
      if (!f) { f = { id: a.quelle, name: a.wo, desc: "", text: "", ts: 0 }; data.files.push(f); }
      f.text = merged(f.text, { text: a.text }); f.ts = Date.now();
    }
    data.archiv = data.archiv.filter((x) => x.id !== a.id); await saveFiles();
  }
  const NAMEN = { aktiv: "Gilt", vorschlag: "Wartet auf deinen Tipp", zurück: "Zurückgenommen", verworfen: "Nicht bestanden", wirkungslos: "Hat nicht gewirkt", ersetzt: "Durch eine bessere ersetzt" };
  function showRegel(r) {
    const an = r.state === "aktiv";
    openPage("Gelernte Regel", [
      group(el("div.opt", {}, el("span", {}, el("strong", { text: r.text }), r.grund ? el("small", { text: r.grund }) : null))),
      foot(`${NAMEN[r.state] || r.state}. ${r.geprueft ? "An einer alten Frage geprüft: besser als vorher." : r.state === "verworfen" ? "Die Prüfung ergab keine Verbesserung." : "Ließ sich nicht an einer alten Frage prüfen."}`),
      group(row({ lead: an ? "xmark" : "checkmark", title: an ? "Zurücknehmen" : "Regel nutzen", cls: "act", onClick: () => setRegel(r.id, { state: an ? "zurück" : "aktiv", fehl: 0 }).then(showLernen, () => {}) })),
    ], { back: showLernen });
  }
  async function showLernen() {
    const { lernenOn, toggleLernen, stand, lernlauf } = await import("./lernen.js"), st = await stand(), info = foot("");
    const an = row({ lead: "brain", title: "Aus Rückmeldungen lernen", sub: "Yún leitet aus deinen Korrekturen Regeln ab, prüft sie und räumt das Gedächtnis auf", onClick: () => an.setAttribute("aria-checked", String(toggleLernen())) });
    an.setAttribute("role", "switch"); an.setAttribute("aria-checked", String(lernenOn())); an.append(el("i.sw"));
    const reihe = (r) => row({ title: r.text, sub: r.grund || NAMEN[r.state], chevron: true, onClick: () => showRegel(r) });
    const gilt = data.regeln.filter((r) => r.state === "aktiv" || r.state === "vorschlag"), sonst = data.regeln.filter((r) => !gilt.includes(r)).reverse();
    const jetzt = row({ lead: "arrow-clockwise", title: "Jetzt auswerten", cls: "act", onClick: async () => {
      jetzt.disabled = true; info.textContent = "Wertet aus …";
      const x = await lernlauf(api, () => false, { jetzt: true }).catch(() => null);
      if (x?.neu?.length || x?.weg) { showLernen(); return; }
      jetzt.disabled = false; info.textContent = x ? "Nichts Neues zu lernen." : "Geht gerade nicht: Schalter, Netz und Cloudflare prüfen.";
    } });
    openPage("Gelernt", [
      group(an, jetzt), info,
      foot(`Läuft höchstens einmal am Tag und nur, wenn es Rückmeldungen gibt.${st.lauf ? ` Zuletzt ausgewertet ${ago(st.lauf)}.` : ""} Kosten in diesem Monat: ${(st.kosten * 100).toLocaleString("de-DE", { maximumFractionDigits: 2 })} ct.`),
      ...(gilt.length ? [heading("Regeln"), group(...gilt.map(reihe))] : []),
      ...(sonst.length ? [heading("Nicht mehr aktiv"), group(...sonst.map(reihe))] : []),
      ...(data.archiv.length ? [heading("Aufgeräumt"), group(...[...data.archiv].reverse().map((a) => row({ lead: "arrow-clockwise", title: a.text, sub: `${a.wo}, ${a.wegen}. Tippen holt es zurück`, onClick: () => zurueckholen(a).then(showLernen, () => {}) })))] : []),
    ], { back: () => showPage() });
  }

  /* opts.project: Projekt-Gedächtnis dieses Chats; mit account === false gilt nur das Projekt */
  function prompt({ project, skills } = {}) {
    const out = [], acct = !project || project.account !== false;
    if (acct && use() && data.wuensche.trim()) out.push(`Wünsche des Nutzers an deine Antworten (gehen dem Standardstil vor, eine Projektanweisung und ein aktiver Skill gehen ihnen vor):\n${data.wuensche.trim()}`);
    if (acct && use() && data.profil.trim()) out.push(`Gedächtnis, vom Nutzer bestätigt. Nutze es nur, wo es zur Frage passt.\n\nÜber den Nutzer:\n${data.profil.trim()}`);
    const gelernt = acct ? regelText(skills) : ""; if (gelernt) out.push(gelernt);
    const files = acct && use() ? data.files.filter((f) => f.text.trim()) : [];
    if (files.length) out.push(`Gedächtnisdateien nach Thema. Du siehst nur Namen und Beschreibung. Passt die Frage zu einem Thema, lies die Datei mit gedaechtnis_lesen, bevor du antwortest; sonst nicht.\n${files.map((f) => `- ${f.name}: ${f.desc || "ohne Beschreibung"}`).join("\n")}`);
    const pm = read("projekt", project).trim();
    if (pm) out.push(`Projekt-Gedächtnis „${project.name}“ (gilt nur in diesem Projekt):\n${pm}`);
    if (loaded && on()) out.push(ask()
      ? "Merken: Taucht in diesem Chat etwas Bleibendes auf, das dir in späteren Chats helfen würde, schlage es von dir aus mit dem Werkzeug merken vor. Warte nicht darauf, darum gebeten zu werden. Beantworte zuerst die Frage vollständig und rufe merken danach auf. Nur, wenn es sich wirklich lohnt; meistens gibt es nichts."
      : "Merken: Taucht in diesem Chat etwas Bleibendes auf, das dir in späteren Chats helfen würde (Angaben zum Nutzer, Ziele, Entscheidungen, Vorlieben, feste Termine), speichere es von dir aus mit dem Werkzeug merken. Warte nicht darauf, darum gebeten zu werden. Beantworte zuerst die Frage vollständig und rufe merken danach auf. Nur, wenn es sich wirklich lohnt; meistens gibt es nichts. Erwähne das Merken in der Antwort nicht.");
    return out.join("\n\n");
  }

  /* Werkzeug "merken": speichert selbst oder legt mit "Vorher fragen" nur einen Vorschlag an */
  function tools(onProposal, earlier = [], { project } = {}) {
    if (!loaded || !on()) return [];
    let made = 0;
    const flat = (t) => t.toLowerCase().replace(/[\s.!]+/g, " ").trim(), seen = new Set(earlier.map(flat));
    const acct = !project || project.account !== false;
    const ziele = [...(acct ? ["profil", "datei", "wuensche"] : []), ...(project ? ["projekt"] : [])];
    const names = data.files.map((f) => f.name);
    const zielInfo = [acct && "profil: Angaben zur Person.", acct && "wuensche: wie du künftig antworten sollst, nur wenn er es dauerhaft verlangt (ab jetzt, immer, nie).", acct && `datei: alles andere, nach Thema in eine Gedächtnisdatei${names.length ? ` (vorhanden: ${names.join(", ")})` : ""}; neues Thema = neuer Dateiname mit beschreibung.`, project && `projekt: gilt nur im Projekt „${project.name}“ (Stoff, Absprachen, Stand).`].filter(Boolean).join(" ");
    const lesen = acct && use() && data.files.some((f) => f.text.trim()) ? [{
      quiet: false,
      def: { type: "function", function: { name: "gedaechtnis_lesen", description: "Liest eine Gedächtnisdatei des Nutzers nach Thema. Nur, wenn die Frage zu diesem Thema passt.", parameters: { type: "object", properties: { datei: { type: "string", enum: data.files.filter((f) => f.text.trim()).map((f) => f.name) } }, required: ["datei"] } } },
      run: async (a) => { const f = fileOf(a?.datei); return f ? `${f.name}:\n${f.text}` : "Diese Datei gibt es nicht."; },
    }] : [];
    return [...lesen, {
      quiet: true,                     /* steht die Antwort schon, braucht es keine zweite Runde */
      def: { type: "function", function: {
        name: "merken",
        description: "Merkt sich etwas dauerhaft für spätere Chats. Nutze es von dir aus, wenn etwas Bleibendes auftaucht, das in späteren Chats hilft: Angaben zu ihm, Studium, Arbeit, Ziele, Wünsche, Entscheidungen, feste Termine oder was ihm wichtig ist. Nichts Einmaliges, nichts, was schon im Gedächtnis steht.",
        parameters: { type: "object", properties: {
          ziel: { type: "string", enum: ziele, description: zielInfo },
          datei: { type: "string", description: "Nur bei ziel datei: Name des Themas, kurz (z. B. Lernen, Studium, Schreibstil). Vorhandene Namen bevorzugen." },
          beschreibung: { type: "string", description: "Nur bei einer neuen Datei: eine Zeile, was darin steht." },
          text: { type: "string", description: "Eine kurze, für sich verständliche Zeile." },
          ersetzt: { type: "string", description: "Nur beim Ändern: der alte Text, wörtlich wie im Gedächtnis." },
        }, required: ["ziel", "text"] },
      } },
      run: async (args) => {
        let ziel = args?.ziel; const text = String(args?.text || "").trim(), ersetzt = String(args?.ersetzt || "").trim();
        let datei = String(args?.datei || "").trim();
        if (ziel === "notizen" && ziele.includes("datei")) { ziel = "datei"; datei ||= "Allgemein"; }
        if (ziel === "datei" && !datei) datei = "Allgemein";
        if (ziel === "datei" && !fileOf(datei) && data.files.length >= MAX_FILES) return `Kein Platz: schon ${MAX_FILES} Dateien. Nutze eine vorhandene.`;
        if (!ziele.includes(ziel)) return `Fehler: ziel muss ${ziele.join(" oder ")} sein.`;
        if (!text) return "Fehler: text fehlt.";
        if (SECRET.test(text)) return "Abgelehnt: Passwörter, Schlüssel und Kontonummern werden nie gemerkt.";
        const have = read(ziel, project, datei);
        if (have.includes(text)) return "Steht schon im Gedächtnis.";
        if (seen.has(flat(text))) return "Das hat der Nutzer schon abgelehnt oder zurückgenommen. Nicht erneut merken.";
        if (ersetzt && !have.includes(ersetzt)) return "Fehler: Der Text bei ersetzt steht nicht wörtlich im Gedächtnis.";
        const size = merged(have, { text, ersetzt }).length;
        if (size > LIMITS[ziel]) return `Kein Platz: ${ziel === "datei" ? datei : NAMES[ziel]} hätte ${size} von ${LIMITS[ziel]} Zeichen. Nutze ersetzt für eine kürzere Fassung oder sag dem Nutzer, dass das Gedächtnis voll ist.`;
        if (made >= MAX_PROPOSALS) return "Genug für diese Antwort.";
        made++; seen.add(flat(text));
        const memo = { ziel, text, ...(ersetzt ? { ersetzt } : {}), ...(ziel === "datei" ? { datei: fileOf(datei)?.name || datei, ...(fileOf(datei) ? {} : { neu: true, beschreibung: String(args?.beschreibung || "").trim() }) } : {}), state: "offen" };
        if (!ask()) {
          try { await apply(memo, project); } catch (e) { return `Nicht gespeichert: ${e.message}`; }
          memo.state = "gemerkt"; memo.auto = true;
          onProposal(memo);
          return "Gespeichert. Antworte jetzt normal, ohne das Merken zu erwähnen.";
        }
        onProposal(memo);
        return "Der Vorschlag liegt dem Nutzer vor. Gespeichert ist noch nichts. Antworte jetzt normal, ohne den Vorschlag zu wiederholen.";
      },
    }];
  }
  /* Vorschläge aus der Zeit vor den Dateien zielten auf "notizen", das jetzt die Datei "Allgemein" ist */
  const legacy = (memo) => { if (memo.ziel === "notizen") { memo.ziel = "datei"; memo.datei = "Allgemein"; } };
  async function apply(memo, project) {
    await ready; legacy(memo);
    if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu.");
    const { ziel } = memo, have = read(ziel, project, memo.datei);
    if (have.includes(memo.text)) return;
    const next = merged(have, memo);
    if (next.length > LIMITS[ziel]) throw new Error(`${label(memo)} ist voll (${num(next.length)} von ${num(LIMITS[ziel])} Zeichen). Erst im Gedächtnis kürzen.`);
    await store(ziel, next, project, memo.datei, memo.beschreibung);
  }
  /* Rückgängig: neue Zeile entfernen oder den ersetzten Text zurückholen */
  async function undo(memo, project) {
    await ready; legacy(memo);
    if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu.");
    const have = read(memo.ziel, project, memo.datei);
    if (!have.includes(memo.text)) return;
    const lines = have.split("\n"), k = lines.findIndex((l) => l.trim() === memo.text);
    const next = memo.ersetzt ? have.replace(memo.text, () => memo.ersetzt) : k >= 0 ? lines.filter((_, n) => n !== k).join("\n") : have.replace(memo.text, "");
    if (memo.ziel === "datei" && memo.neu && !next.trim()) { data.files = data.files.filter((f) => f !== fileOf(memo.datei)); await saveFiles(); return; }
    await store(memo.ziel, next, project, memo.datei);
  }

  /* Backup laden ergänzt nur fehlende Zeilen. Was nicht mehr passt, wird gemeldet. */
  async function importData(memory, prefs) {
    await ready;
    if (!loaded) return { added: 0, skipped: 0 };
    let added = 0, skipped = 0;
    const keys = new Set();
    for (const [key, value] of [["profil", memory?.profil], ["notizen", memory?.notizen], ["wuensche", prefs]]) {
      if (typeof value !== "string" || !value.trim()) continue;
      const have = new Set(data[key].split("\n").map((l) => l.trim()));
      if (!data[key].trim() && value.length <= LIMITS[key]) { data[key] = value; keys.add(key); added += value.split("\n").filter((l) => l.trim()).length; continue; }
      for (const line of value.split("\n")) {
        if (!line.trim() || have.has(line.trim())) continue;
        const next = merged(data[key], { text: line });
        if (next.length > LIMITS[key]) { skipped++; continue; }
        data[key] = next; have.add(line.trim()); keys.add(key); added++;
      }
    }
    if (keys.size) await write(keys);
    /* Gedächtnisdateien: fehlende Themen anlegen, bei vorhandenen nur neue Zeilen ergänzen */
    let filesChanged = false;
    const incoming = Array.isArray(memory?.files) ? memory.files : (!Array.isArray(memory?.files) && typeof memory?.notizen === "string" && memory.notizen.trim() ? [{ name: "Allgemein", desc: "Was Yún sich sonst gemerkt hat", text: memory.notizen }] : []);
    for (const x of incoming) {
      if (!x?.name || typeof x.text !== "string") continue;
      let f = fileOf(x.name);
      if (!f) { if (data.files.length >= MAX_FILES || x.text.length > LIMITS.datei) { skipped++; continue; } data.files.push({ name: String(x.name).slice(0, 40), desc: String(x.desc || ""), text: x.text, ts: x.ts || Date.now(), id: fileId(String(x.name).slice(0, 40)) }); added++; filesChanged = true; continue; }
      const have = new Set(f.text.split("\n").map((l) => l.trim()));
      for (const line of x.text.split("\n")) {
        if (!line.trim() || have.has(line.trim())) continue;
        const next = merged(f.text, { text: line });
        if (next.length > LIMITS.datei) { skipped++; continue; }
        f.text = next; have.add(line.trim()); added++; filesChanged = true;
      }
    }
    for (const k of ["regeln", "archiv"]) for (const x of Array.isArray(memory?.[k]) ? memory[k] : []) if (x?.id && x.text && !data[k].some((y) => y.id === x.id)) { data[k].push(x); added++; filesChanged = true; }
    if (filesChanged) await saveFiles();
    return { added, skipped };
  }

  const api = {
    ready, showPage, prompt, tools, apply, undo, importData,
    regelText, regeln: () => data.regeln, lerneRegel, verletzt, zeilen, archiviere, fragtVorher: ask, showLernen,
    exportMemory: () => ({ profil: data.profil, notizen: data.notizen, files: data.files, regeln: data.regeln, archiv: data.archiv }),
    exportPrefs: () => data.wuensche,
  };
  return api;
}

/* Karte unter einer Antwort: Merken oder verwerfen */
export function memoCard(memo, { memory, changed, project: lazy }) {
  const box = el("div.memo");
  const project = { get name() { return lazy?.()?.name; }, get account() { return lazy?.()?.account; }, get: () => lazy?.()?.get() || "", set: (t) => { const p = lazy?.(); if (!p) throw new Error("Projekt nicht gefunden."); return p.set(t); } };
  const draw = (error) => {
    if (memo.auto) {
      box.classList.add("auto");
      const gone = memo.state === "zurückgenommen";
      box.replaceChildren(...[
        el("small", { text: `${gone ? "Nicht mehr gemerkt" : "Gemerkt"} · ${label(memo)}` }),
        el("p", { text: memo.text }),
        error ? el("small.memo-error", { text: error }) : null,
        el("button.act-btn", { type: "button", text: gone ? "Wieder merken" : "Rückgängig", onclick: async () => {
          try { if (gone) { await memory.apply(memo, project); memo.state = "gemerkt"; } else { await memory.undo(memo, project); memo.state = "zurückgenommen"; } changed(); draw(); }
          catch (e) { draw(e.message); }
        } }),
      ].filter(Boolean));
      return;
    }
    const title = memo.state === "gemerkt" ? "Gemerkt" : memo.state === "verworfen" ? "Nicht gemerkt" : "Merken?";
    const act = (state) => async () => {
      try { if (state === "gemerkt") await memory.apply(memo, project); memo.state = state; changed(); draw(); }
      catch (e) { draw(e.message); }
    };
    box.replaceChildren(...[
      el("small", { text: `${title} · ${label(memo)}` }),
      el("p", { text: memo.text }),
      memo.ersetzt ? el("small", { text: `Ersetzt: ${memo.ersetzt}` }) : null,
      error ? el("small.memo-error", { text: error }) : null,
      memo.state === "offen" ? el("div.memo-act", {},
        el("button.act-btn.primary-act", { type: "button", text: "Merken", onclick: act("gemerkt") }),
        el("button.act-btn", { type: "button", text: "Verwerfen", onclick: act("verworfen") }),
        error ? el("button.act-btn", { type: "button", text: "Gedächtnis öffnen", onclick: () => memory.showPage(null) }) : null,
      ) : null,
    ].filter(Boolean));
  };
  draw();
  return box;
}
