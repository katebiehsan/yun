/* Leiste über dem Eingabefeld: aktiver Skill, Erinnerung ans passende Modell, 50/10-Pause.
   Es wird nur erinnert; umgestellt wird ausschließlich auf Tipp. */
import { el, icon } from "./ui.js";
import { weigh, estimate } from "./weiche.js";
import { MODELS } from "./models.js";

const WORK = 50 * 60000, REST = 10 * 60000, IDLE = 25 * 60000, KEY = "aql.pause";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
const clock = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

/* app: { chat() → {skill, messages, dismissed}, skill(id), rec() → "Wie im Skill" | "Kimi zum Start" | "Nur DeepSeek",
          model(), setModel(key), names, draft() → {text, chars, hasFiles}, dropSkill(),
          project() → {name, sub}, openProject(), dropProject() } */
export function createCoach(host, app) {
  function advice() {
    const chat = app.chat(), skill = app.skill(chat.skill), rec = app.rec?.() || "Wie im Skill";
    if (rec === "Nur DeepSeek") return { to: "ds", text: "Hier nur DeepSeek" };
    /* Ohne Skill und Projektvorgabe prüft die Modell-Weiche, was gerade im Eingabefeld steht */
    if (!skill && rec === "Wie im Skill") return switcher(chat);
    if (!skill?.startModel && !(skill && rec === "Kimi zum Start")) return null;
    const sent = (chat.messages || []).filter((m) => m.role === "user").length;
    return sent < 2 ? { to: skill.startModel || "kimi", text: "Kimi passt für den Einstieg" } : { to: "ds", text: "Ab hier reicht DeepSeek" };
  }
  function switcher(chat) {
    const d = app.draft(), asked = (chat.messages || []).filter((m) => m.role === "user");
    const a = weigh({ text: d.text, model: app.model(), sent: asked.length, earlier: asked.map((m) => String(m.content || "")), hasFiles: d.hasFiles });
    if (!a) return null;
    /* Grob gerundet, damit sich der Hinweis beim Tippen nicht ständig neu aufbaut */
    const cost = (key) => { const c = estimate(MODELS[key], d.chars); return c < 0.1 ? "unter 0,1 ct" : `ca. ${c.toFixed(c < 10 ? 1 : 0).replace(".", ",")} ct`; };
    return { ...a, sub: `${cost(a.to)} statt ${cost(app.model())}`, button: "Wechseln" };
  }
  function pause() {
    if (!app.skill(app.chat().skill)?.pause) return null;
    const p = read(), now = Date.now();
    if (p.until) {
      if (now < p.until) return { text: `Pause bis ${clock(p.until)}` };
      if (now - p.until > 60 * 60000) return null;
      return { text: "Pause vorbei", button: "Weiter", act: () => write({ start: Date.now(), last: Date.now() }) };
    }
    if (!p.start || now - p.start < WORK || now - p.last > IDLE) return null;
    return { text: "50 Minuten geschafft", button: "10 Min. Pause", act: () => write({ ...read(), until: Date.now() + REST }), close: () => write({ start: Date.now(), last: Date.now() }) };
  }
  /* Beim Senden in einem Skill mit Pausen: Lernblock beginnen oder weiterführen */
  function touch() {
    if (!app.skill(app.chat().skill)?.pause) return;
    const p = read(), now = Date.now();
    const fresh = !p.start || now - p.last > IDLE || p.until;
    write({ start: fresh ? now : p.start, last: now });
    render();
  }
  function card(text, button, act, close, sub) {
    return el(sub ? "div.tip.two" : "div.tip", {}, el("span", { text }, sub ? el("small", { text: sub }) : null),
      button ? el("button.tip-go", { type: "button", text: button, onclick: () => { act(); render(); } }) : null,
      close ? el("button.tip-x", { type: "button", "aria-label": "Ausblenden", html: icon("xmark"), onclick: () => { close(); render(); } }) : null);
  }
  let shown = "";
  function render() {
    const chat = app.chat(), skill = app.skill(chat.skill), a = advice(), p = pause();
    const tip = a && a.to !== app.model() && chat.dismissed !== a.to ? a : null;
    const project = app.project?.();
    const sig = JSON.stringify([skill?.name, tip, p?.text, p?.button, project]);
    if (sig === shown) return;
    shown = sig;
    host.replaceChildren(...[
      p ? card(p.text, p.button, p.act, p.close) : null,
      tip ? card(tip.text, tip.button || `Zu ${app.names[tip.to]}`, () => app.setModel(tip.to), () => { chat.dismissed = tip.to; }, tip.sub) : null,
      project ? el("div.tip.on", {},
        el("button.tip-open", { type: "button", "aria-label": `Projekt ${project.name}: auswählen, was mitgeht`, onclick: () => app.openProject() },
          el("i", { html: icon("folder") }), el("span", { text: `${project.name} · ${project.sub}` })),
        el("button.tip-x", { type: "button", "aria-label": `Projekt ${project.name} aus diesem Chat nehmen`, html: icon("xmark"), onclick: () => { app.dropProject(); render(); } })) : null,
      skill ? el("div.tip.on", {}, el("i", { html: icon("puzzlepiece-extension") }), el("span", { text: skill.name }),
        el("button.tip-x", { type: "button", "aria-label": `Skill ${skill.name} beenden`, html: icon("xmark"), onclick: () => { app.dropSkill(); render(); } })) : null,
    ].filter(Boolean));
  }
  setInterval(render, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  return { render, touch };
}
