/* Stärke-Regler (Ablauf und Maße nach der Aufnahme vom 30.12.2026, 402 pt breit gemessen; Farben aus Yúns Stylesheet).
   Er wächst aus dem Modell-Knopf, die Eingabezeile dahinter verschwimmt. Darüber steht „Modell Stärke ›“: ein Tipp darauf öffnet die Modelle.
   Der Knopf folgt dem Finger, die Stärke wechselt auf halbem Weg zur nächsten Raste, beim Loslassen federt er ein.
   Bewegt wird nur per transform, darum bleibt es auch flüssig, während eine Antwort läuft. */
import { el, icon } from "./ui.js";
import { calm } from "./state.js";

const RAND = 12, HALB = 24;   /* Luft um die blaue Fläche, ihr Radius; der weiße Knopf (40) sitzt mit 4 Luft darin */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let offen = null;
export const staerkeOffen = () => !!offen;
export const staerkeZu = () => offen?.zu();

/* host: Fläche, in der Zeile und Regler liegen · knopf: daraus wächst er · stufen: [{ key, label }] · name: Modellname
   wahl(key) bei jedem Rastenwechsel · modell(): Tipp auf den Namen · zu(): nach dem Schließen */
export function zeigeStaerke({ host, knopf, stufen, jetzt, name, wahl, modell, zu }) {
  offen?.zu(true);
  const n = stufen.length, letzte = Math.max(1, n - 1);
  let i = Math.max(0, stufen.findIndex((s) => s.key === jetzt));
  const wert = el("span", { text: stufen[i].label });
  const kopf = el("button.stk-n", { type: "button", html: "<b></b>", "aria-label": "Modell auswählen" });
  kopf.firstChild.textContent = name; kopf.append(wert); kopf.insertAdjacentHTML("beforeend", icon("chevron-right"));
  const fuell = el("i.stk-fuell"), griff = el("i.stk-griff"), punkte = stufen.map(() => el("i.stk-p"));
  const bahn = el("div.stk-b", { role: "slider", tabindex: "0", "aria-label": "Stärke", "aria-valuemin": "0", "aria-valuemax": String(n - 1) },
    el("div.stk-f", {}, fuell), ...punkte, griff);
  const box = el("div.stk", {}, kopf, bahn);
  host.append(box); host.classList.add("stark");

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

  /* Wachsen: Ursprung ist der Modell-Knopf */
  const r = box.getBoundingClientRect(), a = knopf.getBoundingClientRect();
  box.style.transformOrigin = `${clamp(a.left + a.width / 2 - r.left, 0, r.width)}px ${clamp(a.top + a.height / 2 - r.top, 0, r.height)}px`;
  const klein = { opacity: 0, transform: `scale(${clamp(a.width / r.width, .3, .6)})` }, gross = { opacity: 1, transform: "none" };
  if (!calm()) box.animate([klein, { opacity: 1, offset: .55 }, gross], { duration: 300, easing: "cubic-bezier(.3,1.18,.4,1)" });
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
      if (sofort || calm()) box.remove();
      else box.animate([gross, klein], { duration: 190, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" }).finished.then(() => box.remove(), () => box.remove());
      zu?.();
    },
  };
  return api;
}
