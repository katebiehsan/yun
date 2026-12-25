/* Denk-Anzeige „Raumknoten“: der Wolkenknoten aus dem App-Icon dreht sich räumlich,
   fällt zu einem Punkt zusammen und baut sich neu auf. Eine Schleife für alle sichtbaren Anzeigen. */
const N = 240, TAU = Math.PI * 2, T = 3.6, FG = [141, 180, 196], DARK = 25;
const live = typeof document === "undefined" ? [] : document.getElementsByClassName("knoten");
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/* 1 = Knoten offen, 0 = Punkt */
function open(u) { if (u < .34) return 1; if (u < .54) return 1 - ease((u - .34) / .2); if (u < .62) return 0; if (u < .84) return ease((u - .62) / .22); return 1; }
function points(k, ax, ay, az) {
  const P = [];
  for (let i = 0; i < N; i++) {
    const s = TAU * 3 * i / N, r = 45 * k + 22.5 * k * k * Math.cos(4 * s / 3);
    let x = r * Math.cos(s), y = r * Math.sin(s), z = 22.5 * k * Math.sin(4 * s / 3), c, n;
    c = Math.cos(az); n = Math.sin(az); [x, y] = [x * c - y * n, x * n + y * c];
    c = Math.cos(ax); n = Math.sin(ax); [y, z] = [y * c - z * n, y * n + z * c];
    c = Math.cos(ay); n = Math.sin(ay); [x, z] = [x * c + z * n, -x * n + z * c];
    const f = 260 / (260 - z); P.push([x * f, y * f, z]);
  }
  return P;
}
const tone = (z) => { const a = .45 + .55 * Math.max(0, Math.min(1, .5 + z / 50)); return "rgb(" + FG.map((v) => Math.round(DARK + (v - DARK) * a)).join(",") + ")"; };
function draw(cv, t) {
  const size = cv.clientWidth; if (!size) return;
  const px = Math.round(size * (devicePixelRatio || 1)); if (cv.width !== px) cv.width = cv.height = px;
  const g = cv.getContext("2d"), S = px / 156;
  g.setTransform(S, 0, 0, S, px / 2, px / 2); g.clearRect(-78, -78, 156, 156);
  g.lineCap = g.lineJoin = "round";
  const u = (t % T) / T, k = open(u), v = Math.min(u / .34, 1);
  if (k > .04) {
    const P = points(k, Math.sin(Math.PI * v) * .95, ease(v) * TAU, (1 - k) * Math.PI * .5), seg = [];
    for (let i = 0; i < N; i += 4) { const q = []; for (let j = 0; j <= 4; j++) q.push(P[(i + j) % N]); seg.push({ q, z: q[2][2] }); }
    seg.sort((a, b) => a.z - b.z);
    g.lineWidth = 15 * (.35 + .65 * k);
    for (const s of seg) { g.strokeStyle = tone(s.z); g.beginPath(); g.moveTo(s.q[0][0], s.q[0][1]); for (let j = 1; j < 5; j++) g.lineTo(s.q[j][0], s.q[j][1]); g.stroke(); }
  }
  const dot = 1 - k;
  if (dot > .6) { g.fillStyle = "rgb(" + FG.join(",") + ")"; g.beginPath(); g.arc(0, 0, 22 * (dot - .6) / .4, 0, TAU); g.fill(); }
}
let frame = 0;
function tick(now) {
  frame = 0;
  if (!live.length) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const cv of live) draw(cv, still ? 0 : now / 1000);
  frame = requestAnimationFrame(tick);
}
export const spinner = () => {
  if (!frame && typeof requestAnimationFrame === "function") frame = requestAnimationFrame(tick);
  return '<canvas class="think3d knoten" aria-hidden="true"></canvas>';
};
