/* Yún: Seitenleiste und Chat-Verlauf (Liste, Öffnen, Neu, Archiv, Löschen, Wischgesten, Inkognito) */
import { swipeRows } from "./wischen.js";
import { delFile } from "./files.js";
import { MODELS } from "./models.js";
import { openPage, closePage, backPage, pageOpen, hasBack, row, group, heading, foot, confirmRow, toast } from "./ui.js";
import { openChats } from "./db.js";
import { workerOn } from "./worker.js";
import { esc } from "./markdown.js";
import { stopSpeaking } from "./voice.js";
import { $, chat, main, store, emptyEl, toBottom, S } from "./state.js";
import { setMenu, toSettings, markThink } from "./einstellungen.js";
import { botHtml, decorate, add, jobs, setBusy } from "./stream.js";
import { keepTexts, saveText, loadText } from "./eingabe.js";
import { recs, reading, ocr, renderFiles, adoptFiles, showSent } from "./anhaenge.js";
import { projects } from "./dienste.js";
import { isWide, openSide } from "./breit.js";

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
export function markTemp() {
  const on = isTemp();
  document.body.classList.toggle("temp", on); document.documentElement.classList.toggle("temp", on);
  document.querySelector('meta[name="theme-color"]').content = "#191919";   /* Inkognito hat denselben Hintergrund wie sonst, so bleibt auch die Statusleiste passend */
  $("newBtn").hidden = !S.cur;
  $("newBtn").parentElement.classList.toggle("two", !!S.cur);   /* Klasse statt :has, das bremste jeden Tastendruck */
  $("moreBtn").hidden = !S.cur;               /* das Menü wirkt nur auf einen bestehenden Chat */
  $("ghostBtn").hidden = !!S.cur;             /* der Geist gehört zum leeren Chat */
  $("ghostBtn").setAttribute("aria-label", on ? "Inkognito beenden" : "Inkognito-Chat starten");
  if (!S.cur) setMenu(false);
  markThink();
}
/* Wer einen Inkognito-Chat verlässt, nimmt seine Dateien mit: sie bleiben nur liegen, wenn sie sonst noch gebraucht werden */
function leave(prev) {
  if (!prev?.temp) return;
  const j = jobs.get(prev); if (j) { j.dead = true; j.abort.abort(); }   /* ein Inkognito-Chat kostet nichts mehr, sobald du ihn verlässt */
  dropUnused(prev.files || []);
}
/* Geist-Knopf: der Geist fliegt vom Knopf in die Kante der Eingabezeile (und zurück) */
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Kreuz: Plus dreht in 5 Bildern auf 45 Grad und blendet nach der Aufnahme ein */
const GH_X_ROT = [[26,0],[30,0],[31,10],[32,22],[33,34],[34,43],[35,45],[70,45]];
const GH_X_OP = [[26,0],[28,0],[29,.12],[30,.2],[31,.31],[32,.42],[33,.56],[34,.7],[35,.74],[36,.78],[37,.81],[38,.84],[39,.86],[40,.88],[41,.9],[42,.92],[43,.93],[44,.95],[45,.97],[46,.98],[47,1],[70,1]];
/* Zeitachse des Kreuzes aus Claudes Aufnahme (60 Bilder pro Sekunde), Nachschwung ab Bild 46 auf ein Drittel gestaucht */
const sq = f => f > 46 ? 46 + (f - 46) * .33 : f, FWD_END = sq(70);
let flight = null;   /* der gerade laufende Flug; ein neuer Tipp bricht ihn ab und fliegt von der aktuellen Stelle weiter */
function endFlight(f) { f.dead = true; f.anims.forEach(a => a.cancel()); f.kx.forEach(a => a.cancel()); f.fly.remove(); if (flight === f) flight = null; }
function flyGhost(on) {
  const from = $("ghostBtn").querySelector(".g")?.getBoundingClientRect(), to = document.querySelector("#form .eghost")?.getBoundingClientRect();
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
    /* Flug vom Knopf oben rechts in die Kante der Eingabezeile: leichter Bogen, 420 ms, ohne Überschwingen; zurück auf demselben Weg */
    const c = r => [r.left + r.width / 2, r.top + r.height / 2], [sx, sy] = c(from), [ex, ey] = c(to), kx = ex - 60, ky = sy + 120, s0 = from.width / to.width;
    const ease = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2, N = 16;
    const frames = Array.from({ length: N + 1 }, (_, i) => {
      const p = i / N, q = ease(on ? p : 1 - p), x = (1 - q) ** 2 * sx + 2 * (1 - q) * q * kx + q * q * ex, y = (1 - q) ** 2 * sy + 2 * (1 - q) * q * ky + q * q * ey;
      return { offset: p, transform: `translate(${x - ex}px,${y - ey}px) scale(${s0 + (1 - s0) * q})`, q };
    });
    Object.assign(fly.style, { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" });
    const opt = { duration: 420, easing: "linear", fill: "forwards" };
    me.anims = [
      fly.animate(frames.map(({ offset, transform }) => ({ offset, transform })), opt),
      fly.querySelector(".ol").animate(frames.map(({ offset, q }) => ({ offset, opacity: Math.max(0, 1 - q / .4) })), opt),
      fly.querySelector(".fl").animate(frames.map(({ offset, q }) => ({ offset, opacity: Math.min(1, q / .4) })), opt)
    ];
    if (on && x) {
      const xo = { duration: (FWD_END - 26) / 60 * 1000, easing: "linear", fill: "forwards" }, k = v => (v[0] - 26) / (FWD_END - 26);
      me.kx.push(x.animate(GH_X_OP.map(v => ({ offset: k(v), opacity: v[1] })), xo), x.animate(GH_X_ROT.map(v => ({ offset: k(v), transform: `rotate(${v[1]}deg)` })), xo));
    }
  }
  const done = () => { if (me.dead) return; document.body.classList.remove("flying"); endFlight(me); };
  Promise.all(me.anims.map(a => a.finished)).then(done, done);
}

/* esc kommt aus markdown.js */
/* Liegt der Chat gerade sichtbar vorn (nicht hinter Projekte, Tag oder Artefakte)? */
export const chatShown = () => $("chat").getClientRects().length > 0;
/* Wer den Chat-Bereich oder die Seitenleiste öffnet, hat den Hinweis am Tab gesehen: dort geht der Punkt weg.
   In der Liste bleibt er ("seen"), bis der Chat selbst geöffnet ist. Eine neue Antwort setzt unread wieder auf true. */
export function markSeen() {
  const fresh = S.chats.filter((c) => c.unread === true);
  if (!fresh.length) return;
  for (const c of fresh) c.unread = "seen";
  persist(...fresh); renderList();
}
/* Neu gebaut wird die Liste nur, wenn sich an ihr etwas geändert hat. Beim Öffnen der Leiste (auch per Wischen) entstanden sonst
   jedes Mal alle Zeilen neu, genau in dem Moment, in dem die Bewegung losgeht. */
let listSig = "";
export function renderList() {
  $("tabs").querySelector('[data-tab="chat"]').classList.toggle("unread", S.chats.some((c) => c.unread === true && !c.archived && !c.temp));
  const q = $("dQuery").value.trim().toLowerCase(), list = $("dList");
  const rows = S.chats.filter((c) => !c.archived && (c.messages.length || (S.cur && S.cur.id === c.id))).filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)));
  const homeName = (c) => (c.project && projects?.get(c.project)?.name) || "";
  const sig = JSON.stringify([q, S.cur?.id, store.get("aql.pins"), rows.map((c) => [c.id, c.title, !!c.pinned, !!c.unread, homeName(c)])]);
  if (sig === listSig && !list.querySelector(".swa,.swr")) return;
  listSig = sig;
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
  const rest = document.createDocumentFragment();
  for (const c of [...pinned, ...others]) {
    if (pinned.length && c === others[0]) rest.append(Object.assign(document.createElement("p"), { className: "d-label", textContent: "Zuletzt verwendet" }));
    const b = document.createElement("button");
    b.className = "d-row"; b.dataset.id = c.id;
    if (S.cur && S.cur.id === c.id) b.setAttribute("aria-current", "true");
    const home = homeName(c);
    b.innerHTML = `<span>${esc(c.title)}</span>${home ? `<svg class="ic d-proj" role="img" aria-label="${esc(`Projekt ${home}`)}"><use href="#sf-square-stack"/></svg>` : ""}${c.unread ? '<i class="d-dot" role="img" aria-label="Ungelesen"></i>' : ""}`;
    (c.pinned ? fold.firstChild : rest).appendChild(b);
  }
  list.append(rest);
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
const FIRST = 12;
let flushOlder = null;
/* Für alles, was den ganzen Chat braucht (Suche): fehlende ältere Nachrichten sofort einsetzen */
export const wholeChat = () => flushOlder?.();
/* Nachrichten from bis to als Fragment; Modellwechsel richtet sich nach allem, was davor steht */
function drawMsgs(c, from, to) {
  const out = document.createDocumentFragment();
  let lastModel = "", lastUser = null;
  c.messages.forEach((m, i) => {
    if (i >= to) return;
    const bot = m.role === "assistant" && !m.pending, k = bot ? modelOf(m) : "", swap = k && lastModel && k !== lastModel;
    if (k) lastModel = k;
    if (i < from) return;
    if (bot && lastUser) {
      if (swap) lastUser.before(switchLine(k));
      if (m.squeezed) lastUser.before(squeezeLine());
    }
    const node = (cls, html) => { const n = document.createElement("div"); n.className = `msg ${cls}`; n.innerHTML = html; return n; };
    if (m.role === "user") { lastUser = node("user", esc(m.content)); showSent(lastUser, m); out.append(lastUser); }
    else if (m.pending && jobs.get(c)?.bot) out.append(jobs.get(c).bot);   /* läuft noch: live weiter zeigen */
    else out.append(decorate(node("bot", botHtml(m)), m, c));
  });
  return out;
}
export function openChat(id) {
  const c = S.chats.find((x) => x.id === id); if (!c) return;
  saveText();
  const prev = S.cur;
  S.cur = c;
  if (c.unread) { delete c.unread; persist(c); }
  stopSpeaking();
  S.tabs?.show("chat");
  S.draft = { files: [] };
  chat.classList.add("still");
  chat.innerHTML = "";
  adoptFiles(c);
  /* Erst der Schluss, den du siehst, dann im nächsten Atemzug der Rest darüber: lange Chats öffnen so schnell wie kurze */
  flushOlder = null;
  const start = (i) => { while (i > 0 && c.messages[i].role !== "user") i--; return i; };   /* Frage und Antwort bleiben zusammen */
  const cut = c.messages.length > FIRST + 6 ? start(c.messages.length - FIRST) : 0;
  chat.append(drawMsgs(c, cut, c.messages.length));
  if (cut) {
    let at = cut;
    const more = (all) => {
      if (S.cur !== c || !at) { flushOlder = null; return; }
      const from = all ? 0 : start(Math.max(0, at - 24)), part = drawMsgs(c, from, at), before = chat.scrollHeight, top = chat.scrollTop, stay = !S.stick;
      for (const n of part.children) n.style.transition = "none";
      chat.prepend(part); at = from;
      if (stay && chat.scrollTop === top) chat.scrollTop = top + chat.scrollHeight - before;   /* Browser ohne Scroll-Anker: selbst nachrücken */
      else if (!stay) toBottom(true);
      if (at) setTimeout(more, 0); else flushOlder = null;
    };
    flushOlder = () => more(true);
    requestAnimationFrame(() => setTimeout(more, 30));
  }
  if (c.error) { add("error", esc(c.error)); delete c.error; }
  if (isWide()) closePage();
  setDrawer(false); renderList(); renderFiles();
  leave(prev); markTemp(); setBusy(); loadText();
  toBottom(true);
  requestAnimationFrame(() => requestAnimationFrame(() => chat.classList.remove("still")));
}
export function newChat() {
  saveText();
  const prev = S.cur;
  S.cur = null; S.draft = { files: [] }; S.temp = false;
  stopSpeaking();
  S.tabs?.show("chat");
  chat.innerHTML = ""; chat.appendChild(emptyEl);
  if (isWide()) closePage();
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
export function setDrawer(on) {
  if (isWide()) { if (on) { openSide(); renderList(); } return; }   /* iPad: die Leiste steht fest */
  document.body.classList.toggle("drawer-open", on); if (on) { markSeen(); renderList(); }
}
/* Tempo beim Loslassen: gezählt werden die letzten 100 ms. Über die ganze Geste gemittelt ging ein langsamer Anfang mit
   schnellem Schluss nicht als Schnipsen durch. */
export function tempo() {
  const pts = [];
  return {
    add(v) { const t = performance.now(); pts.push([t, v]); while (pts.length > 2 && t - pts[0][0] > 100) pts.shift(); },
    get() { if (pts.length < 2) return 0; const a = pts[0], b = pts[pts.length - 1]; return performance.now() - b[0] > 100 ? 0 : (b[1] - a[1]) / Math.max(8, b[0] - a[0]); },
  };
}
let md = null;
const drawer = document.getElementById("drawer");
/* Die Seite folgt dem Finger, ihr Verblassen auch; ohne Wert gilt wieder die CSS-Regel. */
function ziehen(x, w) {
  const m = document.getElementById("main"), an = x !== undefined;
  m.classList.toggle("zieht", an);
  m.style.transition = an ? "none" : ""; m.style.transform = an ? `translateX(${x}px)` : "";
  const t = an ? Math.max(0, Math.min(1, x / w)) : 0;
  if (an) m.style.setProperty("--auf", t.toFixed(3));
  drawer.style.transition = an ? "none" : "";
  drawer.style.opacity = an ? t.toFixed(3) : "";
  drawer.style.transform = an ? `scale(${(.95 + .05 * t).toFixed(4)})` : "";
}
const endMd = () => {
  if (!md) return;
  const v = -md.v.get(), tap = Math.abs(md.dx) < 6;
  ziehen(); const close = tap || (-md.dx > 60 && v > -.1) || v > 0.3; md = null;
  if (close) setDrawer(false);
};
/* Startcode dieses Moduls; app.js ruft ihn auf, wenn alle Module geladen sind (sonst stünden Abhängigkeiten noch nicht bereit) */
export function startSeitenleiste() {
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
  $("dList").addEventListener("click", (e) => { const b = e.target.closest(".d-row"); if (b) openChat(b.dataset.id); });   /* ein Lauscher statt einem je Zeile */
  /* Die Suche geht durch alle Nachrichten: erst, wenn du kurz innehältst */
  let suche = 0;
  $("dQuery").addEventListener("input", () => { clearTimeout(suche); suche = setTimeout(renderList, S.chats.length > 60 ? 140 : 0); });
  /* Wischen an Chats in der Leiste: Archivieren und Anpinnen wie in der Claude-App */
  swipeRows($("dList"), { rowSel: ".d-row", actions: (r) => {
    const c = S.chats.find((x) => x.id === r.dataset.id);
    if (!c || c.temp) return null;
    return [
      { icon: "archivebox", title: "Archivieren", run: () => { archiveChat(c, true); toast("Chat archiviert", { action: "Rückgängig", onAction: () => archiveChat(c, false) }); } },
      { icon: c.pinned ? "pin-slash" : "pin", title: c.pinned ? "Nicht mehr anpinnen" : "Anpinnen", run: () => { if (c.pinned) delete c.pinned; else c.pinned = true; persist(c); renderList(); } },
    ];
  } });
  main.addEventListener("pointerdown", (e) => { if (!isDrawer()) return; md = { x: e.clientX, dx: 0, v: tempo(), w: drawer.offsetWidth }; main.setPointerCapture(e.pointerId); });
  main.addEventListener("pointermove", (e) => { if (!md) return; md.dx = Math.min(0, e.clientX - md.x); md.v.add(md.dx); ziehen(Math.max(0, md.w + md.dx), md.w); });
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
      if (blocked() || isWide()) return null;
      return "drawer";
    };
    const target = (m) => (m === "page" ? $("pBody") : main);
    edge.addEventListener("pointerdown", (e) => {
      if (g) return;                                  /* weitere Finger ignorieren */
      g = { mode: modeNow(), x: e.clientX, y: e.clientY, v: tempo(), dx: 0, live: false, id: e.pointerId };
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
        if (g.mode === "drawer") { renderList(); drawer.style.visibility = "visible"; }
      }
      g.v.add(dx);
      /* Die Seite gibt die Leiste frei: Weg = deren Breite */
      const w = g.w = g.mode === "drawer" ? drawer.offsetWidth : innerWidth;
      g.dx = Math.max(0, Math.min(dx, w)) + (dx > w ? (dx - w) * 0.35 : 0);
      if (g.mode === "drawer") ziehen(g.dx, w); else target(g.mode).style.transform = `translateX(${g.dx}px)`;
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
      const t = target(s.mode), v = s.v.get();
      const go = e.type === "pointerup" && ((s.dx > s.w * 0.35 && v > -.1) || (v > 0.3 && s.dx > 24));   /* zurückgeschnipst heißt: doch nicht */
      if (s.mode === "drawer") {
        if (go) setDrawer(true);
        ziehen(); drawer.style.visibility = "";
        return;
      }
      t.style.transition = ""; t.style.transform = "";
      if (!go) { t.animate([{ transform: `translateX(${s.dx}px)` }, { transform: "none" }], { duration: 250, easing: EASE }); return; }
      t.animate([{ transform: `translateX(${s.dx}px)` }, { transform: "translateX(100%)" }], { duration: 200, easing: EASE, fill: "forwards" })
        .finished.then(() => backPage(true), () => {});
    };
    edge.addEventListener("pointerup", end); edge.addEventListener("pointercancel", end);
  }
}
