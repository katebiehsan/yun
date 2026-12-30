/* Yún: Seitenleiste und Chat-Verlauf (Liste, Öffnen, Neu, Archiv, Löschen, Wischgesten, Inkognito) */
import { swipeRows } from "./wischen.js";
import { bindHold } from "./chatmenu.js";
import { delFile } from "./files.js";
import { weg as dateiWeg } from "./dateien.js";
import { wegwerfen, inhalt, chatDateien } from "./papierkorb.js";
import { MODELS, OLD } from "./models.js";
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
import { projects, cmenu } from "./dienste.js";
import { isWide, openSide } from "./breit.js";
import { logoLauf } from "./logo.js";
import { leiste, startAuswahl, startSelect, toggleSel, filterMenu, paintSel, resetLeiste, askDelete } from "./auswahl.js";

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
/* Geist-Knopf: der Wechsel (Knopf, Zeile, Geist hinter der Zeile) läuft ganz über body.temp in app.css */

/* esc kommt aus markdown.js */
/* Liegt der Chat gerade sichtbar vorn (nicht hinter Projekte, Tag oder Artefakte)? */
export const chatShown = () => $("chat").getClientRects().length > 0 && getComputedStyle($("chat")).visibility !== "hidden";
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
  const neu = S.chats.some((c) => c.unread === true && !c.archived && !c.temp);
  $("tabs").querySelector('[data-tab="chat"]').classList.toggle("unread", neu); $("menuBtn").classList.toggle("unread", neu);
  const q = $("dQuery").value.trim().toLowerCase(), list = $("dList"), view = leiste.view;
  const hit = (c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q));
  let rows = S.chats.filter((c) => !!c.archived === (view === "arch") && (c.messages.length || (S.cur && S.cur.id === c.id))).filter(hit);
  if (view === "pins") rows = rows.filter((c) => c.pinned);
  if (view === "arch") rows.sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
  const pinProj = view === "pins" && projects ? projects.recent(99).filter((p) => p.pinned && p.name.toLowerCase().includes(q)) : [];
  const homeName = (c) => (c.project && projects?.get(c.project)?.name) || "";
  const sig = JSON.stringify([view, q, S.cur?.id, store.get("aql.pins"), pinProj.map((p) => [p.id, p.name]), rows.map((c) => [c.id, c.title, !!c.pinned, !!c.unread, jobs.has(c), homeName(c)])]);
  if (sig === listSig && !list.querySelector(".swa,.swr")) return;
  listSig = sig;
  list.innerHTML = "";
  const rowOf = (c, lead) => {
    const b = document.createElement("button");
    b.className = "d-row"; b.dataset.id = c.id;
    if (S.cur && S.cur.id === c.id) b.setAttribute("aria-current", "true");
    const home = homeName(c);
    b.innerHTML = `${lead ? '<svg class="ic d-lead" aria-hidden="true"><use href="#sf-bubble"/></svg>' : ""}<span>${esc(c.title)}</span>${home ? `<svg class="ic d-proj" role="img" aria-label="${esc(`Projekt ${home}`)}"><use href="#sf-square-stack"/></svg>` : ""}${jobs.has(c) ? '<i class="d-run" role="img" aria-label="Antwortet gerade"></i>' : c.unread ? '<i class="d-dot" role="img" aria-label="Ungelesen"></i>' : ""}`;
    return b;
  };
  const none = (text) => Object.assign(document.createElement("p"), { className: "d-none", textContent: text });
  const label = $("dLabel");
  label.hidden = !!view;
  if (view) {
    for (const c of rows) list.append(rowOf(c, view === "pins"));
    for (const p of pinProj) {
      const b = document.createElement("button"); b.className = "d-row"; b.dataset.pid = p.id;
      b.innerHTML = `<svg class="ic d-lead" aria-hidden="true"><use href="#sf-square-stack"/></svg><span>${esc(p.name)}</span>`;
      list.append(b);
    }
    if (!list.children.length && q) list.append(none("Nichts gefunden"));
  } else {
    const pinned = rows.filter((c) => c.pinned), others = rows.filter((c) => !c.pinned), open = store.get("aql.pins") !== "0" || !!q;
    label.hidden = !pinned.length;
    label.classList.add("fold");
    label.innerHTML = 'Angepinnt<svg class="ic" aria-hidden="true"><use href="#sf-chevron-right"/></svg>';
    label.setAttribute("role", "button"); label.tabIndex = 0; label.setAttribute("aria-expanded", String(open));
    const fold = document.createElement("div"); fold.className = "d-fold"; fold.dataset.open = String(open);
    fold.appendChild(document.createElement("div")).inert = !open;
    for (const c of pinned) fold.firstChild.append(rowOf(c, true));
    const recent = document.createElement("div"); recent.className = pinned.length ? "d-label d-recent" : "d-label d-recent erst";
    recent.innerHTML = '<span>Zuletzt verwendet</span><button type="button" aria-label="Filter"><svg class="ic" aria-hidden="true"><use href="#sf-filter"/></svg></button>';
    list.append(fold, recent);
    for (const c of others) list.append(rowOf(c));
    if (!rows.length) list.append(none(q ? "Nichts gefunden" : "Noch keine Chats"));
  }
  paintSel();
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
  return Object.keys(MODELS).find((k) => m.meta?.startsWith(MODELS[k].name)) || Object.keys(OLD).find((k) => m.meta?.startsWith(OLD[k])) || "";
}
/* Hinweiszeilen im Chat wie in Claude: "Chat komprimiert" zwischen zwei feinen Linien, Modellwechsel als leiser, mittiger Text */
function noteLine(cls, html) {
  const n = document.createElement("div");
  n.className = `swl ${cls}`; n.setAttribute("role", "note");
  n.innerHTML = cls === "sq" ? `<i></i><span>${html}</span><i></i>` : `<span>${html}</span>`;
  return n;
}
const label = (k) => { const m = MODELS[k]; return m ? `${m.short}${m.ver ? " " + m.ver : ""}` : OLD[k] || k; };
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
  resetLeiste();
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
  resetLeiste();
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
  for (const c of old) delete S.texts[c.id];
  trashChats(old);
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
  S.chats = S.chats.filter((x) => x !== c); trashChats([c]);
  if (open) newChat(); else renderList();
  dropUnused(gone); S.tabs.refresh();
}
/* Erst in den Papierkorb, dann aus dem Speicher: klappt das Ablegen nicht, bleibt der Chat gespeichert */
function trashChats(list) {
  const keep = list.filter((c) => c.messages.length);
  wegwerfen("chat", ...keep.map((c) => [c])).then(
    () => { for (const c of list) S.vault.remove(c.id, S.chats).catch(() => warn(SAVE_FAILED)); },
    () => warn(SAVE_FAILED));
}
export async function restoreChats(items) {
  await ready;
  const back = items.filter((c) => !S.chats.some((x) => x.id === c.id));
  S.chats.push(...back); S.chats.sort((a, b) => (parseInt(b.id, 36) || b.ts || 0) - (parseInt(a.id, 36) || a.ts || 0));
  await S.vault.save(back, S.chats).catch(() => warn(SAVE_FAILED));
  renderList(); S.tabs?.refresh();
}
/* Eine Datei verschwindet erst, wenn kein Chat, kein Projekt und kein Entwurf sie mehr nutzt.
   Ist unklar, was gespeichert ist, bleibt sie liegen. */
export async function dropUnused(ids) {
  await Promise.all([ready, projects.ready]);
  if (!S.vault?.safe || !projects.loaded()) return;
  const bin = await inhalt();
  const used = new Set([...chatDateien(bin), ...S.chats.flatMap((c) => c.files || []), ...projects.usedFiles(), ...S.draft.files, ...reading.flatMap((j) => j.files)]);
  const frei = ids.filter((id) => !used.has(id)); dateiWeg(frei);
  for (const id of frei) { ocr.get(id)?.ctrl.abort(); recs.delete(id); delFile(id).catch(() => {}); }
}

/* Seitenleiste */
export const isDrawer = () => document.body.classList.contains("drawer-open");
export function setDrawer(on, von) {
  if (isWide()) { if (on) { openSide(); renderList(); } return; }   /* iPad: die Leiste steht fest */
  if (on) document.activeElement?.blur?.();   /* die Tastatur geht mit */
  const war = isDrawer();
  document.body.classList.toggle("drawer-open", on);
  if (on && (!war || von !== undefined)) gleite(von ?? HER, 0, 360, "cubic-bezier(.22,.9,.3,1)"); else if (!on && (war || von !== undefined)) gleite(von ?? 0, -WEG, 200, "ease-out");
  if (on) { markSeen(); renderList(); setTimeout(logoLauf, 400); } else resetLeiste();   /* die Wortmarke zeichnet sich neu, sobald die Leiste steht: beides zugleich kostete Bilder */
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
const schleier = document.getElementById("schleier");
/* Die Seite bleibt stehen, wird mit dem Finger unschärfer und dunkler; der Inhalt der Leiste rückt mit, die Knöpfe unten nicht.
   Unschärfe steigt am Anfang schnell (24 px am Ende), darum steht nie scharfer Text hinter dem Menü. Der Inhalt läuft nur ein Stück mit (WEG)
   und federt über das Ende hinaus mit Widerstand. Ohne Wert gilt wieder die CSS-Regel. */
const WEG = 125, HER = 34, ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const teile = [...drawer.children].filter((n) => !n.matches(".d-bottom, .d-sub"));
let lage = 0, lauf = [];
const schiebe = (dx) => { lage = dx; for (const n of teile) n.style.transform = dx ? `translate3d(${dx.toFixed(1)}px,0,0)` : ""; };
function gleite(von, nach, duration, easing) {
  for (const a of lauf) a.cancel(); schiebe(0); lauf = [];
  if (ruhig() || von === nach) return;
  lauf = teile.map((n) => n.animate([{ transform: `translate3d(${von}px,0,0)` }, { transform: `translate3d(${nach}px,0,0)` }], { duration, easing, fill: "backwards" }));
}
function ziehen(x, w) {
  const an = x !== undefined, t = an ? Math.max(0, x / w) : 0, u = Math.min(1, t);
  schleier.classList.toggle("zieht", an); drawer.classList.toggle("zieht", an);
  const b = an ? `blur(${(24 * (1 - (1 - u) ** 2)).toFixed(1)}px)` : "";
  schleier.style.setProperty("-webkit-backdrop-filter", b); schleier.style.setProperty("backdrop-filter", b); schleier.style.setProperty("--t", u.toFixed(3));
  drawer.classList.toggle("da", an && t > .3);
  if (an) { for (const a of lauf) a.cancel(); lauf = []; if (!ruhig()) schiebe(t < 1 ? (t - 1) * WEG : Math.min((t - 1) * w * .5, 48)); }
}
/* Losgelassen: weiter von dort, wo der Inhalt gerade steht */
function los(auf) {
  const sichtbar = drawer.classList.contains("da"), von = lage;
  if (auf) setDrawer(true, sichtbar ? von : HER); else setDrawer(false, von);
  void drawer.offsetWidth; ziehen();
}
/* Schließen: nach links wischen, überall außer auf einem Chat (dort gehört das Wischen seinen Knöpfen), oder neben die Leiste tippen */
function griffZu() {
  const greif = (e) => {
    if (md || !isDrawer() || isWide() || e.button > 0 || leiste.sel || e.target.closest(".d-row, input, .swa")) return;
    md = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, zieht: false, v: tempo(), w: drawer.offsetWidth, leer: !e.target.closest("button, label, [role=button]") };
  };
  const weiter = (e) => {
    if (!md || e.pointerId !== md.id) return;
    const dx = e.clientX - md.x, dy = e.clientY - md.y;
    if (!md.zieht) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dx > 0 || Math.abs(dy) > Math.abs(dx)) { md = null; return; }
      md.zieht = true; md.x = e.clientX; return;
    }
    md.dx = dx; md.v.add(md.dx); ziehen(md.w + md.dx, md.w);
  };
  const ende = (e) => {
    if (!md || e.pointerId !== md.id) return;
    const s = md, v = -s.v.get(); md = null;
    if (!s.zieht) { if (s.leer && e.type === "pointerup") setDrawer(false); return; }
    los(!(e.type === "pointerup" && ((-s.dx > 60 && v > -.1) || v > .3)));
    const schluck = (k) => { k.preventDefault(); k.stopPropagation(); };   /* der Klick nach dem Wischen löst nichts aus */
    addEventListener("click", schluck, { capture: true, once: true }); setTimeout(() => removeEventListener("click", schluck, true), 350);
  };
  for (const n of [drawer, schleier]) n.addEventListener("pointerdown", greif);
  addEventListener("pointermove", weiter); addEventListener("pointerup", ende); addEventListener("pointercancel", ende);
}
/* Startcode dieses Moduls; app.js ruft ihn auf, wenn alle Module geladen sind (sonst stünden Abhängigkeiten noch nicht bereit) */
export function startSeitenleiste() {
  $("ghostBtn").addEventListener("click", () => { if (S.cur) return; S.temp = !S.temp; markTemp(); });
  $("dLabel").addEventListener("click", togglePins);
  $("dLabel").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePins(); } });
  $("dNew").addEventListener("click", newChat);
  $("newBtn").addEventListener("click", newChat);
  $("delChat").addEventListener("click", () => {
    if (!S.cur || S.busy) return;
    setMenu(false); askDelete([S.cur]);
  });
  $("mNew").addEventListener("click", () => { setMenu(false); newChat(); });
  startAuswahl();
  $("menuBtn").addEventListener("click", () => setDrawer(!isDrawer()));
  $("dList").addEventListener("click", (e) => {   /* ein Lauscher statt einem je Zeile */
    const f = e.target.closest(".d-recent button");
    if (f) { if (!leiste.sel) filterMenu(f); return; }
    const b = e.target.closest(".d-row");
    if (!b) return;
    if (b.dataset.pid) { setDrawer(false); projects.showProject(b.dataset.pid); }
    else if (leiste.sel) toggleSel(b.dataset.id);
    else openChat(b.dataset.id);
  });
  /* Halten (mit Maus: Rechtsklick) zeigt den Chat als Vorschau mit Menü; „Auswählen“ darin startet die Auswahl mit diesem Chat */
  bindHold($("dList"), ".d-row[data-id]", (b) => { if (leiste.sel) return false; cmenu.open(b.dataset.id, { von: b, waehlen: () => startSelect(b.dataset.id) }); return true; });
  /* Die Suche geht durch alle Nachrichten: erst, wenn du kurz innehältst */
  let suche = 0;
  $("dQuery").addEventListener("input", () => { clearTimeout(suche); suche = setTimeout(renderList, S.chats.length > 60 ? 140 : 0); });
  /* Wischen an Chats in der Leiste: Archivieren und Anpinnen wie in der Claude-App */
  swipeRows($("dList"), { rowSel: ".d-row", actions: (r) => {
    const c = S.chats.find((x) => x.id === r.dataset.id);
    if (!c || c.temp || leiste.sel) return null;
    if (c.archived) return [{ icon: "arrow-uturn-backward", title: "Zurückholen", run: () => archiveChat(c, false) }];
    return [
      { icon: "archivebox", title: "Archivieren", run: () => { archiveChat(c, true); toast("Chat archiviert", { action: "Rückgängig", onAction: () => archiveChat(c, false) }); } },
      { icon: c.pinned ? "pin-slash" : "pin", title: c.pinned ? "Nicht mehr anpinnen" : "Anpinnen", run: () => { if (c.pinned) delete c.pinned; else c.pinned = true; persist(c); renderList(); } },
    ];
  } });
  griffZu();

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
        if (g.mode === "drawer") { renderList(); document.activeElement?.blur?.(); }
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
        los(go);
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
