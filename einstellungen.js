/* Yún: Einstellungen (Menü, Cloudflare, Modell- und Aufwandsauswahl, Guthaben, Schalter, Backup) */
import { getFile, putFile, listFiles, delFile } from "./files.js";
import { getKv, setKv, setKvQuiet } from "./db.js";
import { showArchiv } from "./archiv.js";
import { inhalt, ergaenzen } from "./papierkorb.js";
import { MODELS, READERS, SHOWN, params, HELPER, EFFORTS, extras, addExtra, dropExtra, lookupModel } from "./models.js";
import { openPage, closePage, backPage, el, icon, row, group, foot, field, confirmRow, anchorMenu } from "./ui.js";
import { loadCredit } from "./credit.js";
import { widgetsOn, toggleWidgets } from "./widgets.js";
import { esc } from "./markdown.js";
import { ask } from "./api.js";
import { workerOn, syncOn, bgOn, wUrl, cleanUrl, testWorker } from "./worker.js";
import { syncNow, syncReset } from "./sync.js";
import { createChatFind } from "./chatfind.js";
import { copyText } from "./artifacts.js";
import { stopSpeaking, configureSpeech } from "./voice.js";
import { fcKey, fcSet, fcValid } from "./firecrawl.js";
import { $, input, sheet, store, getReader, calm, memory, thinking, toBottom, chat, S } from "./state.js";
import { ready, warn, persist, renderList, setDrawer } from "./seitenleiste.js";
import { add, jobs, setBusy } from "./stream.js";
import { ctx, recs, load, cents, renderFiles, setFileSheet, detach } from "./anhaenge.js";
import { skills, projects, artifacts, cmenu, kal, kartei, tag } from "./dienste.js";

/* Menü */
function chatText(c) { return c.messages.map((m) => `${m.role === "user" ? "Ich" : "Yún"}: ${typeof m.content === "string" ? m.content : ""}`).join("\n\n"); }
export function setMenu(on) {
  $("menu").classList.toggle("on", on);
  if (on) {
    const pin = $("mPin"), proj = $("mProject");
    pin.querySelector("use").setAttribute("href", S.cur?.pinned ? "#sf-pin-slash" : "#sf-pin");
    pin.lastChild.textContent = S.cur?.pinned ? "Nicht mehr anpinnen" : "Anpinnen";
    const now = S.cur?.project && projects.list().find((p) => p.id === S.cur.project);
    proj.innerHTML = `${icon("square-stack")}<span>${now ? "Projekt ändern" : "Zu Projekt hinzufügen"}</span>`;
  }
  for (const id of ["mPin", "mFind", "mShare", "mRename", "mProject"]) $(id).disabled = !S.cur;
  $("delChat").disabled = !S.cur;
  $("mRename").disabled = !S.cur || S.busy; $("mProject").disabled = !S.cur || S.busy;
}

/* Modell und Schlüssel */
/* Kann Yún fragen? Nur über den Worker, der OpenRouter-Schlüssel liegt dort */
export const getKey = () => (workerOn() ? "worker" : "");
/* Öffnet die Einstellungen beim Abschnitt Cloudflare, wenn noch nichts verbunden ist */
export function needWorker() { setSheet(true); $("wkForm").scrollIntoView({ block: "center" }); $("wkUrl").focus(); }
/* Eigener Worker: Adresse und Token, Schalter für Abgleich und Hintergrund-Antworten */
function wkState(note = "") {
  const on = workerOn(), host = on ? new URL(wUrl()).hostname : "";
  $("wkGo").textContent = on ? "Token oder Adresse ändern" : "Prüfen und verbinden";
  $("wkUrl").placeholder = on ? host : "https://yun-worker.….workers.dev";
  $("syncBtn").setAttribute("aria-checked", String(syncOn())); $("bgBtn").setAttribute("aria-checked", String(bgOn()));
  $("syncBtn").disabled = $("bgBtn").disabled = $("wkDel").disabled = !on;
  $("wkState").textContent = note || (on ? `Verbunden mit ${host}. Token und Adresse bleiben nur auf diesem Gerät.` : "Yún fragt über deinen Cloudflare-Worker. Trag Adresse und Token ein. Der OpenRouter-Schlüssel liegt nur dort.");
}
export function setSheet(on) { if (on) { setFileSheet(false); closePage(); sheet.scrollTop = 0; } document.body.classList.toggle("sheet-open", on); if (on) { setDrawer(false); wkState(); fcState(); bkState(); creditState(); counts(); readerState(); } }
/* Anzahl rechts in den Zeilen, wie in den Einstellungen der Claude-App */
function counts() {
  const n = (id, k) => { $(id).textContent = k ? String(k) : ""; };
  n("projCount", projects.list().filter((p) => !p.uni && !p.archived).length); n("skillCount", skills.all().length); n("archCount", S.chats.filter((c) => c.archived).length);
}
/* Guthaben: nur beim Öffnen der Einstellungen abrufen; eine ältere Antwort überschreibt nie eine neuere */
let creditRun = 0;
async function creditState(quiet = false) {
  const run = ++creditRun, key = getKey();
  const show = (c) => { $("crLeft").textContent = c.left; $("crLeftSub").textContent = c.leftSub; $("crUsed").textContent = c.used; $("crUsedSub").textContent = c.usedSub; $("crState").textContent = c.note; };
  const empty = (sub, note = "") => show({ left: "–", leftSub: sub, used: "–", usedSub: sub, note });
  if (!key) return empty("Erst Cloudflare verbinden");
  if (!quiet) empty("Wird geladen …");
  try { const c = await loadCredit(); if (run === creditRun) show(c); }
  catch (e) { if (run === creditRun && !quiet) empty("Nicht abrufbar", e.status === 401 || e.status === 403 ? "OpenRouter lehnt den Schlüssel im Worker ab." : "Prüf die Verbindung und öffne die Einstellungen noch einmal."); }
}
/* OpenRouter bucht mit etwas Verzögerung: nach einer Antwort kurz warten, dann still neu laden; auch beim Zurückkehren in die App */
let creditTimer = 0;
export const creditSoon = (ms = 5000) => { clearTimeout(creditTimer); creditTimer = setTimeout(() => creditState(true), ms); };
export const toSettings = () => setSheet(true);
export function draggable(grab, el, shut) {
  let drag = null;
  grab.addEventListener("pointerdown", (e) => { if (drag || e.target.closest("button") || el.matches("body.wide .inline")) return; grab.setPointerCapture(e.pointerId); drag = { y: e.clientY, t: performance.now(), dy: 0 }; el.style.transition = "none"; });
  grab.addEventListener("pointermove", (e) => { if (!drag) return; drag.dy = Math.max(0, e.clientY - drag.y); el.style.transform = `translateY(${drag.dy}px)`; });
  const end = () => {
    if (!drag) return;
    const v = drag.dy / Math.max(1, performance.now() - drag.t), close = drag.dy > 80 || (v > 0.11 && drag.dy > 10);
    el.style.transition = ""; el.style.transform = ""; drag = null;
    if (close) shut();
  };
  grab.addEventListener("pointerup", end); grab.addEventListener("pointercancel", end);
}
/* Modellauswahl: Seite aus den Einstellungen, wie in der Claude-App. Aufwand = wie gründlich das Modell nachdenkt. */
const effortKey = () => (S.think ? S.effort : MODELS[S.choice]?.always ? "low" : "off");
const effortLabel = () => EFFORTS.find((e) => e.key === effortKey())?.label || "Aus";
function markChoice() {
  const m = MODELS[S.choice];
  if (m) { $("modelSub").textContent = `${m.short} · ${effortLabel()}`; $("chipName").textContent = m.short; $("chipVer").textContent = m.ver || ""; $("chipEff").textContent = effortLabel(); $("modelChip").setAttribute("aria-label", `${m.short}${m.ver ? " " + m.ver : ""}, Aufwand ${effortLabel()}, Modell wechseln`); }
}
export function setModel(key) { S.choice = key; store.set("aql.model", S.choice); markChoice(); }
function setEffort(k) {
  S.think = k !== "off" && !(MODELS[S.choice]?.always && k === "low");
  if (k !== "off") { S.effort = k; store.set("aql.effort", k); }
  store.set("aql.think", S.think ? "1" : "0");
  markThink(); markChoice();
}
const choose = (key) => { setModel(key); closePage(); };
/* Preis je Million Tokens (rein), mehr nicht */
const cost = (k) => `${MODELS[k].inUsd.toLocaleString("de-DE")} $ je Mio. Tokens`;
function modelPage() {
  const main = SHOWN.filter((k) => MODELS[k]), more = extras(), hidden = Object.keys(MODELS).filter((k) => !MODELS[k].extra && !SHOWN.includes(k));
  const val = el("em.vr", {}, el("span", { text: effortLabel() }));
  const aufwand = el("button.opt", { type: "button", onclick: effortPage }, el("span", {}, el("strong", { text: "Aufwand" })), val);
  aufwand.insertAdjacentHTML("beforeend", icon("chevron-right", "go"));
  const weitere = row({ title: "Weitere Modelle", sub: S.choice && !main.includes(S.choice) && MODELS[S.choice] ? `Aktiv: ${MODELS[S.choice].short}` : undefined, chevron: true, onClick: morePage });
  openPage("Modell", [
    group(...main.map((k) => row({ title: MODELS[k].name, sub: MODELS[k].use ? `${MODELS[k].use} · ${cost(k)}` : cost(k), check: true, pressed: k === S.choice, onClick: () => choose(k) }))),
    group(aufwand), group(weitere),
  ], { compact: true });
}
/* Fotos und eingescannte Seiten werden von einem eigenen Modell abgeschrieben, unabhängig vom Chat-Modell */
const readerState = () => { $("readerSub").textContent = READERS[getReader()].short; };
function readerPage() {
  openPage("Fotos und Seiten lesen", [
    group(...Object.entries(READERS).map(([k, m]) => row({
      title: m.name, sub: `ca. ${(+store.get(k === "kimi" ? "aql.pageCt" : `aql.pageCt.${k}`, m.pageCt)).toLocaleString("de-DE")} ct je Seite`,
      check: true, pressed: k === getReader(), onClick: () => { store.set("aql.reader", k); readerState(); closePage(); },
    }))),
    foot("Dieses Modell schreibt Fotos und Seiten ab, die sich nicht als Text lesen lassen. Haiku ist schnell und günstig."),
  ], { compact: true });
}
function effortPage() {
  const always = MODELS[S.choice]?.always;
  openPage("Aufwand", [
    group(...EFFORTS.filter((e) => !(always && e.key === "off")).map((e) => row({
      title: e.label, check: true, pressed: e.key === effortKey(),
      onClick: () => { setEffort(e.key); modelPage(); },
    }))),
    foot("Mehr Aufwand kostet mehr und dauert länger."),
  ], { back: modelPage, compact: true });
}
function morePage(note = "") {
  const keys = extras(), rest = Object.keys(MODELS).filter((k) => !MODELS[k].extra && !SHOWN.includes(k));
  const box = field({ placeholder: "z. B. z-ai/glm-5.3-flash", label: "OpenRouter-Modellname", max: 120 });
  box.input.setAttribute("autocapitalize", "off"); box.input.setAttribute("autocorrect", "off"); box.input.setAttribute("spellcheck", "false");
  const status = foot(typeof note === "string" && note ? note : "Gib den Namen so ein, wie er bei OpenRouter steht. Der Preis wird dort nachgeschlagen.");
  const add = async () => {
    const slug = box.input.value.trim();
    if (!slug) return;
    status.textContent = "Wird gesucht …";
    try {
      const m = await lookupModel(slug);
      addExtra(m);
      morePage(`${m.name} ist da. Preis ${m.est[0]} $ rein, ${m.est[1]} $ raus je Mio. Tokens.`);
    } catch (e) { status.textContent = String(e?.message || e); }
  };
  box.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  openPage("Weitere Modelle", [
    [...rest, ...keys].length ? group(...[...rest, ...keys].map((k) => row({ title: MODELS[k].name, sub: MODELS[k].use ? `${MODELS[k].use} · ${cost(k)}` : cost(k), check: true, pressed: k === S.choice, onClick: () => choose(k) }))) : null,
    group(box, row({ lead: "plus", title: "Hinzufügen", cls: "act", onClick: add })), status,
    keys.length ? group(...keys.map((k) => confirmRow({ lead: "trash", title: `${MODELS[k].short} entfernen`, again: "Nochmal tippen zum Entfernen", onConfirm: () => {
      const was = S.choice === k; dropExtra(k); if (was) setModel("ds"); morePage();
    } }))) : null,
  ], { back: modelPage, compact: true });
}
function fcState() {
  const k = fcKey();
  $("fcState").textContent = k ? `Aktiv (endet auf ${k.slice(-4)}). Modelle können Seiten lesen und recherchieren. Bleibt nur auf diesem Gerät.` : "Damit können Modelle Webseiten lesen und recherchieren. Die Seiten gehen dann an Firecrawl.";
  $("fcDel").disabled = !k;
}
export function markThink() {
  $("webBtn").setAttribute("aria-checked", String(S.web));
  input.placeholder = S.coach && !S.cur && ctx().skill ? "Material anhängen" : "Frage stellen";
}
let natural = store.get("aql.tts") === "1";    /* natürliche Stimme über OpenRouter */
const markVoice = () => $("ttsBtn").setAttribute("aria-checked", String(natural));

/* Backup: alle Chats als Datei, ohne Schlüssel */
/* Unterlagen vorab laden: Teilen braucht auf iOS den Tipp ohne Wartezeit davor */
let backupFiles = [];
async function prepareBackup() {
  await ready;
  await Promise.all([projects.ready, memory.ready]);
  const ids = [...new Set([...S.chats.flatMap((c) => c.files || []), ...projects.usedFiles()])];
  const list = await Promise.all(ids.map((id) => load(id)));
  backupFiles = list.filter(Boolean).map(({ orig, ...r }) => ({ ...r, docs: r.docs.map(({ data, ...d }) => d) }));
}
function bkState() {
  prepareBackup().catch(() => {});
  if (!S.vault) ready.then(bkState);
  const t = +store.get("aql.backup", 0), n = `${S.chats.length} ${S.chats.length === 1 ? "Chat" : "Chats"}`;
  $("bkState").textContent = t ? `Zuletzt am ${new Date(t).toLocaleDateString("de-DE")} · ${n}` : `Noch nie gesichert · ${n}`;
}
/* Startcode dieses Moduls; app.js ruft ihn auf, wenn alle Module geladen sind (sonst stünden Abhängigkeiten noch nicht bereit) */
export function startEinstellungen() {
  const chatFind = createChatFind({ bar: $("cfind"), list: $("cfres"), chat, messages: () => (S.cur?.messages || []) });
  $("mPin").addEventListener("click", () => { if (!S.cur) return; setMenu(false); if (S.cur.pinned) delete S.cur.pinned; else S.cur.pinned = true; persist(S.cur); renderList(); });
  $("mFind").addEventListener("click", () => { setMenu(false); chatFind.open(); });
  $("mShare").addEventListener("click", async () => {
    if (!S.cur) return; setMenu(false);
    const text = chatText(S.cur);
    try { if (navigator.share) await navigator.share({ title: S.cur.title, text }); else await copyText(text); } catch {}
  });
  $("mRename").addEventListener("click", () => { if (S.cur) { setMenu(false); cmenu.rename(S.cur); } });
  $("mProject").addEventListener("click", () => { if (S.cur) { setMenu(false); cmenu.assign(S.cur); } });
  $("moreBtn").addEventListener("click", (e) => { e.stopPropagation(); setMenu(!$("menu").classList.contains("on")); });
  document.addEventListener("click", (e) => { if (!e.target.closest("#menu")) setMenu(false); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) creditSoon(800); });
  $("avatar").addEventListener("click", () => setSheet(true));
  $("scrim").addEventListener("click", () => { setSheet(false); setFileSheet(false); closePage(); });
  $("pX").addEventListener("click", backPage);
  draggable($("grab"), sheet, () => setSheet(false));
  draggable($("pgrab"), $("psheet"), closePage);
  $("sheetX").addEventListener("click", () => setSheet(false));
  $("modelRow").addEventListener("click", () => { setSheet(false); modelPage(); });
  $("readerRow").addEventListener("click", () => { setSheet(false); readerPage(); });
  readerState();
  $("modelChip").addEventListener("pointerdown", (e) => e.preventDefault());       /* Tastatur bleibt offen, bis die Seite aufgeht */
  /* Knopf im Eingabefeld: Wischen wechselt das Modell, lange drücken zeigt nur den Aufwand, Tippen die Modellliste */
  {
    const chip = $("modelChip"), EASE = "cubic-bezier(0.23,1,0.32,1)";
    let g = null, skip = false;
    const parts = () => [...chip.children];
    const slide = (from, to, ms = 220) => parts().forEach((c) => c.animate([{ transform: `translateX(${from}px)`, opacity: from === to ? 1 : 0.2 }, { transform: `translateX(${to}px)`, opacity: 1 }], { duration: ms, easing: EASE }));
    /* Stärke direkt im Eingabefeld: die Knopfzeile wird kurz zu einem Regler (Aus · Niedrig · Mittel · Hoch) */
    function effortMenu() {
      const box = chip.closest(".box"), crow = box.querySelector(".crow");
      if (crow.querySelector(".effseg")) return;
      const always = MODELS[S.choice]?.always, now = effortKey();
      const seg = el("div.effseg", { role: "radiogroup", "aria-label": "Denkstufe" });
      const shut = () => { seg.classList.add("out"); document.removeEventListener("pointerdown", away, true); setTimeout(() => { seg.remove(); box.classList.remove("eff"); }, calm() ? 0 : 160); };
      const away = (ev) => { if (!seg.contains(ev.target)) shut(); };
      seg.append(...EFFORTS.filter((e) => !(always && e.key === "off")).map((e) => {
        const b = el("button", { type: "button", role: "radio", "aria-checked": String(e.key === now) });
        b.textContent = e.label;
        b.addEventListener("click", () => { setEffort(e.key); shut(); });
        return b;
      }));
      crow.append(seg); box.classList.add("eff");
      setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
    }
    /* Tippen: kleine Liste der Modelle direkt am Knopf */
    function modelPop() {
      const keys = [...SHOWN.filter((k) => MODELS[k]), ...extras()];
      if (S.choice && MODELS[S.choice] && !keys.includes(S.choice)) keys.push(S.choice);
      chip.classList.add("held");
      anchorMenu(chip, [
        ...keys.map((k) => ({ title: `${MODELS[k].short}${MODELS[k].ver ? " " + MODELS[k].ver : ""}`, check: k === S.choice, onClick: () => setModel(k) })),
      ], { above: true });
      const off = () => { chip.classList.remove("held"); document.removeEventListener("pointerdown", off, true); };
      setTimeout(() => document.addEventListener("pointerdown", off, true), 0);
    }
    chip.addEventListener("pointerdown", (e) => {
      if (g) return;
      g = { x: e.clientX, id: e.pointerId, t: performance.now(), dx: 0, moved: false, held: false,
        timer: setTimeout(() => { if (g && !g.moved) { g.held = true; skip = true; effortMenu(); } }, 400) };
      chip.setPointerCapture(e.pointerId);
    });
    chip.addEventListener("pointermove", (e) => {
      if (!g || e.pointerId !== g.id || g.held) return;
      g.dx = e.clientX - g.x;
      if (!g.moved && Math.abs(g.dx) > 8) { g.moved = true; clearTimeout(g.timer); }
      if (g.moved) parts().forEach((c) => { c.style.transform = `translateX(${Math.max(-24, Math.min(24, g.dx * 0.5))}px)`; });
    });
    const end = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const s = g; g = null; clearTimeout(s.timer);
      parts().forEach((c) => { c.style.transform = ""; });
      if (s.held) { setTimeout(() => { skip = false; }, 60); return; }
      if (s.moved && e.type === "pointerup") {
        skip = true; setTimeout(() => { skip = false; }, 60);
        const v = Math.abs(s.dx) / Math.max(1, performance.now() - s.t);
        if (Math.abs(s.dx) >= 28 || v > 0.3) {
          const list = [...Object.keys(MODELS).filter((k) => !MODELS[k].extra), ...extras()], i = list.indexOf(S.choice);
          const dir = s.dx < 0 ? 1 : -1;
          setModel(list[(i + dir + list.length) % list.length]);
          slide(dir * 18, 0);
        } else slide(Math.max(-24, Math.min(24, s.dx * 0.5)), 0, 200);
      }
    };
    chip.addEventListener("pointerup", end); chip.addEventListener("pointercancel", end);
    chip.addEventListener("contextmenu", (e) => e.preventDefault());
    chip.addEventListener("click", () => { if (skip) return; modelPop(); });
  }
  $("wkForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = cleanUrl($("wkUrl").value || (workerOn() ? wUrl() : "")), token = $("wkTok").value.trim();
    if (!url) { wkState("Die Adresse muss mit https:// beginnen und auf .workers.dev enden."); return; }
    if (token.length < 16) { wkState("Der Token fehlt oder ist zu kurz (mindestens 16 Zeichen)."); return; }
    wkState("Wird geprüft …");
    const err = await testWorker(url, token);
    if (err) { wkState(err); return; }
    const fresh = url !== wUrl();
    store.set("yun.worker", url); store.set("yun.token", token);
    if (fresh) syncReset();
    store.del("aql.key");
    $("wkUrl").value = ""; $("wkTok").value = ""; wkState(); creditState();
    syncNow();
  });
  $("syncBtn").addEventListener("click", () => { store.set("yun.sync", syncOn() ? "0" : "1"); wkState(); syncNow(); });
  $("bgBtn").addEventListener("click", () => { store.set("yun.bg", bgOn() ? "0" : "1"); wkState(); });
  $("wkDel").addEventListener("click", () => {
    store.del("yun.worker"); store.del("yun.token"); syncReset(); creditState();
    wkState("Getrennt. Ohne Cloudflare kann Yún nicht antworten, bis du wieder verbindest.");
  });
  $("fcForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("fcIn").value.trim();
    if (!v) return;
    if (!fcValid(v)) { $("fcState").textContent = "Das sieht nicht wie ein Firecrawl-Schlüssel aus (fc-…)."; return; }
    fcSet(v); $("fcIn").value = ""; fcState();
  });
  $("fcDel").addEventListener("click", () => { fcSet(""); fcState(); });
  markChoice();
  $("wdgBtn").setAttribute("aria-checked", String(widgetsOn()));
  $("wdgBtn").addEventListener("click", () => $("wdgBtn").setAttribute("aria-checked", String(toggleWidgets())));
  $("webBtn").addEventListener("click", () => { S.web = !S.web; store.set("aql.web", S.web ? "1" : "0"); markThink(); });
  $("ttsBtn").addEventListener("click", () => { natural = !natural; store.set("aql.tts", natural ? "1" : "0"); markVoice(); stopSpeaking(); });
  configureSpeech({ cloud: () => natural, key: getKey, onError: (t) => warn(t) });
  markVoice();
  markThink();
  $("bkSave").addEventListener("click", async () => {
    const day = new Date().toISOString().slice(0, 10), name = `yun-backup-${day}.json`;
    const file = new File([JSON.stringify({ app: "yun", v: 3, date: new Date().toISOString(), chats: S.chats, files: backupFiles, skills: skills.exportList(), projects: projects.exportList(), saved: artifacts.exportList(), memory: memory.exportMemory(), prefs: memory.exportPrefs(), karten: await getKv("karten").catch(() => []), ...kal.exportData(), tag: await tag.exportData(), papierkorb: await inhalt() })], name, { type: "application/json" });
    const done = () => { store.set("aql.backup", String(Date.now())); bkState(); };
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); done(); return; }
    } catch (e) { if (e?.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000); done();
  });
  $("bkLoad").addEventListener("click", () => $("bkFile").click());
  $("filesBtn").addEventListener("click", () => { setSheet(false); showFiles(); });
  $("korbBtn").addEventListener("click", () => { setSheet(false); showArchiv({ tag, kal, back: toSettings }); });
  $("bkFile").addEventListener("change", async (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d?.app === "Second Brain" && d.daten) { $("bkState").textContent = await importSecondBrain(d.daten); return; }
      const list = Array.isArray(d) ? d : d?.chats;
      if (!Array.isArray(list)) throw 0;
      await ready;
      const have = new Set(S.chats.map((c) => c.id)), added = [];
      for (const c of list) if (c?.id && Array.isArray(c.messages) && !have.has(c.id)) { S.chats.push(c); added.push(c); }
      const n = added.length;
      for (const r of d?.files || []) if (r?.id && Array.isArray(r.docs) && !(await getFile(r.id))) await putFile(r);
      recs.clear();
      S.chats.sort((a, b) => (b.ts || 0) - (a.ts || 0)); await S.vault.save(added, S.chats); renderList(); renderFiles(); S.tabs.refresh();
      const s = await skills.importList(d?.skills), p = await projects.importList(d?.projects), a = await artifacts.importList(d?.saved), g = await memory.importData(d?.memory, d?.prefs);
      await mergeList("karten", d?.karten); await mergeList("termine", d?.termine); await mergeList("fristen", d?.fristen);
      await tag.merge(d?.tag); await ergaenzen(d?.papierkorb);
      const many = (k, one, more) => `${k} ${k === 1 ? one : more}`, old = list.length - n;
      $("bkState").textContent = `${many(n, "Chat", "Chats")} ergänzt, ${old} ${old === 1 ? "war" : "waren"} schon da.${s ? ` ${many(s, "Skill", "Skills")} ergänzt.` : ""}${p ? ` ${many(p, "Projekt", "Projekte")} ergänzt.` : ""}${a ? ` ${many(a, "Artefakt", "Artefakte")} ergänzt.` : ""}${g.added ? ` Gedächtnis um ${many(g.added, "Zeile", "Zeilen")} ergänzt.` : ""}${g.skipped ? ` ${many(g.skipped, "Zeile passte", "Zeilen passten")} nicht mehr ins Gedächtnis.` : ""}`;
    } catch (err) {
      $("bkState").textContent = err === 0 || err instanceof SyntaxError ? "Die Datei ist kein Yún-Backup." : `Laden fehlgeschlagen: ${err?.message || "Speicher voll?"}`;
    }
  });
}

/* Backup laden: Kartei, Termine und Fristen ergänzen, Vorhandenes bleibt */
async function mergeList(k, list) {
  if (!Array.isArray(list) || !list.length) return;
  const have = await getKv(k).catch(() => null), arr = Array.isArray(have) ? have : [], ids = new Set(arr.map((x) => x?.id));
  const add = list.filter((x) => x?.id && !ids.has(x.id));
  /* erst still (Kalender und Kartei laden neu), dann mit Meldung an den Abgleich */
  if (add.length) { await setKvQuiet(k, [...arr, ...add]); await setKv(k, [...arr, ...add]); }
}
/* Sicherung aus Second Brain: Module werden Uni-Projekte, dazu Karten mit Lernstand, Termine und Fristen.
   Notizen gehören zu Quicknote, der Editor zu Ramz; beides bleibt draußen. */
async function importSecondBrain(daten) {
  await projects.ready;
  const mods = daten.modules || {}, map = {};
  for (const [id, m] of Object.entries(mods)) {
    map[id] = await projects.ensureUni({ kz: m?.kuerzel || id, name: m?.titel || m?.title || id, sem: m?.semester ? `Semester ${m.semester}` : "", aktiv: m?.aktiv !== false });
  }
  const k = await kartei.importSB(daten, map), t = await kal.importSB(daten.events, daten.fristen, map);
  const n = Object.keys(map).length, many = (x, a, b) => `${x} ${x === 1 ? a : b}`;
  S.tabs?.refresh();
  return `Aus Second Brain: ${many(n, "Modul", "Module")}, ${many(k, "Karte", "Karten")}, ${many(t.termine, "Termin", "Termine")} und ${many(t.fristen, "Frist", "Fristen")} übernommen. Notizen bleiben in Quicknote.`;
}

/* Dateien auf dem Gerät: bleiben, bis du sie löschst (Vorlesungs-PDFs löscht die Nachbereitung selbst) */
async function showFiles() {
  const list = await listFiles().catch(() => []);
  const bytes = (r) => (r.orig?.byteLength || 0) + r.docs.reduce((n, d) => n + (d.data?.byteLength || d.data?.length || 0), 0) + r.docs.reduce((n, d) => n + d.pages.reduce((m, p) => m + p.text.length, 0), 0);
  const mb = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  const where = (id) => [...S.chats.filter((c) => (c.files || []).includes(id)).map((c) => c.title), ...projects.list().filter((p) => p.files.includes(id)).map((p) => `Projekt ${p.name}`)];
  const total = list.reduce((n, r) => n + bytes(r), 0);
  const drop = async (id) => {
    for (const c of S.chats) if ((c.files || []).includes(id)) { detach(c, [id]); persist(c); }
    let touched = false;
    for (const p of projects.list()) if (p.files.includes(id)) { p.files = p.files.filter((x) => x !== id); touched = true; }
    if (touched) await projects.save();
    recs.delete(id); await delFile(id).catch(() => {}); renderFiles(); showFiles();
  };
  openPage("Dateien", [
    foot(list.length ? `${list.length} ${list.length === 1 ? "Datei" : "Dateien"} · ${mb(total)}. Sie bleiben nur auf diesem Gerät und gehen nicht in den Abgleich.` : "Keine Dateien gespeichert."),
    ...list.sort((a, b) => (b.ts || 0) - (a.ts || 0)).map((r) => {
      const w = where(r.id);
      return group(row({ lead: r.kind === "foto" ? "photo" : "text-document", title: r.name || "Datei", sub: `${mb(bytes(r))} · ${w.length ? w.slice(0, 2).join(", ") + (w.length > 2 ? ` +${w.length - 2}` : "") : "nirgends mehr verwendet"}` }),
        confirmRow({ title: "Löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => drop(r.id) }));
    }),
  ], { back: toSettings });
}
