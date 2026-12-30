/* Denk-Anzeige „Vier Tropfen“, räumlich und mit Zuständen (von Ehsan gewählt am 30.12.2026). Je Zustand genau eine Bewegung; beim Wechsel
   fließen die Tropfen aus ihrer augenblicklichen Lage in die neue. Alles läuft als Animation von transform und opacity im Grafikteil: die
   Bahnen werden einmal berechnet, danach arbeitet JavaScript erst beim nächsten Wechsel wieder.
   tropfen() → { el, zustand(name) } · zuSchritt(Beschriftung) → Zustand · ausklang(Antwort, tropfen) lässt sie am Ende verschwinden */
const TAU = Math.PI * 2, F = 3.2, fr = (x) => x - Math.floor(x), glatt = (x) => x * x * (3 - 2 * x), feder = (x) => { const c = 1.35; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
/* Lage je Tropfen i zur Zeit t: x, y, z in −1…1 (z nach vorn), r = Neigung in Grad, g = Größe, o = Deckkraft */
export const ZUSTAND = {
  /* Denkt nach: Regen in der Tiefe. Zwei Tropfen fallen vorn, groß und schnell, zwei hinten, klein und langsam */
  denkt: { T: 3, lage(i, t) { const v = i % 2 === 0, u = fr(t / 3 * (v ? 2 : 1) + [.1, .35, .6, .85][i]), y = -1 + 2 * u; return { x: [-.5, -.08, .3, .74][i] - y * .2, y, z: v ? .75 : -.9, r: 12, g: 1, o: Math.sin(Math.PI * u) ** .55 }; } },
  /* Sucht und liest: die vier kreisen um eine Mitte, wie ein Blick, der herumgeht */
  sucht: { T: 2.8, lage(i, t) { const w = TAU * (t / 2.8 + i / 4); return { x: .74 * Math.cos(w), y: .26 * Math.sin(w), z: .85 * Math.sin(w), r: 0, g: .95, o: 1 }; } },
  /* Baut: zwei Lagen drehen sich gegeneinander und rasten in Vierteln ein, wie Teile, die man zusammensetzt */
  baut: { T: 4.8, lage(i, t) { const p = t / 1.2, s = Math.floor(p), w = Math.PI / 4 + (s + feder(Math.min(1, fr(p) / .62))) * Math.PI / 2, oben = i < 2, a = (oben ? w : -w) + (i % 2) * Math.PI; return { x: .5 * Math.cos(a), y: oben ? -.42 : .42, z: .75 * Math.sin(a), r: 0, g: .95, o: 1 }; } },
  /* Schreibt: die Tropfen legen sich als Zeile hin, eine Welle läuft in Leserichtung durch und hebt sie nach vorn */
  schreibt: { T: 1.4, lage(i, t) { const u = fr(t / 1.4 - i * .13), h = u < .5 ? Math.sin(Math.PI * u * 2) ** 2 : 0; return { x: -.75 + i * .5, y: .16 - .42 * h, z: -.35 + 1.05 * h, r: 90, g: .62, o: 1 }; } },
  /* Fertig: alle vier fallen zu einem Tropfen zusammen, der verschwindet. Läuft einmal */
  fertig: { T: .9, einmal: true, lage(i, t) { const u = Math.min(1, t / .9), k = glatt(Math.min(1, u / .5)), e = Math.max(0, (u - .55) / .45); return { x: (1 - k) * (-.75 + i * .5), y: (1 - k) * .16 + e * e * .5, z: .8 * k, r: 90 * (1 - k), g: .62 + .6 * k, o: 1 - glatt(Math.min(1, e)) }; } },
};
/* Hinten kleiner und dunkler. Jeder Tropfen liegt doppelt da, einmal in der hinteren und einmal in der vorderen Ebene; zu sehen ist immer nur
   der passende. So verdeckt vorn wirklich hinten, ohne z-index mitten in der Bewegung umzuschalten (das müsste der Hauptfaden tun). */
const bild = (p, vorn) => { const s = F / (F - p.z); return { transform: `translate(${(p.x * s * .42).toFixed(4)}em,${(p.y * s * .42).toFixed(4)}em) rotate(${p.r.toFixed(1)}deg) scale(${(s * p.g).toFixed(3)})`, opacity: vorn === p.z >= 0 ? +p.o.toFixed(3) : 0 }; };
const licht = (p) => ({ opacity: +Math.min(1, Math.max(.12, .12 + .88 * (p.z + .9) / 1.65)).toFixed(3) });
const mische = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, a[n] + (b[n] - a[n]) * k]));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches, WECHSEL = .46;

export function tropfen(start) {
  const el = document.createElement("span"); el.className = "denk"; el.setAttribute("aria-hidden", "true");
  const t = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const n = el.appendChild(document.createElement("i")); n.append(document.createElement("u")); return n; });
  let jetzt = null, seit = 0, laufend = [], bahnJetzt = null;
  function zustand(name) {
    if (name === jetzt || !ZUSTAND[name]) return;
    const B = ZUSTAND[name], tau = (performance.now() - seit) / 1000, alt = laufend, A = bahnJetzt && { lage: tau < WECHSEL ? bahnJetzt : ZUSTAND[jetzt].lage }; laufend = [];
    jetzt = name; seit = performance.now();
    /* Wo die Tropfen gerade wirklich sind, auch mitten in einem Übergang: folgt schnell der nächste Schritt, springt nichts */
    bahnJetzt = A ? (i, t) => (t < WECHSEL ? mische(A.lage(i, tau + t), B.lage(i, t), glatt(t / WECHSEL)) : B.lage(i, t)) : B.lage;
    const runde = laufend;
    t.forEach((n, j) => {
      const i = j % 4, vorn = j > 3;
      const lege = (lagen, opt) => { const a = [n.animate(lagen.map((p) => bild(p, vorn)), opt), n.firstChild.animate(lagen.map(licht), opt)]; runde.push(...a); return a; };
      if (calm()) { const p = B.lage(i, B.T * .3); Object.assign(n.style, bild(p, vorn)); Object.assign(n.firstChild.style, licht(p)); return; }
      const N = Math.round(B.T * 20) + 4, bahn = Array.from({ length: N + 1 }, (_, k) => B.lage(i, B.T * Math.min(k / N, .99999)));
      if (B.einmal) return lege(A ? bahn.map((b, k) => (k > 8 ? b : mische(A.lage(i, tau + B.T * k / N), b, glatt(k / 8)))) : bahn, { duration: B.T * 1000, fill: "forwards" });
      const los = (ab) => lege(bahn, { duration: B.T * 1000, iterations: Infinity, iterationStart: ab });
      if (!A) return los(0);
      const w = lege(Array.from({ length: 19 }, (_, k) => mische(A.lage(i, tau + WECHSEL * k / 18), B.lage(i, WECHSEL * k / 18), glatt(k / 18))), { duration: WECHSEL * 1000, fill: "forwards" });
      /* erst wenn der Übergang fertig ist, übernimmt die Schleife: zwei Animationen auf derselben Eigenschaft rechnete der Browser im Hauptfaden */
      w[0].onfinish = () => { if (runde !== laufend) return; los((WECHSEL / B.T) % 1); w.forEach((a) => a.cancel()); };
    });
    alt.forEach((a) => a.cancel());
  }
  if (start) zustand(start);
  return { el, zustand, get jetzt() { return jetzt; } };
}
/* Welche Anzeige zu welchem Schritt gehört (Texte aus steps.js) */
export const zuSchritt = (l) => (/^(Liest|Recherch|Durchsucht|Sucht)/.test(l) ? "sucht" : /^Schreibt Antwort/.test(l) ? "schreibt" : /^(Erstellt|Schreibt|Baut|Lädt|Merkt|Nutzt)/.test(l) ? "baut" : "denkt");
/* Antwort fertig: die Tropfen fallen zu einem zusammen, ihr Platz schließt sich danach weich. Text und Knöpfe stehen längst da, nichts wartet darauf */
export function ausklang(bot, t) {
  if (calm()) return;
  const kopf = bot.querySelector(".steps>summary"), platz = document.createElement("span"); platz.className = `denk-ende${kopf ? " inzeile" : ""}`; platz.append(t.el);
  (kopf || bot).prepend(platz); t.zustand("fertig");
  const zu = kopf ? { width: ["1.375rem", "0rem"], marginRight: ["0rem", "-.5rem"] } : { height: ["2.25rem", "0rem"] };
  platz.animate(zu, { duration: 260, delay: 640, easing: "cubic-bezier(.23,1,.32,1)", fill: "forwards" }).finished.catch(() => {}).then(() => platz.remove());
}
