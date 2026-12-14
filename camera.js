/* Yún: Kamera unter dem Eingabefeld, wie in der Claude-App. Ohne Zugriff bleibt die Systemkamera als Ausweg. */
import { el, icon, anchorMenu } from "./ui.js";
import { draggable } from "./einstellungen.js";
import { $, input } from "./state.js";

let panel = null, video = null, shutter = null, note = null, stream = null, use = null;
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
  $("form").append(panel);
  document.body.classList.add("cam-on");
  draggable(grab, panel, closeCamera);
  start();
}

export function closeCamera() {
  if (!panel) return;
  run++;
  stop();
  panel.remove(); panel = video = shutter = note = use = null;
  document.body.classList.remove("cam-on");
}

function stop() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

async function start() {
  const mine = ++run;
  stop();
  shutter.disabled = true; note.hidden = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
    /* inzwischen geschlossen oder gewechselt: Kamera sofort wieder freigeben */
    if (mine !== run) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s; video.srcObject = s;
    video.classList.toggle("mirror", facing === "user");
    await video.play().catch(() => {});
    if (mine === run) shutter.disabled = false;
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
  document.addEventListener("visibilitychange", () => { if (document.hidden) closeCamera(); });
  new MutationObserver(() => {
    const b = document.body;
    if (["drawer-open", "sheet-open", "psheet-open", "fsheet-open", "finding"].some((c) => b.classList.contains(c)) || (b.dataset.tab && b.dataset.tab !== "chat")) closeCamera();
  }).observe(document.body, { attributes: true, attributeFilter: ["class", "data-tab"] });
}
