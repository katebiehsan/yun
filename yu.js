/* Yǔ (雨, Regen): Aufgaben, die ohne geöffnete App laufen. Bereich mit Figur, Liste, Aufgabe anlegen, Verlauf mit Rückfragen.
   Gearbeitet wird im Worker (worker/src/agenten.js); hier liegt nur die Anzeige und eine Kopie für den sofortigen Start (kv „yu“). */
import { $, el, icon, row, group, foot, heading, openPage, closePage, pageOpen, anchorMenu, toast, askConfirm } from "./ui.js";
import { store, calm } from "./state.js";
import { getKv, setKv } from "./db.js";
import { workerOn, wFetch } from "./worker.js";
import { MODELS, SHOWN, params } from "./models.js";
import { planLesen, planText, wannText, nameAus, ALLE, WERK } from "./plan.js";
import { render } from "./markdown.js";
import { copyText } from "./artifacts.js";
import { denkt } from "./denken.js";
import { arbeitet } from "./logo.js";
import { wegwerfen, entfernen } from "./papierkorb.js";

export const NAME = "Yǔ";
const FIGUR = "yun.figur", TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin";
const FIGUREN = [["zeichen", "Regenzeichen"], ["drache", "Regendrache"], ["tropfen", "Tropfen"], ["schirm", "Papierschirm"], ["koi", "Koi"], ["laterne", "Laterne"]];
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
  if (r.ok && !path && !Array.isArray(j.agenten)) throw new Error("Der Worker hat unerwartet geantwortet. Adresse in den Einstellungen prüfen.");
  if (r.ok) return j;
  if (r.status === 404 && j.error === "Unbekannt.") throw Object.assign(new Error("Dein Worker ist noch auf dem alten Stand. In Cloudflare neu ausrollen, dann geht es los."), { alt: true });
  throw new Error(j.error || `Fehler ${r.status}.`);
}

export function createYu(app) {
  let stand = { agenten: [], kosten: null, push: null }, fehler = "", geladen = null, offen = null, takt = 0, blase = null;
  const laden = () => (geladen ||= getKv("yu").catch(() => null).then((v) => { if (Array.isArray(v?.agenten)) stand = v; }));
  const rueck = [];

  /* ---------- Figur ---------- */
  let cv = null; const buehne = el("div.yu-b"), spruch = el("button.yu-bl", { type: "button", "aria-live": "polite" });
  let wesen = null, art = store.get(FIGUR, "zeichen"), modul = null, bt = 0;
  const holModul = () => (modul ||= import("./wesen.js"));
  async function figur(auftritt) {
    const m = await holModul();
    if (!m.ARTEN.includes(art)) art = "zeichen";
    if (!wesen) { wesen = m.createWesen(cv, { art }); buehne.classList.toggle("ohne", !wesen.ok); }
    wesen.start(); wesen.mood(laeuft() ? "arbeit" : "ruhe");
    if (auftritt) wesen.enter();
  }
  async function symbol() {   /* Tableiste und Seitenleiste zeigen dieselbe Figur */
    if (art === "zeichen" && !document.querySelector(".ti[data-art]")) return;
    const m = await holModul();
    for (const s of document.querySelectorAll('[data-tab="yu"] .ti, [data-nav="yu"] svg')) { s.innerHTML = m.SYMBOL[art]; s.dataset.art = art; }
  }
  function sprich(text, nach) {
    clearTimeout(bt);
    if (spruch.textContent !== text) { spruch.textContent = text; if (!calm()) spruch.animate([{ transform: "scale(.5)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.3,1.35,.5,1)" }); }
    if (nach) bt = setTimeout(() => sprich(nach), 1900);
  }
  /* Jede Figur bekommt eine frische Zeichenfläche: ein abgegebener WebGL-Kontext kommt auf derselben nicht zurück */
  function flaeche() {
    const neu = el("canvas.yu-fig", { "aria-hidden": "true" });
    neu.addEventListener("click", () => wesen?.poke());
    neu.addEventListener("pointermove", (e) => { const r = neu.getBoundingClientRect(); wesen?.look((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); });
    if (cv) cv.replaceWith(neu); else buehne.append(spruch, neu);
    cv = neu;
  }
  spruch.addEventListener("click", () => { const a = blase && stand.agenten.find((x) => x.id === blase); a ? zeige(a.id) : neu(); });

  const laeuft = () => stand.agenten.filter((a) => a.state !== "ruht").length;
  const ungelesen = () => stand.agenten.filter((a) => a.neu);
  function lage() {
    const u = ungelesen(), l = laeuft(), n = stand.agenten.filter((a) => a.next && a.state === "ruht").sort((a, b) => a.next - b.next)[0];
    blase = u[0]?.id || null;
    if (u.length) return u.length === 1 ? "Ich hab was für dich." : `Ich hab ${u.length} Ergebnisse für dich.`;
    if (l) return l === 1 ? "Bin dran." : `Ich arbeite an ${l} Aufgaben.`;
    return n ? `Nächste Aufgabe: ${wannText(n.next)}` : "Was kann ich dir abnehmen?";
  }

  /* ---------- Daten ---------- */
  function punkt() { document.querySelector('#tabs [data-tab="yu"]')?.classList.toggle("unread", ungelesen().length > 0); arbeitet("yu", laeuft() > 0); }
  async function hole() {
    try {
      const vorher = new Map(stand.agenten.map((a) => [a.id, a.neu]));
      stand = await ruf(); fehler = ""; setKv("yu", stand).catch(() => {});
      if (sichtbar() && stand.agenten.some((a) => a.neu > (vorher.get(a.id) ?? 0))) wesen?.mood("froh"); else wesen?.mood(laeuft() ? "arbeit" : "ruhe");
    } catch (e) { fehler = e.netz && stand.agenten.length ? "" : e.message; }
    punkt(); planeTakt();
  }
  const sichtbar = () => document.body.dataset.tab === "yu" && document.visibilityState === "visible";
  /* Nur nachfragen, solange etwas läuft oder gleich beginnt und du hinsiehst */
  function planeTakt() {
    clearTimeout(takt);
    if (document.visibilityState !== "visible" || !workerOn()) return;
    const bald = stand.agenten.some((a) => a.next && a.next < Date.now() + 90_000);
    if (laeuft() || (bald && sichtbar())) takt = setTimeout(auffrischen, laeuft() ? 2500 : 15_000);
  }
  async function auffrischen() {
    const vor = JSON.stringify(stand.agenten), f = fehler; await hole();
    if (JSON.stringify(stand.agenten) !== vor || fehler !== f) { if (document.body.dataset.tab === "yu") malen(); if (offen) offen.neu(); }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && workerOn()) auffrischen(); else clearTimeout(takt); });

  /* ---------- Bereich ---------- */
  const liste = el("div.yu-l");
  let erst = true;
  function zeile(a) {
    const an = a.state !== "ruht", sub = an ? (a.state === "wartet" ? "Startet gleich" : "Arbeitet gerade") : a.last ? a.last.text : a.an === false ? "Pausiert" : a.next ? `Startet ${wannText(a.next)}` : "Bereit";
    const b = el(`button.yu-z${a.neu ? ".neu" : ""}${an ? ".an" : ""}`, { type: "button", "data-id": a.id, onclick: () => zeige(a.id) },
      el("strong", { text: a.name }),
      el("span.yu-zr", {}, an ? el("i.yu-dreh", { "aria-label": "läuft" }) : a.neu ? el("i.yu-p", { "aria-label": "neu" }) : null, an || !a.last ? null : el("small", { text: wannText(a.last.ts) })),
      el("small.yu-zs", { text: sub }),
      ["tage", "stunden", "einmal"].includes(a.plan?.art) ? el(`span.yu-pl${a.an === false ? ".aus" : ""}`, { html: icon(a.an === false ? "pause" : "arrow-clockwise") }, el("span", { text: a.an === false ? `${planText(a.plan)}, pausiert` : planText(a.plan) })) : null);
    return b;
  }
  function malen() {
    const l = stand.agenten, leer = !l.length;
    buehne.classList.toggle("klein", !leer);
    document.body.classList.toggle("yu-voll", !leer);
    if (fehler) liste.replaceChildren(el("p.yu-f", { text: fehler }));
    else if (leer) liste.replaceChildren(el("h1.yu-t", { text: "Gib eine Aufgabe ab" }), el("p.yu-s", { text: `${NAME} arbeitet weiter, während du weg bist, und meldet sich, sobald etwas fertig ist.` }),
      el("div.yu-bsp", {}, ...BEISPIELE.map((t) => el("button", { type: "button", text: t, onclick: () => neu(t) }))));
    else {
      const rang = (a) => (a.neu ? 0 : a.state !== "ruht" ? 1 : a.next ? 2 : 3), sortiert = [...l].sort((a, b) => rang(a) - rang(b) || (rang(a) === 2 ? a.next - b.next : (b.last?.ts || 0) - (a.last?.ts || 0)));
      liste.replaceChildren(el("div.yu-k", {}, ...sortiert.map(zeile)));
    }
    if (!erst) sprich(lage());
  }
  async function nodes() {
    await laden();
    if (!cv) flaeche();
    malen();
    figur(erst).then(() => { if (erst) { erst = false; sprich("Hallo!", lage()); } else sprich(lage()); });
    hole().then(() => { if (document.body.dataset.tab === "yu") malen(); });
    return [buehne, liste];
  }

  /* ---------- Aufgabe anlegen oder ändern ---------- */
  function neu(text = "", alt = null) {
    let plan = alt?.plan || planLesen(text), fest = !!alt, modell = alt?.modell || "ds", umfeld = alt ? alt.umfeld !== false : store.get("yun.yu.umfeld", "1") === "1", busy = false;
    const ta = el("textarea.yu-ta", { rows: "4", maxlength: "8000", placeholder: "Was soll erledigt werden, und wann?", "aria-label": "Aufgabe", autocapitalize: "sentences", enterkeyhint: "enter" });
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
      const id = alt?.id || neuId();
      const a = { name: alt && alt.auftrag === auftrag ? alt.name : nameAus(auftrag), auftrag, plan, tz: TZ, modell, umfeld, an: alt ? alt.an !== false : true, anfrage: params(modell, true, "low"), sofort: !alt && plan.art === "jetzt" };
      try {
        await ruf(`/${id}`, a);
        if (alt) { await hole(); zeige(id, true); toast("Gespeichert"); return; }
        /* sofort zeigen, ohne auf die nächste Abfrage zu warten */
        stand.agenten = [{ ...a, id, state: a.sofort ? "wartet" : "ruht", next: null, neu: 0, last: null }, ...stand.agenten];
        closePage(); if (document.body.dataset.tab !== "yu") app.show(); else malen();
        wesen?.mood("froh"); sprich(plan.art === "jetzt" ? "Bin dran." : "Merk ich mir.");
        setTimeout(() => { wesen?.mood(laeuft() ? "arbeit" : "ruhe"); auffrischen(); }, 1100);
        frageMitteilungen();
      } catch (e) { busy = false; zeig(); info.textContent = e.message; }
    }
    ta.addEventListener("input", () => { if (!fest) plan = planLesen(ta.value); groesse(); zeig(); });
    const groesse = () => { ta.style.height = "auto"; ta.style.height = `${Math.min(ta.scrollHeight, innerHeight * .4)}px`; };
    zeig();
    openPage(alt ? "Aufgabe ändern" : "Neue Aufgabe", [el("div.yu-neu", {}, ta), group(wann, tage, zeitZ, datumZ, std), group(mod, wissen), info, los], alt ? { back: () => zeige(alt.id) } : {});
    groesse(); if (!alt) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }

  /* ---------- Verlauf einer Aufgabe ---------- */
  async function zeige(id, still) {
    const a0 = stand.agenten.find((a) => a.id === id); if (!a0) { await hole(); if (!stand.agenten.some((a) => a.id === id)) return; }
    let daten = null; const faden = el("div.yu-v"), kopf = el("p.yu-kopf"), ein = el("textarea", { rows: "1", placeholder: "Rückfrage stellen", "aria-label": "Rückfrage", maxlength: "8000" });
    const senden = el("button.send", { type: "submit", "aria-label": "Senden", html: icon("arrow-up"), disabled: true });
    const form = el("form.yu-ein", { autocomplete: "off" }, ein, senden);
    const passt = () => { ein.style.height = "auto"; ein.style.height = `${Math.min(ein.scrollHeight, 132)}px`; senden.disabled = !ein.value.trim(); };
    ein.addEventListener("input", passt);
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); const t = ein.value.trim(); if (!t) return;
      ein.value = ""; passt(); daten.runden.push({ nr: Date.now(), ts: Date.now(), rolle: "du", text: t, meta: {} }); daten.state = "wartet"; malV(true);
      try { await ruf(`/${id}/los`, { text: t }); setTimeout(auffrischen, 500); } catch (x) { ein.value = t; passt(); daten.runden.pop(); daten.state = "ruht"; malV(); toast(x.message); }
    });
    const runde = (r) => {
      if (r.rolle === "du") return el("div.yu-du", { text: r.text });
      const m = r.meta || {}, box = el(`article.yu-a${m.fehler ? ".fehl" : ""}`), md = el("div.msg.bot", { html: render(r.text) });
      const q = (m.quellen || []).filter((x) => !r.text.includes(x.url));
      const kop = el("button", { type: "button", "aria-label": "Kopieren", html: icon("document-on-document"), onclick: async () => { if (await copyText(r.text)) { kop.innerHTML = icon("checkmark"); setTimeout(() => { kop.innerHTML = icon("document-on-document"); }, 1500); } } });
      const chat = el("button", { type: "button", "aria-label": "Im Chat weiterführen", html: icon("message"), onclick: () => { closePage(); app.toChat(daten, r); } });
      box.append(md, ...(q.length ? [el("div.sources", {}, ...q.slice(0, 6).map((x) => el("a", { href: x.url, target: "_blank", rel: "noopener noreferrer", text: x.title || x.url })))] : []),
        el("div.yu-m", {}, ...(m.fehler ? [] : [kop, chat]), el("small", { text: [wannText(r.ts), m.usd ? ct(m.usd) : "", m.gekuerzt ? "gekürzt" : ""].filter(Boolean).join(" · ") })));
      for (const l of md.querySelectorAll("a[href^='http']")) { l.target = "_blank"; l.rel = "noopener noreferrer"; }
      return box;
    };
    function malV(unten) {
      const d = daten || a0, an = d.state && d.state !== "ruht";
      kopf.textContent = [planText(d.plan), d.an === false ? "pausiert" : d.next && !an ? `nächstes Mal ${wannText(d.next)}` : "", d.geprueft && d.geprueft !== d.last?.ts ? `zuletzt geprüft ${wannText(d.geprueft)}` : ""].filter(Boolean).join(" · ");
      const teile = daten ? daten.runden.map(runde) : [];
      if (!teile.length) teile.push(el("div.yu-du", { text: d.auftrag })); else if (daten.runden[0].rolle !== "du") teile.unshift(el("div.yu-du", { text: d.auftrag }));
      if (an) teile.push(el("div.yu-an", {}, el("span.thinking", { html: `${denkt()}<span>${d.state === "wartet" ? "Startet" : "Arbeitet"}</span>` }), el("button", { type: "button", text: "Stoppen", onclick: async () => { await ruf(`/${id}/stopp`, {}).catch((e) => toast(e.message)); auffrischen(); } })));
      faden.replaceChildren(...teile);
      form.hidden = !!an;
      if (unten) requestAnimationFrame(() => { const s = $("psheet"); s.scrollTo({ top: s.scrollHeight, behavior: calm() ? "auto" : "smooth" }); });
    }
    const mehr = el("button.circle", { type: "button", "aria-label": "Mehr", "aria-haspopup": "menu", html: icon("ellipsis") });
    mehr.addEventListener("click", () => {
      const d = daten || a0, wdh = d.plan?.art !== "jetzt";
      anchorMenu(mehr, [
        { lead: "play", title: "Jetzt ausführen", disabled: d.state !== "ruht", onClick: async () => { try { await ruf(`/${id}/los`, {}); auffrischen(); } catch (e) { toast(e.message); } } },
        ...(wdh ? [{ lead: d.an === false ? "arrow-clockwise" : "pause", title: d.an === false ? "Fortsetzen" : "Pausieren", onClick: async () => { try { await ruf(`/${id}`, { ...sauber(d), an: d.an === false }); auffrischen(); } catch (e) { toast(e.message); } } }] : []),
        { lead: "pencil", title: "Ändern", onClick: () => neu("", d) }, "-",
        { lead: "trash", title: "Löschen", cls: "danger", onClick: () => loesche(daten || a0) },
      ], { below: true, drop: true });
    });
    malV();
    openPage((daten || a0 || {}).name || NAME, [kopf, faden, form], { actions: [mehr], still, close: () => { if (offen?.id === id) offen = null; } });
    offen = { id, neu: async () => {
      try {
        const n = daten?.runden.length || 0, d = await ruf(`/${id}`); if (offen?.id !== id) return;
        const gleich = daten && JSON.stringify([d.runden, d.state, d.next, d.an]) === JSON.stringify([daten.runden, daten.state, daten.next, daten.an]);
        daten = d; if (!gleich) malV(false);
        if (d.neu) { ruf(`/${id}/gelesen`, {}).catch(() => {}); const x = stand.agenten.find((a) => a.id === id); if (x) x.neu = 0; punkt(); if (document.body.dataset.tab === "yu") malen(); }
        if (!gleich) { const letzte = faden.querySelector(".yu-a:last-of-type"), s = $("psheet"); if (letzte && (n || d.runden.length > 1)) s.scrollTop = Math.max(0, letzte.offsetTop - 90); }
      } catch (e) { if (!daten) kopf.textContent = e.message; }
    } };
    offen.neu(); planeTakt();
  }
  const sauber = ({ name, auftrag, plan, tz, modell, umfeld, anfrage, an }) => ({ name, auftrag, plan, tz, modell, umfeld, anfrage: anfrage || params(modell || "ds", true, "low"), an });
  async function loesche(d) {
    if (!(await askConfirm({ title: "Aufgabe löschen?", text: `„${d.name}“ und alle Ergebnisse. 30 Tage lang holst du sie aus dem Papierkorb zurück.`, ok: "Löschen" }))) return;
    try {
      const voll = await ruf(`/${d.id}`); const korb = await wegwerfen("agent", [{ ...sauber(voll), id: d.id, titel: voll.name, runden: voll.runden }]);
      await ruf(`/${d.id}`, null, "DELETE"); closePage(); await hole(); malen();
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

  async function einstellungen(still) {
    await laden(); const an = !!(await abo().catch(() => null)) && Notification.permission === "granted", k = stand.kosten;
    const sw = el("button.opt", { type: "button", role: "switch", "aria-checked": String(an), html: `${icon("bell", "lead")}<span><strong>Mitteilungen</strong><small>Wenn eine Aufgabe fertig ist oder etwas Neues findet</small></span><i class="sw"></i>`, onclick: async () => { const war = sw.getAttribute("aria-checked") === "true"; sw.disabled = true; if (war ? await pushAus() : await pushAn()) sw.setAttribute("aria-checked", String(!war)); sw.disabled = false; } });
    const lim = row({ lead: "creditcard", title: "Monatslimit", sub: k ? `Diesen Monat ${ct(k.usd)} verbraucht` : "", onClick: () => anchorMenu(lim, [1, 3, 5, 10].map((n) => ({ title: `${n} $`, check: k?.limit === n, onClick: async () => { try { await ruf("/_limit", { limit: n }); await hole(); einstellungen(true); } catch (e) { toast(e.message); } } })), { below: true, drop: true }) });
    lim.append(el("span.val", { text: k ? `${k.limit} $` : "–" }));
    const figs = FIGUREN.map(([x, n]) => row({ title: n, pressed: art === x, check: true, onClick: async () => { art = x; store.set(FIGUR, x); await tausche(); symbol(); einstellungen(true); } }));
    openPage(NAME, [group(sw, lim), foot("Ist das Limit erreicht, pausieren alle Aufgaben bis zum nächsten Monat."), heading("Figur"), group(...figs)], { still });
  }
  async function tausche() { wesen?.destroy(); wesen = null; flaeche(); await figur(true); }

  symbol(); laden().then(punkt);
  if (workerOn()) setTimeout(() => { if (document.visibilityState === "visible") hole(); }, 2500);
  /* Figur in einer ruhigen Minute vorladen, damit der erste Wechsel sofort sitzt */
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(holModul) : holModul()), 3500);
  return { nodes, neu, zeige, einstellungen, zurueck, liste: () => stand.agenten };
}
