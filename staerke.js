/* Stärke-Regler (Ablauf, Maße und Farben nach der Aufnahme vom 30.12.2026, 22:37, 402 pt breit und Bild für Bild gemessen).
   Die Bahn wächst aus dem Modell-Knopf; dessen Text fliegt mit: die Stärke wird zur blauen Überschrift, der Modellname steht darunter
   (ein Tipp darauf öffnet die Modelle). Links der Blitz (schnellster Anbieter), rechts zurück auf die Vorgabe. Dahinter verschwimmt alles.
   Der Knopf folgt dem Finger, die Stärke wechselt auf halbem Weg zur nächsten Raste, beim Loslassen federt er ein.
   Bewegt wird nur per transform, darum bleibt es auch flüssig, während eine Antwort läuft. */
import { el, icon } from "./ui.js";
import { calm } from "./state.js";

const RAND = 12, HALB = 24;   /* Luft um die blaue Fläche, ihr Radius; der weiße Knopf (40) sitzt mit 4 Luft darin */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* Verlauf der Aufnahme, ein Wert je Bild (60 je Sekunde): auf mit einem Hauch Überschwingen, zu etwas schneller */
const AUF = { duration: 333, easing: "linear(0,.02,.17,.33,.48,.61,.71,.8,.88,.93,.967,.988,1.004,1.008,1.008,1.007,1.005,1.003,1.001,1,1)", fill: "backwards" };
const ZU = { duration: 183, easing: "linear(0,.1,.26,.43,.6,.74,.85,.92,.97,.99,1)", fill: "forwards" };
const BLITZ = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M13.9 2.9 3.9 13.6H11L10.1 21.1 20.1 10.4H13Z"/></svg>';
const ZURUECK = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.6 3.9V9.1H8.8M3.9 9A8.9 8.9 0 1 1 3.1 12.6"/></svg>';
let offen = null, rest = null;   /* rest: räumt einen Regler weg, der gerade noch zugeht */
export const staerkeOffen = () => !!offen;
export const staerkeZu = () => offen?.zu();

/* host: Fläche, in der Zeile und Regler liegen · knopf: daraus wächst er · stufen: [{ key, label }] · name: Modellname
   blitz: ist er an · blitzen(): umschalten, gibt den neuen Stand zurück · vorgabe(): Stärke, auf die Zurück springt
   wahl(key) bei jedem Rastenwechsel · modell(): Tipp auf den Namen · zu(): nach dem Schließen */
export function zeigeStaerke({ host, knopf, stufen, jetzt, name, blitz, blitzen, vorgabe, wahl, modell, zu }) {
  offen?.zu(true); rest?.();
  const n = stufen.length, letzte = Math.max(1, n - 1);
  let i = Math.max(0, stufen.findIndex((s) => s.key === jetzt));
  const wert = el("span", { text: stufen[i].label });
  const titel = el("b", { text: name }), zeile = el("em", {}, titel); zeile.insertAdjacentHTML("beforeend", icon("chevron-right"));
  const kopf = el("button.stk-n", { type: "button", "aria-label": "Modell auswählen" }, wert, zeile);
  const schnell = el("button.stk-i", { type: "button", html: BLITZ, "aria-label": "Schnellster Anbieter", "aria-pressed": String(!!blitz) });
  const zurueck = el("button.stk-i", { type: "button", html: ZURUECK, "aria-label": "Stärke zurücksetzen" });
  const fuell = el("i.stk-fuell"), griff = el("i.stk-griff"), punkte = stufen.map(() => el("i.stk-p"));
  const bahn = el("div.stk-b", { role: "slider", tabindex: "0", "aria-label": "Stärke", "aria-valuemin": "0", "aria-valuemax": String(n - 1) },
    el("div.stk-f", {}, fuell), ...punkte, griff);
  const box = el("div.stk", {}, el("div.stk-k", {}, schnell, kopf, zurueck), bahn), nebel = el("div.stk-nebel", { "aria-hidden": "true" });
  host.append(nebel, box); host.classList.add("stark");
  /* Die Bahn liegt mittig auf dem Modell-Knopf, aber nie unter der Tastatur */
  {
    const h = host.getBoundingClientRect(), k = knopf.getBoundingClientRect(), vv = window.visualViewport;
    const unten = Math.max(h.bottom - (k.top + k.height / 2) - bahn.offsetHeight / 2, h.bottom - (vv ? vv.offsetTop + vv.height : innerHeight) + 2);
    box.style.bottom = `${unten}px`; nebel.style.bottom = `${unten - 24}px`; nebel.style.height = `${box.offsetHeight + 48}px`;
  }

  const B = bahn.clientWidth, von = RAND + HALB, weit = B - 2 * von, raste = (k) => von + (weit * k) / letzte;
  punkte.forEach((p, k) => { p.style.left = `${raste(k)}px`; });
  /* Feder: x folgt ziel; gezogen straff, losgelassen mit einem Hauch Überschwingen */
  let x = raste(i), v = 0, ziel = x, zug = null, raf = 0, zuletzt = 0, over = 0;
  function male() {
    griff.style.transform = `translate3d(${x}px,0,0)`;
    fuell.style.transform = `translate3d(${x - B + RAND + HALB}px,0,0)`;   /* rechte Kante der Fläche = Mitte des Knopfs + Radius */
    bahn.style.transform = over ? `translate3d(${over}px,0,0)` : "";
  }
  function bild(t) {
    const dt = clamp((t - (zuletzt || t - 16)) / 1000, .001, .034), [k, c] = zug ? [1400, 74] : [420, 33]; zuletzt = t;
    for (let m = 4, h = dt / 4; m--;) { v += ((ziel - x) * k - v * c) * h; x += v * h; }
    if (!zug) over += (0 - over) * (1 - Math.exp(-dt * 18));
    x = clamp(x, von - 2, B - von + 2);
    const ruhig = !zug && Math.abs(ziel - x) < .2 && Math.abs(v) < 6 && Math.abs(over) < .1;
    if (ruhig) { x = ziel; v = 0; over = 0; }
    male(); raf = ruhig ? 0 : requestAnimationFrame(bild);
  }
  const los = () => { if (calm()) { x = ziel; v = over = 0; male(); return; } if (!raf) { zuletzt = 0; raf = requestAnimationFrame(bild); } };
  function setze(k) {
    if (k === i) return;
    i = k; wert.textContent = stufen[k].label; sag(); wahl(stufen[k].key);
  }
  const sag = () => { bahn.setAttribute("aria-valuenow", String(i)); bahn.setAttribute("aria-valuetext", stufen[i].label); };
  const nah = (p) => clamp(Math.round(((p - von) / weit) * letzte), 0, n - 1);
  function ziehen(p) {
    const q = clamp(p, von, B - von); ziel = q;
    over = clamp((p - q) * .05, -5, 5);   /* über das Ende hinaus gibt die ganze Bahn ein wenig nach */
    setze(nah(q)); los();
  }
  const loslassen = () => { zug = null; bahn.classList.remove("zug"); ziel = raste(i); los(); };

  bahn.addEventListener("pointerdown", (e) => {
    if (zug || e.button > 0) return;
    const p = e.clientX - bahn.getBoundingClientRect().left;
    zug = { id: e.pointerId, ab: Math.abs(p - x) < 34 ? p - x : 0 };   /* am Knopf gegriffen: er springt nicht unter den Finger */
    try { bahn.setPointerCapture(e.pointerId); } catch {}
    bahn.classList.add("zug"); ziehen(p - zug.ab);
  });
  bahn.addEventListener("pointermove", (e) => { if (zug?.id === e.pointerId) ziehen(e.clientX - bahn.getBoundingClientRect().left + over - zug.ab); });
  for (const art of ["pointerup", "pointercancel"]) bahn.addEventListener(art, (e) => { if (zug?.id === e.pointerId) loslassen(); });
  bahn.addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return;
    e.preventDefault(); setze(clamp(i + d, 0, n - 1)); ziel = raste(i); los();
  });
  kopf.addEventListener("click", () => { api.zu(); modell(); });
  schnell.addEventListener("click", () => schnell.setAttribute("aria-pressed", String(blitzen())));
  zurueck.addEventListener("click", () => {
    setze(Math.max(0, stufen.findIndex((s) => s.key === vorgabe()))); ziel = raste(i); los();
    if (!calm()) zurueck.firstChild.animate([{ transform: "none" }, { transform: "rotate(-360deg)" }], { duration: 420, easing: "cubic-bezier(.3,.7,.2,1)" });
  });
  box.addEventListener("mousedown", (e) => e.preventDefault());   /* die Tastatur bleibt offen */

  /* Tipp daneben schließt und löst sonst nichts aus */
  const daneben = (e) => {
    if (box.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation(); api.zu();
    const schluck = (k) => { k.preventDefault(); k.stopPropagation(); };
    for (const a of ["click", "mousedown"]) document.addEventListener(a, schluck, { capture: true, once: true });
    setTimeout(() => { for (const a of ["click", "mousedown"]) document.removeEventListener(a, schluck, true); }, 400);
  };
  const taste = (e) => { if (e.key === "Escape") { e.stopPropagation(); api.zu(); } };
  setTimeout(() => { if (offen === api) document.addEventListener("pointerdown", daneben, true); }, 0);
  document.addEventListener("keydown", taste, true);

  /* Fliegen: jedes Teil beginnt dort, wo es im Knopf steht. Die Orte werden beim Schließen neu gemessen, die Stärke kann ein anderes Wort sein. */
  function wege() {
    const r = (e) => e.getBoundingClientRect(), gr = (e) => parseFloat(getComputedStyle(e).fontSize), k = r(knopf), b = r(bahn);
    const text = (e, q) => { const n = r(e), v = r(q); return `translate(${v.left - n.left}px,${v.top + v.height / 2 - n.top - n.height / 2}px) scale(${gr(q) / gr(e)})`; };
    const [alt, neu] = [knopf.lastElementChild, knopf.firstElementChild];
    return [
      [bahn, { opacity: 0, transform: `translate(${k.left - b.left}px,0) scale(${clamp(k.width / b.width, .25, .6)})` }, { opacity: 1, transform: "none" }],
      [wert, { color: getComputedStyle(alt).color, transform: text(wert, alt) }, { color: getComputedStyle(wert).color, transform: "none" }],
      [titel, { color: getComputedStyle(neu).color, transform: text(titel, neu) }, { color: getComputedStyle(titel).color, transform: "none" }],
      [zeile.lastElementChild, { opacity: 0, transform: text(titel, neu).replace(/ scale.*/, "") }, { opacity: 1, transform: "none" }],
      ...[schnell, zurueck, nebel].map((e) => [e, { opacity: 0 }, { opacity: 1 }]),
    ];
  }
  knopf.classList.add("fliegt");
  if (!calm()) for (const [e, klein, gross] of wege()) e.animate([klein, gross], AUF);
  sag(); male();

  const api = offen = {
    /* Gehalten statt getippt: derselbe Finger zieht gleich weiter, gemessen ab der Stelle, an der er lag */
    finger(dx, start) { if (start || !zug) { zug = { id: -1, ab: x }; bahn.classList.add("zug"); } ziehen(zug.ab + dx); },
    los() { if (zug?.id === -1) loslassen(); },
    zu(sofort) {
      if (offen !== api) return;
      offen = null; cancelAnimationFrame(raf); raf = 1;
      document.removeEventListener("pointerdown", daneben, true); document.removeEventListener("keydown", taste, true);
      host.classList.remove("stark"); box.inert = true;
      const weg = rest = () => { box.remove(); nebel.remove(); if (rest === weg) rest = null; if (!offen) knopf.classList.remove("fliegt"); };
      if (sofort || calm()) weg();
      else {
        const teile = [bahn, wert, titel, zeile.lastElementChild, schnell, zurueck, nebel];
        for (const e of teile) for (const l of e.getAnimations()) l.cancel();
        const lauf = wege().map(([e, klein, gross]) => e.animate([gross, klein], ZU));
        Promise.allSettled(lauf.map((l) => l.finished)).then(weg);
      }
      zu?.();
    },
  };
  return api;
}
