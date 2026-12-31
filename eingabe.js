/* Yún: Eingabefeld (Größe, Tastatur, Entwürfe, Warteschlange, Slash-Liste, Bearbeiten, Kürzel) */
import { zeigeNotizen } from "./leiste.js";
import { MODELS, SHOWN, keyOf } from "./models.js";
import { pageOpen, el, icon } from "./ui.js";
import { copyText } from "./artifacts.js";
import { $, chat, input, send, store, calm, toBottom, S } from "./state.js";
import { persist, isTemp, modelOf, newChat, isDrawer, setDrawer } from "./seitenleiste.js";
import { markThink } from "./einstellungen.js";
import { jobs, keepAwake, onSubmit } from "./stream.js";
import { ctx, isOpen, pending } from "./anhaenge.js";
import { skills } from "./dienste.js";

/* Eingabefeld an den Text anpassen */
/* Sobald Text drin ist, wird die Pille zum Feld: Text oben, Knöpfe darunter mit dem Modell als Pille (wie Claude) */
let lastLen = 0;
export const fit = () => {
  const b = input.closest(".box"), halt = b.parentElement.classList.contains("halt");
  const open = halt ? b.classList.contains("tall") : !!input.value || document.body.classList.contains("typing");   /* wie Claude: schon beim Antippen klappt die Pille zweizeilig auf */
  const toggled = open !== b.classList.contains("tall");
  if (toggled) aufklappen(b, open); else b.classList.toggle("tall", open);
  /* Weiterschreiben ohne neue Zeile: ein Blick genügt, kein Umbau in jedem Tastendruck */
  const len = input.value.length, typed = len === lastLen + 1;
  lastLen = len;
  if (typed && !toggled && input.clientHeight && input.scrollHeight <= input.clientHeight) return;
  /* wie Claude: die Zeile wächst beim Schreiben weich nach oben statt zu springen (alte Höhe halten, neue messen, dann animieren) */
  const prev = input.offsetHeight;
  input.style.transition = "none"; input.style.height = "auto";
  const h = input.scrollHeight;
  if (toggled || !prev) { input.style.height = `${h}px`; requestAnimationFrame(() => { input.style.transition = ""; }); return; }
  input.style.height = `${prev}px`; void input.offsetHeight;
  input.style.transition = ""; input.style.height = `${h}px`;
};

/* Stelle im Text unter dem Finger: Safari verrät sie in Textfeldern nicht. Darum liegt der Text für einen Augenblick als
   unsichtbare Kopie genau über dem Feld, dort kennt der Browser die Stelle. */
function stelle(field, x, y) {
  const r = field.getBoundingClientRect(), cs = getComputedStyle(field), d = document.createElement("div");
  for (const k of ["font", "letterSpacing", "lineHeight", "padding", "border", "textAlign", "textIndent", "tabSize"]) d.style[k] = cs[k];
  Object.assign(d.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, boxSizing: "border-box", overflow: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word", opacity: "0", zIndex: "99999", userSelect: "text", webkitUserSelect: "text" });
  d.textContent = field.value; document.body.append(d); d.scrollTop = field.scrollTop;
  const c = document.caretRangeFromPoint?.(x, y), at = c && d.contains(c.startContainer) && c.startContainer.nodeType === 3 ? c.startOffset : field.value.length;
  d.remove(); return at;
}
/* Aus der Zeile wird das Feld: der Platzhalter gleitet von der Mitte nach links, die obere Kante fährt hoch, das Modell blendet ein.
   Alles in derselben Zeit und Kurve wie die Leiste, die mit der Tastatur steigt. */
function aufklappen(b, open) {
  const ph = $("ph"), still = calm() || !b.offsetHeight || b.classList.contains("rec"), vor = still ? null : [ph.getBoundingClientRect(), b.getBoundingClientRect()];
  b.classList.toggle("tall", open);
  if (still) return;
  const nach = [ph.getBoundingClientRect(), b.getBoundingClientRect()], opt = { duration: 320, easing: "cubic-bezier(.32,.72,0,1)" };
  const links = getComputedStyle(ph).transform;   /* die Ruhelage selbst (mittig: -50 %) bleibt Teil der Bewegung */
  ph.animate([{ transform: `translate(${vor[0].left - nach[0].left - (vor[1].left - nach[1].left)}px,${vor[0].bottom - vor[1].bottom - nach[0].bottom + nach[1].bottom}px) ${links === "none" ? "" : links}` }, { transform: links }], opt);
  const dh = nach[1].height - vor[1].height;
  if (dh > 0 && !document.body.classList.contains("temp")) b.animate([{ clipPath: `inset(${dh}px 0 0 0 round 1.5rem)` }, { clipPath: "inset(0 0 0 0 round 1.75rem)" }], opt);
}

export const box = document.querySelector(".box");
/* Entwürfe: Was du tippst, bleibt je Chat stehen, auch nach dem Schließen der App */
const TEXTS = "aql.drafts";
const textKey = () => (S.cur ? S.cur.id : "new");
export function keepTexts() { const k = Object.keys(S.texts); for (const x of k.slice(0, Math.max(0, k.length - 40))) delete S.texts[x]; store.set(TEXTS, JSON.stringify(S.texts)); }
/* Warteschlange: Was du schreibst, während Yún antwortet, wartet über dem Eingabefeld und geht danach von selbst los.
   Jede Nachricht behält Modell und Aufwand von dem Moment, in dem du sie abgeschickt hast. Stopp oder Fehler halten die Schlange an. */
const queues = new Map(Object.entries((() => { try { return JSON.parse(store.get("aql.queue") || "{}"); } catch { return {}; } })()));
export const keepQueue = () => { for (const [k, l] of queues) if (!l.items?.length) queues.delete(k); store.set("aql.queue", JSON.stringify(Object.fromEntries(queues))); };
export const qOf = (c) => (c && queues.get(c.id)) || null;
export function renderQueue() {
  const box = $("queue"), items = qOf(S.cur)?.items || [];
  if (S.editing && S.editing.chat !== S.cur) S.editing = null;
  let note = box.querySelector(".qnote");
  if (S.editing && !note) { note = el("button.qpill.qnote", { type: "button", text: "Frage wird bearbeitet · Abbrechen", onclick: () => stopEdit(true) }); box.prepend(note); }
  else if (!S.editing && note) note.remove();
  let st = box.querySelector(".qstack");
  if (!st) { st = el("div.qstack"); box.append(st); }
  /* Stapel: die erste Nachricht liegt vorn, die weiteren schauen dahinter hervor */
  const have = new Map([...st.children].filter((e) => !e.classList.contains("gone")).map((e) => [e.dataset.id, e]));
  const ids = new Set(items.map((x) => x.id));
  for (const [id, e] of have) if (!ids.has(id)) { e.classList.add("gone"); e.style.zIndex = 20; e.inert = true; setTimeout(() => e.remove(), calm() ? 0 : 280); }
  items.forEach((it, i) => {
    let e = have.get(it.id);
    if (!e) {
      e = el("button.qpill", { type: "button", "aria-label": `Wartet: ${it.q}` });
      e.dataset.id = it.id;
      e.append(el("span.t", { text: it.q }), el("span.n"));
      e.addEventListener("click", () => queueMenu(it, e));
      e.classList.add("new"); st.append(e); void e.offsetHeight;
      requestAnimationFrame(() => e.classList.remove("new"));
    }
    e.dataset.i = i; e.style.setProperty("--i", Math.min(i, 3)); e.style.zIndex = 10 - Math.min(i, 9);
    e.inert = i > 0;
    e.querySelector(".n").textContent = i === 0 && items.length > 1 ? `+${items.length - 1}` : "";
  });
  st.style.setProperty("--e", Math.min(Math.max(items.length - 1, 0), 2));
}
export function enqueue(q) {
  if (!S.cur) return;
  const list = queues.get(S.cur.id) || { items: [] };
  list.items.push({ id: Date.now().toString(36), q, cfg: { choice: S.choice, think: S.think, effort: S.effort, web: S.web } });
  queues.set(S.cur.id, list); keepQueue();
  input.value = ""; fit(); saveText(); markSend();
  renderQueue(); toBottom(true);
}
function unqueue(c, it) {
  const list = qOf(c); if (!list) return;
  list.items = list.items.filter((x) => x !== it); keepQueue(); renderQueue();
}
/* Nächste wartende Nachricht senden, sobald dieser Chat sichtbar und frei ist */
export function drain(c) {
  const list = qOf(c);
  if (!list?.items.length || S.cur !== c || jobs.has(c) || (list.paused && !list.now)) return;
  list.paused = false; list.now = false;
  /* Alles Wartende geht zusammen los, in deiner Reihenfolge; Modell und Aufwand der zuletzt abgeschickten Nachricht gelten */
  const all = list.items.splice(0);
  const it = { q: all.map((x) => x.q).join("\n\n"), cfg: { ...all[all.length - 1].cfg, choice: keyOf(all[all.length - 1].cfg.choice) }, count: all.length };
  keepQueue(); renderQueue();
  onSubmit(null, it);
}
/* Menü über allem: Tipp daneben schließt es */
function mountMenu(menu) {
  const layer = el("div.qm", { role: "presentation" });
  const shut = () => { layer.classList.remove("on"); setTimeout(() => layer.remove(), calm() ? 0 : 160); };
  layer.append(menu);
  layer.addEventListener("click", (e) => { if (e.target === layer) shut(); });
  document.body.append(layer);
  requestAnimationFrame(() => layer.classList.add("on"));
  return shut;
}
const menuItem = (shut, ic, label, fn) => { const b = el("button", { type: "button", role: "menuitem" }); b.innerHTML = `${icon(ic)}<span></span>`; b.lastChild.textContent = label; b.addEventListener("click", () => { shut(); fn(); }); return b; };
function queueMenu(it, pill) {
  const c = S.cur, r = pill.getBoundingClientRect(), menu = el("div.cm-menu", { role: "menu" });
  menu.style.bottom = `${innerHeight - r.top + 8}px`;
  const full = pill.classList.contains("full"), shut = mountMenu(menu), item = (...x) => menuItem(shut, ...x);
  menu.append(
    item("text-bubble", full ? "Nachricht einklappen" : "Vollständige Nachricht anzeigen", () => pill.classList.toggle("full")),
    item("arrow-up", "Jetzt senden", () => {
      const list = qOf(c); if (!list) return;
      list.items = [it, ...list.items.filter((x) => x !== it)]; list.now = true; keepQueue(); renderQueue();
      if (jobs.has(c)) jobs.get(c).abort.abort(); else drain(c);
    }),
    item("xmark", "Senden rückgängig machen", () => {
      unqueue(c, it);
      input.value = input.value.trim() ? `${input.value}\n${it.q}` : it.q;
      fit(); saveText(); markSend(); input.focus();
    }),
    item("document-on-document", "Kopieren", () => copyText(it.q)),
  );
}
/* Neu antworten und letzte Frage bearbeiten: Beides ersetzt nur das letzte Paar aus Frage und Antwort */
export function lastPair(c) {
  const [u, a] = (c?.messages || []).slice(-2);
  return u?.role === "user" && a?.role === "assistant" && !a.pending ? [u, a] : null;
}
export function popMenu(anchor, entries) {
  const r = anchor.getBoundingClientRect(), menu = el("div.cm-menu", { role: "menu" });
  if (r.top > innerHeight / 2) menu.style.bottom = `${innerHeight - r.top + 8}px`;
  else { menu.style.top = `${r.bottom + 8}px`; menu.style.transformOrigin = "top right"; }
  const shut = mountMenu(menu);
  menu.append(...entries.map(([ic, label, fn]) => menuItem(shut, ic, label, fn)));
}
export function redoMenu(c, anchor) {
  const pair = lastPair(c); if (!pair || c !== S.cur || jobs.has(c)) return;
  const used = modelOf(pair[1]) || S.choice;
  const keys = [...new Set([used, ...SHOWN, S.choice])].filter((k) => MODELS[k]);
  popMenu(anchor, keys.map((k) => ["arrow-clockwise", k === used ? `Nochmal mit ${MODELS[k].short}` : `Mit ${MODELS[k].short}`,
    () => onSubmit(null, { q: pair[0].content, cfg: { choice: k, think: k === "k32" && S.choice !== k ? false : S.think, effort: S.effort, web: S.web }, redo: c })]));
}
function startEdit(c) {
  const pair = lastPair(c); if (!pair || c !== S.cur || jobs.has(c)) return;
  S.editing = { chat: c, before: S.editing ? S.editing.before : input.value };
  setInput(pair[0].content); renderQueue(); input.focus();
}
export function stopEdit(restore) {
  const e = S.editing; if (!e) return;
  S.editing = null;
  if (restore) setInput(e.before);
  renderQueue();
}
export function setInput(v) { input.value = v; fit(); saveText(); markSend(); }

/* Sendeknopf: läuft eine Antwort und steht Text im Feld, reiht der Pfeil ein; sonst stoppt er */
export function markHas() {
  const has = !!input.value.trim() || S.busy || pending().length > 0;
  box.classList.toggle("has", has);
  const rec = box.classList.contains("rec");
  $("send").inert = rec && box.classList.contains("sending");
}
$("micBtn").addEventListener("click", (e) => {
  if (!box.classList.contains("qstop")) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const l = qOf(S.cur); if (l) { l.paused = true; keepQueue(); }
  jobs.get(S.cur)?.abort.abort();
}, true);
export function markSend() {
  markHas();
  const stop = S.busy && !input.value.trim();
  send.classList.toggle("stop", stop);
  /* Antwort läuft und Text steht im Feld: der Mikrofon-Kreis wird zum Stopp-Knopf (wie in Claude), der Pfeil reiht ein */
  const qs = S.busy && !!input.value.trim() && !box.classList.contains("rec");
  box.classList.toggle("qstop", qs);
  $("micBtn").setAttribute("aria-label", qs ? "Stopp" : "Diktieren");
  const dictate = diktierbar(send);   /* leerer Kreis startet das Diktieren (siehe onSubmit und haltMikro) */
  send.setAttribute("aria-label", stop ? "Stopp" : S.busy ? "In die Warteschlange" : dictate ? "Diktieren" : "Senden");
}
/* Diktiert dieser Knopf gerade? Der rechte nur, solange das Feld leer ist, der mittlere, solange er nicht Stopp ist */
export const diktierbar = (b) => (b === send ? !S.busy && !input.value.trim() && !pending().length : !box.classList.contains("qstop"));
/* "/" im leeren Feld: Skill-Liste wie bei Claude. Tippen filtert, ein Tipp (oder Enter) setzt den Skill für diesen Chat. */
const slug = (n) => n.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let slashHits = [];
function slashQuery() { const m = /^\/([^\s/]*)$/.exec(input.value); return m ? m[1].toLowerCase() : null; }
function renderSlash() {
  const box = $("slash"), q = slashQuery();
  slashHits = q === null ? [] : skills.all().map((sk) => ({ sk, slug: slug(sk.name) })).filter((x) => x.slug.includes(q)).sort((a, b) => (b.slug.startsWith(q) - a.slug.startsWith(q)) || a.slug.localeCompare(b.slug));
  box.hidden = !slashHits.length;
  box.replaceChildren(...slashHits.map((x, i) => {
    const b = el("button", { type: "button", role: "option", class: i === 0 ? "on" : "" });
    b.append(el("b", { text: `/${x.slug}` }), el("small", { text: x.sk.desc || "" }));
    b.addEventListener("pointerdown", (e) => e.preventDefault());       /* Tastatur bleibt offen */
    b.addEventListener("click", () => pickSkill(x.sk));
    return b;
  }));
  if (slashHits.length) $("slash").scrollTop = 0;
}
function pickSkill(sk) {
  const c = ctx();
  if (!c.skill) c.skill = sk.id;
  else if (c.skill !== sk.id && !(c.loaded || []).includes(sk.id)) (c.loaded ||= []).push(sk.id);
  if (S.cur === c) persist(S.cur);
  input.value = ""; fit(); saveText(); markSend(); renderSlash();
  S.coach.render(); markThink(); input.focus();
}
export function saveText() {
  if (isTemp()) return;                                  /* Inkognito: nichts wird festgehalten */
  const k = textKey(); if (input.value.trim()) S.texts[k] = input.value; else delete S.texts[k];
  keepTexts();
}
export function loadText() {
  input.value = isTemp() ? "" : S.texts[textKey()] || "";
  fit();
  S.coach?.render(); renderQueue();
  setTimeout(() => S.cur && drain(S.cur), 0);
}
let textTimer = 0;
const flush = () => { saveText(); for (const j of jobs.values()) { j.hidden = true; if (!j.squeeze) persist(j.chat); } };
/* Startcode dieses Moduls; app.js ruft ihn auf, wenn alle Module geladen sind (sonst stünden Abhängigkeiten noch nicht bereit) */
export function startEingabe() {
  { let was = false; new MutationObserver(() => { const t = document.body.classList.contains("typing"); if (t !== was) { was = t; fit(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] }); }
  /* Tastatur: iOS verkleinert die Seite nicht, sondern schiebt sie hoch (Geist-Knopf und Logo verschwinden oben, das Feld sitzt weit über der Tastatur).
     Darum füllt die App genau das sichtbare Fenster der Tastaturhöhe; Werte bleiben leer, solange keine Tastatur da ist. */
  try {
    const vv = window.visualViewport, root = document.documentElement;
    let closing = false, back = 0;
    let seen = "";
    /* Vorausschauen: iOS meldet die Tastatur erst, wenn sie fast oder ganz oben ist. Yún merkt sich ihre Höhe (je Ausrichtung) und
       fährt beim Antippen der Schreibleiste sofort mit hoch; die Meldung von iOS korrigiert danach nur noch. */
    let guess = 0, guessEnd = 0, expire = 0, tapped = null, tappedAt = 0;
    const HKEY = () => `yun.kb.${innerWidth}`;
    /* Die Schreibleiste springt nicht an ihren neuen Platz, sondern gleitet hin (nur translate, kein Layout pro Bild) */
    let follow = 0;
    /* War der Chat unten, bleibt er während der ganzen Bewegung unten, statt danach nachzuspringen */
    const keepEnd = () => {
      cancelAnimationFrame(follow);
      const t0 = performance.now();
      const tick = () => { toBottom(true); if (performance.now() - t0 < 350) follow = requestAnimationFrame(tick); };
      tick();
    };
    chat.addEventListener("touchstart", () => cancelAnimationFrame(follow), { passive: true });
    const glide = (change) => {
      const end = S.stick && document.body.dataset.tab === "chat" && chat.querySelector(".msg");
      const bar = document.querySelector({ tag: "#tgDock", yu: "#yuDock" }[document.body.dataset.tab] || ".composer");
      const from = bar?.getBoundingClientRect().bottom;
      change();
      if (end) keepEnd();
      const d = bar ? from - bar.getBoundingClientRect().bottom : 0;
      if (Math.abs(d) > 24 && from && !matchMedia("(prefers-reduced-motion: reduce)").matches) bar.animate([{ translate: `0 ${d}px` }, { translate: "0 0" }], { duration: 250, easing: "cubic-bezier(.32,.72,0,1)" });
    };
    /* Volle Höhe je Breite merken: die iOS-Web-App verkleinert bei offener Tastatur manchmal auch innerHeight. Verglichen nur damit
       galt die Tastatur dann als zu, und Feld und Leiste rutschten nach 1,5 s wieder nach unten, obwohl sie noch oben war. */
    const tall = {};
    const fullH = () => (tall[innerWidth] = Math.max(tall[innerWidth] || 0, innerHeight));
    const writing = () => !!document.activeElement?.matches?.("textarea, input:not([type=checkbox]):not([type=radio]):not([type=file])") && matchMedia("(pointer: coarse)").matches;
    /* Nicht allein vv.height glauben: beim zweiten Öffnen bleibt es in der Web-App manchmal auf voller Höhe, obwohl das Fenster
       schon kleiner ist. Darum zählt der kleinste der drei Werte. */
    const seenH = () => Math.min(vv.height, innerHeight, root.clientHeight || innerHeight);
    const up = () => { const full = fullH(); return seenH() < (writing() ? full : innerHeight) - 120; };
    fullH();
    const sync = () => {
      const real = up();
      if (real && !closing) { guess = 0; clearTimeout(expire); store.set(HKEY(), String(Math.round(seenH()))); }
      const height = real ? seenH() : performance.now() < guessEnd ? guess : 0;
      const open = !closing && height > 0;
      const top = open ? Math.max(0, (vv.pageTop ?? (scrollY + vv.offsetTop))) : 0;
      const now = open ? `${height} ${top}` : "";
      if (now === seen) return;   /* sonst läuft das 2,5 s lang in jedem Bild ins Leere */
      seen = now;
      glide(() => {
      root.classList.toggle("kb", open);
      /* Die App liegt absolut im Dokument: oben gehört deshalb die Lage des sichtbaren Fensters im Dokument hin (Verschiebung der Seite + Versatz
         des Fensters). Mit nur dem Versatz rutschte das Feld doppelt, sobald iOS die Seite selbst verschob: erst hinter die Tastatur, dann der Kopf in die Mitte. */
      if (open) { root.style.setProperty("--vvh", height + "px"); root.style.setProperty("--vvt", top + "px"); }
      else { root.style.removeProperty("--vvh"); root.style.removeProperty("--vvt"); }
      zeigeNotizen(open); dispatchEvent(new Event("yun:kb"));
      });
    };
    vv.addEventListener("resize", sync); vv.addEventListener("scroll", sync); addEventListener("scroll", sync, { passive: true }); sync();
    /* iOS meldet das Fenster beim ersten Antippen oft erst nach über einer Sekunde neu: bis dahin steckte das Feld hinter der Tastatur und die Seite sprang.
       Darum prüft die App nach dem Antippen jeden Frame, bis die Werte stimmen, und wartet nicht auf das Ereignis. */
    let poll = 0;
    const watch = () => {
      cancelAnimationFrame(poll);
      const t0 = performance.now();
      const tick = () => { sync(); if (performance.now() - t0 < 2500) poll = requestAnimationFrame(tick); };
      tick();
    };
    input.addEventListener("focus", watch); input.addEventListener("blur", watch); document.addEventListener("focusin", watch);
    /* Nur nach einem echten Tipp auf eine der beiden Schreibleisten am Handy: programmatischer Fokus öffnet in iOS keine Tastatur */
    const BARS = "#input, #tgInput, #yuInput";
    document.addEventListener("pointerup", (e) => { tapped = e.target.closest?.(".box, #tgDock, #yuDock") || null; tappedAt = performance.now(); }, true);
    document.addEventListener("focusin", (e) => {
      if (!navigator.standalone || !matchMedia("(pointer: coarse)").matches || !e.target.matches?.(BARS)) return;
      if (!tapped?.contains(e.target) || performance.now() - tappedAt > 700) return;
      const known = +store.get(HKEY()) || 0;
      if (!known || known >= fullH() - 120) return;
      guess = known; guessEnd = performance.now() + 1500; closing = false; clearTimeout(back);
      clearTimeout(expire);
      /* Kam gar keine Tastatur (z. B. Hardware-Tastatur), zurück und die gemerkte Höhe vergessen */
      expire = setTimeout(() => { guess = 0; if (!up()) store.set(HKEY(), ""); sync(); }, 1500);
      sync();
    });
    /* Web-App: Beim Antippen schiebt iOS sonst die ganze Seite hoch, um das Feld zu zeigen, und alles ruckelt. Darum setzt Yún den
       Fokus selbst, während das Feld für einen Augenblick weit oben liegt: dort gibt es für iOS nichts zu verschieben. */
    if (navigator.standalone) for (const field of document.querySelectorAll(BARS)) {
      let from = null;
      field.addEventListener("touchstart", (e) => { const t = e.touches[0]; from = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: performance.now() } : null; }, { passive: true });
      field.addEventListener("touchend", (e) => {
        const t = e.changedTouches[0], a = from; from = null;
        /* Nur der erste kurze Tipp: Wischen, langes Drücken und jeder weitere Tipp bleiben bei iOS. Steht schon Text da, kommt die Schreibmarke unter den Finger. */
        if (!a || document.activeElement === field || !e.cancelable || performance.now() - a.at > 500 || Math.hypot(t.clientX - a.x, t.clientY - a.y) > 10) return;
        e.preventDefault();
        const at = field.value ? stelle(field, t.clientX, t.clientY) : 0;
        field.style.transform = "translateY(-8000px)";
        field.focus({ preventScroll: true });
        field.setSelectionRange?.(at, at);
        setTimeout(() => { field.style.transform = ""; }, 50);
      });
    }
    /* Schreiben ohne Tipp ins Feld (hochziehen.js), im Loslassen des Fingers gerufen: derselbe Weg wie beim Antippen, samt gemerkter Tastaturhöhe */
    addEventListener("yun:schreib", () => {
      tapped = document.querySelector("#form .box"); tappedAt = performance.now();
      if (navigator.standalone) { input.style.transform = "translateY(-8000px)"; setTimeout(() => { input.style.transform = ""; }, 50); }
      input.focus({ preventScroll: true });
    });
    /* Tag: Beim Schließen sofort mit nach unten (der Chat macht das über body.typing) */
    document.addEventListener("focusout", (e) => {
      if (!e.target.matches?.("#tgInput, #yuInput") || e.relatedTarget) return;
      guess = 0; clearTimeout(expire); closing = true; sync();
      clearTimeout(back); back = setTimeout(() => { closing = false; sync(); }, 700);
    });
    /* Schließen in einem Schritt: verliert die Eingabe ihre Tastatur-Form, fährt die Fläche gleich mit nach unten,
       statt erst auf die spätere Meldung von iOS zu warten (sonst klappt erst das Feld zu und rutscht dann) */
    let typed = false;
    new MutationObserver(() => {
      const t = document.body.classList.contains("typing");
      if (t === typed) return;
      typed = t; clearTimeout(back);
      closing = !t && !document.activeElement?.matches?.("input, textarea");
      if (closing) { guess = 0; clearTimeout(expire); }
      sync();
      if (closing) back = setTimeout(() => { closing = false; sync(); }, 700);
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    /* Web-App: Die Seite selbst darf sich nie mit dem Finger verschieben lassen. Sonst blendet iOS oben seinen Weichzeichner über Knöpfe und 云
       und schiebt beim Tippen alles mit. Gesperrt wird nur, wenn unter dem Finger nichts liegt, das selbst scrollen kann (Chat, Listen, Felder). */
    /* Ob gesperrt wird, steht beim Aufsetzen des Fingers fest. Früher lief diese Suche mit Stil- und Höhenabfragen bei jeder Fingerbewegung,
       und zwar nur in der Web-App: genau dort ruckelte das Scrollen deshalb mehr als in Safari. */
    if (navigator.standalone) {
      let frei = true;
      const scrolls = (n) => {
        for (; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
          const y = n.scrollHeight > n.clientHeight + 1, x = n.scrollWidth > n.clientWidth + 1;
          if (!y && !x) continue;
          const cs = getComputedStyle(n);
          if ((y && /(auto|scroll)/.test(cs.overflowY)) || (x && /(auto|scroll)/.test(cs.overflowX))) return true;
        }
        return false;
      };
      document.addEventListener("touchstart", (e) => { if (e.touches.length === 1) frei = scrolls(e.target); }, { passive: true });
      document.addEventListener("touchmove", (e) => { if (!frei && e.touches.length === 1 && e.cancelable) e.preventDefault(); }, { passive: false });
    }
    /* Web-App: iOS kann das Fenster ohne Tastatur um die Statusleistenhöhe verschieben (alles rutscht ca. 60 pt nach oben); ohne Tastatur bleibt es immer bei 0 */
    const pin = () => { if (!root.classList.contains("kb") && (scrollY || scrollX)) scrollTo(0, 0); };
    addEventListener("scroll", pin, { passive: true }); addEventListener("pageshow", pin); addEventListener("resize", pin);
    document.addEventListener("visibilitychange", pin); document.addEventListener("focusout", () => setTimeout(pin, 300)); pin();
  } catch {}
  /* Wächst das Feld, bleibt ein Chat am Ende auch am Ende: sonst schob sich das Feld je Zeile rund 22 px über die letzte Antwort */
  try { new ResizeObserver(() => { document.documentElement.style.setProperty("--ch", $("form").offsetHeight + "px"); if (S.stick && chat.querySelector(".msg")) toBottom(); }).observe($("form"));
  navigator.storage?.persist?.(); } catch {}
  /* Ein Tipp auf Senden lässt die Tastatur oben: nichts verschiebt sich unter dem Finger */
  $("send").addEventListener("mousedown", (e) => { if (document.activeElement === input) e.preventDefault(); }); try { S.texts = JSON.parse(store.get(TEXTS) || "{}") || {}; } catch {}
  chat.addEventListener("click", (e) => {
    const m = e.target.closest(".msg.user");
    if (!m || String(getSelection()) || e.target.closest("a,button")) return;
    const users = chat.querySelectorAll(".msg.user"), pair = lastPair(S.cur);
    const last = m === users[users.length - 1] && pair && !jobs.has(S.cur);
    popMenu(m, [...(last ? [["pencil", "Bearbeiten", () => startEdit(S.cur)]] : []), ["document-on-document", "Kopieren", () => copyText((m.querySelector(".utext") || m).textContent)]]);
  });
  input.addEventListener("input", () => { fit(); markSend(); });
  input.addEventListener("input", renderSlash);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("slash").hidden) { e.preventDefault(); input.value = ""; renderSlash(); }
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !$("slash").hidden) { e.preventDefault(); e.stopImmediatePropagation(); pickSkill(slashHits[0].sk); }
  }, true);
  input.addEventListener("input", () => { clearTimeout(textTimer); textTimer = setTimeout(saveText, 300); });
  input.addEventListener("blur", saveText);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); else keepAwake(); });
  addEventListener("pagehide", flush);
  loadText();
  /* Return: Mit Bildschirmtastatur (iPhone, iPad ohne Tastatur) macht es einen Zeilenumbruch, wie in Claude. Mit Hardware-Tastatur
     oder am Desktop sendet Enter; ⌘+Enter und Strg+Enter senden immer, Umschalt+Enter macht immer einen Umbruch. */
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    const soft = document.documentElement.classList.contains("kb");
    if (e.metaKey || e.ctrlKey || (!e.shiftKey && !soft)) { e.preventDefault(); $("form").requestSubmit(); }
  });

  /* Tastenkürzel (iPad mit Tastatur, Desktop): Esc stoppt die laufende Antwort, ⌘N neuer Chat, ⌘K Suche in der Seitenleiste */
  document.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (e.key === "Escape" && S.busy && S.cur && $("slash").hidden && !pageOpen() && !isOpen("sheet-open") && !isDrawer()) { e.preventDefault(); const l = qOf(S.cur); if (l) { l.paused = true; keepQueue(); } jobs.get(S.cur)?.abort.abort(); }
    else if (mod && !e.shiftKey && k === "n") { e.preventDefault(); newChat(); input.focus(); }
    else if (mod && !e.shiftKey && k === "k") { e.preventDefault(); setDrawer(true); $("dQuery").focus(); }
  });
}
