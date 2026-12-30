/* Yún: iPad-Ansicht wie in Claude. Feste Seitenleiste links, Projekte klappen darin auf, der Inhalt steht rechts.
   Ab 744 × 600 px (iPad, breites Split Screen); darunter bleibt alles wie auf dem iPhone. */
import { $, pageOpen, closePage } from "./ui.js";
import { store } from "./state.js";

const mq = matchMedia("(min-width: 744px) and (min-height: 600px)");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isWide = () => mq.matches;

let hooks = null, sub = false, turn = 0;
/* Unterseite der Leiste: die Projektliste */
async function renderSub() {
  if (!sub) return;
  const run = ++turn, nodes = await hooks.projects.nodes();
  if (run !== turn) return;
  $("dSubBody").replaceChildren(...nodes.filter(Boolean));
  mark();
}
function setSub(on) {
  if (on === sub) return;
  sub = on;
  $("drawer").classList.toggle("sub", on);
  $("dSub").hidden = !on;
  if (on) renderSub(); else $("dSubBody").replaceChildren();
}
/* Geöffnetes Projekt in der Liste hervorheben */
function mark() {
  const id = pageOpen() ? document.body.dataset.pid || "" : "";
  for (const b of $("dSubBody").querySelectorAll("[data-pid]")) {
    if (b.dataset.pid === id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  }
}
/* Leiste ein- und ausblenden. Die Hauptfläche gleitet per transform mit, nicht über die Breite. */
function setSide(on, { save = true, move = true } = {}) {
  const body = document.body, was = !body.classList.contains("side-off");
  if (was === on) return;
  const before = $("main").offsetLeft;
  body.classList.toggle("side-off", !on);
  if (save) store.set("aql.side", on ? "1" : "0");
  const shift = (before - $("main").offsetLeft) / 2;
  if (move && shift && !calm()) $("main").animate([{ transform: `translateX(${shift}px)` }, { transform: "none" }], { duration: 250, easing: "cubic-bezier(0.32,0.72,0,1)" });
}
export function openSide() { setSub(false); setSide(true); }
/* "Projekte" öffnet im Breiten keine eigene Seite, sondern die Liste in der Leiste */
export function redirect(name) {
  if (!mq.matches || name !== "projects") return false;
  setSide(true); setSub(true); renderSub();
  return true;
}
export const refreshSide = () => renderSub();

function apply() {
  const on = mq.matches, body = document.body;
  body.classList.toggle("wide", on);
  body.classList.toggle("side-off", on && store.get("aql.side") === "0");
  body.classList.remove("drawer-open");
  if (on && body.dataset.tab === "projects") { hooks.show("chat"); redirect("projects"); }
  if (!on) setSub(false);
}

/* h: { show(tab), zu() → Leiste am iPhone schließen, projects: { nodes, add }, list() → Chat-Liste neu zeichnen } */
export function startBreit(h) {
  hooks = h;
  for (const id of ["sideBtn", "subSideBtn"]) $(id).addEventListener("click", () => setSide(false));
  $("menuBtn").addEventListener("click", (e) => { if (mq.matches) { e.stopImmediatePropagation(); setSide(true); } }, true);
  for (const b of $("dNav").querySelectorAll("[data-nav]")) {
    b.addEventListener("click", () => {
      const name = b.dataset.nav;
      if (redirect(name)) return;
      closePage(); h.zu(); h.show(name);
    });
  }
  $("subBack").addEventListener("click", () => setSub(false));
  $("subNew").addEventListener("click", () => h.projects.add());
  new MutationObserver(mark).observe(document.body, { attributes: true, attributeFilter: ["class", "data-pid"] });
  mq.addEventListener("change", () => { apply(); h.list(); });
  apply();
}
