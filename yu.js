/* Yǔ: der Chat mit deinem Agenten (Vorbild: Ehsans Aufnahme vom 30.12.2026). Oben in der Mitte die Figur, darunter ihr Name, darunter ein
   einziger Verlauf: deine Aufträge rechts, Ergebnisse links. Gearbeitet wird im Worker (worker/src/agenten.js), auch wenn die App zu ist.
   Ein Tipp auf einen Aufgabennamen zeigt nur diese Aufgabe; die Liste aller Aufgaben liegt hinter dem Knopf oben rechts. */
import { $, el, icon, row, group, foot, heading, openPage, closePage, pageOpen, anchorMenu, toast, askConfirm } from "./ui.js";
import { createDictation } from "./voice.js";
import { haltMikro } from "./halten.js";
import { store, calm } from "./state.js";
import { getKv, setKv } from "./db.js";
import { workerOn, wFetch } from "./worker.js";
import { MODELS, SHOWN, params } from "./models.js";
import { planLesen, planText, wannText, nameAus, ALLE, WERK } from "./plan.js";
import { render } from "./markdown.js";
import { copyText } from "./artifacts.js";
import { arbeitet } from "./logo.js";
import { tropfen } from "./denken.js";
import { wegwerfen, entfernen } from "./papierkorb.js";
import { quellen } from "./quellen.js";

export const NAME = "Yǔ";
const FIGUR = "yun.figur", TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin";
const FIGUREN = [["fuenf", "Wolke"], ["traene", "Tau"], ["jade", "Jade"], ["koi", "Koi"]];
/* 7.1: einmal auf die Wolke mit fünf Lappen umstellen, danach gilt deine Wahl */
if (!store.get("yun.figur71")) { store.set("yun.figur71", "1"); store.set(FIGUR, "fuenf"); }
const BEISPIELE = ["Jeden Morgen um 7 die KI-Nachrichten", "Freitags neue Fördermittel für Gastronomie", "Vergleiche drei Kassensysteme"];
const TAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], ct = (usd) => (usd >= 1 ? `${usd.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $` : `${(usd * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} ct`);
const neuId = () => `y${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* Anfrage an den Worker; Fehlertexte sagen, was zu tun ist */
async function ruf(path = "", body, method) {
  if (!workerOn()) throw Object.assign(new Error("Verbinde zuerst Cloudflare in den Einstellungen."), { aus: true });
  let r;
  try { r = await wFetch(`/agent${path}`, { method: method || (body ? "POST" : "GET"), cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) }); }
  catch { throw Object.assign(new Error("Keine Verbindung. Prüfe dein Netz."), { netz: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.ok && /^(\?|$)/.test(path) && !Array.isArray(j.agenten)) throw new Error("Der Worker hat unerwartet geantwortet. Adresse in den Einstellungen prüfen.");
  if (r.ok) return j;
  if (r.status === 404 && j.error === "Unbekannt.") throw Object.assign(new Error("Dein Worker ist noch auf dem alten Stand. In Cloudflare neu ausrollen, dann geht es los."), { alt: true });
  throw new Error(j.error || `Fehler ${r.status}.`);
}

export function createYu(app) {
  let stand = { agenten: [], kosten: null, push: null }, runden = [], fehler = "", geladen = null, takt = 0;
  let nur = null, bezug = null, ohneBezug = false, mehrAls = 60, erst = true;   /* nur = eine einzelne Aufgabe · bezug = ausdrücklich gewählte Rückfrage */
  const auf = new Set(), da = new Set();   /* aufgeklappte und schon gezeigte Blasen */
  const laden = () => (geladen ||= Promise.all([getKv("yu"), getKv("yu-verlauf")]).catch(() => []).then(([v, r]) => { if (Array.isArray(v?.agenten)) stand = v; if (Array.isArray(r)) runden = r; for (const x of blasen()) da.add(x.key); }));
  const agent = (id) => stand.agenten.find((a) => a.id === id);

  /* ---------- Figur: schaut sich um, blinzelt, zwinkert, hört beim Diktieren zu, sieht dem Finger nach (wesen.js) ---------- */
  let fertigImBlatt = false, blatt = null;   /* Blatt „Wird bearbeitet“; wurde darin etwas fertig, landet sie beim Schließen platt und lacht */
  let diktat = null, cv = null, wesen = null, art = store.get(FIGUR, "fuenf"), modul = null;
  const buehne = $("yuFigur"), name = $("yuName");
  const holModul = () => (modul ||= import("./wesen.js"));
  async function figur(auftritt) {
    const m = await holModul();
    if (!m.ARTEN.includes(art)) store.set(FIGUR, art = "fuenf");   /* entfernte Figur gewählt: zurück zur Wolke */
    if (!wesen) { wesen = m.createWesen(cv, { art, ruhig: true }); buehne.classList.toggle("ohne", !wesen.ok); }
    wesen.start(); wesen.mood(stimmung());
    if (auftritt) wesen.enter();
  }
  /* Jede Figur bekommt eine frische Zeichenfläche: ein abgegebener WebGL-Kontext kommt auf derselben nicht zurück */
  function flaeche() {
    const neu = el("canvas.yu-fig", { "aria-hidden": "true" });
    neu.addEventListener("click", () => wesen?.poke());
    if (cv) cv.replaceWith(neu); else buehne.append(neu);
    cv = neu;
  }

  const stimmung = () => (diktat?.recording() ? "hoert" : laeuft() ? "arbeit" : "ruhe");
  /* Sie sieht dorthin, wo du gerade tippst */
  addEventListener("pointerdown", (e) => {
    if (!wesen || document.body.dataset.tab !== "yu" || cv.contains(e.target)) return;
    const r = cv.getBoundingClientRect(), eng = (v) => Math.max(-1, Math.min(1, v));
    wesen.look(eng((e.clientX - r.left - r.width / 2) / (innerWidth * .4)), eng((r.top + r.height / 2 - e.clientY) / (innerHeight * .45)));
  }, { passive: true, capture: true });
  const laeuft = () => stand.agenten.filter((a) => a.state !== "ruht").length;
  const ungelesen = () => stand.agenten.filter((a) => a.neu);

  /* ---------- Daten ---------- */
  function punkt() { document.querySelector('#tabs [data-tab="yu"]')?.classList.toggle("unread", ungelesen().length > 0); document.querySelector('#tabs [data-tab="yu"] .ti')?.classList.toggle("arb", laeuft() > 0); arbeitet("yu", laeuft() > 0); }
  const sichtbar = () => document.body.dataset.tab === "yu" && document.visibilityState === "visible";
  const kennung = () => JSON.stringify(stand.agenten.map((a) => [a.id, a.state, a.neu, a.last?.ts]));
  async function hole() {
    try {
      const vorher = kennung(), neuVorher = ungelesen().length;
      const j = await ruf("?verlauf=1"); fehler = "";
      const { runden: r, ...rest } = j; stand = rest;
      /* Älterer Worker kennt den gemeinsamen Verlauf noch nicht: dann je Aufgabe holen, aber nur, wenn sich etwas getan hat */
      if (Array.isArray(r)) runden = r;
      else if (!runden.length || kennung() !== vorher) runden = (await Promise.all(stand.agenten.map((a) => ruf(`/${a.id}`).then((d) => d.runden.map((x) => ({ ...x, agent: a.id }))).catch(() => runden.filter((x) => x.agent === a.id))))).flat().sort((a, b) => a.ts - b.ts);
      setKv("yu", stand).catch(() => {}); setKv("yu-verlauf", runden.slice(-120)).catch(() => {});
      if (blatt) { if (ungelesen().length > neuVorher) fertigImBlatt = true; blatt.fuelle(); }
      if (sichtbar() && !blatt && ungelesen().length > neuVorher) wesen?.mood("froh"); else wesen?.mood(stimmung());
    } catch (e) { fehler = e.netz && stand.agenten.length ? "" : e.message; }
    punkt(); planeTakt();
  }
  /* Nur nachfragen, solange etwas läuft oder gleich beginnt und du hinsiehst */
  function planeTakt() {
    clearTimeout(takt);
    if (document.visibilityState !== "visible" || !workerOn()) return;
    const bald = stand.agenten.some((a) => a.next && a.next < Date.now() + 90_000);
    if (laeuft() || (bald && sichtbar())) takt = setTimeout(auffrischen, laeuft() ? 2500 : 15_000);
  }
  async function auffrischen() { await hole(); if (document.body.dataset.tab === "yu") malen(); }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && workerOn()) auffrischen(); else clearTimeout(takt); });
  /* Was du siehst, gilt als gelesen */
  function gelesen() {
    if (!sichtbar() || pageOpen()) return;
    for (const a of ungelesen()) if (!nur || a.id === nur) { a.neu = 0; ruf(`/${a.id}/gelesen`, {}).catch(() => {}); }
    punkt();
  }

  /* ---------- Verlauf ---------- */
  const faden = el("div.yc-v", { role: "log", "aria-label": `Chat mit ${NAME}` }), view = $("view");
  /* Die Aufgabe selbst steht nicht in den Runden, ihr Zeitpunkt steckt in der Kennung (y + Zeit zur Basis 36) */
  const geboren = (a) => { const n = parseInt(String(a.id).slice(1, 9), 36); return n > 1.7e12 && n < 4e12 ? n : (runden.find((r) => r.agent === a.id)?.ts || Date.now()) - 1; };
  function blasen() {
    const l = stand.agenten.filter((a) => !nur || a.id === nur).map((a) => ({ key: `a${a.id}`, ts: geboren(a), rolle: "du", text: a.auftrag, a, start: true }));
    for (const r of runden) { const a = agent(r.agent); if (a && (!nur || a.id === nur)) l.push({ key: `r${r.nr}`, ts: r.ts, rolle: r.rolle, text: r.text, meta: r.meta || {}, a, r }); }
    return l.sort((x, y) => x.ts - y.ts || (x.start ? -1 : 1));
  }
  const tagText = (ts) => { const w = wannText(ts); return w.charAt(0).toUpperCase() + w.slice(1); };
  /* Lange Ergebnisse stehen über die volle Breite: ab etwa 6 Zeilen in der Blase (rund 38 Zeichen je Zeile) oder mit Tabelle, Code, Bild */
  const BREIT = "table, pre, img, svg, iframe, .katex-display", zeilen = (t) => t.split("\n").reduce((n, z) => n + (z.trim() ? Math.ceil(z.length / 38) : 0), 0);
  function blase(b, vor, letzte, letzteDu) {
    const gruppe = vor && vor.rolle === b.rolle && vor.a.id === b.a.id && b.ts - vor.ts < 36e5, box = el(`div.yc.${b.rolle}${gruppe ? ".zu" : ""}${b.meta?.fehler ? ".fehl" : ""}`, { "data-key": b.key });
    if (b.rolle === "du") {
      box.append(el("div.yc-b", { text: b.text }));
      const plan = b.start && b.a.plan?.art !== "jetzt";
      if (plan) box.append(el("button.yc-n", { type: "button", onclick: () => zeige(b.a.id) }, el("span", { html: icon(b.a.an === false ? "pause" : "arrow-clockwise") }), `${planText(b.a.plan)}${b.a.an === false ? ", pausiert" : ""}`));
      else if (b === letzteDu) box.append(el("small.yc-n", { text: b.a.state === "wartet" ? "Zugestellt" : "Gesehen" }));
      return box;
    }
    /* Der Name der Aufgabe steht nur darüber, wenn er nicht schon aus der Frage direkt davor klar ist */
    if (!nur && vor?.a.id !== b.a.id) box.append(el("button.yc-w", { type: "button", text: b.a.name, onclick: () => zeige(b.a.id) }));
    const lang = b.text.length > 1100 && !auf.has(b.key), md = el("div.msg.bot", { html: render(b.text) }), innen = el(`div.yc-b${lang ? ".lang" : ""}`, {}, md);
    if (!b.meta.fehler && (zeilen(b.text) >= 6 || md.querySelector(BREIT))) box.classList.add("breit");
    for (const l of md.querySelectorAll("a[href^='http']")) { l.target = "_blank"; l.rel = "noopener noreferrer"; }
    if (lang) innen.append(el("button.yc-mehr", { type: "button", text: "Weiterlesen", onclick: (e) => { e.stopPropagation(); auf.add(b.key); innen.classList.remove("lang"); e.currentTarget.remove(); } }));
    const q = quellen((b.meta.quellen || []).filter((x) => !b.text.includes(x.url)));
    const kop = el("button", { type: "button", "aria-label": "Kopieren", html: icon("document-on-document"), onclick: async () => { if (await copyText(b.text)) { kop.innerHTML = icon("checkmark"); setTimeout(() => { kop.innerHTML = icon("document-on-document"); }, 1500); } } });
    const frag = el("button", { type: "button", "aria-label": "Rückfrage stellen", html: icon("arrow-uturn-backward"), onclick: () => { bezug = b.a.id; ohneBezug = false; ein.focus({ preventScroll: true }); passt(); } });
    const chat = el("button", { type: "button", "aria-label": "Im Chat weiterführen", html: icon("message"), onclick: () => app.toChat(b.a, b.r) });
    const ent = (b.meta.entwuerfe || []).map((e, i) => entwurf(b, e, i));
    const wahl = b.meta.frage?.length && b === letzte && b.a.state === "ruht" && !runden.some((r) => r.agent === b.a.id && r.rolle === "du" && r.ts > b.ts) ? [el("div.yc-wahl", {}, ...b.meta.frage.map((t) => el("button", { type: "button", text: t, onclick: () => antworte(b.a.id, t).catch((e) => toast(e.message)) })))] : [];
    if (b.meta.schritte?.length) innen.append(el("details.yc-weg", {}, el("summary", { text: `${b.meta.schritte.length} Schritte in ${dauer(b.meta.ms)}` }), schritte(b.meta.schritte)));
    box.append(innen, ...ent, ...wahl, ...(q ? [q] : []),
      el("div.yc-m", {}, ...(b.meta.fehler ? [] : [kop, frag, chat]), el("small", { text: [wannText(b.ts), b.meta.usd ? ct(b.meta.usd) : "", b.meta.gekuerzt ? "gekürzt" : ""].filter(Boolean).join(" · ") })));
    /* Knöpfe, Zeit und Kosten stehen unter dem neuesten Ergebnis, bei älteren nach einem Tipp auf die Blase */
    if (b === letzte) box.classList.add("auf");
    innen.addEventListener("click", (e) => { if (!e.target.closest("a, button, details") && !getSelection()?.toString()) box.classList.toggle("auf"); });
    return box;
  }
  /* Was die Aufgabe getan hat, mit Uhrzeit */
  const uhr = (ts) => new Date(ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }), dauer = (ms) => (ms < 60e3 ? `${Math.max(1, Math.round(ms / 1e3))} s` : `${Math.round(ms / 6e4)} Min.`);
  const schritte = (l) => el("div.yc-s", {}, ...l.map(([ts, t]) => el("div", {}, el("i"), el("span", { text: t }), el("time", { text: uhr(ts) }))));
  /* Entwurf, der auf dein Ja wartet. Yǔ kann nicht senden: „Mail öffnen“ legt ihn fertig in deine Mail-App, dort schickst du ihn ab */
  function entwurf(b, e, i) {
    const mail = e.art === "mail", stand = el("small", { text: e.ok ? `Übernommen, ${wannText(e.ok)}` : "Wartet auf dich" });
    const fertig = () => { e.ok = Date.now(); stand.textContent = "Übernommen"; karte.classList.add("ok"); ruf(`/${b.a.id}/entwurf`, { nr: b.r.nr, i }).catch(() => {}); setKv("yu-verlauf", runden.slice(-120)).catch(() => {}); };
    const kopiere = el("button", { type: "button", text: "Kopieren", onclick: async () => { if (await copyText(e.text)) { toast("Kopiert"); if (!mail) fertig(); } } });
    const karte = el(`div.yc-e${e.ok ? ".ok" : ""}`, {}, el("div.yc-ek", {}, el("b", { text: mail ? "E-Mail" : "Nachricht" }), stand),
      e.an ? el("p.yc-ez", {}, el("span", { text: "An" }), e.an) : null, e.betreff ? el("p.yc-ez", {}, el("span", { text: "Betreff" }), e.betreff) : null, el("div.yc-et", { text: e.text }),
      el("div.yc-eb", {}, mail ? el("a.haupt", { href: `mailto:${encodeURIComponent(e.an).replace(/%40/g, "@")}?subject=${encodeURIComponent(e.betreff)}&body=${encodeURIComponent(e.text)}`, text: "Mail öffnen", onclick: fertig }) : null, kopiere,
        el("button", { type: "button", text: "Ändern", onclick: () => { bezug = b.a.id; ohneBezug = false; ein.value = "Ändere den Entwurf: "; ein.focus({ preventScroll: true }); passt(); } })));
    return karte;
  }
  const tropf = new Map(), regnet = (id) => { if (!tropf.has(id)) tropf.set(id, tropfen("denkt").el); return tropf.get(id); };
  function tippt(a, einzeln) {
    return el("div.yc.yu.tippt", { "data-key": `t${a.id}` }, einzeln || nur ? null : el("span.yc-w", { text: a.name }),
      el("div.yc-z", {}, el("div.yc-b", { role: "status", "aria-label": a.state === "wartet" ? "Startet" : "Arbeitet" }, regnet(a.id)), el("button.yc-stopp", { type: "button", text: "Stoppen", onclick: async () => { await ruf(`/${a.id}/stopp`, {}).catch((e) => toast(e.message)); auffrischen(); } })));
  }
  let bild = "";
  const unten = () => view.scrollHeight - view.scrollTop - view.clientHeight < 90;
  const ansEnde = (weich) => view.scrollTo({ top: view.scrollHeight, behavior: weich && !calm() ? "smooth" : "auto" });
  /* zu: "ende" springt ans Ende, "neu" zum ersten ungelesenen Ergebnis */
  function malen(zu) {
    if (nur && !agent(nur)) nur = null;
    const alle = blasen(), l = alle.slice(-mehrAls), an = stand.agenten.filter((a) => a.state !== "ruht" && (!nur || a.id === nur));
    const a0 = nur && agent(nur), sig = JSON.stringify([nur, fehler, mehrAls, l.map((b) => [b.key, b.text.length]), stand.agenten.map((a) => [a.id, a.state, a.an, a.name, a.next, planText(a.plan), a.schritte?.length])]);
    nameT.textContent = a0 ? a0.name : NAME; nameX.hidden = !a0; name.classList.toggle("eins", !!a0);
    const tut = status(an[0]); if (tut) nameS.firstChild.textContent = tut; name.classList.toggle("arb", !!tut); name.setAttribute("aria-label", a0 ? `${a0.name}, zurück zu allen` : `${NAME}, Wird bearbeitet`);
    ein.disabled = !!(a0 && a0.state !== "ruht"); $("yuPh").textContent = ein.disabled ? `${NAME} arbeitet gerade` : a0 ? "Rückfrage stellen" : `Nachricht an ${NAME}`; passt();
    if (sig === bild && !zu) { gelesen(); return; }
    bild = sig;
    const war = unten(), neue = l.filter((b) => !da.has(b.key)), ersteNeu = zu === "neu" ? l.find((b) => b.r?.neu && b.rolle === "yu") : null;
    const yus = l.filter((b) => b.rolle === "yu"), letzte = yus[yus.length - 1], dus = l.filter((b) => b.rolle === "du"), letzteDu = dus[dus.length - 1], teile = [];
    if (alle.length > l.length) teile.push(el("button.yc-frueher", { type: "button", text: "Frühere anzeigen", onclick: () => { const h = view.scrollHeight; mehrAls += 60; malen(); view.scrollTop += view.scrollHeight - h; } }));
    if (a0) teile.push(el("p.yc-t", { text: [planText(a0.plan), a0.an === false ? "pausiert" : a0.next && a0.state === "ruht" ? `nächstes Mal ${wannText(a0.next)}` : "", a0.geprueft && a0.geprueft !== a0.last?.ts ? `zuletzt geprüft ${wannText(a0.geprueft)}` : ""].filter(Boolean).join(" · ") }));
    l.forEach((b, i) => { const vor = l[i - 1]; if (!vor || b.ts - vor.ts > 3 * 36e5) teile.push(el("p.yc-t", { text: tagText(b.ts) })); teile.push(blase(b, vor && b.ts - vor.ts > 3 * 36e5 ? null : vor, letzte, letzteDu)); });
    if (!stand.agenten.length && !fehler) teile.push(...begruessung());
    for (const a of an) teile.push(tippt(a, an.length === 1 && letzteDu?.a.id === a.id));
    if (fehler) teile.push(el("div.yc.yu.fehl.yu-f", {}, el("div.yc-b", { text: fehler })));
    faden.replaceChildren(...teile);
    /* Neue Blasen blenden ein und heben sich leicht, der Rest bleibt ruhig */
    if (!calm()) for (const n of faden.children) { const k = n.dataset?.key; if (k && !da.has(k) && !erst) n.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.23,1,.32,1)" }); }
    da.clear(); for (const b of l) da.add(b.key); for (const a of an) da.add(`t${a.id}`);
    const ziel = ersteNeu || (!zu && war && neue.length && neue[neue.length - 1].rolle === "yu" ? neue[neue.length - 1] : null), n = ziel && faden.querySelector(`[data-key="${ziel.key}"]`);
    /* Ein neues Ergebnis steht mit seinem Anfang oben, auch wenn es länger ist als der Bildschirm */
    if (n && n.offsetHeight > view.clientHeight * .5) view.scrollTo({ top: Math.max(0, n.offsetTop - kopfHoehe()), behavior: zu || calm() ? "auto" : "smooth" });
    else if (!l.length) view.scrollTop = 0;
    else if (zu || war) ansEnde(!zu);
    gelesen();
  }
  const kopfHoehe = () => $("yuKopf").offsetHeight + 12;
  const nameT = el("b"), nameS = el("span.yu-st", {}, el("span")), nameX = el("i", { html: icon("xmark"), hidden: true });
  name.replaceChildren(el("span.yu-nt", {}, nameT, nameS), nameX);
  /* Kurz, was eine laufende Aufgabe gerade tut: aus ihrem letzten Arbeitsschritt */
  function status(a) {
    if (!a) return "";
    const t = a.schritte?.[a.schritte.length - 1]?.[1] || "";
    if (a.state === "wartet") return "Startet";
    if (t.startsWith("Öffnet Seite: ")) return `Prüft ${t.slice(14)}`;
    return { "": "Arbeitet", Angefangen: "Denkt nach", "Neuer Anlauf": "Neuer Anlauf", "Im Netz gesucht": "Sucht im Netz", "Entwurf geschrieben": "Schreibt Entwurf" }[t] ?? t;
  }

  /* ---------- Blatt „Wird bearbeitet“ ---------- */
  const letztes = (a) => [...runden].reverse().find((r) => r.agent === a.id && r.rolle === "yu");
  /* Aktion erforderlich: eine offene Rückfrage oder ein Entwurf, der auf dein Ja wartet */
  const braucht = (a) => { const r = letztes(a); return a.state === "ruht" && !!r && ((!!r.meta?.frage?.length && !runden.some((x) => x.agent === a.id && x.rolle === "du" && x.ts > r.ts)) || !!r.meta?.entwuerfe?.some((e) => !e.ok)); };
  async function zeigBlatt() {
    if (blatt) return;
    const m = await holModul(); if (blatt) return;
    ein.blur(); fertigImBlatt = false;
    const liste = el("div.yu-liste"), falt = el("div.yu-falt", {}, liste), cv2 = el("canvas.yu-fig", { "aria-hidden": "true" });
    const kopf = el("button.yu-kl", { type: "button", "aria-expanded": "true", onclick: () => { const zu = falt.classList.toggle("zu"); kopf.setAttribute("aria-expanded", String(!zu)); falt.inert = zu; } }, el("span", { text: "Wird bearbeitet" }), el("i", { html: icon("chevron-right") }));
    const zuKnopf = el("button.yu-rund.links", { type: "button", "aria-label": "Schließen", html: icon("xmark"), onclick: () => schliessBlatt() });
    const mehrKnopf = el("button.yu-rund.rechts", { type: "button", "aria-label": "Aufgaben und Einstellungen", html: icon("ellipsis"), onclick: () => { schliessBlatt(); einstellungen(); } });
    const box = el("div.yu-blatt", { role: "dialog", "aria-modal": "true", "aria-label": "Wird bearbeitet" }, el("div.yu-bi", {}, zuKnopf, mehrKnopf, el("div.yu-bk", {}, el("div.yu-figur", {}, cv2), el("h2", { text: NAME })), kopf, falt));
    document.body.append(box);
    const w = m.createWesen(cv2, { art, ruhig: true });
    cv2.addEventListener("click", () => w.poke());
    let sig = "";
    const fuelle = () => {
      const l = stand.agenten.filter((a) => a.state !== "ruht" || braucht(a)), neu = JSON.stringify(l.map((a) => [a.id, a.state, a.name, braucht(a)]));
      if (neu === sig) return; sig = neu;
      liste.replaceChildren(el("div", {}, ...(l.length ? l.map((a) => {
        const akt = braucht(a), text = akt ? letztes(a).text.replace(/[#*_`>|]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").slice(0, 160) : a.auftrag !== a.name ? a.auftrag : status(a);   /* sonst stünde derselbe Satz zweimal da */
        return el("button.yu-auftrag", { type: "button", onclick: () => { schliessBlatt(); zeige(a.id); } }, el("b", { text: a.name }), el("p", { lang: "de" }, akt ? el("em", { text: "Aktion erforderlich · " }) : null, text));
      }) : [el("p.yu-leer", { text: "Gerade läuft nichts." })])));
    };
    fuelle();
    blatt = { box, w, fuelle };
    wesen?.stop(); w.start();
    box.offsetHeight; box.classList.add("auf");
  }
  function schliessBlatt() {
    if (!blatt) return;
    const { box, w } = blatt; blatt = null;
    box.classList.remove("auf"); box.inert = true;
    setTimeout(() => { w.destroy(); box.remove(); }, calm() ? 0 : 450);
    wesen?.start(); if (fertigImBlatt) { fertigImBlatt = false; wesen?.zurueck(); } else wesen?.mood(stimmung());
  }
  const begruessung = () => [el("div.yc.yu", {}, el("div.yc-b", { text: `Hallo, ich bin ${NAME}. Gib mir eine Aufgabe, ich arbeite weiter, während du weg bist, und melde mich, sobald etwas fertig ist.` })), el("div.yc.yu.zu", {}, el("div.yc-b", { text: "Zum Beispiel:" })),
    el("div.yc-bsp", {}, ...BEISPIELE.map((t) => el("button", { type: "button", text: t, onclick: () => { ein.value = t; ein.focus({ preventScroll: true }); passt(); } })))];
  async function nodes() {
    await laden();
    if (!cv) flaeche();
    bild = ""; const neues = ungelesen().length > 0;
    figur(erst).then(() => { erst = false; });
    requestAnimationFrame(() => malen(neues ? "neu" : "ende"));
    hole().then(() => { if (document.body.dataset.tab === "yu") malen(!neues && ungelesen().length ? "neu" : undefined); });
    return [faden];
  }
  /* Nur diese eine Aufgabe zeigen; ein Tipp auf den Namen führt zurück zu allen */
  function zeige(id) {
    nur = agent(id) || !stand.agenten.length ? id : null; bezug = null; ohneBezug = false; bild = ""; erst = false;
    if (document.body.dataset.tab !== "yu") { app.show(); return; }
    malen("ende"); if (!calm()) faden.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    if (id && !agent(id)) hole().then(() => { nur = agent(id) ? id : null; malen("ende"); });
  }
  name.addEventListener("click", () => { if (nur) zeige(null); else zeigBlatt(); });   /* der Name öffnet „Wird bearbeitet“, die Figur selbst reagiert nur */

  /* ---------- Schreibleiste ---------- */
  const leiste = $("yuDock"), ein = $("yuInput"), hinweis = $("yuKind"), hinTxt = $("yuKindTxt"), hinBtn = $("yuKindBtn"), senden = $("yuSend");
  /* Worauf sich die Nachricht bezieht: ausdrücklich gewählt, die offene Aufgabe oder ein frisches Ergebnis ganz unten (30 Min.) */
  function ziel(text) {
    if (nur) return nur;
    if (bezug && agent(bezug)?.state === "ruht") return bezug;
    if (ohneBezug || planLesen(text).art !== "jetzt") return null;
    const l = blasen(), b = l[l.length - 1];
    return b?.rolle === "yu" && !b.meta.fehler && b.a.state === "ruht" && Date.now() - b.ts < 30 * 6e4 ? b.a.id : null;
  }
  function passt() {
    const v = ein.value.trim(), z = v || bezug ? ziel(v) : null, plan = v && !z ? planLesen(v) : null;
    ein.style.height = "auto"; ein.style.height = `${Math.min(ein.scrollHeight, 148)}px`;
    leiste.classList.toggle("has", !!v); leiste.classList.toggle("voll", !!ein.value); senden.disabled = !v;
    const zeig = !nur && (z ? `Rückfrage zu „${agent(z).name}“` : plan && plan.art !== "jetzt" ? planText(plan) : "");
    hinweis.classList.toggle("on", !!zeig); hinweis.inert = !zeig;
    if (zeig) { hinTxt.textContent = zeig; hinBtn.textContent = z ? "Neue Aufgabe" : "Ändern"; }
  }
  hinBtn.addEventListener("mousedown", (e) => e.preventDefault());
  hinBtn.addEventListener("click", () => { if (ziel(ein.value.trim())) { bezug = null; ohneBezug = true; passt(); } else { const t = ein.value; ein.blur(); neu(t); } });
  $("yuPlus").addEventListener("click", () => { if (diktat?.recording() || diktat?.busy()) { diktat.cancel(); return; } const t = ein.value; ein.blur(); neu(t); });
  ein.addEventListener("input", () => { if (!ein.value) ohneBezug = false; passt(); wesen?.look(.05, -.9); });
  ein.addEventListener("focus", () => { wesen?.look(0, -.9); });
  ein.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); leiste.requestSubmit(); } });
  /* Wächst die Leiste (Hinweis, mehrere Zeilen), rückt der Verlauf mit: die letzte Nachricht bleibt frei */
  new ResizeObserver(() => { const war = unten(); document.body.style.setProperty("--yd", `${leiste.offsetHeight}px`); if (war && leiste.offsetHeight) ansEnde(false); }).observe(leiste);
  addEventListener("yun:kb", () => { if (document.body.dataset.tab === "yu") ansEnde(false); });
  leiste.addEventListener("submit", async (e) => {
    e.preventDefault(); const t = ein.value.trim(); if (!t || ein.disabled) return;
    const z = ziel(t), plan = planLesen(t);
    ein.value = ""; bezug = null; ohneBezug = false; passt();
    try {
      if (z) await antworte(z, t); else { if (plan.art === "einmal" && new Date(`${plan.datum}T${plan.zeit}`) <= new Date()) throw new Error("Dieser Zeitpunkt ist schon vorbei."); await anlegen({ auftrag: t, plan }); }
    } catch (x) { ein.value = t; passt(); malen("ende"); toast(x.message); }
  });
  /* Rückfrage oder Antwort an eine Aufgabe */
  async function antworte(z, t) {
    const a = agent(z), r = { nr: `x${Date.now()}`, agent: z, ts: Date.now(), rolle: "du", text: t, meta: {} };
    runden.push(r); a.state = "wartet"; malen("ende");
    try { await ruf(`/${z}/los`, { text: t }); } catch (x) { runden = runden.filter((y) => y !== r); a.state = "ruht"; malen("ende"); throw x; }
    setTimeout(auffrischen, 500);
  }
  /* Neue Aufgabe abgeben: sie steht sofort im Verlauf, ohne auf die nächste Abfrage zu warten */
  async function anlegen({ auftrag, plan, modell = "ds", umfeld = store.get("yun.yu.umfeld", "1") === "1" }) {
    const id = neuId(), a = { name: nameAus(auftrag), auftrag, plan, tz: TZ, modell, umfeld, an: true, anfrage: params(modell, true, "low"), sofort: plan.art === "jetzt" }, vor = stand.agenten;
    fehler = ""; stand.agenten = [{ ...a, id, state: a.sofort ? "wartet" : "ruht", next: null, neu: 0, last: null }, ...vor];
    if (document.body.dataset.tab === "yu") malen("ende");
    try { await ruf(`/${id}`, a); } catch (e) { stand.agenten = stand.agenten.filter((x) => x.id !== id); throw e; }
    wesen?.senden(); setTimeout(() => { wesen?.mood(stimmung()); auffrischen(); }, 1100);
    frageMitteilungen();
  }
  /* Diktat wie im Chat, mit eigener Welle in dieser Leiste; entsteht erst beim ersten Antippen */
  const mic = $("yuMic"); mic.innerHTML = $("micBtn").innerHTML;
  const holDiktat = () => {
    if (diktat) return diktat;
    mic.removeEventListener("click", erstes);
    return diktat = createDictation({ pegel: (v) => wesen?.pegel(v), button: mic, host: $("yuDict"), canvas: $("yuWave"), key: app.key, cents: app.cents, needKey: app.needKey, submit: () => leiste.requestSubmit(),
      onRec: (on, sending) => { leiste.classList.toggle("rec", on); leiste.classList.toggle("sendet", !!sending); if (sending) $("yuPh").textContent = "Wird transkribiert …"; if (!on) { leiste.classList.remove("halt", "weg"); malen(); } wesen?.mood(on && !sending ? "hoert" : laeuft() ? "arbeit" : "ruhe"); $("yuPlus").setAttribute("aria-label", on ? "Aufnahme verwerfen" : "Aufgabe mit Zeitplan"); },
      insert: (t) => { ein.value = ein.value.trim() ? `${ein.value.replace(/\s+$/, "")} ${t}` : t; passt(); } });
  };
  const erstes = (e) => { e.stopImmediatePropagation(); holDiktat().start(); };
  haltMikro(mic, { d: holDiktat, ok: () => !ein.disabled, zeig: (an, weg) => { leiste.classList.toggle("halt", an); leiste.classList.toggle("weg", !!weg); if (an) $("yuHalt").textContent = weg ? "Zum Verwerfen loslassen" : "Zum Senden loslassen"; } });
  mic.addEventListener("click", erstes);
  $("tabs").addEventListener("click", (e) => { const t = e.target.closest("[data-tab]")?.dataset.tab; if (t && t !== "yu") diktat?.finish(); });

  /* ---------- Aufgabe anlegen oder ändern ---------- */
  function neu(text = "", alt = null) {
    let plan = alt?.plan || planLesen(text), fest = !!alt, modell = alt?.modell || "ds", umfeld = alt ? alt.umfeld !== false : store.get("yun.yu.umfeld", "1") === "1", busy = false;
    const ta = el("textarea.yu-ta", { rows: "2", maxlength: "8000", placeholder: "Was soll erledigt werden, und wann?", "aria-label": "Aufgabe", autocapitalize: "sentences", enterkeyhint: "enter" });
    ta.value = alt?.auftrag || text;
    const wann = row({ lead: "calendar", title: "Wann", onClick: () => waehleWann() }), wannV = el("span.val"); wann.append(wannV);
    const zeit = el("input", { type: "time", "aria-label": "Uhrzeit" }), datum = el("input", { type: "date", "aria-label": "Datum" });
    const zeitZ = el("label.opt.field.k-row", {}, el("span", { text: "Uhrzeit" }), zeit), datumZ = el("label.opt.field.k-row", {}, el("span", { text: "Datum" }), datum);
    const tage = el("div.yu-tage", { role: "group", "aria-label": "Wochentage" }, ...TAGE.map((t, i) => el("button", { type: "button", text: t, onclick: () => {
      const d = i + 1, l = plan.tage.includes(d) ? plan.tage.filter((x) => x !== d) : [...plan.tage, d].sort(); if (l.length) { plan = { ...plan, tage: l }; fest = true; zeig(); }
    } })));
    const los = el("button.yu-los", { type: "button", onclick: () => ab() });
    const heute = () => new Date().toLocaleDateString("sv-SE");
    const ARTEN = [["jetzt", "Einmal, sofort"], ["einmal", "Einmal, später"], ["taeglich", "Täglich"], ["werktags", "Werktags"], ["woche", "Wöchentlich"], ["stunden", "Alle paar Stunden"]];
    const setze = (k) => {
      const z = plan.zeit || "08:00"; fest = true;
      plan = k === "jetzt" ? { art: "jetzt" } : k === "einmal" ? { art: "einmal", datum: plan.datum || new Date(Date.now() + 864e5).toLocaleDateString("sv-SE"), zeit: z } : k === "stunden" ? { art: "stunden", alle: 6 } : { art: "tage", zeit: z, tage: k === "taeglich" ? ALLE : k === "werktags" ? WERK : [new Date().getDay() || 7] };
      zeig();
    };
    function waehleWann() { anchorMenu(wann, ARTEN.map(([k, t]) => ({ title: t, check: k === "jetzt" ? plan.art === "jetzt" : k === "einmal" ? plan.art === "einmal" : k === "stunden" ? plan.art === "stunden" : false, onClick: () => setze(k) })), { below: true, drop: true }); }
    const std = row({ title: "Abstand", onClick: () => anchorMenu(std, [1, 3, 6, 12, 24].map((n) => ({ title: planText({ art: "stunden", alle: n }), check: plan.alle === n, onClick: () => { plan = { art: "stunden", alle: n }; fest = true; zeig(); } })), { below: true, drop: true }) }), stdV = el("span.val"); std.append(stdV);
    zeit.addEventListener("input", () => { if (zeit.value) { plan = { ...plan, zeit: zeit.value }; fest = true; zeig(); } });
    datum.addEventListener("input", () => { if (datum.value) { plan = { ...plan, datum: datum.value }; fest = true; zeig(); } });
    const mod = row({ lead: "slider-horizontal-3", title: "Modell", onClick: () => anchorMenu(mod, SHOWN.map((k) => ({ title: MODELS[k].short, sub: MODELS[k].use, check: modell === k, onClick: () => { modell = k; zeig(); } })), { below: true, drop: true }) }), modV = el("span.val"); mod.append(modV);
    const wissen = el("button.opt", { type: "button", role: "switch", html: `${icon("brain", "lead")}<span><strong>Profil und Kalender nutzen</strong></span><i class="sw"></i>`, onclick: () => { umfeld = !umfeld; store.set("yun.yu.umfeld", umfeld ? "1" : "0"); zeig(); } });
    const info = el("p.foot", { "aria-live": "polite" });
    function zeig() {
      wannV.textContent = planText(plan); stdV.textContent = plan.art === "stunden" ? planText(plan) : ""; modV.textContent = MODELS[modell]?.short || "DeepSeek";
      zeitZ.hidden = !["einmal", "tage"].includes(plan.art); datumZ.hidden = plan.art !== "einmal"; tage.hidden = plan.art !== "tage"; std.hidden = plan.art !== "stunden";
      if (plan.zeit && zeit.value !== plan.zeit) zeit.value = plan.zeit; if (plan.datum) { datum.min = heute(); if (datum.value !== plan.datum) datum.value = plan.datum; }
      [...tage.children].forEach((b, i) => b.setAttribute("aria-pressed", String(!!plan.tage?.includes(i + 1))));
      wissen.setAttribute("aria-checked", String(umfeld));
      los.textContent = alt ? "Speichern" : plan.art === "jetzt" ? "Starten" : "Planen"; los.disabled = busy || !ta.value.trim();
    }
    async function ab() {
      const auftrag = ta.value.trim(); if (!auftrag || busy) return;
      if (plan.art === "einmal" && new Date(`${plan.datum}T${plan.zeit}`) <= new Date()) { info.textContent = "Dieser Zeitpunkt ist schon vorbei."; return; }
      busy = true; zeig(); info.textContent = "";
      try {
        if (alt) { await ruf(`/${alt.id}`, { name: alt.auftrag === auftrag ? alt.name : nameAus(auftrag), auftrag, plan, tz: TZ, modell, umfeld, an: alt.an !== false, anfrage: params(modell, true, "low"), sofort: false }); await hole(); closePage(); bild = ""; malen(); toast("Gespeichert"); return; }
        nur = null; await anlegen({ auftrag, plan, modell, umfeld }); ein.value = ""; passt();
        closePage(); if (document.body.dataset.tab !== "yu") app.show(); else malen("ende");
      } catch (e) { busy = false; zeig(); info.textContent = e.message; }
    }
    ta.addEventListener("input", () => { if (!fest) plan = planLesen(ta.value); groesse(); zeig(); });
    const groesse = () => { ta.style.minHeight = ta.style.height = "0"; const h = ta.scrollHeight; ta.style.minHeight = ""; ta.style.height = `${Math.min(h, innerHeight * .4)}px`; };
    zeig();
    openPage(alt ? "Aufgabe ändern" : "Neue Aufgabe", [el("div.yu-neu", {}, ta), group(wann, tage, zeitZ, datumZ, std), group(mod, wissen), el("div.yu-fuss", {}, info, los)]);
    groesse(); if (!alt) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }

  /* ---------- Knopf oben rechts: für eine Aufgabe ihr Menü, sonst Aufgaben und Einstellungen ---------- */
  function mehr() {
    const d = nur && agent(nur); if (!d) return einstellungen();
    const wdh = d.plan?.art !== "jetzt";
    anchorMenu($("vMore"), [
      { lead: "play", title: "Jetzt ausführen", disabled: d.state !== "ruht", onClick: async () => { try { await ruf(`/${d.id}/los`, {}); auffrischen(); } catch (e) { toast(e.message); } } },
      ...(wdh ? [{ lead: d.an === false ? "arrow-clockwise" : "pause", title: d.an === false ? "Fortsetzen" : "Pausieren", onClick: async () => { try { await ruf(`/${d.id}`, { ...sauber(d), an: d.an === false }); auffrischen(); } catch (e) { toast(e.message); } } }] : []),
      { lead: "pencil", title: "Ändern", onClick: () => neu("", d) }, "-",
      { lead: "trash", title: "Löschen", cls: "danger", onClick: () => loesche(d) },
    ], { below: true, drop: true });
  }
  const sauber = ({ name, auftrag, plan, tz, modell, umfeld, anfrage, an }) => ({ name, auftrag, plan, tz, modell, umfeld, anfrage: anfrage || params(modell || "ds", true, "low"), an });
  async function loesche(d) {
    if (!(await askConfirm({ title: "Aufgabe löschen?", text: `„${d.name}“ und alle Ergebnisse. 30 Tage lang holst du sie aus dem Papierkorb zurück.`, ok: "Löschen" }))) return;
    try {
      const voll = await ruf(`/${d.id}`); const korb = await wegwerfen("agent", [{ ...sauber(voll), id: d.id, titel: voll.name, runden: voll.runden }]);
      await ruf(`/${d.id}`, null, "DELETE"); nur = null; closePage(); await hole(); malen("ende");
      toast("Aufgabe gelöscht", { action: "Rückgängig", onAction: async () => { const h = await entfernen(korb); if (h) await zurueck(h.items); } });
    } catch (e) { toast(e.message); }
  }
  async function zurueck(items) { for (const a of items) await ruf(`/${a.id}`, { ...sauber(a), runden: a.runden }).catch((e) => toast(e.message)); await hole(); if (document.body.dataset.tab === "yu") malen(); }

  /* ---------- Mitteilungen ---------- */
  const kannPush = () => "PushManager" in window && "Notification" in window && "serviceWorker" in navigator;
  const abo = async () => (kannPush() ? (await navigator.serviceWorker.ready).pushManager.getSubscription() : null);
  async function pushAn() {
    if (!kannPush()) { toast(navigator.standalone === false ? "Geht nur in der App vom Home-Bildschirm." : "Dieses Gerät kann das nicht."); return false; }
    if (await Notification.requestPermission() !== "granted") { toast("In den iPhone-Einstellungen unter Yún erlauben."); return false; }
    try {
      if (!stand.push) await hole();
      const k = Uint8Array.from(atob(stand.push.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const s = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
      await ruf("/_abo", s.toJSON()); return true;
    } catch (e) { toast(e.message || "Mitteilungen gingen nicht an."); return false; }
  }
  async function pushAus() { const s = await abo().catch(() => null); if (s) { await ruf("/_abo-weg", { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } return true; }
  /* Einmal nach der ersten Aufgabe anbieten; „Nein“ gilt für immer, der Schalter bleibt im Menü */
  function frageMitteilungen() {
    if (store.get("yun.yu.gefragt") || !kannPush() || Notification.permission !== "default") return;
    store.set("yun.yu.gefragt", "1");
    setTimeout(() => toast("Soll ich mich melden, wenn ich fertig bin?", { action: "Ja", onAction: async () => { if (await pushAn()) toast("Mitteilungen sind an"); } }), 1400);
  }

  function zeile(a) {
    const an = a.state !== "ruht", wdh = a.plan?.art !== "jetzt";
    const r = row({ lead: an ? "play" : a.an === false ? "pause" : wdh ? "arrow-clockwise" : "checkmark", title: a.name, sub: an ? (a.state === "wartet" ? "Startet gleich" : "Arbeitet gerade") : a.an === false ? `${planText(a.plan)}, pausiert` : a.next ? `${planText(a.plan)}, nächstes Mal ${wannText(a.next)}` : a.last ? wannText(a.last.ts) : "Bereit", chevron: true, cls: "yu-z", onClick: () => { closePage(); zeige(a.id); } });
    r.dataset.id = a.id; return r;
  }
  async function einstellungen(still) {
    await laden(); const an = !!(await abo().catch(() => null)) && Notification.permission === "granted", k = stand.kosten;
    const sw = el("button.opt", { type: "button", role: "switch", "aria-checked": String(an), html: `${icon("bell", "lead")}<span><strong>Mitteilungen</strong><small>Wenn eine Aufgabe fertig ist oder etwas Neues findet</small></span><i class="sw"></i>`, onclick: async () => { const war = sw.getAttribute("aria-checked") === "true"; sw.disabled = true; if (war ? await pushAus() : await pushAn()) sw.setAttribute("aria-checked", String(!war)); sw.disabled = false; } });
    const lim = row({ lead: "creditcard", title: "Monatslimit", sub: k ? `Diesen Monat ${ct(k.usd)} verbraucht` : "", onClick: () => anchorMenu(lim, [1, 3, 5, 10].map((n) => ({ title: `${n} $`, check: k?.limit === n, onClick: async () => { try { await ruf("/_limit", { limit: n }); await hole(); einstellungen(true); } catch (e) { toast(e.message); } } })), { below: true, drop: true }) });
    lim.append(el("span.val", { text: k ? `${k.limit} $` : "–" }));
    const regeln = "regeln" in stand ? row({ lead: "hand-raised", title: "Regeln", sub: stand.regeln ? stand.regeln.replace(/\s+/g, " ") : "Woran sich jede Aufgabe hält", chevron: true, onClick: regelSeite }) : null;
    const nimm = async (x) => { art = x; store.set(FIGUR, x); await tausche(); einstellungen(true); };
    const figs = el("div.yu-figs", { role: "group", "aria-label": "Figur" }, ...FIGUREN.map(([x, n]) => el("button", { type: "button", "data-fig": x, "aria-pressed": String(art === x), onclick: () => nimm(x) }, el("img", { src: `figuren/${x}.webp`, alt: "", width: "160", height: "160" }), n)));
    const rang = (a) => (a.state !== "ruht" ? 0 : a.next ? 1 : 2), l = [...stand.agenten].sort((a, b) => rang(a) - rang(b) || (rang(a) === 1 ? a.next - b.next : (b.last?.ts || 0) - (a.last?.ts || 0)));
    openPage(NAME, [...(l.length ? [heading("Aufgaben", true), group(...l.map(zeile))] : []), group(sw, lim, regeln), foot("Ist das Limit erreicht, pausieren alle Aufgaben bis zum nächsten Monat."), heading("Figur"), figs], { still });
  }
  /* Eigene Regeln: stehen in jedem Auftrag, gespeichert beim Worker */
  function regelSeite() {
    const ta = el("textarea.yu-ta", { rows: "8", maxlength: "4000", placeholder: "Zum Beispiel:\nPreise immer brutto nennen.\nQuellen aus Deutschland bevorzugen.", "aria-label": "Regeln", autocapitalize: "sentences" }); ta.value = stand.regeln || "";
    const info = el("p.foot", { "aria-live": "polite" }), ok = el("button.yu-los", { type: "button", text: "Speichern", onclick: async () => { ok.disabled = true; try { await ruf("/_regeln", { text: ta.value }); stand.regeln = ta.value.trim(); toast("Gespeichert"); einstellungen(); } catch (e) { ok.disabled = false; info.textContent = e.message; } } });
    openPage("Regeln", [el("div.yu-neu", {}, ta), foot("Gelten für alle Aufgaben. Senden, kaufen oder löschen kann Yǔ ohnehin nichts: Entwürfe warten immer auf dich."), el("div.yu-fuss", {}, info, ok)], { back: () => einstellungen() });
  }
  async function tausche() { wesen?.destroy(); wesen = null; flaeche(); await figur(true); }

  laden().then(punkt);
  if (workerOn()) setTimeout(() => { if (document.visibilityState === "visible") hole(); }, 2500);
  /* Figur in einer ruhigen Minute vorladen, damit der erste Wechsel sofort sitzt */
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(holModul) : holModul()), 3500);
  return { nodes, neu, zeige, mehr, zurueck, liste: () => stand.agenten };
}
