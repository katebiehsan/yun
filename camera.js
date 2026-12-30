/* Yún: Kamera unter dem Eingabefeld, wie in der Claude-App. Ohne Zugriff bleibt die Systemkamera als Ausweg. */
import { el, icon, anchorMenu } from "./ui.js";
import { tempo } from "./seitenleiste.js";
import { $, input } from "./state.js";

let slot = null, panel = null, flaeche = null, bild = null, decke = null, video = null, shutter = null, note = null, stream = null, use = null;
let facing = "environment", run = 0, wired = false;
/* iOS braucht rund eine Sekunde, bis die Kamera Bilder liefert (Aufnahme vom 30.12.2026: 1,5 s vom Tippen bis zum Bild). Darum läuft sie schon an, sobald das Plus-Menü
   aufgeht, aber nur, wenn der Zugriff bereits erlaubt ist (sonst käme die Frage von iOS ungebeten). Wird etwas anderes gewählt, geht sie sofort wieder aus. */
let warm = null, erlaubt = false, letztes = null;
const hol = () => navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
const aus = (s) => s.getTracks().forEach((t) => t.stop());
export async function vorwaermen() {
  if (warm || panel || !navigator.mediaDevices?.getUserMedia) return;
  const w = warm = { ok: true, p: null };
  const darf = erlaubt || await navigator.permissions?.query({ name: "camera" }).then((x) => x.state === "granted", () => false);
  if (!darf || !w.ok || warm !== w) { if (warm === w) warm = null; return; }
  w.p = hol(); w.p.then((s) => { if (!w.ok) aus(s); }, () => { if (warm === w) warm = null; });
}
export function abkuehlen() {
  const w = warm; warm = null; if (!w) return;
  w.ok = false; w.p?.then(aus, () => {});
}
const two = (n) => String(n).padStart(2, "0");

/* take: nimmt das Foto als Datei an; system und photos öffnen die iOS-Auswahl */
export function openCamera({ take, system, photos }) {
  if (!navigator.mediaDevices?.getUserMedia) return system();
  if (panel) return;
  wire();
  input.blur();
  use = { take, system, photos };
  video = el("video", { autoplay: true, playsinline: true });
  video.muted = true;
  shutter = el("button.cam-shot", { type: "button", "aria-label": "Foto aufnehmen", disabled: true, onclick: shoot });
  note = el("div.cam-note", { hidden: true });
  const close = el("button.cam-btn.cam-x", { type: "button", "aria-label": "Kamera schließen", html: icon("xmark"), onclick: closeCamera });
  const more = el("button.cam-btn.cam-more", { type: "button", "aria-label": "Kamera-Optionen", "aria-haspopup": "menu", html: icon("ellipsis") });
  more.addEventListener("click", () => anchorMenu(more, [
    { lead: "arrow-clockwise", title: "Kamera wechseln", onClick: () => { facing = facing === "user" ? "environment" : "user"; start(); } },
    { lead: "photo", title: "Aus Fotos wählen", onClick: () => { closeCamera(); photos(); } },
  ], { below: true }));
  const grab = el("div.cam-grab", { "aria-hidden": "true" }, el("i"));
  /* panel schneidet unten ab, flaeche oben: Beide sind immer so groß wie die offene Kamera und werden nur verschoben. Das Video wird nie neu bemessen, nur skaliert */
  decke = el("canvas.cam-c", { "aria-hidden": "true" });
  bild = el("div.cam-v", {}, video, decke);
  flaeche = el("div.cam-t", {}, bild, note, grab, close, more);
  panel = el("div.cam", { role: "group", "aria-label": "Kamera" }, flaeche, shutter);
  slot = el("div.cam-slot", {}, panel);
  $("form").append(slot);
  document.body.classList.add("cam-on");
  lage = null; big = false; messen(); zug(grab);
  /* die Zeile fährt beim Öffnen noch an ihren Platz: danach einmal genau messen */
  setTimeout(() => { if (panel && !big && !ziehend) messen(); }, 320);
  start();
}

export function closeCamera() {
  if (!panel) return;
  run++;
  merken();
  stop();
  slot.remove(); slot = panel = flaeche = bild = decke = video = shutter = note = use = lage = null; ziehend = false;
  document.body.classList.remove("cam-on");
}

/* Griff wie in Claude: hoch füllt die Kamera den Platz bis unter die Kopfleiste und liegt über der Zeile, runter wird sie klein, ganz runter geht sie zu.
   Ein Wert steuert alles: h = sichtbare Höhe. Bewegt wird nur mit transform, damit iOS es ohne neues Layout auf der Grafikkarte erledigt. */
let big = false, lage = null, ziehend = false;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function messen() {
  const s = slot.getBoundingClientRect(), kopf = Math.max(...["menuBtn", "ghostBtn"].map((i) => document.getElementById(i)?.getBoundingClientRect().bottom || 0));
  const breit = slot.offsetWidth, klein = slot.offsetHeight, rand = Math.min(Math.max(0, s.left - slot.offsetParent.getBoundingClientRect().left), 48), unten = Math.max(0, innerHeight - s.bottom);
  const B = breit + 2 * rand, H = Math.max(klein, innerHeight - Math.max(kopf, 44) - 8);
  lage = { klein, gross: H, unten, B, H, eng: breit / B };
  Object.assign(panel.style, { left: `${-rand}px`, width: `${B}px`, bottom: `${-unten}px`, height: `${H}px` });
  format(); setzen(big ? H : klein);
}
/* Das Bild ist genau so geformt wie der Kamerastrom und deckt die offene Kamera ab */
function format() {
  if (!lage) return;
  const q = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 3 / 4, w = Math.max(lage.B, lage.H * q);
  lage.vb = w; lage.vh = w / q;
  bild.style.width = `${w}px`; bild.style.height = `${w / q}px`;
}
function setzen(h) {
  const m = lage, p = Math.min(1, Math.max(0, (h - m.klein) / Math.max(1, m.gross - m.klein)));
  const hoch = h > m.gross ? m.gross : Math.max(h, m.klein), weg = m.klein - Math.min(h, m.klein);
  const eng = m.eng + (1 - m.eng) * p, innen = hoch / eng, k = Math.max(m.B / m.vb, innen / m.vh);   /* innen: sichtbare Höhe vor dem Verkleinern */
  panel.style.transform = `translateY(${weg - m.unten * (1 - p)}px) scale(${eng})`;
  flaeche.style.transform = `translateY(${m.H - innen}px)`;
  bild.style.transform = `translate(${(m.B - m.vb) / 2}px,${(innen - m.vh) / 2}px) scale(${k})`;
  shutter.style.transform = `translateY(${-p}rem)`;
  note.style.transform = `translateY(${(innen - m.H) / 2}px)`;
}
function rasten(ziel) {
  panel.classList.toggle("rast", !calm()); void panel.offsetHeight;
  big = ziel === "gross";
  if (ziel !== "zu") return setzen(lage[ziel]);
  const alt = panel; setzen(-lage.unten - 24);
  if (calm()) closeCamera(); else setTimeout(() => { if (panel === alt) closeCamera(); }, 260);
}
function zug(grab) {
  let d = null;
  grab.addEventListener("pointerdown", (e) => {
    if (d) return; e.preventDefault(); grab.setPointerCapture(e.pointerId);
    panel.classList.remove("rast"); if (!big) messen();
    ziehend = true; d = { y: e.clientY, h0: big ? lage.gross : lage.klein, dy: 0, v: tempo() };
  });
  grab.addEventListener("pointermove", (e) => { if (!d) return; d.dy = e.clientY - d.y; d.v.add(d.dy); setzen(d.h0 - d.dy); });
  const end = (e) => {
    if (!d) return;
    const { h0, dy, v } = d; d = null; ziehend = false;
    if (e.type === "pointercancel") return rasten(big ? "gross" : "klein");
    if (Math.abs(dy) < 6) return rasten(big ? "klein" : "gross");   /* tippen schaltet um */
    /* wohin der Schwung trägt: die nächste der drei Stufen */
    const h = h0 - dy - v.get() * 180, stufen = [["zu", 0], ["klein", lage.klein], ["gross", lage.gross]];
    rasten(stufen.reduce((a, b) => (Math.abs(b[1] - h) < Math.abs(a[1] - h) ? b : a))[0]);
  };
  grab.addEventListener("pointerup", end); grab.addEventListener("pointercancel", end);
}
/* iOS zeigt ein frisch gestartetes Video die ersten rund 130 ms in falscher Breite, sobald es sichtbar wird. Darum liegt so lange eine Zeichenfläche darüber,
   die dieselben Bilder in richtiger Größe zeigt; das Video richtet sich darunter ein */
function vorhang(mine) {
  const g = decke.getContext("2d"), t0 = performance.now(), karte = getComputedStyle(flaeche).backgroundColor;
  let q = 0;
  decke.classList.remove("weg");
  (function mal(t) {
    if (mine !== run || !decke) return;
    const w = video.videoWidth, h = video.videoHeight, um = t - t0;
    if (w && h) {
      if (w / h !== q) { q = w / h; format(); setzen(big ? lage.gross : lage.klein); decke.width = Math.round(Math.min(1080, lage.vb * 2)); decke.height = Math.round(decke.width / q); }
      g.globalAlpha = 1; g.fillStyle = karte; g.fillRect(0, 0, decke.width, decke.height); if (letztes) grund(g);
      g.globalAlpha = Math.max(0, Math.min(1, um / 160)); g.drawImage(video, 0, 0, decke.width, decke.height);
    }
    if (um < 800) requestAnimationFrame(mal); else decke.classList.add("weg");
  })(t0);
}

/* Bis das erste Bild kommt, steht das letzte vom vorigen Mal unscharf da (winzig gemerkt, nur im Arbeitsspeicher) */
function merken() {
  if (!stream || !video?.videoWidth || facing === "user") return;
  letztes ||= el("canvas"); letztes.width = 24; letztes.height = Math.round(24 * video.videoHeight / video.videoWidth);
  try { letztes.getContext("2d").drawImage(video, 0, 0, letztes.width, letztes.height); } catch { letztes = null; }
}
function grund(g) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.globalAlpha = .55; g.drawImage(letztes, 0, 0, g.canvas.width, g.canvas.height); g.globalAlpha = 1; }
function vorschau() {
  const g = decke.getContext("2d"); g.clearRect(0, 0, decke.width, decke.height);
  if (letztes && facing !== "user") grund(g);
}

function stop() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

async function start() {
  const mine = ++run;
  stop();
  shutter.disabled = true; note.hidden = true; decke.classList.remove("weg"); vorschau();
  try {
    const w = warm; warm = null;
    const s = await (w?.p || hol()); erlaubt = true;
    /* inzwischen geschlossen oder gewechselt: Kamera sofort wieder freigeben */
    if (mine !== run) { aus(s); return; }
    stream = s; video.srcObject = s;
    bild.classList.toggle("mirror", facing === "user");
    await video.play().catch(() => {});
    if (mine === run) { shutter.disabled = false; vorhang(mine); }
  } catch {
    if (mine !== run) return;
    const system = use.system;
    note.replaceChildren(el("p", { text: "Kein Zugriff auf die Kamera." }),
      el("button", { type: "button", text: "Systemkamera öffnen", onclick: () => { closeCamera(); system(); } }));
    note.hidden = false;
  }
}

async function shoot() {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) return;
  shutter.disabled = true;
  const c = el("canvas");
  c.width = w; c.height = h; c.getContext("2d").drawImage(video, 0, 0);
  const mine = run, blob = await new Promise((done) => c.toBlob(done, "image/jpeg", 0.92));
  if (mine !== run) return;
  if (!blob) { shutter.disabled = false; return; }
  const d = new Date(), take = use.take;
  const name = `Foto ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}.jpg`;
  closeCamera();
  take([new File([blob], name, { type: "image/jpeg" })]);
}

/* Tippen ins Feld, anderes Blatt, Menü, anderer Bereich oder App im Hintergrund: Kamera aus */
function wire() {
  if (wired) return; wired = true;
  input.addEventListener("focus", closeCamera);
  $("form").addEventListener("submit", closeCamera);
  addEventListener("resize", () => { if (panel && !ziehend) { panel.classList.remove("rast"); messen(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) closeCamera(); });
  new MutationObserver(() => {
    const b = document.body;
    if (["drawer-open", "sheet-open", "psheet-open", "fsheet-open", "finding"].some((c) => b.classList.contains(c)) || (b.dataset.tab && b.dataset.tab !== "chat")) closeCamera();
  }).observe(document.body, { attributes: true, attributeFilter: ["class", "data-tab"] });
}
