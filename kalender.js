/* Kalender und Fristen (aus Second Brain übernommen). Termine: { id, title, date "JJJJ-MM-TT", allDay, start "HH:MM",
   end, cal "claude" | "privat", loc, note, series, ts }. Der Kalender "claude" heißt hier "Yún" (Lernen, Uni, Arbeit)
   und ist der einzige farbige, "privat" bleibt grau. Fristen: { id, titel, datum, zeit, modul (Projekt-ID), ts }.
   Beides wird über den Worker zwischen den Geräten abgeglichen (abgleich.js). Dazu der islamische Kalender
   (tabellarisch, wie in Second Brain) mit den großen Ereignissen. */
import { getKv, setKv, watchKv } from "./db.js";
import { closePage, el, row, group, heading, foot, openPage, confirmRow, icon, toast } from "./ui.js";
import { wegwerfen, entfernen } from "./papierkorb.js";

export const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
export const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const WDL = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const pad = (n) => String(n).padStart(2, "0");
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (k) => { const [y, m, d] = String(k).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const toMin = (t) => { const [h, m] = String(t || "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
export const todayKey = () => key(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export const CAL_NAME = { claude: "Yún", privat: "Privat" };

/* ---------- Islamischer Kalender (tabellarisch, wie islamcal.com) ---------- */
const HM = ["Muharram", "Safar", "Rabi al-Awwal", "Rabi al-Thani", "Jumada al-Ula", "Jumada al-Thani", "Rajab", "Schaban", "Ramadan", "Schawwal", "Dhul-Qada", "Dhul-Hiddscha"];
function jdn(y, m, d) {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}
export function hijri(date) {
  let l = jdn(date.getFullYear(), date.getMonth() + 1, date.getDate()) - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631); l = l - 10631 * n + 354;
  const k = Math.floor((10985 - l) / 5316) * Math.floor(50 * l / 17719) + Math.floor(l / 5670) * Math.floor(43 * l / 15238);
  l = l - Math.floor((30 - k) / 15) * Math.floor(17719 * k / 50) - Math.floor(k / 16) * Math.floor(15238 * k / 43) + 29;
  const m = Math.floor(24 * l / 709), d = l - Math.floor(709 * m / 24), y = 30 * n + k - 30;
  return { y, m, d, text: `${d}. ${HM[m - 1]} ${y}` };
}
export function islamic(date) {
  const h = hijri(date), out = [], M = (t) => out.push({ t, major: true });
  if (h.m === 7 && h.d === 27) M("Isra und Mi'raj");
  if (h.m === 9 && h.d === 1) M("Ramadan-Beginn");
  if (h.m === 9 && h.d === 27) M("Laylat al-Qadr");
  if (h.m === 10 && h.d === 1) M("Eid al-Fitr");
  if (h.m === 12 && h.d === 9) M("Tag von Arafah");
  if (h.m === 12 && h.d === 10) M("Eid al-Adha");
  if (h.m === 12 && h.d >= 11 && h.d <= 13) M("Tashreeq-Tage");
  if (h.m === 1 && h.d === 1) M("Islamisches Neujahr");
  if (h.m === 1 && h.d === 10) M("Ashura");
  if (h.d >= 13 && h.d <= 15) out.push({ t: "Weiße Tage", major: false });
  if (h.d === 1) out.push({ t: `Beginn ${HM[h.m - 1]}`, major: false });
  return out;
}

/* ---------- Zeitangaben wie in Second Brain und Falak ---------- */
export const daysUntil = (k) => Math.round((parse(k) - parse(todayKey())) / 864e5);
export function relShort(datum, zeit) {
  const n = daysUntil(datum);
  if (n === 0) return zeit ? `heute, ${zeit}` : "heute";
  if (n === 1) return zeit ? `morgen, ${zeit}` : "morgen";
  if (n < 0) return n === -1 ? "gestern" : `vor ${-n} Tagen`;
  if (n < 7) return `in ${n} Tagen`;
  if (n < 60) return `in ${Math.round(n / 7)} Wo.`;
  return `in ${Math.round(n / 30)} Mon.`;
}
export const dayLong = (k) => { const d = parse(k); return `${WDL[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
export const minutesText = (m) => { m = Math.max(1, Math.round(m)); return m >= 60 ? `${Math.floor(m / 60)} Std${m % 60 ? ` ${m % 60} Min` : ""}` : `${m} Min`; };

/* app: { mods() → [{ id, kz, name }], changed() } */
export function createKalender(app) {
  let termine = [], fristen = [], loaded = false;
  const ready = Promise.all([getKv("termine"), getKv("fristen")]).then(([t, f]) => {
    termine = Array.isArray(t) ? t : []; fristen = Array.isArray(f) ? f : []; loaded = true; app.changed();
  }).catch(() => {});
  watchKv("termine", (v) => { termine = Array.isArray(v) ? v : []; app.changed(); refreshOpen(); });
  watchKv("fristen", (v) => { fristen = Array.isArray(v) ? v : []; app.changed(); refreshOpen(); });
  let reopen = null;                         /* offene Kalenderseite neu zeichnen, wenn Daten von woanders kommen */
  const refreshOpen = () => { if (reopen && document.body.classList.contains("psheet-open")) reopen(); };

  async function saveTermine(next) { await ready; if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu."); termine = next; await setKv("termine", termine); app.changed(); }
  async function saveFristen(next) { await ready; if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu."); fristen = next; await setKv("fristen", fristen); app.changed(); }

  const sortDay = (a, b) => (b.allDay - a.allDay) || String(a.start || "").localeCompare(String(b.start || "")) || String(a.title).localeCompare(String(b.title));
  const day = (k) => termine.filter((e) => e.date === k).sort(sortDay);
  const minOf = (e) => { if (e.allDay || !e.start) return 0; const a = toMin(e.start), b = e.end ? toMin(e.end) : 0; return b > a ? b - a : 0; };
  const modKz = (id) => app.mods().find((m) => m.id === id)?.kz || "";

  /* Aus der Schreibleiste: r = { art, titel, datum, start, ende } → ID */
  async function add(r) {
    await ready;
    if (r.art === "frist") { const id = newId("f"); await saveFristen([...fristen, { id, titel: r.titel.slice(0, 120), datum: r.datum, zeit: r.start || "", modul: "", ts: Date.now() }]); return id; }
    const id = newId("t");
    await saveTermine([...termine, { id, title: r.titel.slice(0, 120), date: r.datum, allDay: !r.start, start: r.start || "", end: r.ende || "", cal: "claude", loc: "", note: "", ts: Date.now() }]);
    return id;
  }
  const undoAdd = (art, id) => art === "frist" ? saveFristen(fristen.filter((f) => f.id !== id)) : saveTermine(termine.filter((e) => e.id !== id));
  /* Löschen heißt: in den Papierkorb, mit Rückgängig */
  async function loeschen(art, hit) {
    await ready;
    const ids = new Set(hit.map((x) => x.id));
    const bin = await wegwerfen(art, hit);
    await (art === "frist" ? saveFristen(fristen.filter((f) => !ids.has(f.id))) : saveTermine(termine.filter((e) => !ids.has(e.id))));
    const was = art === "frist" ? "Frist" : hit.length > 1 ? `${hit.length} Termine` : "Termin";
    toast(`${was} gelöscht`, { action: "Rückgängig", onAction: async () => { await entfernen(bin); await insert(art, hit); refreshOpen(); } });
  }
  /* Zurück aus dem Papierkorb: neuer Zeitstempel, damit der Abgleich die Einträge wieder verteilt */
  async function insert(art, items) {
    await ready;
    const list = art === "frist" ? fristen : termine, have = new Set(list.map((x) => x.id));
    const next = [...list, ...items.filter((x) => !have.has(x.id)).map((x) => ({ ...x, ts: Date.now() }))];
    await (art === "frist" ? saveFristen(next) : saveTermine(next));
  }

  /* Was gerade läuft und was danach kommt (für die Statuszeile im Uni-Tab) */
  function status() {
    const t = todayKey(), nm = nowMin(), list = day(t).filter((e) => !e.allDay && e.start);
    const cur = list.find((e) => toMin(e.start) <= nm && nm < toMin(e.end || e.start));
    const next = list.find((e) => toMin(e.start) > nm);
    if (cur) {
      const a = toMin(cur.start), b = toMin(cur.end || cur.start);
      return { cur, part: b > a ? (nm - a) / (b - a) : 0, left: b - nm, next };
    }
    return next ? { next, wait: toMin(next.start) - nm } : null;
  }
  const upcoming = () => {
    const t = todayKey(), nm = nowMin();
    return fristen.filter((f) => f.datum > t || (f.datum === t && (!f.zeit || toMin(f.zeit) > nm)))
      .sort((a, b) => a.datum.localeCompare(b.datum) || String(a.zeit || "99").localeCompare(String(b.zeit || "99")));
  };
  const fristTitle = (f) => `${f.modul && modKz(f.modul) ? `${modKz(f.modul)} – ` : ""}${f.titel}`;

  /* ---------- Monat mit Tagesform (Entwurf „Kalender B“): Striche im Feld stehen nach Uhrzeit ----------
     Oben morgens, unten abends; orange = Yún, grau = privat, gelb ganz unten = Frist. Antippen wählt den Tag,
     darunter stehen seine Einträge. */
  let picked = null;
  const timed = (e) => e.allDay ? "ganztägig" : `${e.start}${e.end ? `–${e.end}` : ""}`;
  const eventRow = (e, again) => {
    const r = row({ title: e.title, sub: [timed(e), e.loc, e.cal === "privat" ? "Privat" : ""].filter(Boolean).join(" · "), chevron: true, onClick: () => openEvent(e.id, e.date, again) });
    r.classList.add("k-ev");
    r.prepend(el(`i.k-bar${e.cal === "privat" ? ".p" : ""}`));
    return r;
  };
  const fristRow = (f, again) => row({ lead: "flag", title: fristTitle(f), sub: f.zeit ? `bis ${f.zeit}` : "ganzer Tag", chevron: true, onClick: () => openFrist(f.id, again) });
  /* Lage im Feld: 8 Uhr oben, 19 Uhr unten */
  const lage = (h) => `top:${(1.75 + (Math.min(19, Math.max(8, h)) - 8) / 11 * 2).toFixed(3)}rem`;

  function openMonth(ref = new Date(), opts = {}) {
    const y = ref.getFullYear(), m = ref.getMonth(), first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate(), today = todayKey(), month = key(first).slice(0, 7);
    if (!picked?.startsWith(month)) picked = today.startsWith(month) ? today : key(first);
    const again = () => openMonth(ref, opts);
    const grid = el("div.k-grid", { role: "grid", "aria-label": `${MONTHS[m]} ${y}` });
    for (const w of ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]) grid.append(el("span.k-wd", { text: w, "aria-hidden": "true" }));
    for (let i = 0; i < lead; i++) grid.append(el("span.k-pad"));
    const feasts = [], sel = el("div.k-sel");
    const paintSel = () => {
      const k = picked, evs = day(k), fr = fristen.filter((f) => f.datum === k), isl = islamic(parse(k));
      sel.replaceChildren(...[
        heading(dayLong(k)),
        foot([hijri(parse(k)).text, ...isl.map((x) => x.t)].join(" · ")),
        evs.length || fr.length ? group(...fr.map((f) => fristRow(f, again)), ...evs.map((e) => eventRow(e, again))) : null,
        group(row({ lead: "plus", title: "Neuer Termin", cls: "act", onClick: () => openEvent(null, picked, again) })),
      ].filter(Boolean));
    };
    for (let d = 1; d <= days; d++) {
      const k = key(new Date(y, m, d)), evs = day(k), fr = fristen.filter((f) => f.datum === k), isl = islamic(new Date(y, m, d)).filter((x) => x.major);
      for (const x of isl) feasts.push({ k, t: x.t });
      const b = el(`button.k-day${k === today ? ".now" : ""}${k < today ? ".past" : ""}`, { type: "button", "data-k": k, "aria-pressed": String(k === picked), "aria-label": `${d}. ${MONTHS[m]}${evs.length ? `, ${evs.length} ${evs.length === 1 ? "Termin" : "Termine"}` : ""}${fr.length ? ", Frist" : ""}`, onclick: () => {
        picked = k;
        for (const n of grid.querySelectorAll(".k-day")) n.setAttribute("aria-pressed", String(n === b));
        paintSel();
      } });
      b.append(el("b", { text: String(d) }),
        ...evs.map((e) => el(`u${e.cal === "privat" ? ".p" : ""}`, { style: lage(e.allDay ? 8 : toMin(e.start) / 60) })),
        ...(fr.length ? [el("u.f", { style: lage(19) })] : []), ...(isl.length ? [el("i.k-isl")] : []));
      grid.append(b);
    }
    paintSel();
    const nav = el("div.k-nav", {},
      el("button.circle", { type: "button", "aria-label": "Voriger Monat", html: icon("chevron-left"), onclick: () => openMonth(new Date(y, m - 1, 1), opts) }),
      el("button.k-today", { type: "button", text: "Heute", onclick: () => { picked = todayKey(); openMonth(new Date(), opts); } }),
      el("button.circle", { type: "button", "aria-label": "Nächster Monat", html: icon("chevron-right"), onclick: () => openMonth(new Date(y, m + 1, 1), opts) }));
    reopen = again;
    openPage(`${MONTHS[m]} ${y}`, [
      nav, grid,
      el("p.k-legend", {}, el("span", { text: "Strich oben = morgens" }), el("span", { text: "unten = abends" })),
      sel,
      group(row({ lead: "flag", title: "Fristen", chevron: true, onClick: () => openFristen(again) })),
      feasts.length ? heading("Islamische Ereignisse") : null,
      feasts.length ? group(...feasts.map((x) => row({ lead: "calendar", title: x.t, sub: dayLong(x.k), onClick: () => openDay(x.k, again) }))) : null,
    ], { back: opts.back });
  }

  /* Tag-Tab: was an einem Tag der Wochenleiste steht, direkt darunter */
  function peek(k) {
    const back = () => closePage();
    const rows = [...fristen.filter((f) => f.datum === k).map((f) => fristRow(f, back)), ...day(k).map((e) => eventRow(e, back))];
    return [
      rows.length ? null : foot("Nichts eingetragen."),
      group(...rows, row({ lead: "plus", title: "Neuer Termin", cls: "act", onClick: () => openEvent(null, k, back) })),
    ].filter(Boolean);
  }

  /* ---------- Tag ---------- */
  function openDay(k, back) {
    const d = parse(k), evs = day(k), fr = fristen.filter((f) => f.datum === k), isl = islamic(d);
    const rows = evs.map((e) => eventRow(e, () => openDay(k, back)));
    const nav = el("div.k-nav", {},
      el("button.circle", { type: "button", "aria-label": "Voriger Tag", html: icon("chevron-left"), onclick: () => openDay(key(addDays(d, -1)), back) }),
      el("button.k-today", { type: "button", text: "Heute", onclick: () => openDay(todayKey(), back) }),
      el("button.circle", { type: "button", "aria-label": "Nächster Tag", html: icon("chevron-right"), onclick: () => openDay(key(addDays(d, 1)), back) }));
    reopen = () => openDay(k, back);
    openPage(dayLong(k), [
      nav,
      foot([hijri(d).text, ...isl.map((x) => x.t)].join(" · ")),
      fr.length ? heading("Fristen") : null,
      fr.length ? group(...fr.map((f) => fristRow(f, () => openDay(k, back)))) : null,
      heading("Termine"),
      rows.length ? group(...rows) : foot("Keine Termine."),
      group(row({ lead: "plus", title: "Neuer Termin", cls: "act", onClick: () => openEvent(null, k, () => openDay(k, back)) })),
    ], { back: back || (() => openMonth(d)) });
  }

  /* ---------- Termin anlegen und bearbeiten ---------- */
  function input(type, value, label, extra = {}) {
    const i = el("input", { type, value: value || "", "aria-label": label, ...extra });
    /* Datum und Uhrzeit: eine Zeile, links der Name, rechts der Wert als Pille (wie im iOS-Kalender) */
    const box = el(`label.opt.field.k-f${type === "date" || type === "time" ? ".k-row" : ""}`, {}, el("span.k-fl", { text: label }), i);
    box.input = i;
    return box;
  }
  function switchRow(title, on, onChange) {
    const b = row({ title, onClick: () => { on = !on; b.setAttribute("aria-checked", String(on)); onChange(on); } });
    b.setAttribute("role", "switch"); b.setAttribute("aria-checked", String(!!on)); b.append(el("i.sw"));
    return b;
  }
  function openEvent(id, dateKey, back) {
    const e = termine.find((x) => x.id === id) || null;
    const d = { title: e?.title || "", date: e?.date || dateKey || todayKey(), allDay: !!e?.allDay, start: e?.start || "09:00", end: e?.end || "10:00", cal: e?.cal === "privat" ? "privat" : "claude", loc: e?.loc || "", note: e?.note || "", until: "" };
    const state = foot(""); state.setAttribute("aria-live", "polite");
    const t = input("text", d.title, "Titel", { placeholder: "z. B. VL: Programmieren", maxlength: 120 });
    const date = input("date", d.date, "Datum");
    const s = input("time", d.start, "Beginn"), en = input("time", d.end, "Ende");
    s.hidden = en.hidden = d.allDay;
    const all = switchRow("Ganztägig", d.allDay, (on) => { d.allDay = on; s.hidden = en.hidden = on; });
    const cals = ["claude", "privat"].map((c) => row({ title: CAL_NAME[c], pressed: d.cal === c, check: true, onClick: () => { d.cal = c; cals.forEach((r, i) => r.setAttribute("aria-pressed", String(["claude", "privat"][i] === c))); } }));
    const loc = input("text", d.loc, "Ort", { maxlength: 120 }), note = input("text", d.note, "Notiz", { maxlength: 500 });
    const until = e ? null : input("date", "", "Wöchentlich bis");
    const save = async () => {
      const title = t.input.value.trim(), date2 = date.input.value;
      if (!title) { state.textContent = "Gib dem Termin einen Titel."; return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date2)) { state.textContent = "Datum fehlt."; return; }
      let start = d.allDay ? "" : s.input.value, end = d.allDay ? "" : en.input.value;
      if (!d.allDay && !start) { state.textContent = "Beginn fehlt."; return; }
      if (!d.allDay && end && toMin(end) <= toMin(start)) end = "";
      const base = { title, date: date2, allDay: d.allDay, start, end, cal: d.cal, loc: loc.input.value.trim(), note: note.input.value.trim(), ts: Date.now() };
      try {
        if (e) await saveTermine(termine.map((x) => x.id === e.id ? { ...x, ...base } : x));
        else {
          const u = until?.input.value, list = [];
          if (u && u > date2) { const series = newId("s"); for (let i = 0, x = parse(date2); i < 60 && key(x) <= u; i++, x = addDays(x, 7)) list.push({ id: newId("t") + i, ...base, date: key(x), series }); }
          else list.push({ id: newId("t"), ...base });
          await saveTermine([...termine, ...list]);
        }
        back ? back() : openDay(date2);
      } catch (err) { state.textContent = `Nicht gespeichert: ${err.message}`; }
    };
    const del = e ? (e.series
      ? group(confirmRow({ title: "Nur diesen löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => loeschen("termin", [e]).then(() => (back ? back() : openDay(e.date))) }),
        confirmRow({ title: "Diesen und alle folgenden löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => loeschen("termin", termine.filter((x) => x.series === e.series && x.date >= e.date)).then(() => (back ? back() : openDay(e.date))) }))
      : group(confirmRow({ title: "Termin löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => loeschen("termin", [e]).then(() => (back ? back() : openDay(e.date))) }))) : null;
    reopen = null;
    openPage(e ? "Termin" : "Neuer Termin", [
      group(t), group(all, date, s, en), heading("Kalender"), group(...cals), group(loc, note), until ? group(until) : null,
      e?.series ? foot("Gehört zu einer wöchentlichen Serie.") : null,
      group(row({ lead: "checkmark", title: "Speichern", cls: "act", onClick: save })), state, del,
    ], { back });
    if (!e) setTimeout(() => t.input.focus(), 360);
  }

  /* ---------- Fristen ---------- */
  function openFristen(back) {
    const up = upcoming(), past = fristen.filter((f) => !up.includes(f) && daysUntil(f.datum) >= -30).sort((a, b) => b.datum.localeCompare(a.datum));
    const line = (f) => { const dd = parse(f.datum); return `${WD[dd.getDay()]} ${dd.getDate()}.${dd.getMonth() + 1}.${f.zeit ? `, ${f.zeit}` : ""} · ${relShort(f.datum, f.zeit)}`; };
    reopen = () => openFristen(back);
    openPage("Fristen", [
      up.length ? group(...up.map((f) => { const r = row({ lead: "flag", title: fristTitle(f), sub: line(f), chevron: true, onClick: () => openFrist(f.id, () => openFristen(back)) }); if (daysUntil(f.datum) <= 2) r.classList.add("soon"); return r; })) : foot("Keine offenen Fristen."),
      group(row({ lead: "plus", title: "Neue Frist", cls: "act", onClick: () => openFrist(null, () => openFristen(back)) })),
      past.length ? heading("Vergangen") : null,
      past.length ? group(...past.map((f) => row({ title: fristTitle(f), sub: line(f), chevron: true, onClick: () => openFrist(f.id, () => openFristen(back)) }))) : null,
    ], { back });
  }
  function openFrist(id, back) {
    const f = fristen.find((x) => x.id === id) || null, state = foot("");
    let modul = f?.modul || "";
    const t = input("text", f?.titel || "", "Titel", { placeholder: "z. B. Übungsblatt 7", maxlength: 120 });
    const date = input("date", f?.datum || todayKey(), "Datum"), time = input("time", f?.zeit || "", "Uhrzeit (optional)");
    const mods = app.mods();
    const opts = [{ id: "", kz: "Ohne Modul" }, ...mods].map((m) => row({ title: m.id ? `${m.kz} – ${m.name}` : m.kz, pressed: modul === m.id, check: true, onClick: () => { modul = m.id; opts.forEach((r, i) => r.setAttribute("aria-pressed", String((i ? mods[i - 1].id : "") === modul))); } }));
    const save = async () => {
      const titel = t.input.value.trim(), datum = date.input.value;
      if (!titel || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) { state.textContent = "Titel und Datum fehlen."; return; }
      const base = { titel, datum, zeit: time.input.value || "", modul, ts: Date.now() };
      try {
        await saveFristen(f ? fristen.map((x) => x.id === f.id ? { ...x, ...base } : x) : [...fristen, { id: newId("f"), ...base }]);
        back ? back() : openFristen();
      } catch (err) { state.textContent = `Nicht gespeichert: ${err.message}`; }
    };
    reopen = null;
    openPage(f ? "Frist" : "Neue Frist", [
      group(t, date, time), mods.length ? heading("Modul") : null, mods.length ? group(...opts) : null,
      group(row({ lead: "checkmark", title: "Speichern", cls: "act", onClick: save })), state,
      f ? group(confirmRow({ title: "Frist löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => loeschen("frist", [f]).then(() => (back ? back() : openFristen())) })) : null,
    ], { back });
    if (!f) setTimeout(() => t.input.focus(), 360);
  }

  /* ---------- Werkzeuge für das Modell: lesen, eintragen ---------- */
  function tools() {
    const fn = (name, description, properties, required, run) => ({ quiet: false, def: { type: "function", function: { name, description, parameters: { type: "object", properties, required } } }, run });
    const S = (d) => ({ type: "string", description: d });
    return [
      fn("kalender_lesen", "Liest Termine und Fristen des Nutzers in einem Zeitraum (Datum JJJJ-MM-TT).", { von: S("Startdatum"), bis: S("Enddatum") }, ["von", "bis"], async ({ von, bis }) => {
        await ready;
        const ev = termine.filter((e) => e.date >= von && e.date <= bis).sort((a, b) => a.date.localeCompare(b.date) || sortDay(a, b));
        const fr = fristen.filter((f) => f.datum >= von && f.datum <= bis);
        return [`Heute ist ${dayLong(todayKey())}.`, ...ev.map((e) => `${e.date} ${e.allDay ? "ganztägig" : `${e.start}${e.end ? `–${e.end}` : ""}`} ${e.title} [${CAL_NAME[e.cal] || "Yún"}]${e.loc ? ` · ${e.loc}` : ""}`),
          ...fr.map((f) => `Frist ${f.datum}${f.zeit ? ` ${f.zeit}` : ""}: ${fristTitle(f)}`)].join("\n") || "Keine Einträge.";
      }),
      fn("termin_anlegen", "Trägt einen Termin in den Kalender des Nutzers ein. Nur, wenn er darum bittet oder einem Vorschlag zugestimmt hat.",
        { titel: S("Titel, Lernblöcke als 'PG – Übung'"), datum: S("JJJJ-MM-TT"), beginn: S("HH:MM, leer bei ganztägig"), ende: S("HH:MM"), privat: { type: "boolean", description: "true für private Termine" }, ort: S("Ort, optional") },
        ["titel", "datum"], async (a) => {
          await ready;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(a.datum || "")) return "Datum fehlt oder ist falsch.";
          const allDay = !a.beginn;
          await saveTermine([...termine, { id: newId("t"), title: String(a.titel).slice(0, 120), date: a.datum, allDay, start: allDay ? "" : a.beginn, end: allDay ? "" : (a.ende || ""), cal: a.privat ? "privat" : "claude", loc: a.ort || "", note: "", ts: Date.now() }]);
          return `Eingetragen: ${a.datum} ${allDay ? "ganztägig" : a.beginn} ${a.titel}.`;
        }),
      fn("frist_anlegen", "Legt eine Frist (Abgabe, Prüfung) an. Nur auf Bitte des Nutzers.",
        { titel: S("Titel"), datum: S("JJJJ-MM-TT"), zeit: S("HH:MM, optional"), modul: S("Kürzel des Moduls, optional (z. B. PG)") }, ["titel", "datum"], async (a) => {
          await ready;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(a.datum || "")) return "Datum fehlt oder ist falsch.";
          const m = app.mods().find((x) => x.kz.toLowerCase() === String(a.modul || "").toLowerCase());
          await saveFristen([...fristen, { id: newId("f"), titel: String(a.titel).slice(0, 120), datum: a.datum, zeit: a.zeit || "", modul: m?.id || "", ts: Date.now() }]);
          return `Frist angelegt: ${a.datum} ${a.titel}.`;
        }),
    ];
  }

  /* Übernahme aus Second Brain: Termine und Fristen kommen mit ihren IDs, doppelt wird nichts */
  async function importSB(events, frs, modMap) {
    await ready;
    const okId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 70);
    const haveT = new Set(termine.map((e) => e.id)), haveF = new Set(fristen.map((f) => f.id));
    const addT = [], addF = [];
    for (const [id, e] of Object.entries(events || {})) {
      const nid = `sb${okId(id)}`;
      if (!e?.date || !e.title || haveT.has(nid)) continue;
      addT.push({ id: nid, title: String(e.title), date: e.date, allDay: !!e.allDay, start: e.start || "", end: e.end || "", cal: e.cal === "privat" ? "privat" : "claude", loc: e.loc || "", note: e.note || "", ...(e.series ? { series: `sb${okId(e.series)}` } : {}), ts: Date.now() });
    }
    for (const [id, f] of Object.entries(frs || {})) {
      const nid = `sb${okId(id)}`;
      if (!f?.datum || !f.titel || haveF.has(nid)) continue;
      addF.push({ id: nid, titel: String(f.titel), datum: f.datum, zeit: f.zeit || "", modul: modMap[f.modul] || "", ts: Date.now() });
    }
    if (addT.length) await saveTermine([...termine, ...addT]);
    if (addF.length) await saveFristen([...fristen, ...addF]);
    return { termine: addT.length, fristen: addF.length };
  }

  return {
    ready, day, status, upcoming, fristTitle, termine: () => termine, fristen: () => fristen,
    openMonth, openDay, peek, openEvent, openFristen, openFrist, tools, importSB, add, undoAdd, insert,
    exportData: () => ({ termine, fristen }),
  };
}
