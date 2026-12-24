/* Yún: Kamera unter dem Eingabefeld, wie in der Claude-App. Ohne Zugriff bleibt die Systemkamera als Ausweg. */
import { el, icon, anchorMenu } from "./ui.js";
import { tempo } from "./seitenleiste.js";
import { $, input } from "./state.js";

let slot = null, panel = null, video = null, shutter = null, note = null, stream = null, use = null;
let facing = "environment", run = 0, wired = false;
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
  panel = el("div.cam", { role: "group", "aria-label": "Kamera" }, video, note, grab, close, more, shutter);
  slot = el("div.cam-slot", {}, panel);
  $("form").append(slot);
  document.body.classList.add("cam-on");
  zug(grab);
  start();
}

export function closeCamera() {
  if (!panel) return;
  run++;
  stop();
  slot.remove(); slot = panel = video = shutter = note = use = null;
  document.body.classList.remove("cam-on");
}

/* Griff wie in Claude: hoch füllt die Kamera den Platz bis unter die Kopfleiste und liegt über der Zeile, runter wird sie klein, ganz runter geht sie zu.
   Ein Wert steuert alles: h = Höhe. Unter der kleinen Höhe schiebt sich die Fläche nach unten weg. */
let big = false;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function masse() {
  const s = slot.getBoundingClientRect(), kopf = Math.max(...["menuBtn", "ghostBtn"].map((i) => document.getElementById(i)?.getBoundingClientRect().bottom || 0));
  const oben = Math.max(kopf, 44) + 8, unten = Math.max(0, innerHeight - s.bottom), links = s.left - slot.offsetParent.getBoundingClientRect().left;
  return { klein: s.height, gross: Math.max(s.height, innerHeight - oben), unten, links: Math.min(links, 48) };
}
function setzen(h, m) {
  const p = Math.min(1, Math.max(0, (h - m.klein) / Math.max(1, m.gross - m.klein))), st = panel.style;
  /* etwas über dem Anschlag: zäher */
  const hoch = h > m.gross ? m.gross + (h - m.gross) * .15 : Math.max(h, m.klein);
  st.height = `${hoch}px`; st.bottom = `${-m.unten * p}px`; st.left = st.right = `${-m.links * p}px`;
  st.transform = h < m.klein ? `translateY(${m.klein - h}px)` : "";
}
function rasten(ziel, m) {
  panel.classList.toggle("rast", !calm()); void panel.offsetHeight;
  big = ziel === "gross"; panel.classList.toggle("gross", big);
  if (ziel === "zu") { const weg = panel; setzen(-m.unten - 24, m); if (calm()) return closeCamera(); setTimeout(() => { if (panel === weg) closeCamera(); }, 220); return; }
  setzen(m[ziel], m);
}
function zug(grab) {
  let d = null; big = false;
  grab.addEventListener("pointerdown", (e) => {
    if (d) return; e.preventDefault(); grab.setPointerCapture(e.pointerId);
    const m = masse(); d = { y: e.clientY, m, h0: big ? m.gross : m.klein, dy: 0, v: tempo() }; panel.classList.remove("rast");
  });
  grab.addEventListener("pointermove", (e) => { if (!d) return; d.dy = e.clientY - d.y; d.v.add(d.dy); setzen(d.h0 - d.dy, d.m); });
  const end = (e) => {
    if (!d) return;
    const { m, h0, dy, v } = d; d = null;
    if (e.type === "pointercancel") return rasten(big ? "gross" : "klein", m);
    if (Math.abs(dy) < 6) return rasten(big ? "klein" : "gross", m);   /* tippen schaltet um */
    /* wohin der Schwung trägt: die nächste der drei Stufen */
    const h = h0 - dy - v.get() * 180, stufen = [["zu", 0], ["klein", m.klein], ["gross", m.gross]];
    rasten(stufen.reduce((a, b) => (Math.abs(b[1] - h) < Math.abs(a[1] - h) ? b : a))[0], m);
  };
  grab.addEventListener("pointerup", end); grab.addEventListener("pointercancel", end);
}

function stop() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

async function start() {
  const mine = ++run;
  stop();
  shutter.disabled = true; note.hidden = true; video.classList.remove("da");
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
    /* inzwischen geschlossen oder gewechselt: Kamera sofort wieder freigeben */
    if (mine !== run) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s; video.srcObject = s;
    video.classList.toggle("mirror", facing === "user");
    await video.play().catch(() => {});
    /* erst zeigen, wenn das Bild die Fläche füllt: iOS malt die ersten Bilder schmaler */
    if (mine === run) { shutter.disabled = false; setTimeout(() => { if (mine === run) video.classList.add("da"); }, 180); }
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
  addEventListener("resize", () => { if (panel && big) { panel.classList.remove("rast"); setzen(masse().gross, masse()); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) closeCamera(); });
  new MutationObserver(() => {
    const b = document.body;
    if (["drawer-open", "sheet-open", "psheet-open", "fsheet-open", "finding"].some((c) => b.classList.contains(c)) || (b.dataset.tab && b.dataset.tab !== "chat")) closeCamera();
  }).observe(document.body, { attributes: true, attributeFilter: ["class", "data-tab"] });
}
