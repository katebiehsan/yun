/* Bereiche wie in Claude: unten eine Leiste mit Chat, Yǔ und Bereiche. Projekte, Artefakte und Tag sind eigene Ansichten hinter „Bereiche“ (bereiche.js).
   Wechsel ohne Schieben, nur kurzes Einblenden; die Pille blendet am aktiven Bereich ein. */
import { $ } from "./ui.js";
import { warm } from "./worker.js";

/* views: { name: { title, nodes() → Elemente, add() | undefined, addLabel } } */
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function createTabs(views, { redirect, refreshed, shown } = {}) {
  let tab = "chat", run = 0, fade = null;
  const view = $("view"), add = $("vAdd"), bar = $("tabs");
  async function refresh() {
    refreshed?.();
    const v = views[tab], turn = ++run;
    if (!v) return;
    const nodes = await v.nodes();
    if (turn === run) $("vBody").replaceChildren(...nodes.filter(Boolean));
  }

  // Tab-Symbole: Bewegung der Teile nach dem Antippen, Bild für Bild aus der Aufnahme (60 Bilder/s) vermessen.
  // Zeilen: [Bild nach dem Umschalten der Füllung, x, y, Maßstab] in Symbol-Einheiten (24er-Raster).
  const TAB_FR = 1000 / 60, TAB_LEAD = 50;
  const TAB_ANIM = {
    chat: { ".big": [[0,0.172,0.092,0.947],[1,0.229,-0.055,0.961],[2,0.259,-0.516,0.981],[3,0.225,-1.136,1.02],[4,0.17,-1.68,1.051],[5,0.065,-2.092,1.077],[6,-0.035,-2.379,1.084],[7,-0.165,-2.577,1.087],[8,-0.308,-2.681,1.084],[9,-0.427,-2.711,1.078],[10,-0.496,-2.704,1.077],[11,-0.541,-2.675,1.074],[12,-0.567,-2.598,1.073],[13,-0.543,-2.498,1.07],[14,-0.554,-2.339,1.066],[15,-0.557,-2.141,1.058],[16,-0.546,-1.878,1.05],[17,-0.515,-1.532,1.037],[18,-0.52,-1.253,1.031],[19,-0.473,-1.008,1.021],[20,-0.44,-0.772,1.01],[21,-0.41,-0.554,1.008],[22,-0.36,-0.438,1.002],[23,-0.321,-0.314,1.004],[24,-0.271,-0.209,0.998],[25,-0.176,-0.208,0.995],[26,-0.137,-0.119,1.0],[27,-0.127,-0.043,1.0],[28,-0.068,-0.01,1.002],[29,-0.063,-0.011,1.0],[30,-0.05,-0.01,1.0],[31,-0.022,-0.012,1.002],[32,0.0,-0.014,1.004],[33,0.007,-0.014,1.005],[34,0.0,0.0,1.0]], ".small": [[0,-0.243,-0.105,0.951],[1,-0.244,-0.131,0.948],[2,-0.243,-0.105,0.951],[3,-0.193,-0.106,0.959],[4,-0.157,-0.1,0.965],[5,-0.115,-0.155,0.971],[6,0.012,-0.478,0.975],[7,0.191,-1.067,0.981],[8,0.442,-1.758,0.988],[9,0.658,-2.316,0.991],[10,0.754,-2.663,0.993],[11,0.846,-2.867,0.995],[12,0.897,-3.03,0.997],[13,0.917,-3.064,0.998],[14,0.921,-3.059,0.998],[15,0.913,-3.051,0.996],[16,0.914,-3.005,1.001],[17,0.86,-2.9,1.0],[18,0.839,-2.758,0.999],[19,0.77,-2.576,0.998],[20,0.69,-2.33,0.996],[21,0.595,-2.05,1.0],[22,0.474,-1.731,0.999],[23,0.405,-1.433,0.997],[24,0.318,-1.148,1.001],[25,0.248,-0.929,1.001],[26,0.226,-0.701,0.999],[27,0.135,-0.569,0.995],[28,0.088,-0.364,1.001],[29,0.063,-0.309,0.999],[30,0.027,-0.233,0.997],[31,0.025,-0.146,0.996],[32,0.018,-0.062,1.001],[33,-0.002,-0.023,1.001],[34,0.0,0.0,1.0]] },
  };
  /* Agenten: die Wolke hüpft, der Blick geht mit (kein Blinzeln). Bereiche: die vier Punkte gehen kurz auseinander */
  const raus = (x, y) => [[{ transform: "none" }, { transform: `translate(${x * 1.5}px,${y * 1.5}px)`, offset: .35 }, { transform: `translate(${-x * .5}px,${-y * .5}px)`, offset: .7 }, { transform: "none" }], 460];
  const FREI = {
    yu: { ".wesen": [[{ transform: "none" }, { transform: "scale(1.12,.84)", offset: .16 }, { transform: "translateY(-3.4px) scale(.95,1.07)", offset: .42 }, { transform: "scale(1.06,.94)", offset: .68 }, { transform: "none" }], 560], ".blick": [[{ transform: "none" }, { transform: "translateY(1px)", offset: .16 }, { transform: "translateY(-.9px)", offset: .42 }, { transform: "translateY(.4px)", offset: .68 }, { transform: "none" }], 560] },
    bereiche: { ".p1": raus(-1, -1), ".p2": raus(1, -1), ".p3": raus(-1, 1), ".p4": raus(1, 1) },
  };
  function tabPlay(btn) {
    const k = btn.dataset.tab, teile = (sel) => bar.querySelectorAll(`[data-tab="${k}"] ${sel}`);   /* das Symbol und, solange die Linse gleitet, seine Kopie */
    if (calm()) return;
    for (const [sel, [bilder, duration]] of Object.entries(FREI[k] || {})) for (const el of teile(sel)) el.animate(bilder, { duration, delay: TAB_LEAD, easing: "ease-out" });
    const set = TAB_ANIM[k];
    if (!set) return;
    for (const [sel, rows] of Object.entries(set)) {
      const last = rows[rows.length - 1][0];
      const frames = rows.map(r => ({
        offset: r[0] / last,
        transform: r.length === 2 ? `scale(${r[1]})` : `translate(${r[1]}px,${r[2]}px)${r[3] ? ` scale(${[].concat(r[3]).join(",")})` : ""}${r[4] ? ` rotate(${r[4]}deg)` : ""}`
      }));
      for (const el of teile(sel)) {
        for (const a of el.getAnimations()) a.cancel();
        el.animate(frames, { duration: last * TAB_FR, delay: TAB_LEAD, easing: "linear", fill: "backwards" });
      }
    }
  }
  function show(name) {
    if (redirect?.(name)) return;   /* iPad: Projekte stehen in der Seitenleiste */
    const v = views[name], next = v ? name : "chat", changed = next !== tab;
    tab = next;
    document.body.dataset.tab = tab;
    const oben = bar.querySelector(`button[data-tab="${tab}"]`) ? tab : "bereiche";   /* Projekte, Artefakte und Tag gehören zu „Bereiche“ */
    for (const b of bar.querySelectorAll("button[data-tab]")) {
      if (b.dataset.tab === oben) { const was = b.hasAttribute("aria-current"); b.setAttribute("aria-current", "page"); if (!was) tabPlay(b); } else b.removeAttribute("aria-current");
    }
    add.hidden = !v?.add;
    $("vMore").hidden = !v?.more;
    $("vAddTxt").textContent = v?.addLabel || "Neu";
    document.body.classList.remove("vscrolled");
    if (v) {
      $("vTitle").textContent = $("vMini").textContent = v.title || "";
      view.hidden = false;
      if (changed) { $("vBody").replaceChildren(); view.scrollTop = 0; }
      refresh();
    } else { view.hidden = true; shown?.(); }
    if (changed && !calm()) {
      fade?.cancel();
      fade = (v ? view : $("chat")).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    }
  }
  for (const b of bar.querySelectorAll("button[data-tab]")) {
    b.addEventListener("click", () => {
      if (b.dataset.tab === tab) (view.hidden ? $("chat") : view).scrollTo({ top: view.hidden ? $("chat").scrollHeight : 0, behavior: "smooth" });
      else show(b.dataset.tab);
    });
  }
  /* Großer Titel scrollt weg, dann erscheint er klein oben in der Mitte */
  view.addEventListener("scroll", () => document.body.classList.toggle("vscrolled", view.scrollTop > 36), { passive: true });
  add.addEventListener("click", () => views[tab]?.add?.());
  $("vMore").addEventListener("click", () => views[tab]?.onMore?.());

  /* Beim Tippen weicht die Leiste der Tastatur */
  $("input").addEventListener("focus", () => { document.body.classList.add("typing"); warm(); });
  /* Tippt man einen Knopf der Eingabe an, springt die Zeile erst nach dem Loslassen nach oben, damit der Tipp sitzt */
  let pressing = false;
  $("form").addEventListener("pointerdown", () => { pressing = true; }, true);
  addEventListener("pointerup", () => setTimeout(() => {
    pressing = false;
    if (document.activeElement !== $("input")) document.body.classList.remove("typing");
  }), true);
  /* Wird aus der Berührung ein Wischen, kommt statt pointerup ein pointercancel: sonst blieb der Schreib-Zustand danach hängen */
  addEventListener("pointercancel", () => { pressing = false; if (document.activeElement !== $("input")) document.body.classList.remove("typing"); }, true);
  $("input").addEventListener("blur", () => { if (!pressing) document.body.classList.remove("typing"); });

  return { show, refresh, current: () => tab };
}
