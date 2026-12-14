/* Leiste über dem Eingabefeld: Projekt, aktiver Skill und 50/10-Pause */
import { el, icon } from "./ui.js";

const WORK = 50 * 60000, REST = 10 * 60000, IDLE = 25 * 60000, KEY = "aql.pause";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
const clock = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

/* app: { chat() → {skill}, skill(id), dropSkill(), project() → {name, sub}, openProject(), dropProject() } */
export function createCoach(host, app) {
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
  function card(text, button, act, close) {
    return el("div.tip", {}, el("span", { text }),
      button ? el("button.tip-go", { type: "button", text: button, onclick: () => { act(); render(); } }) : null,
      close ? el("button.tip-x", { type: "button", "aria-label": "Ausblenden", html: icon("xmark"), onclick: () => { close(); render(); } }) : null);
  }
  let shown = "";
  function render() {
    const skill = app.skill(app.chat().skill), p = pause();
    const project = app.project?.();
    const sig = JSON.stringify([skill?.name, p?.text, p?.button, project]);
    if (sig === shown) return;
    shown = sig;
    host.replaceChildren(...[
      p ? card(p.text, p.button, p.act, p.close) : null,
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
