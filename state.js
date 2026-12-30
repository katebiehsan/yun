/* Yún: gemeinsamer Zustand, Konstanten und DOM-Anker. Alle Module lesen und schreiben hier (S.cur, S.busy, ...). */
import { keyOf } from "./models.js";
import { tropfen } from "./denken.js";
import { createMemory } from "./memory.js";

/* Steht vor Nachrichten, die der Nutzer schrieb, während Yún noch antwortete (nur für das Modell, nicht im Chat sichtbar) */
export const QUEUE_NOTE = "[Hinweis: Das hat der Nutzer geschrieben, während du noch geantwortet hast. Mehrere Absätze sind getrennte Nachrichten in der Reihenfolge, in der er sie schrieb. Sie gehören zusammen oder korrigieren sich; bei Widerspruch gilt die spätere. Prüfe deine letzte Antwort darauf und korrigiere sie, wenn nötig.]";
export const SYSTEM = "Du bist Yún, ein persönlicher Assistent. Du duzt den Nutzer und antwortest auf Deutsch, kurz, klar und sachlich. Erst die Antwort, dann eine kurze Begründung. Wenn du etwas nicht sicher weißt, sag das. Code steht in Markdown-Codeblöcken, Formeln in LaTeX mit $…$ oder $$…$$.";

export const $ = (id) => document.getElementById(id);
export const chat = $("chat"), input = $("input"), send = $("send"), sheet = $("sheet"), main = $("main");
export const store = {
  get: (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const memory = createMemory();

export const emptyEl = $("empty");
export const thinking = (label) => { const n = document.createElement("span"), t = document.createElement("span"); n.className = "thinking"; t.textContent = label; n.append(tropfen("denkt").el, t); return n; };
/* Pfeil nach unten, sobald du mehr als eine halbe Bildschirmhöhe hochgescrollt hast. Gemessen wird einmal je Bild, nicht je Ereignis:
   jede Messung zwingt den Browser sonst mitten im Scrollen zu einem neuen Layout. */
let measured = 0, jumpOn = null;
function setJump(on) {
  if (on === jumpOn) return;
  const b = $("jump"); jumpOn = on; b.classList.toggle("on", on); b.inert = !on;
}
function measure() {
  measured = 0;
  const left = chat.scrollHeight - chat.scrollTop - chat.clientHeight;
  setJump(left > chat.clientHeight / 2 && !main.classList.contains("leer"));
  return left;
}
const soon = () => { measured ||= requestAnimationFrame(measure); };
chat.addEventListener("scroll", () => { S.stick = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80; soon(); }, { passive: true });
export const toBottom = (force) => { if (force || S.stick) { chat.scrollTop = 1e7; setJump(false); } else soon(); };
/* Beim Wechsel oder Leeren des Chats: leerer Chat und letzte Antwort als Klasse (statt :has im Stil), Pfeil neu prüfen */
let lastMsg = null;
function markMsgs() {
  const all = chat.querySelectorAll(".msg.user,.msg.bot"), last = all[all.length - 1] || null;
  main.classList.toggle("leer", !chat.querySelector(".msg"));
  if (last !== lastMsg) { lastMsg?.classList.remove("last"); last?.classList.add("last"); lastMsg = last; }
  soon();
}
new MutationObserver(markMsgs).observe(chat, { childList: true });
new ResizeObserver(soon).observe(chat);
markMsgs();
$("jump").addEventListener("pointerdown", (e) => e.preventDefault());
$("jump").addEventListener("click", () => {
  const last = [...chat.querySelectorAll(".msg.bot")].pop(), pad = parseFloat(getComputedStyle(chat).paddingTop) || 0;
  const start = last ? last.offsetTop - pad : Infinity, behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if (start > chat.scrollTop + 8 && start < chat.scrollHeight - chat.clientHeight) { chat.scrollTo({ top: start, behavior }); return; }
  S.stick = true; chat.scrollTo({ top: chat.scrollHeight, behavior });
});

/* Veränderlicher Zustand, den mehrere Module brauchen */
/* Einmalig: Wer Haiku gewählt hatte, bekommt Kimi auf „Niedrig“; der bisherige Aufwand bleibt für die anderen Modelle gemerkt */
if (store.get("aql.model") === "haiku") {
  store.set("aql.eff.rest", `${store.get("aql.think") !== "0" ? 1 : 0}|${store.get("aql.effort") || "medium"}`);
  store.set("aql.model", "k32"); store.set("aql.think", "0"); store.set("aql.effort", "low");
}
export const S = {
  choice: keyOf(store.get("aql.model")),
  think: store.get("aql.think") !== "0",
  effort: ["low", "medium", "high"].includes(store.get("aql.effort")) ? store.get("aql.effort") : "medium",
  schnell: store.get("yun.schnell") === "1",   /* Blitz im Stärke-Regler */
  temp: false,
  web: store.get("aql.web") === "1",
  busy: false,
  cur: null,
  coach: null,
  tabs: null,   /* untere Leiste, ebenso */
  stick: true,
  chats: [],
  vault: null,
  texts: {},
  editing: null,   /* { chat, before: Entwurf von vorher } */
  draft: { files: [] },   /* Anhänge eines Chats, der noch keine Nachricht hat */
};
