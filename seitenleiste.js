/* Yún: Seitenleiste und Chat-Verlauf (Liste, Öffnen, Neu, Archiv, Löschen, Wischgesten, Inkognito) */
import { delFile } from "./files.js";
import { MODELS } from "./models.js";
import { openPage, closePage, backPage, pageOpen, hasBack, row, group, heading, foot, confirmRow } from "./ui.js";
import { openChats } from "./db.js";
import { workerOn } from "./worker.js";
import { esc } from "./markdown.js";
import { stopSpeaking } from "./voice.js";
import { $, chat, main, store, emptyEl, toBottom, S } from "./state.js";
import { setMenu, toSettings, markThink } from "./einstellungen.js";
import { botHtml, decorate, add, jobs, setBusy } from "./stream.js";
import { keepTexts, saveText, loadText } from "./eingabe.js";
import { recs, reading, ocr, renderFiles } from "./anhaenge.js";
import { projects } from "./dienste.js";

/* Alles, was Chats liest oder schreibt, wartet auf "ready" */
export const ready = openChats().then((v) => {
  S.vault = v; S.chats = v.chats; fixPending(); renderList(); S.tabs?.refresh(); setTimeout(purgeArchive, 1500);
  if (!v.safe && v.moved) warn("Der Chat-Speicher antwortet nicht. Neuere Chats fehlen gerade, sie sind nicht gelöscht. Öffne Yún neu.");
});
/* Antworten, die beim Beenden der App noch liefen: Teilantwort behalten, sonst die Frage zurück ins Eingabefeld */
function fixPending() {
  const hit = [];
  for (const c of S.chats) {
    let any = false;
    for (const m of c.messages.filter((x) => x.pending && !(x.job && workerOn()))) {   /* Hintergrund-Aufträge holt resumeJobs ab */
      any = true;
      if (m.content?.trim()) { delete m.pending; m.meta = "unterbrochen, als die App im Hintergrund war · schreib „weiter“"; }
      else { const i = c.messages.indexOf(m), q = c.messages[i - 1]?.content; c.messages.splice(Math.max(0, i - 1), 2); if (q) S.texts[c.messages.length ? c.id : "new"] ||= q; }
    }
    if (any) { c.unread = true; hit.push(c); }
  }
  const empty = hit.filter((c) => !c.messages.length), keep = hit.filter((c) => c.messages.length);
  if (empty.length) { S.chats = S.chats.filter((c) => !empty.includes(c)); for (const c of empty) S.vault.remove(c.id, S.chats).catch(() => {}); }
  if (keep.length) S.vault.save(keep, S.chats).catch(() => {});
  if (hit.length) { keepTexts(); loadText(); }
}
const SAVE_FAILED = "Speichern fehlgeschlagen. Sichere in den Einstellungen ein Backup.";
export function warn(text) { add("error", esc(text)); toBottom(true); }
/* Inkognito-Chats (temp) werden nie gespeichert */
export const persist = (...list) => { list = list.filter((c) => c && !c.temp); return list.length ? ready.then(() => S.vault.save(list, S.chats)).catch(() => warn(SAVE_FAILED)) : Promise.resolve(); };
export const isTemp = () => (S.cur ? !!S.cur.temp : S.temp);
/* Begrüßung im leeren Chat, nach Tageszeit */
function greet() {
  const h = new Date().getHours(), t = h < 5 ? "Noch wach" : h < 11 ? "Guten Morgen" : h < 17 ? "Hallo" : h < 22 ? "Guten Abend" : "Gute Nacht";
  const el = $("hello"); if (el) el.textContent = `${t}, Ehsan`;
}
export function markTemp() {
  const on = isTemp(), pill = $("incog");
  document.body.classList.toggle("temp", on); document.documentElement.classList.toggle("temp", on);
  if (S.cur) delete pill.dataset.x; else pill.dataset.x = "1";   /* nach der ersten Nachricht ist der Zustand fest: nur vor der ersten kann ein Tipp ihn beenden */
  pill.setAttribute("aria-label", S.cur ? "Inkognito-Chat" : "Inkognito beenden");
  document.querySelector('meta[name="theme-color"]').content = "#191919";   /* Inkognito hat denselben Hintergrund wie sonst, so bleibt auch die Statusleiste passend */
  $("newBtn").hidden = !S.cur;
  $("moreBtn").hidden = !S.cur;               /* das Menü wirkt nur auf einen bestehenden Chat */
  $("ghostBtn").hidden = !!S.cur;             /* der Geist gehört zum leeren Chat */
  $("ghostBtn").setAttribute("aria-label", on ? "Inkognito beenden" : "Inkognito-Chat starten");
  if (!S.cur) setMenu(false);
  markThink(); greet();
}
/* Wer einen Inkognito-Chat verlässt, nimmt seine Dateien mit: sie bleiben nur liegen, wenn sie sonst noch gebraucht werden */
function leave(prev) {
  if (!prev?.temp) return;
  const j = jobs.get(prev); if (j) { j.dead = true; j.abort.abort(); }   /* ein Inkognito-Chat kostet nichts mehr, sobald du ihn verlässt */
  dropUnused(prev.files || []);
}
/* Geist-Knopf: der Geist fliegt vom Knopf in die Mitte (und zurück); der Rest blendet über */
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Flug des Geists: Bild für Bild aus Claudes Bildschirmaufnahme vermessen (60 Bilder pro Sekunde).
   Zeilen: [Bild, x, y, a, b, c, d (2x2-Matrix aus der Anpassung an die Aufnahme: Geist ist gestaucht und geschert, Anteil der Endgröße), Umriss-Deckkraft, Füllungs-Deckkraft];
   x und y sind Pixel der Aufnahme (Knopf 1091/254, Mitte 602/610) und werden als Anteil der Strecke auf die echte Strecke umgerechnet. */
const GH_FWD = [[26,1091,254,0.561,0,0,0.561,1,0],[27,1084,257,0.597,-0.062,-0.028,0.536,1,0],[28,1056,269,0.648,-0.197,-0.024,0.54,1,0],[29,1005,294,0.683,-0.28,-0.02,0.561,1,0],[30,944,325,0.703,-0.314,0.003,0.59,1,0],[31,884,356,0.739,-0.379,0.017,0.647,1,0.45],[32,825,391,0.767,-0.409,0.021,0.695,1,0.55],[33,770,426,0.787,-0.42,0.007,0.751,0,1],[34,719,464,0.813,-0.428,0.011,0.818,0,1],[35,685,492,0.832,-0.395,0.012,0.872,0,1],[36,656,520,0.841,-0.353,0.033,0.923,0,1],[37,634,545,0.856,-0.298,0.046,0.969,0,1],[38,619,567,0.877,-0.247,0.061,1.0,0,1],[39,610,585,0.904,-0.193,0.085,1.031,0,1],[40,602,601,0.95,-0.118,0.037,1.052,0,1],[41,602,611,0.945,-0.086,0.083,1.048,0,1],[42,602,618,0.997,-0.065,0.065,1.001,0,1],[43,602,622,1.032,-0.048,0.042,0.964,0,1],[44,602,624,1.058,-0.03,0.026,0.942,0,1],[45,602,625,1.076,-0.017,0.015,0.929,0,1],[46,602,625,1.083,-0.005,0.007,0.922,0,1],[48,602,625,1.074,-0.025,0.015,0.929,0,1],[50,602,623,1.06,-0.018,0.018,0.944,0,1],[52,602,621,1.048,-0.025,0.026,0.952,0,1],[56,602,616,1.019,-0.012,0.011,0.981,0,1],[62,602,612,1.0,0.0,-0.031,0.998,0,1],[70,602,610,1.0,0.0,0.0,1.0,0,1]];
const GH_REV = [[100,602,610,1,0,0,1,0,1],[101,602,618,0.95,0,0,1.28,0,1],[102,609,584,0.824,-0.335,0.138,1.084,0,1],[103,631,549,0.799,-0.459,0.073,1.027,0,1],[104,667,509,0.807,-0.485,0.037,0.919,0,1],[105,714,467,0.804,-0.457,0.016,0.828,0,1],[106,766,429,0.792,-0.435,0.016,0.753,0,1],[107,820,394,0.783,-0.388,-0.0,0.702,0,1],[108,870,364,0.765,-0.339,-0.017,0.663,1,0.6],[109,915,341,0.723,-0.271,-0.0,0.624,1,0.5],[110,955,320,0.697,-0.205,-0.011,0.583,1,0],[111,990,302,0.669,-0.151,-0.025,0.568,1,0],[112,1016,289,0.645,-0.128,-0.022,0.569,1,0],[113,1037,279,0.62,-0.104,-0.014,0.562,1,0],[114,1053,271,0.604,-0.064,-0.015,0.563,1,0],[116,1075,261,0.581,-0.033,-0.017,0.562,1,0],[118,1086,256,0.569,-0.018,-0.017,0.562,1,0],[120,1091,254,0.561,0,0,0.561,1,0]];
/* Kreuz: Plus dreht in 5 Bildern auf 45 Grad und blendet nach der Aufnahme ein */
const GH_X_ROT = [[26,0],[30,0],[31,10],[32,22],[33,34],[34,43],[35,45],[70,45]];
const GH_X_OP = [[26,0],[28,0],[29,.12],[30,.2],[31,.31],[32,.42],[33,.56],[34,.7],[35,.74],[36,.78],[37,.81],[38,.84],[39,.86],[40,.88],[41,.9],[42,.92],[43,.93],[44,.95],[45,.97],[46,.98],[47,1],[70,1]];
/* Der Nachschwung nach der Landung (Bild 46 bis 70) war in der Aufnahme sehr lang und wirkte wie Hängen: auf ein Drittel gestaucht */
const sq = f => f > 46 ? 46 + (f - 46) * .33 : f, FWD_END = sq(70);
let flight = null;   /* der gerade laufende Flug; ein neuer Tipp bricht ihn ab und fliegt von der aktuellen Stelle weiter */
function endFlight(f) { f.dead = true; f.anims.forEach(a => a.cancel()); f.kx.forEach(a => a.cancel()); f.fly.remove(); if (flight === f) flight = null; }
function flyGhost(on) {
  const from = $("ghostBtn").querySelector(".g")?.getBoundingClientRect(), to = emptyEl.querySelector(".tghost")?.getBoundingClientRect();
  const prev = flight, at = prev ? prev.fly.getBoundingClientRect() : null;
  if (prev) endFlight(prev);
  if (calmMotion() || !from?.width || !to?.width) { document.body.classList.remove("flying"); return; }
  const fly = document.createElement("div");
  fly.className = "flyg";
  fly.innerHTML = '<svg class="ol" viewBox="0 0 96.62 96.75" aria-hidden="true"><use href="#sf-ghost"/></svg><svg class="fl" viewBox="0 0 96.62 96.75" aria-hidden="true"><use href="#sf-ghostf"/></svg>';
  document.body.appendChild(fly);
  document.body.classList.add("flying");
  const me = { fly, anims: [], kx: [], dead: false };
  flight = me;
  const x = $("ghostBtn").querySelector(".x");
  if (at?.width) {
    /* Zwischen den Zuständen hin und her getippt: weich von der aktuellen Stelle zum Ziel */
    const goal = on ? to : from, ctr = r => [r.left + r.width / 2, r.top + r.height / 2];
    const [ax, ay] = ctr(at), [bx, by] = ctr(goal), sc = goal.width / at.width;
    Object.assign(fly.style, { left: at.left + "px", top: at.top + "px", width: at.width + "px", height: at.height + "px" });
    const opt = { duration: 260, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "forwards" };
    me.anims = [
      fly.animate([{ transform: "none" }, { transform: `translate(${bx - ax}px,${by - ay}px) scale(${sc})` }], opt),
      fly.querySelector(".ol").animate([{ opacity: on ? 1 : 0 }, { opacity: on ? 0 : 1 }], opt),
      fly.querySelector(".fl").animate([{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], opt)
    ];
    if (x && on) me.kx.push(x.animate([{ opacity: 0, transform: "rotate(45deg)" }, { opacity: 1, transform: "rotate(45deg)" }], opt));
  } else {
    const rows = on ? GH_FWD : GH_REV, f0 = rows[0][0], f1 = rows[rows.length - 1][0], dur = (f1 - f0) / 60 * 1000;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const off = f => (f - f0) / (f1 - f0);
    Object.assign(fly.style, { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" });
    const opt = { duration: dur, easing: "linear", fill: "forwards" };
    me.anims = [
      fly.animate(rows.map(r => ({ offset: off(r[0]), transform: `translate(${(r[1] - 602) / 489 * dx}px,${(r[2] - 610) / -356 * dy}px) matrix(${r[3]},${r[5]},${r[4]},${r[6]},0,0)` })), opt),
      fly.querySelector(".ol").animate(rows.map(r => ({ offset: off(r[0]), opacity: r[7] })), opt),
      fly.querySelector(".fl").animate(rows.map(r => ({ offset: off(r[0]), opacity: r[8] })), opt)
    ];
    if (on && x) {
      const xo = { duration: (FWD_END - 26) / 60 * 1000, easing: "linear", fill: "forwards" }, k = v => (v[0] - 26) / (FWD_END - 26);
      me.kx.push(x.animate(GH_X_OP.map(v => ({ offset: k(v), opacity: v[1] })), xo), x.animate(GH_X_ROT.map(v => ({ offset: k(v), transform: `rotate(${v[1]}deg)` })), xo));
    }
  }
  const done = () => { if (me.dead) return; document.body.classList.remove("flying"); endFlight(me); };
  Promise.all(me.anims.map(a => a.finished)).then(done, done);
}

/* Blase nur vor angepinnten Chats */
const PIN_IC = `<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M10.6 1.2a8.4 8.4 0 1 1-4.3 15.6c-1.4.9-3 1.5-5 1.6 1.100-1.2 1.700-2.500 1.800-4A8.4 8.4 0 0 1 10.6 1.2Z"/></svg>`;

/* esc kommt aus markdown.js */
export function renderList() {
  const q = $("dQuery").value.trim().toLowerCase(), list = $("dList");
  const rows = S.chats.filter((c) => !c.archived && (c.messages.length || (S.cur && S.cur.id === c.id))).filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)));
  list.innerHTML = rows.length ? "" : `<p class="d-none">${q ? "Nichts gefunden" : "Noch keine Chats"}</p>`;
  /* Angepinnte stehen oben, unter eigener Überschrift */
  const pinned = rows.filter((c) => c.pinned), others = rows.filter((c) => !c.pinned);
  const label = $("dLabel"), open = store.get("aql.pins") !== "0" || !!q;
  label.classList.toggle("fold", !!pinned.length);
  if (pinned.length) { label.innerHTML = 'Angepinnt<svg class="ic" aria-hidden="true"><use href="#sf-chevron-right"/></svg>'; label.setAttribute("role", "button"); label.tabIndex = 0; label.setAttribute("aria-expanded", String(open)); }
  else { label.textContent = "Zuletzt verwendet"; for (const a of ["role", "tabindex", "aria-expanded"]) label.removeAttribute(a); }
  let fold = null;
  if (pinned.length) {
    fold = document.createElement("div"); fold.className = "d-fold"; fold.dataset.open = String(open);
    fold.appendChild(document.createElement("div")).inert = !open;
    list.appendChild(fold);
  }
  for (const c of [...pinned, ...others]) {
    if (pinned.length && c === others[0]) list.insertAdjacentHTML("beforeend", '<p class="d-label">Zuletzt verwendet</p>');
    const b = document.createElement("button");
    b.className = "d-row"; b.dataset.id = c.id;
    if (S.cur && S.cur.id === c.id) b.setAttribute("aria-current", "true");
    b.innerHTML = `${c.pinned ? PIN_IC : ""}<span>${esc(c.title)}</span>${c.unread ? '<i class="d-dot" role="img" aria-label="Ungelesen"></i>' : ""}`;
    b.addEventListener("click", () => openChat(c.id));
    (c.pinned ? fold.firstChild : list).appendChild(b);
  }
}
/* Angepinnt: Tipp auf die Überschrift klappt die Liste ein und aus, der Zustand bleibt */
function togglePins() {
  const fold = $("dList").querySelector(".d-fold");
  if (!fold || $("dQuery").value.trim()) return;
  const open = fold.dataset.open !== "true";
  fold.dataset.open = String(open); fold.firstChild.inert = !open;
  $("dLabel").setAttribute("aria-expanded", String(open)); store.set("aql.pins", open ? "1" : "0");
}
/* Modellwechsel: leise Zeile vor der ersten Frage an das neue Modell ("Kimi statt DeepSeek") */
export function modelOf(m) {
  if (m.model) return m.model;
  return Object.keys(MODELS).find((k) => m.meta?.startsWith(MODELS[k].name)) || "";
}
/* Hinweiszeilen im Chat wie in Claude: "Chat komprimiert" zwischen zwei feinen Linien, Modellwechsel als leiser, mittiger Text */
function noteLine(cls, html) {
  const n = document.createElement("div");
  n.className = `swl ${cls}`; n.setAttribute("role", "note");
  n.innerHTML = cls === "sq" ? `<i></i><span>${html}</span><i></i>` : `<span>${html}</span>`;
  return n;
}
const label = (k) => { const m = MODELS[k]; return m ? `${m.short}${m.ver ? " " + m.ver : ""}` : k; };
export const switchLine = (now) => noteLine("wechsel", `Zu ${esc(label(now))} gewechselt`);
export const squeezeLine = () => noteLine("sq", "Chat komprimiert");
export function openChat(id) {
  const c = S.chats.find((x) => x.id === id); if (!c) return;
  saveText();
  const prev = S.cur;
  S.cur = c;
  if (c.unread) { delete c.unread; persist(c); }
  stopSpeaking();
  S.tabs?.show("chat");
  S.draft = { files: [] };
  chat.innerHTML = "";
  let lastModel = "", lastUser = null;
  for (const m of c.messages) {
    if (m.role === "assistant" && !m.pending) {
      const k = modelOf(m);
      if (k && lastModel && k !== lastModel && lastUser) lastUser.before(switchLine(k, lastModel));
        if (m.squeezed && lastUser) lastUser.before(squeezeLine());
      if (k) lastModel = k;
    }
    if (m.role === "user") lastUser = add("user", esc(m.content));
    else if (m.pending && jobs.get(c)?.bot) chat.appendChild(jobs.get(c).bot);   /* läuft noch: live weiter zeigen */
    else decorate(add("bot", botHtml(m)), m, c);
  }
  if (c.error) { add("error", esc(c.error)); delete c.error; }
  setDrawer(false); renderList(); renderFiles();
  leave(prev); markTemp(); setBusy(); loadText();
  toBottom(true);
}
export function newChat() {
  saveText();
  const prev = S.cur;
  S.cur = null; S.draft = { files: [] }; S.temp = false;
  stopSpeaking();
  S.tabs?.show("chat");
  chat.innerHTML = ""; chat.appendChild(emptyEl);
  setDrawer(false); renderList(); renderFiles();
  leave(prev); markTemp(); setBusy(); loadText();
}
/* Archiv: raus aus der Liste, nicht gelöscht. Weiterschreiben oder "Zurückholen" holt den Chat wieder. */
export function archiveChat(c, on) {
  if (on && jobs.has(c)) return;
  if (on) { c.archived = true; c.archivedAt = Date.now(); delete c.pinned; delete c.unread; } else { delete c.archived; delete c.archivedAt; }
  persist(c);
  if (on && c === S.cur) newChat(); else renderList();
  S.tabs?.refresh();
}
const ARCHIVE_DAYS = [0, 30, 90, 180];
const archiveDays = () => { const n = +store.get("aql.archiveDays", 0); return ARCHIVE_DAYS.includes(n) ? n : 0; };
/* Löschregel: nur Archiviertes, nur nach der gewählten Zeit. Alles andere bleibt. */
function purgeArchive() {
  const days = archiveDays(); if (!days || !S.vault) return;
  const old = S.chats.filter((c) => c.archived && !c.temp && !jobs.has(c) && c !== S.cur && Date.now() - (c.archivedAt || c.ts || Date.now()) > days * 864e5);
  if (!old.length) return;
  S.chats = S.chats.filter((c) => !old.includes(c));
  for (const c of old) { delete S.texts[c.id]; S.vault.remove(c.id, S.chats).catch(() => {}); dropUnused(c.files || []); }
  keepTexts(); renderList(); S.tabs?.refresh();
}
export function archivePage() {
  const list = S.chats.filter((c) => c.archived).sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
  const day = (c) => new Date(c.archivedAt || c.ts).toLocaleDateString("de-DE");
  const days = archiveDays();
  const rule = (n) => row({ title: n ? `Nach ${n} Tagen` : "Nie", sub: n ? undefined : "Archivierte Chats bleiben, bis du sie löschst", pressed: days === n, check: true, onClick: (e) => {
    store.set("aql.archiveDays", String(n));
    for (const b of e.currentTarget.parentElement.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    purgeArchive();
  } });
  openPage("Archivierte Chats", [
    list.length ? group(...list.map((c) => row({ lead: "message", title: c.title, sub: `Archiviert am ${day(c)}`, chevron: true, onClick: () => archived(c) }))) : foot("Nichts archiviert. Halte einen Chat in der Seitenleiste gedrückt und wähle „Archivieren“."),
    heading("Archivierte Chats löschen"),
    group(...ARCHIVE_DAYS.map(rule)),
    foot("Die Regel gilt nur fürs Archiv. Nicht archivierte Chats werden nie automatisch gelöscht."),
  ], { back: toSettings });
  function archived(c) {
    openPage(c.title, [
      group(
        row({ lead: "eye", title: "Chat öffnen", chevron: true, onClick: () => { closePage(); openChat(c.id); } }),
        row({ lead: "arrow-down-right-and-arrow-up-left", title: "Zurückholen", cls: "act", onClick: () => { archiveChat(c, false); archivePage(); } }),
      ),
      group(confirmRow({ title: "Chat löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => { closePage(); removeChat(c); archivePage(); } })),
    ], { back: archivePage });
  }
}
export function removeChat(c) {
  if (jobs.has(c)) return;
  if (c.temp) { if (c === S.cur) newChat(); return; }
  delete S.texts[c.id]; keepTexts();
  const gone = c.files || [], open = c === S.cur;
  S.chats = S.chats.filter((x) => x !== c); S.vault.remove(c.id, S.chats).catch(() => warn(SAVE_FAILED));
  if (open) newChat(); else renderList();
  dropUnused(gone); S.tabs.refresh();
}
/* Eine Datei verschwindet erst, wenn kein Chat, kein Projekt und kein Entwurf sie mehr nutzt.
   Ist unklar, was gespeichert ist, bleibt sie liegen. */
export async function dropUnused(ids) {
  await Promise.all([ready, projects.ready]);
  if (!S.vault?.safe || !projects.loaded()) return;
  const used = new Set([...S.chats.flatMap((c) => c.files || []), ...projects.usedFiles(), ...S.draft.files, ...reading.flatMap((j) => j.files)]);
  for (const id of ids) if (!used.has(id)) { ocr.get(id)?.ctrl.abort(); recs.delete(id); delFile(id).catch(() => {}); }
}

/* Seitenleiste */
export const isDrawer = () => document.body.classList.contains("drawer-open");
export function setDrawer(on) { document.body.classList.toggle("drawer-open", on); if (on) renderList(); }
let md = null;
const endMd = () => {
  if (!md) return;
  const v = -md.dx / Math.max(1, performance.now() - md.t), tap = Math.abs(md.dx) < 6;
  main.style.transition = ""; main.style.transform = ""; const close = tap || -md.dx > 60 || v > 0.11; md = null;
  if (close) setDrawer(false);
};
/* Startcode dieses Moduls; app.js ruft ihn auf, wenn alle Module geladen sind (sonst stünden Abhängigkeiten noch nicht bereit) */
export function startSeitenleiste() {
  greet();
  $("incog").addEventListener("click", () => { if (S.cur || !S.temp) return; S.temp = false; markTemp(); });
  GH_FWD.forEach(r => { r[0] = sq(r[0]); });
  GH_X_ROT.forEach(v => { v[0] = sq(v[0]); }); GH_X_OP.forEach(v => { v[0] = sq(v[0]); });
  $("ghostBtn").addEventListener("click", () => { if (S.cur) return; S.temp = !S.temp; markTemp(); flyGhost(S.temp); });
  $("dLabel").addEventListener("click", togglePins);
  $("dLabel").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePins(); } });
  $("dNew").addEventListener("click", newChat);
  $("newBtn").addEventListener("click", newChat);
  $("delChat").addEventListener("click", () => {
    if (!S.cur || S.busy) return;
    setMenu(false); removeChat(S.cur);
  });
  $("menuBtn").addEventListener("click", () => setDrawer(!isDrawer()));
  $("dQuery").addEventListener("input", renderList);
  main.addEventListener("pointerdown", (e) => { if (!isDrawer()) return; md = { x: e.clientX, t: performance.now(), dx: 0 }; main.setPointerCapture(e.pointerId); main.style.transition = "none"; });
  main.addEventListener("pointermove", (e) => { if (!md) return; md.dx = Math.min(0, e.clientX - md.x); main.style.transform = `translateX(calc(var(--dw) + ${md.dx}px))`; });
  main.addEventListener("pointerup", endMd); main.addEventListener("pointercancel", endMd);
  main.addEventListener("click", (e) => { if (isDrawer()) { e.preventDefault(); e.stopPropagation(); } }, true);

  /* Wischen vom linken Rand wie in iOS: im Chat öffnet es die Seitenleiste, in Projekten, Skills
     und Artefakten geht es zurück zum Chat, auf einer Unterseite eine Ebene zurück.
     Ein schmaler Streifen fängt nur den Rand ab; ein Tipp darauf geht an das, was darunter liegt. */
  {
    const edge = $("edge"), body = document.body, EASE = "cubic-bezier(0.23,1,0.32,1)";
    let g = null;
    const blocked = () => ["sheet-open", "fsheet-open", "drawer-open"].some((c) => body.classList.contains(c))
      || document.querySelector(".qm, .pv.on");
    const modeNow = () => {
      if (pageOpen()) return hasBack() ? "page" : null;
      if (blocked()) return null;
      return "drawer";
    };
    const target = (m) => (m === "page" ? $("pBody") : m === "view" ? $("view") : main);
    edge.addEventListener("pointerdown", (e) => {
      if (g) return;                                  /* weitere Finger ignorieren */
      g = { mode: modeNow(), x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, live: false, id: e.pointerId };
      edge.setPointerCapture(e.pointerId);
    });
    edge.addEventListener("pointermove", (e) => {
      if (!g || e.pointerId !== g.id || !g.mode) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.live) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (dx <= Math.abs(dy)) { g.mode = null; return; }   /* senkrecht: kein Wischen */
        g.live = true;
        const t = target(g.mode);
        t.getAnimations().forEach((x) => x.cancel());
        t.style.transition = "none";
        if (g.mode === "view") body.classList.add("pushing");
      }
      const w = g.w = g.mode === "drawer" ? Math.min(innerWidth * 0.886, 22.25 * parseFloat(getComputedStyle(document.documentElement).fontSize)) : innerWidth;
      g.dx = Math.max(0, Math.min(dx, w)) + (dx > w ? (dx - w) * 0.35 : 0);
      target(g.mode).style.transform = `translateX(${g.dx}px)`;
    });
    const end = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const s = g; g = null;
      if (!s.live) {                                  /* Tipp: an das Element darunter weitergeben */
        if (e.type !== "pointerup") return;
        edge.style.pointerEvents = "none";
        const under = document.elementFromPoint(e.clientX, e.clientY);
        edge.style.pointerEvents = "";
        under?.closest("button, a, [role=button], input, textarea, label")?.click?.();
        return;
      }
      const t = target(s.mode), v = s.dx / Math.max(1, performance.now() - s.t);
      const go = s.dx > s.w * 0.35 || (v > 0.11 && s.dx > 24);
      if (s.mode === "drawer") {
        main.style.transition = ""; main.style.transform = "";
        if (go) setDrawer(true);
        return;
      }
      t.style.transition = ""; t.style.transform = "";
      if (s.mode === "view") {
        if (go) S.tabs.show("chat", { from: s.dx });
        else t.animate([{ transform: `translateX(${s.dx}px)` }, { transform: "none" }], { duration: 250, easing: EASE }).finished.then(() => body.classList.remove("pushing"), () => body.classList.remove("pushing"));
        return;
      }
      if (!go) { t.animate([{ transform: `translateX(${s.dx}px)` }, { transform: "none" }], { duration: 250, easing: EASE }); return; }
      t.animate([{ transform: `translateX(${s.dx}px)` }, { transform: "translateX(100%)" }], { duration: 200, easing: EASE, fill: "forwards" })
        .finished.then(() => backPage(true), () => {});
    };
    edge.addEventListener("pointerup", end); edge.addEventListener("pointercancel", end);
  }
}
