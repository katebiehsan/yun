/* Wortmarke YUN in der Seitenleiste. Eigene Zeichnung im Schriftstil des K3.2-Flash-Films (30.12.2026), dort nachgemessen:
   Strich 12,2 % der Höhe, 3 % Luft zwischen den Buchstaben, Ecken 16 %, ein Buchstabe je Wort ist gestreckt.
   Bewegung: die Streckung läuft von N über U zum Y zurück, die Gesamtbreite bleibt gleich, die Buchstaben richten sich dabei auf.
   Sie läuft einmal beim Öffnen der Leiste und weiter, solange Yún antwortet oder Yǔ im Hintergrund arbeitet. Sonst steht alles
   und ist grau wie bisher (klein und dezent). */
import { isWide } from "./breit.js";
const H = 100, S = 12.2, T = S / 2, B = H - T, R = 16, SCHMAL = 74, MEHR = 96, FUGE = S + 3, RUHE = 12, WACH = 3;
const svg = document.getElementById("logo"), weg = svg?.querySelector("path"), z = (x) => +x.toFixed(2), rad = Math.PI / 180;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const bogen = (x, y, s) => `A${R} ${R} 0 0 ${s} ${z(x)} ${z(y)}`;

/* anteil: wie viel der Streckung Y, U und N gerade haben (zusammen 1); grad: Neigung, die Grundlinie bleibt stehen */
export function form([y, u, n], grad = RUHE) {
  const wy = SCHMAL + MEHR * y, wu = SCHMAL + MEHR * u, wn = SCHMAL + MEHR * n, a = T, b = a + wy, c = b + FUGE, d = c + wu, e = d + FUGE, f = e + wn;
  return { d: `M${z(a)} 0V${50 - R}${bogen(a + R, 50, 0)}H${z(b)}M${z(b)} 0V${z(B - R)}${bogen(b - R, B, 1)}H0`
      + `M${z(c)} 0V${z(B - R)}${bogen(c + R, B, 0)}H${z(d - R)}${bogen(d, B - R, 0)}V0`
      + `M${z(e)} ${H}V${z(T + R)}${bogen(e + R, T, 1)}H${z(f - R)}${bogen(f, T + R, 1)}V${H}`,
    t: `matrix(1 0 ${z(-Math.tan(grad * rad) * 1e3) / 1e3} 1 ${z(H * Math.tan(grad * rad))} 0)` };
}
const Y = [1, 0, 0], WEGE = [Y, [0, 0, 1], [0, 1, 0], Y], weich = (x) => x * x * x * (x * (6 * x - 15) + 10);
/* u von 0 bis 1: ein ganzer Durchlauf */
export function stelle(u) {
  const p = Math.min(2.9999, Math.max(0, u) * 3), i = Math.floor(p), k = weich(p - i), v = WEGE[i], w = WEGE[i + 1];
  return form(v.map((x, j) => x + (w[j] - x) * k), RUHE + (WACH - RUHE) * weich(Math.min(1, Math.min(u, 1 - u) * 4)));
}
const setze = (f) => { weg.setAttribute("d", f.d); weg.setAttribute("transform", f.t); };

const DAUER = 1050, PAUSE = 650, an = new Set();
let raf = 0, warte = 0;
const zuSehen = () => document.visibilityState === "visible" && (isWide() || document.body.classList.contains("drawer-open"));
function lauf(spaeter = 0) {
  if (!weg || raf || calm()) return;
  clearTimeout(warte); warte = 0;
  const t0 = performance.now() + spaeter;
  const bild = (jetzt) => {
    const u = (jetzt - t0) / DAUER;
    if (u >= 1 || !zuSehen()) { raf = 0; setze(form(Y)); if (an.size && zuSehen()) warte = setTimeout(lauf, PAUSE); return; }
    if (u > 0) setze(stelle(u));
    raf = requestAnimationFrame(bild);
  };
  raf = requestAnimationFrame(bild);
}
/* wer: "chat" oder "yu"; ja: arbeitet gerade */
export function arbeitet(wer, ja) {
  if (ja === an.has(wer)) return;
  if (ja) an.add(wer); else an.delete(wer);
  svg?.classList.toggle("an", an.size > 0); svg?.setAttribute("aria-label", an.size ? "Yún arbeitet" : "Yún");
  if (an.size && !raf && !warte && zuSehen()) lauf();
}
export const logoLauf = () => lauf(140);   /* erst wenn die Leiste zu sehen ist */
svg?.parentElement.addEventListener("click", () => lauf());
document.addEventListener("visibilitychange", () => { if (an.size && zuSehen()) lauf(); });
