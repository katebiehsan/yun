/* Yún: gemeinsamer Zustand, Konstanten und DOM-Anker. Alle Module lesen und schreiben hier (S.cur, S.busy, ...). */
import { MODELS, READERS } from "./models.js";
import { spinner } from "./think3d.js";
import { createMemory } from "./memory.js";

export const API = "https://openrouter.ai/api/v1/chat/completions";
/* Steht vor Nachrichten, die der Nutzer schrieb, während Yún noch antwortete (nur für das Modell, nicht im Chat sichtbar) */
export const QUEUE_NOTE = "[Hinweis: Das hat der Nutzer geschrieben, während du noch geantwortet hast. Mehrere Absätze sind getrennte Nachrichten in der Reihenfolge, in der er sie schrieb. Sie gehören zusammen oder korrigieren sich; bei Widerspruch gilt die spätere. Prüfe deine letzte Antwort darauf und korrigiere sie, wenn nötig.]";
export const SYSTEM = "Du bist Yún, ein persönlicher Assistent. Du duzt den Nutzer und antwortest auf Deutsch, kurz, klar und sachlich. Erst die Antwort, dann eine kurze Begründung. Wenn du etwas nicht sicher weißt, sag das. Code steht in Markdown-Codeblöcken.";

export const $ = (id) => document.getElementById(id);
export const chat = $("chat"), input = $("input"), send = $("send"), sheet = $("sheet"), main = $("main");
export const store = {
  get: (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const getReader = () => (READERS[store.get("aql.reader")] ? store.get("aql.reader") : "haiku");
export const reader = () => READERS[getReader()];
export const memory = createMemory();

export const emptyEl = $("empty");
export const thinking = (label) => `<span class="thinking">${spinner()}<span>${label}</span></span>`;
chat.addEventListener("scroll", () => { S.stick = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80; }, { passive: true });
export const toBottom = (force) => { if (force || S.stick) chat.scrollTop = chat.scrollHeight; markJump(); };
/* Pfeil nach unten, sobald du mehr als eine halbe Bildschirmhöhe hochgescrollt hast */
function markJump() {
  const b = $("jump"), on = chat.scrollHeight - chat.scrollTop - chat.clientHeight > chat.clientHeight / 2 && !!chat.querySelector(".msg");
  b.classList.toggle("on", on); b.inert = !on;
}
chat.addEventListener("scroll", markJump, { passive: true });
/* Auch beim Wechsel oder Leeren des Chats neu prüfen: dort feuert oft kein Scroll-Ereignis, und der Pfeil bliebe aus dem vorigen Chat stehen */
new MutationObserver(markJump).observe(chat, { childList: true });
new ResizeObserver(markJump).observe(chat);
$("jump").addEventListener("pointerdown", (e) => e.preventDefault());
$("jump").addEventListener("click", () => {
  const last = [...chat.querySelectorAll(".msg.bot")].pop(), pad = parseFloat(getComputedStyle(chat).paddingTop) || 0;
  const start = last ? last.offsetTop - pad : Infinity, behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if (start > chat.scrollTop + 8 && start < chat.scrollHeight - chat.clientHeight) { chat.scrollTo({ top: start, behavior }); return; }
  S.stick = true; chat.scrollTo({ top: chat.scrollHeight, behavior });
});

/* Veränderlicher Zustand, den mehrere Module brauchen */
export const S = {
  choice: MODELS[store.get("aql.model")] ? store.get("aql.model") : "ds",
  think: store.get("aql.think") !== "0",
  effort: ["low", "medium", "high"].includes(store.get("aql.effort")) ? store.get("aql.effort") : "medium",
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
