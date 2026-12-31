/* Yún: Einstieg. Lädt die Module in fester Reihenfolge und startet die App. */
import "./state.js";
import "./seitenleiste.js";
import "./einstellungen.js";
import "./stream.js";
import "./eingabe.js";
import "./anhaenge.js";
import { MODELS } from "./models.js";
import { el } from "./ui.js";
import { $, S, memory } from "./state.js";
import { mergeMemory } from "./memory.js";
import { mergeWith } from "./abgleich.js";
import { startLernen } from "./lernen.js";
import { startSinn } from "./sinn.js";
import { ready, renderList, startSeitenleiste } from "./seitenleiste.js";
import { jobs, syncUpd, startStream, resumeJobs } from "./stream.js";
import { startSync } from "./sync.js";
import { renderFiles, startAnhaenge } from "./anhaenge.js";
import { startDienste } from "./dienste.js";
import { startHalten } from "./halten.js";
import { startEinstellungen } from "./einstellungen.js";
import { startEingabe } from "./eingabe.js";
import { startHochziehen } from "./hochziehen.js";
import { warm } from "./worker.js";

startSeitenleiste();
startEinstellungen();
startStream();
startEingabe();
startAnhaenge();
startDienste();
startHalten();
startHochziehen();
/* Erst offene Hintergrund-Antworten abholen (sie sperren ihren Chat), dann abgleichen */
mergeWith("gedaechtnis", mergeMemory);
/* Verbindung zum Worker schon beim Öffnen und Zurückkehren aufbauen; ohne Hast, damit der Start selbst nichts davon merkt */
const anwaermen = () => { if (document.visibilityState === "visible") setTimeout(() => warm(true), 300); };
anwaermen(); document.addEventListener("visibilitychange", anwaermen);
ready.then(() => Promise.resolve(memory.ready)).then(() => { resumeJobs(); startSync(); });
/* In ruhigen Momenten: aus Rückmeldungen lernen, alte Chats für die Suche nach Bedeutung vorbereiten */
{ const busy = () => jobs.size > 0; startLernen(memory, busy); startSinn(() => S.chats, busy); }

/* Kein Zoom mit zwei Fingern: Safari ignoriert user-scalable, darum zusätzlich die Gesten abfangen */
for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(t, (e) => e.preventDefault());
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
window.__yun = { MODELS, state: () => ({ choice: S.choice, busy: jobs.size > 0 }) };
/* Schneller Start: Dateien kommen aus dem Speicher des Geräts, im Hintergrund wird nachgeladen.
   Gibt es eine neue Version, erscheint eine leise Zeile links in der Kreisreihe; ein Tipp lädt sie. */
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  const updLine = el("button.updline", { type: "button", hidden: true, text: "Neue Version · Aktualisieren" });
  $("hints").prepend(updLine);
  updLine.addEventListener("click", () => location.reload());
  let upd = 0;
  /* PDF-Bausteine in Ruhe vorab in den Speicher legen: das erste PDF wartet sonst auf rund 5 MB Download */
  const vorab = () => navigator.serviceWorker.controller?.postMessage("pdf-vorab");
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(vorab) : vorab()), 6000);
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data !== "aql-update" || updLine.dataset.ready) return;
    clearTimeout(upd);
    upd = setTimeout(() => { updLine.dataset.ready = "1"; syncUpd(); }, 1500);
  });
}
$("verTxt").textContent = document.querySelector('meta[name="aql-build"]')?.content || "1";
/* Startzeit auf diesem Gerät: vom Öffnen bis zum ersten bedienbaren Bild, steht neben der Version */
requestAnimationFrame(() => setTimeout(() => { $("verTxt").textContent += ` · Start ${Math.round(performance.now())} ms`; }));
/* Kein Netz: leise Zeile links in der Kreisreihe */
const netLine = el("div.netline", { role: "status", hidden: true, text: "Kein Netz · Antworten gehen erst mit Verbindung" });
$("hints").prepend(netLine);
const markNet = () => { netLine.hidden = navigator.onLine !== false; };
addEventListener("online", markNet); addEventListener("offline", markNet); markNet();
renderList(); renderFiles();
