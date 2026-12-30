/* Bereiche wie in Claude: unten eine Leiste mit Chat, Projekte, Yǔ, Artefakte (Skills über „/“ und die Einstellungen).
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
  /* Stern: dreht sich mit Schwung ein, hüpft dabei kurz, federt nach und richtet sich auf (48 Bilder) */
  const STAR = Array.from({ length: 49 }, (_, f) => {
    const t = f / 48, calmed = 1 - t ** 6;
    const h = 1 - Math.exp(-4.4 * t) * Math.cos(8.5 * t) * calmed;
    const wob = Math.sin(2 * Math.PI * 2.4 * t) * Math.exp(-3 * t) * calmed;
    const s = 0.55 + 0.45 * h;
    return [f, 0, +(-1.6 * Math.sin(Math.PI * Math.min(1, t / 0.3))).toFixed(3), [+(s * (1 + 0.07 * wob)).toFixed(3), +(s * (1 - 0.07 * wob)).toFixed(3)], +(-144 * (1 - h)).toFixed(2)];
  });
  const TAB_ANIM = {
    chat: { ".big": [[0,0.172,0.092,0.947],[1,0.229,-0.055,0.961],[2,0.259,-0.516,0.981],[3,0.225,-1.136,1.02],[4,0.17,-1.68,1.051],[5,0.065,-2.092,1.077],[6,-0.035,-2.379,1.084],[7,-0.165,-2.577,1.087],[8,-0.308,-2.681,1.084],[9,-0.427,-2.711,1.078],[10,-0.496,-2.704,1.077],[11,-0.541,-2.675,1.074],[12,-0.567,-2.598,1.073],[13,-0.543,-2.498,1.07],[14,-0.554,-2.339,1.066],[15,-0.557,-2.141,1.058],[16,-0.546,-1.878,1.05],[17,-0.515,-1.532,1.037],[18,-0.52,-1.253,1.031],[19,-0.473,-1.008,1.021],[20,-0.44,-0.772,1.01],[21,-0.41,-0.554,1.008],[22,-0.36,-0.438,1.002],[23,-0.321,-0.314,1.004],[24,-0.271,-0.209,0.998],[25,-0.176,-0.208,0.995],[26,-0.137,-0.119,1.0],[27,-0.127,-0.043,1.0],[28,-0.068,-0.01,1.002],[29,-0.063,-0.011,1.0],[30,-0.05,-0.01,1.0],[31,-0.022,-0.012,1.002],[32,0.0,-0.014,1.004],[33,0.007,-0.014,1.005],[34,0.0,0.0,1.0]], ".small": [[0,-0.243,-0.105,0.951],[1,-0.244,-0.131,0.948],[2,-0.243,-0.105,0.951],[3,-0.193,-0.106,0.959],[4,-0.157,-0.1,0.965],[5,-0.115,-0.155,0.971],[6,0.012,-0.478,0.975],[7,0.191,-1.067,0.981],[8,0.442,-1.758,0.988],[9,0.658,-2.316,0.991],[10,0.754,-2.663,0.993],[11,0.846,-2.867,0.995],[12,0.897,-3.03,0.997],[13,0.917,-3.064,0.998],[14,0.921,-3.059,0.998],[15,0.913,-3.051,0.996],[16,0.914,-3.005,1.001],[17,0.86,-2.9,1.0],[18,0.839,-2.758,0.999],[19,0.77,-2.576,0.998],[20,0.69,-2.33,0.996],[21,0.595,-2.05,1.0],[22,0.474,-1.731,0.999],[23,0.405,-1.433,0.997],[24,0.318,-1.148,1.001],[25,0.248,-0.929,1.001],[26,0.226,-0.701,0.999],[27,0.135,-0.569,0.995],[28,0.088,-0.364,1.001],[29,0.063,-0.309,0.999],[30,0.027,-0.233,0.997],[31,0.025,-0.146,0.996],[32,0.018,-0.062,1.001],[33,-0.002,-0.023,1.001],[34,0.0,0.0,1.0]] },
    artifacts: { ".front": [[0,0.224,-0.121,0.934],[1,0.171,-0.094,0.937],[2,0.042,-0.067,0.945],[3,-0.135,0.002,0.955],[4,-0.261,0.04,0.963],[5,-0.358,0.089,0.971],[6,-0.433,0.093,0.978],[7,-0.46,0.121,0.983],[8,-0.488,0.13,0.989],[9,-0.5,0.146,0.991],[10,-0.497,0.158,0.994],[11,-0.475,0.143,0.997],[12,-0.459,0.136,0.999],[13,-0.427,0.135,1.0],[14,-0.372,0.113,1.001],[15,-0.307,0.09,1.0],[16,-0.251,0.063,0.999],[17,-0.198,0.06,1.0],[18,-0.152,0.042,1.001],[19,-0.113,0.031,1.001],[20,-0.076,0.029,1.001],[21,-0.059,0.03,1.0],[22,-0.049,0.012,1.001],[23,-0.035,0.009,1.002],[24,-0.02,0.005,1.001],[25,-0.014,-0.005,1.001],[26,-0.007,-0.008,1.002],[27,-0.004,-0.006,1.001],[28,-0.004,-0.006,1.001],[29,-0.004,-0.006,1.001],[30,-0.004,-0.006,1.001],[31,-0.004,-0.006,1.001],[32,-0.004,-0.006,1.001],[33,-0.004,-0.006,1.001],[34,-0.002,-0.002,1.002],[35,-0.002,-0.002,1.002],[36,0.0,0.0,1.0],[37,0.0,0.0,1.0],[38,0.0,0.0,1.0],[39,0.0,0.0,1.0]], ".back": [[0,-0.352,0.177,0.937],[1,-0.211,0.287,0.952],[2,-0.014,0.465,0.982],[3,0.269,0.706,1.026],[4,0.477,0.893,1.057],[5,0.621,0.995,1.08],[6,0.723,1.061,1.098],[7,0.783,1.088,1.107],[8,0.824,1.07,1.113],[9,0.836,1.068,1.117],[10,0.835,1.061,1.117],[11,0.831,1.001,1.116],[12,0.782,0.956,1.114],[13,0.73,0.878,1.104],[14,0.649,0.761,1.092],[15,0.568,0.66,1.078],[16,0.464,0.541,1.064],[17,0.37,0.421,1.052],[18,0.296,0.332,1.042],[19,0.215,0.261,1.032],[20,0.174,0.176,1.025],[21,0.133,0.097,1.019],[22,0.088,0.07,1.011],[23,0.056,0.045,1.01],[24,0.037,0.009,1.005],[25,0.009,-0.01,1.006],[26,-0.0,-0.016,1.006],[27,-0.009,-0.02,1.004],[28,-0.009,-0.02,1.004],[29,-0.009,-0.02,1.004],[30,-0.009,-0.02,1.004],[31,-0.009,-0.02,1.004],[32,-0.009,-0.02,1.004],[33,-0.009,-0.02,1.004],[34,-0.009,-0.02,1.004],[35,-0.009,-0.02,1.004],[36,0.0,0.0,1.0],[37,0.0,0.0,1.0],[38,0.0,0.0,1.0],[39,0.0,0.0,1.0]] },
    projects: { ".lid1": [[0,0,0.3],[1,0,0.601],[2,0,1.502],[3,0,2.402],[4,0,3.303],[5,0,3.604],[6,0,3.904],[7,0,3.904],[8,0,3.904],[9,0,3.904],[10,0,4.084],[11,0,3.934],[12,0,3.784],[13,0,3.483],[14,0,3.213],[15,0,2.402],[16,0,2.102],[17,0,1.652],[18,0,1.201],[19,0,0.901],[20,0,0.751],[21,0,0.601],[22,0,0.45],[23,0,0.3],[24,0,0.3],[25,0,0.15],[26,0,0.15],[27,0,0.06],[28,0,0.0],[29,0,0.0]], ".lid2": [[0,0,0.15],[1,0,0.45],[2,0,1.051],[3,0,1.351],[4,0,1.802],[5,0,1.952],[6,0,2.012],[7,0,2.012],[8,0,2.012],[9,0,2.012],[10,0,2.012],[11,0,1.862],[12,0,1.712],[13,0,1.411],[14,0,1.141],[15,0,0.751],[16,0,0.601],[17,0,0.45],[18,0,0.3],[19,0,0.15],[20,0,0.15],[21,0,0.15],[22,0,0.0],[23,0,0.0],[24,0,0.0],[25,0,0.0],[26,0,0.0],[27,0,0.0],[28,0,0.0],[29,0,0.0]] },
    skills: { ".sq": [[0,0.926],[1,0.926],[2,0.926],[3,0.963],[4,0.963],[5,0.963],[6,0.963],[7,1.0],[8,1.0],[9,1.0],[10,1.0]] },
    tag: { ".star": STAR }
  };
  /* Yǔ: Bewegung passend zur Figur; Regenzeichen lässt es einmal regnen (Maße wie in wesen.js) */
  const YU_ANIM = { ".reg": [[{ transform: "none", opacity: 1 }, { transform: "translateY(4px)", opacity: 0, offset: .3 }, { transform: "translateY(-4px)", opacity: 0, offset: .31 }, { transform: "none", opacity: 1, offset: .6 }, { transform: "translateY(1px)", opacity: 1, offset: .75 }, { transform: "none", opacity: 1 }], { duration: 620 }], ".dach": [[{ transform: "none" }, { transform: "translateY(-1.4px)", offset: .3 }, { transform: "translateY(.4px)", offset: .7 }, { transform: "none" }], { duration: 520 }] };
  async function yuPlay(btn) {
    if (calm()) return;
    const art = btn.querySelector(".ti").dataset.art, set = art && art !== "zeichen" ? (await import("./wesen.js")).SYMBOL_BEWEGUNG[art] : YU_ANIM;
    for (const [sel, [k, o]] of Object.entries(set)) for (const el of btn.querySelectorAll(sel)) el.animate(k, { ...o, delay: TAB_LEAD, easing: "ease-out" });   /* auch die Kopie der gleitenden Pille */
  }
  function tabPlay(btn) {
    if (btn.dataset.tab === "yu") { yuPlay(btn); return; }
    const set = TAB_ANIM[btn.dataset.tab];
    if (!set || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [sel, rows] of Object.entries(set)) {
      const last = rows[rows.length - 1][0];
      const frames = rows.map(r => ({
        offset: r[0] / last,
        transform: r.length === 2 ? `scale(${r[1]})` : `translate(${r[1]}px,${r[2]}px)${r[3] ? ` scale(${[].concat(r[3]).join(",")})` : ""}${r[4] ? ` rotate(${r[4]}deg)` : ""}`
      }));
      for (const el of btn.querySelectorAll(sel)) {   /* das Symbol und, solange die Pille gleitet, seine Kopie */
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
    for (const b of bar.querySelectorAll("[data-tab]")) {
      if (b.dataset.tab === tab) { const was = b.hasAttribute("aria-current"); b.setAttribute("aria-current", "page"); if (!was) tabPlay(b); } else b.removeAttribute("aria-current");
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
  for (const b of bar.querySelectorAll("[data-tab]")) {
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
  $("input").addEventListener("blur", () => { if (!pressing) document.body.classList.remove("typing"); });

  return { show, refresh, current: () => tab };
}
