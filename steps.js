/* Etappen-Anzeige: zeigt, was Yún gerade tut, und danach als Zeile über der Antwort, was es getan hat.
   Es zählen nur echte Ereignisse (Nachdenken, Werkzeuge, Schreiben), nichts Geplantes oder Erfundenes. */
import { tropfen, zuSchritt } from "./denken.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const BASIC = new Set(["Denkt nach", "Schreibt Antwort"]);   /* nur diese beiden: keine Zeile nach der Antwort, das wäre jedes Mal dasselbe */
const secs = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Eine Zeile je Schritt; der laufende hat einen hellen Punkt und noch keine Dauer */
function rows(list, live) {
  return list.map(([label, ms], i) => {
    const now = live && i === list.length - 1;
    return `<div class="st${now ? " on" : ""}"><i></i><span class="n">${esc(label)}</span>${now || ms < 500 ? "" : `<em>${secs(ms)}</em>`}</div>`;
  }).join("");
}

/* Zeile über einer fertigen Antwort, auch beim späteren Öffnen des Chats */
export function stepsHtml(m) {
  if (!m?.steps?.length) return "";
  const n = m.steps.length;
  return `<details class="steps"><summary><span>${n} ${n === 1 ? "Schritt" : "Schritte"} · ${m.stepsSec} s</span></summary><div class="rows">${rows(m.steps, false)}</div></details>`;
}

/* Laufende Anzeige im Antwortfeld. Der Rest des Feldes (.rb) gehört dem Text der Antwort. */
export function runStatus(root, first) {
  root.innerHTML = `<details class="steps live solo"><summary><span class="lbl"></span><span class="tm"></span></summary><div class="rows"></div></details><div class="rb"></div>`;
  root._rb = root.querySelector(".rb");
  const tr = tropfen(); root.querySelector("summary").prepend(tr.el);
  const lbl = root.querySelector(".lbl"), tm = root.querySelector(".tm"), box = root.querySelector(".rows");
  const t0 = performance.now(), list = [];
  let cur = null;
  const close = (now) => { if (!cur) return; const last = list[list.length - 1]; const ms = now - cur.t;
    if (last && last[0] === cur.l) last[1] += ms; else list.push([cur.l, ms]); };
  const shown = () => (cur ? [...list.filter((_, i) => !(i === list.length - 1 && list[i][0] === cur.l)), [cur.l, 0]] : list);
  const det = root.querySelector(".steps");
  const draw = () => { const l = shown(); det.classList.toggle("solo", l.length < 2); box.innerHTML = rows(l, true); };
  const tick = () => { const s = Math.floor((performance.now() - t0) / 1000); tm.textContent = s >= 2 ? `${s} s` : ""; };
  const timer = setInterval(tick, 1000);
  function set(label) {
    if (cur?.l === label) return;
    const now = performance.now();
    close(now); cur = { l: label, t: now };
    lbl.textContent = label; tr.zustand(zuSchritt(label));
    lbl.animate(calm() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(6px)", filter: "blur(2px)" }, { opacity: 1, transform: "none", filter: "none" }],
      { duration: 220, easing: "cubic-bezier(.23,1,.32,1)" });
    draw();
  }
  set(first);
  return {
    set, tropfen: tr,
    /* Zusatz zum laufenden Schritt (Seite 3 von 40, Zeilen …), ohne neuen Schritt und ohne Animation */
    note(text) { if (cur) lbl.textContent = text ? `${cur.l} · ${text}` : cur.l; },
    stop() { clearInterval(timer); },
    /* Für die fertige Antwort: nur wenn mehr als Nachdenken und Schreiben passiert ist */
    result() {
      close(performance.now()); cur = null;
      const merged = list.map(([l, ms]) => [l, Math.round(ms)]);
      return merged.some(([l]) => !BASIC.has(l)) ? { list: merged, sec: Math.max(1, Math.round((performance.now() - t0) / 1000)) } : null;
    },
  };
}

/* Beschriftung je Werkzeug, so wie ein Mensch es sagen würde */
export function toolLabel(name) {
  return ({
    projekt_lesen: "Liest im Projekt nach",
    skill_laden: "Lädt einen Skill",
    seite_ansehen: "Sieht genauer hin",
    pdf_erstellen: "Schreibt PDF",
    bild_erstellen: "Erstellt Bild",
    seite_lesen: "Liest eine Webseite",
    web_recherche: "Recherchiert im Web",
    formular_erstellen: "Schreibt Formular",
    chats_durchsuchen: "Durchsucht alte Chats",
    merken: "Merkt sich etwas", widget_regeln: "Liest die Widget-Regeln", gedaechtnis_lesen: "Liest im Gedächtnis nach",
  })[name] || "Nutzt ein Werkzeug";
}
