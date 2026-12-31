/* Yún: Antwort-Stream (Nachrichten zeichnen, Senden, Streaming, Fehler, Abschluss) */
import { tokens, contextText } from "./files.js";
import { MODELS, params, HELPER, LIMIT, LIMIT_THINK, MAX_CONTEXT, WEB_TOOL, FETCH_TOOL, LINK, EFFORTS, levelFor } from "./models.js";
import { el, icon } from "./ui.js";
import { converse } from "./agent.js";
import { runStatus, stepsHtml, toolLabel } from "./steps.js";
import { widgetsOn, WIDGET_PROMPT, VIZ_SHORT, wantsViz, diaSrc, diaRatio } from "./widgets.js";
import { render, esc, codeShell, codeLine, lineNums } from "./markdown.js";
import { openMath } from "./math.js";
import { ask, askBg, resumeJob } from "./api.js";
import { bgOn, workerOn, wFetch } from "./worker.js";
import { due, compact, context as pastContext } from "./compact.js";
import { copyText } from "./artifacts.js";
import { memoCard } from "./memory.js";
import { searchTool } from "./chatsearch.js";
import { canSpeak, toggleSpeak, stopSpeaking } from "./voice.js";
import { pdfJob, pdfTool, prebuild } from "./pdf.js";
import { formTool } from "./forms.js";
import { imageTool, imageCard } from "./imagegen.js";
import { firecrawlTools, fcKey } from "./firecrawl.js";
import { QUEUE_NOTE, SYSTEM, $, chat, input, memory, thinking, toBottom, S } from "./state.js";
import { fit, keepTexts, keepQueue, qOf, renderQueue, enqueue, drain, lastPair, popMenu, redoMenu, stopEdit, setInput, markSend } from "./eingabe.js";
import { ready, warn, persist, markTemp, renderList, modelOf, switchLine, squeezeLine, openChat, chatShown } from "./seitenleiste.js";
import { getKey, needWorker, creditSoon } from "./einstellungen.js";
import { ctx, recs, load, cents, num, blocked, whenRead, syncSend, renderFiles, pending, showSent, detach } from "./anhaenge.js";
import { skills, projects, artifacts, dictation, kal } from "./dienste.js";
import { KARTEN_PROMPT } from "./kartei.js";
import { notiere, klingtNachRueckmeldung } from "./lernen.js";
import { arbeitet } from "./logo.js";
import { ausklang } from "./denken.js";
import { regen } from "./regen.js";
import { blickTools } from "./blick.js";

function thinkBox(text, sec, open) {
  if (!text) return "";
  return `<details class="think"${open ? " open" : ""}><summary>${sec ? `${sec} s nachgedacht` : "Nachgedacht"}</summary><div>${esc(text.trim())}</div></details>`;
}
const attr = (s) => esc(s).replace(/"/g, "&quot;");
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
function sourceList(sources) {
  const list = (sources || []).filter((s) => /^https?:\/\//i.test(s.url));
  if (!list.length) return "";
  return `<div class="sources">${list.map((s) => `<a href="${attr(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || host(s.url))} · ${esc(host(s.url))}</a>`).join("")}</div>`;
}
export function botHtml(m) {
  return stepsHtml(m) + thinkBox(m.think, m.thinkSec) + render(m.content) + sourceList(m.sources) + metaHtml(m);
}
/* Fertige Antwort zeichnen. Steht schon ein Widget da, bleibt sein Rahmen stehen: neu einsetzen würde es
   neu laden (es flackert, Eingaben darin wären weg). Nur der Rest ringsum wird ersetzt. */
function finishBot(bot, m) {
  const box = bot._rb, s = box?._s; delete bot._rb;
  if (!s || !box.contains(s.head) || !s.head.querySelector("iframe.wdg") || m.content.length < s.cut || m.content.includes("<think>")) { bot.innerHTML = botHtml(m); return; }
  s.k.innerHTML = ""; s.tail.innerHTML = render(m.content.slice(s.cut));
  for (const n of [...bot.childNodes]) if (n !== box) n.remove();
  box.className = "sx";
  box.insertAdjacentHTML("beforebegin", stepsHtml(m) + thinkBox(m.think, m.thinkSec));
  box.insertAdjacentHTML("afterend", sourceList(m.sources) + metaHtml(m));
}
/* Infozeile: kurz Modell und Kosten (plus Warnungen), alles Weitere beim Antippen */
function metaHtml(m) {
  if (!m.meta) return "";
  const parts = m.meta.split(" · "), name = MODELS[m.model]?.short || parts[0];
  const short = [name, ...parts.slice(1).filter((p) => /abgebrochen|unterbrochen|gestoppt|weiter|ausgefallen/.test(p))].join(" · ");
  return short === m.meta ? `<span class="meta">${esc(m.meta)}</span>`
    : `<span class="meta more" role="button" tabindex="0" aria-expanded="false"><span class="ms">${esc(short)}</span><span class="mf">${esc(m.meta)}</span></span>`;
}
/* Knöpfe unter einer Antwort */
function actionButton(icon, label, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.setAttribute("aria-label", label);
  b.innerHTML = `<svg class="ic"><use href="#sf-${icon}"/></svg>`;
  b.setIcon = (name) => b.querySelector("use").setAttribute("href", `#sf-${name}`);
  b.addEventListener("click", () => onClick(b));
  return b;
}
const pdfTitle = (t, fallback) => (t.match(/^#{1,3}\s+(.+)$/m)?.[1] || fallback || "Antwort").replace(/[*_`#]/g, "").trim().slice(0, 90);
/* PDF aus einer Antwort mit Werkzeug-Aufruf: liegt als Karte unter der Antwort */
function pdfCard(p, keep) {
  const b = document.createElement("button"), run = pdfJob(() => p, keep);
  b.type = "button"; b.className = "act-btn";
  const set = (icon, label) => { b.innerHTML = `<svg class="ic"><use href="#sf-${icon}"/></svg><span></span>`; b.lastChild.textContent = label; };
  const idle = () => set("text-document", `${p.title} · ${p.form ? "Formular" : "PDF"}`);
  idle();
  b.addEventListener("click", () => run({
    busy: (on) => { b.disabled = on; if (on) set("text-document", "PDF wird erstellt …"); },
    ready: () => idle(),
    error: (t) => { idle(); warn(`PDF nicht erstellt: ${t}`); },
  }));
  return b;
}
export function decorate(node, m, chatObj) {
  const row = document.createElement("div"), meta = node.querySelector(".meta");
  row.className = "actions";
  const text = () => m.content.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
  const copy = actionButton("document-on-document", "Antwort kopieren", async (b) => {
    if (!(await copyText(text()))) return;
    b.setIcon("checkmark"); setTimeout(() => b.setIcon("document-on-document"), 1500);
  });
  const keep = async () => {
    await artifacts.ready;
    const old = m.savedId && artifacts.get(m.savedId);
    if (old) { artifacts.show(old); return; }
    try { m.savedId = (await artifacts.keep({ text: text(), chatId: chatObj.id })).id; persist(chatObj); }
    catch (e) { warn(`Nicht gesichert: ${e.message}`); }
  };
  const makePdf = pdfJob(() => ({ title: pdfTitle(text(), chatObj.title), text: text(), format: m.format }), (f) => { m.format = f; persist(chatObj); });
  /* Teilen bündelt, was seltener gebraucht wird: Teilen-Menü von iOS, Artefakte, PDF */
  const share = actionButton("square-and-arrow-up", "Teilen", (b) => {
    const saved = !!(m.savedId && artifacts?.get(m.savedId));
    popMenu(b, [
      ...(navigator.share ? [["square-and-arrow-up", "Teilen …", () => navigator.share({ text: text() }).catch(() => {})]] : []),
      [saved ? "checkmark" : "bookmark", saved ? "In Artefakten ansehen" : "In Artefakte sichern", keep],
      ["text-document", "Als PDF ansehen", () => makePdf({ busy: (on) => { b.disabled = on; }, ready: () => {}, error: (t) => warn(`PDF nicht erstellt: ${t}`) })],
    ]);
  });
  row.append(copy, share);
  if (canSpeak()) {
    const id = {};
    row.append(actionButton("play", "Vorlesen", (b) => toggleSpeak(id, text(), (on) => {
      b.classList.toggle("playing", on); b.setIcon(on ? "stop-fill" : "play"); b.setAttribute("aria-label", on ? "Vorlesen stoppen" : "Vorlesen");
    })));
  }
  const redo = actionButton("arrow-clockwise", "Neu antworten", (b) => redoMenu(chatObj, b));
  redo.className = "redo";
  row.append(redo);
  /* Abgebrochene oder am Limit gekappte letzte Antwort: ein Tipp schreibt weiter, ohne „weiter“ zu tippen */
  if (m.partial && chatObj.messages[chatObj.messages.length - 1] === m) {
    const go = el("button.goon", { type: "button", text: "Weiterschreiben" });
    go.addEventListener("click", () => { go.remove(); delete m.partial; persist(chatObj); onSubmit(null, { q: "weiter", cfg: { choice: S.choice, think: S.think, effort: S.effort, web: S.web } }); });
    node.insertBefore(go, meta);
  }
  /* Code kopieren: Knopf in der Kopfzeile jedes Codeblocks */
  for (const cb of node.querySelectorAll(".cb")) {
    const head = cb.querySelector(".cbh");
    if (!head || head.querySelector(".ccopy")) continue;
    const b = el("button.ccopy", { type: "button", "aria-label": "Code kopieren" });
    b.innerHTML = icon("document-on-document");
    b.addEventListener("click", async () => {
      if (!(await copyText(cb.querySelector("pre").textContent))) return;
      b.innerHTML = icon("checkmark"); setTimeout(() => { b.innerHTML = icon("document-on-document"); }, 1500);
    });
    head.append(b);
  }
  node.insertBefore(row, meta);
  if (/^\s*#{1,3}\s*Zusammenfassung\b/i.test(m.content)) node.insertBefore(summaryButton(m, chatObj), row);
  for (const memo of m.memo || []) node.insertBefore(memoCard(memo, { memory, changed: () => { if (memo.state === "zurückgenommen" && !chatObj.temp) notiere({ art: "merken zurück", text: `Wollte nicht, dass das gemerkt wird: ${memo.text}` }); persist(chatObj); }, project: () => projects.memApi(chatObj.project) }), row);
  for (const im of m.images || []) node.insertBefore(imageCard(im), row);
  for (const p of m.pdf || []) node.insertBefore(pdfCard(p, () => persist(chatObj)), row);
  /* Modell rechts in derselben Zeile; Hinweise (abgebrochen …) und die aufgeklappte Fassung stehen darunter */
  if (meta) { const ms = meta.querySelector(".ms"); meta.classList.toggle("lang", !!ms && ms.textContent.includes(" · ")); row.append(meta); }
  return node;
}
function summaryButton(m, chatObj) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "act-btn save-sum";
  const mark = () => {
    const p = m.savedTo && projects.get(m.savedTo);
    b.innerHTML = `<svg class="ic"><use href="#sf-${p ? "checkmark" : "folder"}"/></svg><span></span>`;
    b.lastChild.textContent = p ? `Gespeichert in ${p.name}` : "Als Zusammenfassung ins Projekt";
  };
  b.addEventListener("click", async () => {
    await projects.ready;
    projects.saveAnswer(m.content, chatObj.project, (pid) => { m.savedTo = pid; persist(chatObj); mark(); });
  });
  mark(); projects?.ready.then(mark);
  return b;
}
export function add(cls, html) {
  $("empty")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${cls}`;
  el.innerHTML = html;
  chat.appendChild(el);
  return el;
}

/* Text der vorigen Antwort fürs PDF: ohne Gedanken, Widgets und Karten, die auf Papier nichts zeigen */
const lastText = (list) => ([...list].reverse().find((m) => m.role === "assistant" && !m.pending && m.content?.trim())?.content || "")
  .replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/^[ \t]*```(?:widget|karten)[^\n]*\n[\s\S]*?^[ \t]*```[ \t]*$/gm, "").trim();

/* Lange Chats schon nach der Antwort verdichten, während du liest: die nächste Frage muss dann nicht darauf warten */
const squeezes = new Map();
function squeezeAhead(c) {
  const range = !c.temp && workerOn() && !squeezes.has(c) && due(c);
  if (!range) return;
  const view = { summary: c.summary, messages: c.messages.slice() };
  squeezes.set(c, compact({ ask, params: params(HELPER, false), chat: view, range })
    .then((cost) => { if (!S.chats.includes(c)) return; c.summary = view.summary; c.ahead = cost; persist(c); }, () => {})
    .finally(() => squeezes.delete(c)));
}

/* Streaming: höchstens ein Neuzeichnen pro Bild, sonst ruckelt es */
let raf = 0;
const dirty = new Set();             /* Antworten, die im nächsten Bild neu gezeichnet werden (mehrere Chats können parallel laufen) */
/* Beim Streamen wird nur der Teil nach dem letzten fertigen Absatz neu gezeichnet; fertige Absätze kommen einmal dazu.
   Ein offener Block (Code, Zeichnung, Widget, Karten) wächst an Ort und Stelle weiter, statt in jedem Bild neu zu entstehen.
   So bleibt die Arbeit pro Bild gleich klein, egal wie lang die Antwort wird. */
const FENCE = /^[ \t]*```([a-zA-Z]*)[^\n]*\n/;
function paintInto(box, t, r) {
  if (t.includes("<think>")) t = t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
  let s = box._s;
  if (!s || !box.contains(s.head) || t.length < s.cut) {
    box.innerHTML = '<div class="sx sx-k"></div><div class="sx sx-h"></div><div class="sx sx-t"></div>';
    const [k, head, tail] = box.children;
    s = box._s = { k, head, tail, cut: 0, r: null, f: null };
  }
  if (r !== s.r) { s.k.innerHTML = thinkBox(r); s.r = r; }
  const settle = (to) => { if (to > s.cut) { s.head.insertAdjacentHTML("beforeend", render(t.slice(s.cut, to))); s.cut = to; } };
  for (;;) {
    const rest = t.slice(s.cut), m = FENCE.exec(rest);
    if (m) {                                         /* wir stehen am Anfang eines Blocks */
      const end = rest.indexOf("```", m[0].length);
      if (end < 0) { drawOpen(s, m[1].toLowerCase(), rest.slice(m[0].length)); return; }
      s.f = null; s.tail.textContent = ""; settle(s.cut + end + 3); continue;
    }
    const at = rest.search(/^[ \t]*```/m);
    if (at > 0) { s.tail.textContent = ""; settle(s.cut + at); continue; }   /* Text davor ist fertig */
    if (at === 0) { s.tail.textContent = ""; return; }       /* erst die drei Striche, die Sprache fehlt noch */
    const par = rest.lastIndexOf("\n\n");
    if (par > 0 && !rest.includes("```") && !openMath(rest.slice(0, par))) settle(s.cut + par + 2);
    break;
  }
  s.tail.innerHTML = render(t.slice(s.cut), true);
}
/* Offener Block: nur das Neue kommt dazu */
function drawOpen(s, lang, code) {
  const dia = widgetsOn() && /^\s*(<\?xml|<svg[\s>])/i.test(code), kind = dia ? "dia" : lang === "widget" && widgetsOn() ? "widget" : lang === "karten" ? "karten" : "code";
  let f = s.f;
  if (!f || f.kind !== kind) {
    f = s.f = { kind, n: 0, at: 0 };
    s.tail.innerHTML = kind === "code" ? codeShell(lang) : kind === "dia" ? '<img class="dia" alt="">' : kind === "widget" ? "" : '<div class="kdeck wait">Erstellt Karteikarten …</div>';
    /* Bis etwas zu sehen ist, regnet es: beim Widget bis zum Schluss, bei der Zeichnung bis zum ersten sichtbaren Stand */
    if (kind === "widget" || kind === "dia") { f.w = regen({ cls: "spaet", text: kind === "widget" ? "Baut ein Widget" : "" }); s.tail.append(f.w.el); }
  }
  if (kind === "code") {
    const pre = s.tail.querySelector("pre"), last = Math.max(0, code.lastIndexOf("\n"));   /* fertige Zeilen stehen fest, die letzte wächst */
    f.live?.remove();
    if (last > f.n) { pre.insertAdjacentHTML("beforeend", codeLine(code.slice(f.n, last), lang)); f.n = last; }
    f.live = document.createElement("span"); f.live.innerHTML = codeLine(code.slice(f.n).replace(/\n?`*$/, ""), lang); pre.append(f.live);
    const ln = s.tail.querySelector(".ln"); if (ln) ln.dataset.n = lineNums(code.replace(/\n?`*$/, ""));
  } else if (kind === "widget") {
    const n = code.split("\n").length;
    if (n !== f.n) { f.n = n; f.w.text(`Baut ein Widget · ${n} ${n === 1 ? "Zeile" : "Zeilen"}`); }
  } else if (kind === "dia") {
    const img = s.tail.firstChild, now = performance.now();
    if (!img.style.aspectRatio) { const q = diaRatio(code); if (q) { img.style.aspectRatio = q; f.w?.form(q); } }
    if (now - f.at < 160 || f.busy) return;          /* höchstens sechs neue Stände je Sekunde */
    const src = diaSrc(code); if (!src || src === f.src) return;
    /* erst fertig laden, dann tauschen: sonst blitzt es */
    f.at = now; f.src = src; f.busy = true;
    const next = new Image(); next.src = src;
    next.decode().then(() => { if (!img.isConnected) return; img.src = src; if (f.w && /<(path|rect|circle|ellipse|line|poly|text|use)/i.test(code)) { f.w.weg(); f.w = null; } }, () => {}).finally(() => { f.busy = false; });
  }
}
function paint(el, text, th) {
  el._p = [text, th]; dirty.add(el);
  if (!raf) raf = requestAnimationFrame(() => {
    raf = 0; let shown = false;
    for (const e of dirty) {
      const [t, r] = e._p, box = e._rb || e;
      if (t) paintInto(box, t, r);
      else if (box._s || !box.firstChild) { box._s = null; box.replaceChildren(...(e._rb ? [] : [thinking("denkt nach …")])); }
      if (e.isConnected) shown = true;
    }
    dirty.clear();
    if (shown) toBottom();
  });
}

/* Antworten gehören ihrem Chat: Du kannst wechseln, ein anderer Chat läuft parallel weiter. */
export const jobs = new Map();              /* Chat → laufende Antwort */
export function setBusy() {
  S.busy = !!S.cur && jobs.has(S.cur); arbeitet("chat", jobs.size > 0);
  renderList();   /* Ladekreis in der Chatliste */
  markSend();
  syncSend(); keepAwake(); syncUpd();
}
/* Update-Zeile erst, wenn keine Antwort mehr läuft: Neu laden würde sie abbrechen */
export function syncUpd() { const l = document.querySelector(".updline"); if (l) l.hidden = !l.dataset.ready || jobs.size > 0; }
/* Solange etwas läuft, bleibt der Bildschirm an: Sperren würde die Verbindung kappen */
let wake = null;
export async function keepAwake() {
  try {
    if (![...jobs.values()].some((j) => !j.bg)) { wake?.release().catch(() => {}); wake = null; return; }   /* Hintergrund-Aufträge laufen beim Worker weiter, auch bei gesperrtem Bildschirm */
    if (wake || document.visibilityState !== "visible" || !navigator.wakeLock) return;
    wake = await navigator.wakeLock.request("screen");
    wake.addEventListener("release", () => { wake = null; });
  } catch { wake = null; }
}
/* item: eine Nachricht aus der Warteschlange (Text und Einstellungen von damals); sonst gilt das Eingabefeld */
let sentAt = 0;   /* der Senden-Knopf wird sofort zum Stopp: ein Doppeltipp soll die Antwort nicht abbrechen */
export async function onSubmit(e, item = null) {
  e?.preventDefault();
  if (!item) {
    if (dictation.recording()) { dictation.finish(true); return; }
    if (!S.busy && !input.value.trim() && !pending().length) { dictation.start(); return; }   /* leerer Kreis mit Wellen-Symbol: diktieren */   /* der Pfeil beendet die Aufnahme und sendet das Abgeschriebene */
    if (S.busy) {
      const t = input.value.trim();
      if (t) enqueue(t);
      else if (Date.now() - sentAt > 400) { const l = qOf(S.cur); if (l) { l.paused = true; keepQueue(); } jobs.get(S.cur)?.abort.abort(); }
      return;
    }
  }
  if (!item && S.editing && S.editing.chat === S.cur && !S.busy) {
    const c = S.cur, q = input.value.trim(); if (!q || !getKey() || blocked()) { if (q && !getKey()) needWorker(); return; }
    const before = S.editing.before; stopEdit(false); setInput(before);
    return onSubmit(null, { q, cfg: { choice: S.choice, think: S.think, effort: S.effort, web: S.web }, redo: c });
  }
  await ready;
  if (item?.redo && (S.busy || item.redo !== S.cur || !lastPair(S.cur))) return;
  if (S.busy) { if (item) { const l = qOf(S.cur); l?.items.unshift(item); keepQueue(); renderQueue(); } return; }   /* Sammel-Nachricht wieder einreihen */
  let q = item ? item.q : input.value.trim();
  const started = skills.get(ctx().skill);
  if (!q && started && !S.cur && ctx().files.length) q = started.opener || `Starte den Skill „${started.name}“.`;
  if (!q) return;
  if (!getKey()) { needWorker(); return; }
  if (blocked()) return;
  await Promise.all([skills.ready, projects.ready, memory.ready]);
  const project = projects.context(ctx());
  const used = (await Promise.all([...new Set([...ctx().files, ...(project?.files || [])])].map((id) => load(id)))).filter(Boolean);
  if (S.busy) return;
  const size = used.reduce((n, r) => n + tokens(r), project?.tokens || 0);
  if (size > MAX_CONTEXT) {
    const from = projects.label(ctx());
    add("error", esc(`Zu viel auf einmal: ${num(size)} Tokens, möglich sind ${num(MAX_CONTEXT)}. ${from ? `Nimm Dateien oder Zusammenfassungen aus dem Projekt „${from.name}“ oder entferne einen Anhang.` : "Entferne einen Anhang."}`));
    toBottom(true); return;
  }
  /* Ab hier gehört die Antwort diesem Chat, auch wenn du ihn gleich verlässt */
  let here = S.cur;
  if (!here) {
    const d = S.draft, sk = skills.get(d.skill), fname = recs.get(d.files[0])?.name;
    const title = sk && q === (sk.opener || `Starte den Skill „${sk.name}“.`) ? [sk.name, fname].filter(Boolean).join(": ") : q;
    here = S.cur = { id: Date.now().toString(36), title: title.slice(0, 48), ts: Date.now(), messages: [], files: d.files, att: 1, ...(d.noMem ? { noMem: true } : {}), ...(d.skill ? { skill: d.skill } : {}), ...(d.loaded ? { loaded: d.loaded } : {}), ...(d.dismissed ? { dismissed: d.dismissed } : {}), ...(d.project ? { project: d.project } : {}), ...(S.temp ? { temp: true } : {}) };
    if (!S.temp) S.chats.unshift(here);
    S.draft = { files: [] };
  }
  delete here.error; delete here.unread; delete here.archived; delete here.archivedAt;   /* wer weiterschreibt, holt den Chat aus dem Archiv */
  if (!item) { delete S.texts[here.id]; delete S.texts.new; keepTexts(); }
  const incog = !!here.temp, cfg = item?.cfg || { choice: S.choice, think: S.think, effort: S.effort, web: S.web };   /* gilt für diese Antwort, auch wenn du danach umstellst */
  if (!item) { input.value = ""; fit(); markSend(); sentAt = Date.now(); }
  renderList(); markTemp();
  S.coach.render();
  stopSpeaking();
  /* Neu antworten: altes Paar erst jetzt ersetzen, nach allen Prüfungen. Bei Fehler kommt es zurück. */
  let old = null;
  if (item?.redo) {
    old = here.messages.splice(-2, 2);
    const mine = [...chat.querySelectorAll(".msg.user")].pop();
    if (mine) { if (mine.previousElementSibling?.classList.contains("swl")) mine.previousElementSibling.remove(); while (mine.nextSibling) mine.nextSibling.remove(); mine.remove(); }
  }
  /* Für die Lernschleife: Rückmeldung zur letzten Antwort kurz notieren (nur auf dem Gerät, kostet nichts) */
  if (!here.temp && !here.noMem) {
    const [u, a] = old || here.messages.slice(-2), rest = { skill: here.skill, unterlagen: !!(here.files?.length || project) };
    if (u?.role === "user" && a?.role === "assistant" && a.content) {
      if (old) notiere(u.content === q ? { art: "neu", frage: q, antwort: a.content, ...rest } : { art: "frage geändert", frage: u.content, antwort: a.content, text: `Neue Fassung der Frage: ${q}`, ...rest });
      else if (klingtNachRueckmeldung(q)) notiere({ art: "korrektur", frage: u.content, antwort: a.content, text: q, ...rest });
    }
  }
  const lastBot = [...here.messages].reverse().find((m) => m.role === "assistant" && !m.pending);
  /* Neue Anhänge gehen mit dieser Frage in die Nachricht; die Eingabe ist danach leer */
  const files = pending(here), asked = { role: "user", content: q, ts: Date.now(), ...(files.length ? { files } : {}) };
  const userEl = add("user", esc(q));
  showSent(userEl, asked);
  if (lastBot && modelOf(lastBot) && modelOf(lastBot) !== cfg.choice) userEl.before(switchLine(cfg.choice, modelOf(lastBot)));
  const bot = add("bot", ""), run = runStatus(bot, "Denkt nach");
  S.stick = true; toBottom(true);
  const answer = { role: "assistant", content: "", pending: true, ts: Date.now() };
  const view = { summary: here.summary, messages: here.messages.slice() };   /* Verlauf ohne die neue Frage */
  here.messages.push(asked, answer);
  renderFiles(); markSend();
  /* Über den Worker als Hintergrund-Auftrag (nicht im Inkognito-Chat: der Auftrag läge sonst zwei Tage beim Worker) */
  const bg = bgOn() && !incog, bgIds = [];
  const job = { chat: here, bot, run, abort: new AbortController(), hidden: false, old, bg };
  jobs.set(here, job); setBusy();
  persist(here);
  let out = "", reas = "", tThink = 0, cut = false, compacted = null, saved = performance.now(), clean = false;
  const sources = new Map(), totals = {}, loadedNow = [], memos = [], pdfs = [], images = [];
  let searched = false, by = "", spare = false;      /* by = welches Modell wirklich geantwortet hat */
  const t0 = performance.now(); let first = 0;
  const extra = () => ({ sources: [...sources.values()], searches: totals.searches, skills: loadedNow, compacted, memos, pdfs, images, searched, spare });
  const done = (more) => finish({ job, answer, q, out, t0, first, usage: totals, reas, tThink, cut, extra: extra(), cfg, ...more });
  try {
    await whenRead(used, job.abort.signal, (n, of) => { run.set("Liest Seiten"); run.note(`${n} von ${of}`); });
    run.set("Denkt nach");
    const material = contextText(used), active0 = () => [here.skill, ...(here.loaded || [])].map((id) => skills.get(id)).filter(Boolean);
    /* Lange Chats: Älteres einmal zusammenfassen. Klappt das nicht, gehen die letzten Nachrichten mit. */
    let squeezeFailed = false;
    if (squeezes.has(here)) {                        /* läuft gerade noch im Hintergrund */
      run.set("Verdichtet den Verlauf"); await squeezes.get(here); run.set("Denkt nach");
      if (job.abort.signal.aborted) throw new DOMException("Abgebrochen", "AbortError");
    }
    if (here.ahead != null) {                        /* schon nach der letzten Antwort erledigt */
      compacted = here.ahead; delete here.ahead; view.summary = here.summary; answer.squeezed = true;
      if (S.cur === here && userEl.isConnected) userEl.before(squeezeLine());
      persist(here);
    }
    const range = due(view);
    if (range) {
      run.set("Verdichtet den Verlauf");
      try {
        compacted = await compact({ ask, params: params(HELPER, false), chat: view, range, signal: job.abort.signal });
        here.summary = view.summary;
        answer.squeezed = true;
        if (S.cur === here && userEl.isConnected) userEl.before(squeezeLine());
        persist(here);
        run.set("Denkt nach");
      } catch (e) {
        if (job.abort.signal.aborted) throw e;
        squeezeFailed = true;
      }
    }
    if (!here.viz && (wantsViz(q) || active0().length)) here.viz = true;
    const past = pastContext(view, squeezeFailed);
    const active = active0();
    const onDemand = skills.onDemand(active.map((s) => s.id), (s) => {
      if (here.skill) (here.loaded ||= []).push(s.id); else here.skill = s.id;
      loadedNow.push(s.name); S.coach.render();
    });
    /* Bilder, die in ein PDF dürfen: früher erzeugte, hochgeladene Fotos, in diesem Zug erzeugte */
    const bytesUrl = (d) => { let s = ""; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192)); return `data:image/jpeg;base64,${btoa(s)}`; };
    const earlier = [...here.messages.flatMap((m) => m.images || []).map((im) => ({ title: im.title, url: async () => im.url })),
      ...used.filter((r) => r.kind === "foto" && r.docs[0]?.data).map((r) => ({ title: r.name, url: async () => bytesUrl(r.docs[0].data) }))];
    const pool = () => [...earlier, ...images.map((im) => ({ title: im.title, url: async () => im.url }))];
    /* Unterlagen stehen vorn: der Anbieter merkt sich den gleichen Anfang, Folgefragen zum selben PDF starten schneller und billiger.
       Claude und Qwen brauchen dafür eine ausdrückliche Marke, die anderen machen es von selbst. */
    const front = [SYSTEM, `Heute ist ${new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`, material].filter(Boolean).join("\n\n");
    const system = [incog || here.noMem ? "" : memory.prompt({ project: projects.memApi(here.project), skills: active.map((s) => s.id) }),
      ...active.map((s) => `Aktiver Skill „${s.name}“. Seine Anleitung gilt in diesem Chat und geht der allgemeinen Kürze vor:\n\n${s.body}`),
      project?.prompt, onDemand.prompt, widgetsOn() ? (here.viz ? WIDGET_PROMPT : VIZ_SHORT) : "", incog ? "" : KARTEN_PROMPT, incog ? "" : "Kalender: Mit kalender_lesen siehst du Termine und Fristen des Nutzers, mit termin_anlegen und frist_anlegen trägst du etwas ein, aber nur, wenn er darum bittet oder zugestimmt hat.", earlier.length ? `Bilder in diesem Chat (für pdf_erstellen mit ![Beschriftung](bild:N) einbaubar): ${earlier.map((x, i) => `${i + 1} = ${x.title}`).join("; ")}.` : "", past.note].filter(Boolean).join("\n\n");
    S.coach.touch();
    const blick = blickTools(used, { onCost: (d) => { totals.cost = (totals.cost || 0) + d; }, note: (t) => run.note(t), signal: job.abort.signal });
    const tools = [...onDemand.tools, ...blick, ...(project?.tools || []), ...(incog ? [] : kal.tools()), pdfTool((p) => pdfs.push(p), pool, () => lastText(view.messages)), formTool((p) => pdfs.push(p)), imageTool((im) => { images.push(im); return earlier.length + images.length; }, (c) => { totals.cost = (totals.cost || 0) + c; }, job.abort.signal, (ratio) => { const w = regen({ ratio, cls: "bild" }); bot.append(w.el); if (S.cur === here) toBottom(); return w; }), ...firecrawlTools(job.abort.signal), ...(incog || here.noMem ? [] : memory.tools((m) => memos.push(m), proposed(), { project: projects.memApi(here.project) })),
      ...(incog ? [] : searchTool({ chats: () => S.chats, current: () => here }, () => { searched = true; }))];
    /* Merken lassen (nur Claude und Qwen brauchen Marken): Anleitung und Verlauf bis zu dieser Frage. Die nächste Frage und Folgerunden
       mit Werkzeugen lesen sie dann aus dem Speicher: schneller am ersten Wort und zu einem Bruchteil des Preises. */
    const marks = /^(anthropic|qwen)\//.test(MODELS[cfg.choice]?.slug || ""), mark = (text) => ({ type: "text", text, cache_control: { type: "ephemeral" } });
    const asking = item && !item.redo ? `${QUEUE_NOTE}\n\n${q}` : q;
    const askHere = bg ? (body, onChunk, signal) => askBg(body, onChunk, signal, true, (id) => {
      bgIds.push(id); answer.content = out;
      answer.job = { id, base: out.length, model: cfg.choice }; persist(here);   /* nach einem Neustart der App: resumeJobs */
    }) : ask;
    await converse({ ask: askHere, tools, totals, signal: job.abort.signal,
      onRound: () => { if (out) out += "\n\n"; if (reas) reas += "\n\n"; run.set("Denkt nach"); },
      onTool: (name) => run.set(toolLabel(name)),
      onWrite: (name, n) => { run.set(toolLabel(name)); if (n > 200) run.note(`${num(Math.round(n / 100) * 100)} Zeichen`); },
      body: { ...params(cfg.choice, cfg.think, cfg.effort), messages: [{ role: "system", content: !marks ? [front, system].filter(Boolean).join("\n\n")
          : (material.length > 6000 ? [front, system] : [[front, system].filter(Boolean).join("\n\n")]).filter(Boolean).map(mark) }, ...past.messages, { role: "user", content: marks ? [mark(asking)] : asking }],
        max_tokens: cfg.think ? LIMIT_THINK : LIMIT, tools: [...(cfg.web ? [WEB_TOOL] : []), ...((cfg.web || LINK.test(q)) && !fcKey() ? [FETCH_TOOL] : [])], session_id: here.id },
      onChunk: (j) => {
      for (const a of j.choices?.[0]?.delta?.annotations || j.choices?.[0]?.message?.annotations || []) {
        const c = a?.url_citation; if (c?.url && !sources.has(c.url)) sources.set(c.url, { url: c.url, title: c.title || "" });
      }
      if (j.choices?.[0]?.finish_reason === "length") cut = true;
      if (j.model && !by) { by = j.model; spare = /^deepseek\//.test(by) && !/^deepseek\//.test(MODELS[cfg.choice]?.slug || ""); }
      const dl = j.choices?.[0]?.delta || {};
      let r = typeof dl.reasoning === "string" ? dl.reasoning : "";
      if (!r && Array.isArray(dl.reasoning_details)) r = dl.reasoning_details.map((x) => x?.text || x?.summary || "").join("");
      if (r) { if (!tThink) tThink = performance.now(); run.set("Denkt nach"); reas += r; if (!out) paint(bot, "", reas); }
      const d = dl.content || "";
      if (d) {
        if (!first) first = performance.now();
        run.set("Schreibt Antwort");
        out += d; answer.content = out; paint(bot, out, reas);
        if (performance.now() - saved > 2000) { saved = performance.now(); persist(here); }   /* Teilantwort sichern, falls die App endet */
      }
    } });
    if (!out.trim() && images.length) out = "Das Bild liegt bereit.";
    if (!out.trim() && pdfs.length) out = "Das PDF liegt bereit.";
    if (!out.trim() && memos.length) out = "Dazu habe ich einen Vorschlag:";
    if (!out.trim()) throw new Error("Das Modell hat nichts geantwortet. Anderes Modell versuchen.");
    done({}); clean = true;
  } catch (err) {
    const stopped = err?.name === "AbortError" || job.abort.signal.aborted;
    if (stopped) done({ stopped: true });
    else if (out.trim()) done({ broken: String(err?.message || err) });   /* Verbindung weg, aber Text da: behalten */
    else fail(job, answer, q, err);
  } finally {
    run.stop();
    for (const id of bgIds) wFetch(`/job/${id}`, { method: "DELETE", keepalive: true }).catch(() => {});   /* fertig: beim Worker aufräumen */
    jobs.delete(here); setBusy();
    const l = qOf(here); if (l && !clean && !l.now) { l.paused = true; keepQueue(); }
    setTimeout(() => drain(here), 0);
  }
}

/* Frage und unfertige Antwort wieder entfernen; die Frage steht danach wieder im Eingabefeld des Chats */
function giveUp(job, answer, q) {
  const c = job.chat, i = c.messages.indexOf(answer);
  if (job.old) {                     /* Neu antworten ohne Ergebnis: alte Frage und Antwort bleiben */
    if (i > 0) c.messages.splice(i - 1, 2, ...job.old);
    persist(c); jobs.delete(c);
    if (S.cur === c) openChat(c.id); else renderList();
    return;
  }
  if (i > 0) c.messages.splice(i - 1, 2);
  if (!c.temp) { S.texts[c.id] = q; keepTexts(); }
  if (S.cur === c) {
    const mine = job.bot.previousElementSibling;
    job.bot.remove(); if (mine?.classList.contains("user")) mine.remove();
    input.value = q; fit();
    if (!c.messages.length && !c.temp && S.chats.includes(c)) {      /* leerer Chat nach Fehler: gar nicht erst anlegen */
      S.chats = S.chats.filter((x) => x !== c); S.vault.remove(c.id, S.chats).catch(() => {});
      S.cur = null; S.draft = { files: c.files, ...(c.skill ? { skill: c.skill } : {}), ...(c.loaded ? { loaded: c.loaded } : {}), ...(c.dismissed ? { dismissed: c.dismissed } : {}), ...(c.project ? { project: c.project } : {}) };
      delete S.texts[c.id]; S.texts.new = q; keepTexts(); markTemp(); S.coach.render(); renderFiles(); renderList();
      return;
    }
  } else c.unread = true;
  persist(c); renderList(); if (S.cur === c) renderFiles();
}
function fail(job, answer, q, err) {
  if (job.dead) return;
  const c = job.chat, msg = String(err?.message || err);
  const text = job.hidden && /load failed|network|fetch|connection|offline/i.test(msg)
    ? "Die Verbindung ist abgerissen, als Yún im Hintergrund war. Deine Frage steht wieder im Eingabefeld."
    : `Fehler: ${msg}`;
  const visible = S.cur === c;
  giveUp(job, answer, q);
  if (visible) {
    const box = add("error", `<span>${esc(text)}</span>`);
    if (input.value.trim()) box.append(el("button.retry", { type: "button", text: "Nochmal", onclick: () => { box.remove(); $("form").requestSubmit(); } }));
    toBottom(true);
  } else { c.error = text; persist(c); }
}

/* Was schon vorgeschlagen wurde, fragt Yún nicht noch einmal */
const memosIn = () => S.chats.flatMap((c) => c.messages.flatMap((m) => m.memo || []));
const proposed = () => memosIn().filter((m) => m.state !== "gemerkt").map((m) => m.text);
function finish({ job, answer, q, out, t0, first, usage, stopped = false, reas = "", tThink = 0, cut = false, extra = {}, cfg, broken = "" }) {
  const c = job.chat, bot = job.bot;
  dirty.delete(bot);
  if (job.dead) return;
  if (stopped && !out.trim()) { giveUp(job, answer, q); return; }
  const end = performance.now(), parts = [MODELS[cfg.choice]?.name || cfg.choice];
  if (cfg.think) parts.push(`Nachdenken ${EFFORTS.find((e) => e.key === levelFor(cfg.choice, cfg.effort))?.label.toLowerCase() || ""}`.trim());
  if (first) parts.push(`Erstes Wort nach ${((first - t0) / 1000).toFixed(1)} s`);
  /* completion_tokens enthält auch das Nachdenken: Tempo darum ab dem ersten Gedanken messen, nicht erst ab dem ersten Wort */
  const from = tThink || first;
  if (usage?.completion_tokens && from && end - from > 300) parts.push(`${Math.round(usage.completion_tokens / ((end - from) / 1000))} Token/s`);
  if (usage?.reasoning_tokens) parts.push(`${num(usage.reasoning_tokens)} von ${num(usage.completion_tokens)} Tokens gedacht`);
  parts.push(`gesamt ${((end - t0) / 1000).toFixed(1)} s`);
  if (extra.searches) parts.push(`${extra.searches} ${extra.searches === 1 ? "Websuche" : "Websuchen"}`);
  if (typeof usage?.cost === "number") parts.push(cents(usage.cost * 100));
  if (cut) parts.push("am Längenlimit abgebrochen, schreib „weiter“");
  if (broken) parts.push(job.hidden ? "unterbrochen, als Yún im Hintergrund war · schreib „weiter“" : "unterbrochen · schreib „weiter“");
  if (stopped) parts.push("gestoppt");
  if (extra.spare) parts.push(`${MODELS[cfg.choice]?.short || "Modell"} ausgefallen, DeepSeek hat geantwortet`);
  if (extra.skills?.length) parts.push(`Skill geladen: ${extra.skills.join(", ")}`);
  if (typeof extra.compacted === "number") parts.push(`Verlauf verdichtet (${cents(extra.compacted)})`);
  if (extra.searched) parts.push("Alte Chats durchsucht");
  const meta = parts.join(" · ");
  creditSoon();
  const st = job.run?.result(), stepInfo = st ? { steps: st.list, stepsSec: st.sec } : {};
  const sec = reas && tThink ? Math.max(1, Math.round(((first || end) - tThink) / 1000)) : 0;
  delete answer.pending; delete answer.job;
  Object.assign(answer, { content: out, model: cfg.choice, meta, ...(broken || cut ? { partial: true } : {}), ...stepInfo, ...(reas ? { think: reas, thinkSec: sec } : {}), ...(extra.sources?.length ? { sources: extra.sources } : {}), ...(extra.memos?.length ? { memo: extra.memos } : {}), ...(extra.pdfs?.length ? { pdf: extra.pdfs } : {}), ...(extra.images?.length ? { images: extra.images } : {}) });
  for (const p of extra.pdfs || []) prebuild(p);   /* bis du tippst, ist das PDF meist schon fertig */
  c.ts = Date.now();
  const visible = S.cur === c;
  if (!visible || !chatShown()) c.unread = true;       /* fertig, während du woanders warst: blauer Punkt */
  /* Gehört der Chat zu einem Projekt, landen Zusammenfassung und erstellte PDFs von selbst dort */
  const pid = !c.temp && c.project && projects.get(c.project) ? c.project : null, filed = [];
  if (pid && /^\s*#{1,3}\s*Zusammenfassung\b/i.test(out)) filed.push(projects.autoSave(pid, out).then((ok) => {
    if (ok) answer.savedTo = pid;
    /* Nach der Nachbereitung bleibt nur der Text: Vorlesungs-PDFs dieses Chats werden gelöscht (Fotos bleiben) */
    if (ok && !cut && !broken && !stopped && [c.skill, ...(c.loaded || [])].includes("nachbereitung")) return dropMaterial(c, pid).then((names) => {
      if (names.length) answer.meta = [answer.meta, `${names.length === 1 ? names[0] : `${names.length} Dateien`} gelöscht, Zusammenfassung bleibt`].filter(Boolean).join(" · ");
    });
  }));
  if (pid) for (const p of extra.pdfs || []) if (!p.form && p.text) filed.push(projects.autoSave(pid, p.text, "pdf", p.title));
  if (!c.temp && !c.named && c.messages.length === 2 && c.title === q.slice(0, 48) && !stopped && !broken) { c.named = true; autoTitle(c, q, out); }
  const tail = () => {
    persist(c); renderList();
    if (visible && S.cur === c) { finishBot(bot, answer); decorate(bot, answer, c); if (!stopped && !broken && job.run?.tropfen) ausklang(bot, job.run.tropfen); S.coach.render(); markTemp(); toBottom(); }
  };
  (filed.length ? Promise.allSettled(filed).then(tail) : Promise.resolve(tail())).then(() => { if (!stopped && !broken) squeezeAhead(c); });
}
/* Vorlesungsmaterial nach der Nachbereitung entfernen: aus dem Chat, aus dem Projekt und, wenn nichts anderes es braucht, vom Gerät */
async function dropMaterial(c, pid) {
  const ids = [], names = [];
  for (const id of c.files || []) {
    const r = await load(id).catch(() => null);
    if (r?.kind !== "pdf") continue;   /* nur Vorlesungs-PDFs; Fotos, ZIPs und nicht Lesbares bleiben */
    ids.push(id); if (r?.name) names.push(r.name);
  }
  if (!ids.length) return [];
  detach(c, ids);
  const p = projects.get(pid);
  if (p?.files?.some((f) => ids.includes(f))) { p.files = p.files.filter((f) => !ids.includes(f)); await projects.save?.().catch(() => {}); }
  persist(c);
  const { dropUnused } = await import("./seitenleiste.js");
  await dropUnused(ids);
  renderFiles();
  return names;
}
/* Kurzer Titel vom günstigen Hilfsmodell; klappt es nicht, bleibt der Anfang der Frage */
async function autoTitle(c, q, a) {
  let t = "";
  try {
    await ask({ ...params(HELPER, false), max_tokens: 24, messages: [
      { role: "system", content: "Gib nur einen kurzen deutschen Titel für diesen Chat zurück: 2 bis 5 Wörter, ohne Anführungszeichen, ohne Punkt am Ende." },
      { role: "user", content: `Frage: ${q.slice(0, 1200)}\n\nAntwort: ${a.slice(0, 1200)}` }] },
    (j) => { t += j.choices?.[0]?.delta?.content || ""; });
  } catch { return; }
  t = t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/["„“*#]/g, "").replace(/[.!]+$/, "").trim().split("\n")[0].slice(0, 48);
  if (!t || c.title !== q.slice(0, 48) || !S.chats.includes(c)) return;
  c.title = t; persist(c); renderList(); S.tabs?.refresh();
}
/* Hintergrund-Antworten, die beim Beenden der App noch liefen: beim Worker weiterlesen und fertig eintragen */
export function resumeJobs() {
  if (!workerOn()) return;
  for (const c of S.chats) {
    const a = c.messages[c.messages.length - 1];
    if (a?.pending && a.job && !jobs.has(c)) resumeOne(c, a);
  }
}
async function resumeOne(c, answer) {
  const { id, base = 0, model } = answer.job, q = c.messages[c.messages.length - 2]?.content || "";
  const bot = document.createElement("div"); bot.className = "msg bot";
  const run = runStatus(bot, "Holt die Antwort ab"), job = { chat: c, bot, run, abort: new AbortController(), hidden: false, old: null, bg: true };
  jobs.set(c, job); setBusy();
  if (S.cur === c && !bot.isConnected) { chat.appendChild(bot); toBottom(true); }
  let out = (answer.content || "").slice(0, base), reas = "", cut = false, tool = false, cost = null, err = null;
  const sources = new Map();
  try {
    await resumeJob(id, (j) => {
      const ch = j.choices?.[0] || {}, dl = ch.delta || {};
      for (const x of dl.annotations || []) { const u = x?.url_citation; if (u?.url && !sources.has(u.url)) sources.set(u.url, { url: u.url, title: u.title || "" }); }
      if (ch.finish_reason === "length") cut = true;
      if (dl.tool_calls?.length || ch.finish_reason === "tool_calls") tool = true;
      if (typeof j.usage?.cost === "number") cost = j.usage.cost;
      const r = typeof dl.reasoning === "string" ? dl.reasoning : "";
      if (r) reas += r;
      if (dl.content) { out += dl.content; answer.content = out; }
      run.set(dl.content ? "Schreibt Antwort" : "Denkt nach");
      paint(bot, out, reas);
    }, job.abort.signal);
  } catch (e) { err = e; }
  finally { run.stop(); jobs.delete(c); setBusy(); }
  const stopped = err?.name === "AbortError";
  if (err?.net && !stopped) {                           /* kein Netz: Antwort bleibt offen, später neu versuchen */
    if (bot.isConnected) bot.remove();
    const again = () => { removeEventListener("online", again); document.removeEventListener("visibilitychange", again); if (document.visibilityState === "visible") resumeJobs(); };
    addEventListener("online", again); document.addEventListener("visibilitychange", again);
    return;
  }
  if (!out.trim()) {                                    /* nichts angekommen: Frage zurück ins Eingabefeld, wie beim normalen Abbruch */
    c.messages.splice(-2, 2);
    if (q) { S.texts[c.messages.length ? c.id : "new"] ||= q; keepTexts(); }
    if (!stopped && err) c.error = `Fehler: ${err.message || err}`;
  } else {
    const parts = [MODELS[model]?.name || model || "Antwort", "im Hintergrund fertig geworden"];
    if (typeof cost === "number") parts.push(cents(cost * 100));
    if (cut) parts.push("am Längenlimit abgebrochen, schreib „weiter“");
    if (tool) parts.push("ein Werkzeug konnte ohne die App nicht laufen · schreib „weiter“");
    if (err && !stopped) parts.push("unterbrochen · schreib „weiter“");
    if (stopped) parts.push("gestoppt");
    delete answer.pending; delete answer.job;
    Object.assign(answer, { content: out, model, meta: parts.join(" · "), ...(cut || tool || (err && !stopped) ? { partial: true } : {}), ...(reas ? { think: reas } : {}), ...(sources.size ? { sources: [...sources.values()] } : {}) });
    c.ts = Date.now();
  }
  wFetch(`/job/${id}`, { method: "DELETE", keepalive: true }).catch(() => {});
  if (S.cur !== c || !chatShown()) c.unread = true;
  persist(c); renderList();
  if (S.cur === c) openChat(c.id);
}
/* Startcode dieses Moduls; app.js ruft ihn auf, wenn alle Module geladen sind (sonst stünden Abhängigkeiten noch nicht bereit) */
export function startStream() {
  chat.addEventListener("click", (e) => {
    const m = e.target.closest(".meta.more"); if (!m) return;
    m.setAttribute("aria-expanded", String(m.getAttribute("aria-expanded") !== "true"));
  });

  $("form").addEventListener("submit", (e) => onSubmit(e));
  addEventListener("yun:math", () => toBottom());   /* gesetzte Formeln sind höher als ihr Quelltext */
}
