/* PDF aus Markdown. Jedes Modell kann Text schreiben, das PDF baut Yún selbst auf dem Gerät (pdfbau.js, im eigenen Thread). */
import { buildForm } from "./forms.js";
import { format, HAUSARBEIT } from "./pdfformat.js";

const pdfName = (title) => `${String(title).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "Yún"}.pdf`;

/* Ein Thread für alle PDFs. Nach einer Minute Ruhe gibt er seinen Speicher frei; startet er nicht, baut der Hauptthread. */
let worker = null, broken = false, jobNo = 0, rest = 0;
const waiting = new Map();
function stopWorker(error) {
  clearTimeout(rest); worker?.terminate(); worker = null;
  for (const w of waiting.values()) w.fail(error);
  waiting.clear();
}
function startWorker() {
  const w = new Worker(new URL("./pdfworker.js", import.meta.url), { type: "module" });
  w.onmessage = ({ data }) => {
    if (!data.id) return stopWorker(new Error(data.error));
    const j = waiting.get(data.id); waiting.delete(data.id);
    if (!waiting.size) { clearTimeout(rest); rest = setTimeout(() => stopWorker(), 60000); }
    if (j) data.blob ? j.ok(data.blob) : j.fail(new Error(data.error));
  };
  w.onerror = (e) => { e.preventDefault?.(); broken = true; stopWorker(Object.assign(new Error(e.message || "PDF-Thread"), { thread: true })); };
  return w;
}
async function buildPdf({ title, text, imgs, format: raw }) {
  const job = { title, text, imgs, F: format(raw) };
  if (!broken && window.Worker) {
    try {
      worker ||= startWorker(); clearTimeout(rest);
      return await new Promise((ok, fail) => { const id = ++jobNo; waiting.set(id, { ok, fail }); worker.postMessage({ id, job }); });
    } catch (e) { if (!e?.thread) throw e; }
  }
  return (await import("./pdfbau.js")).bauen(job);
}

/* Schon im Hintergrund bauen, sobald das Modell fertig geschrieben hat: der erste Tipp öffnet dann sofort */
const ready = new WeakMap();
const make = (p) => (p.form ? buildForm(p.form) : buildPdf(p));
export function prebuild(p) { if (!ready.has(p)) { const job = make(p); job.catch(() => ready.delete(p)); ready.set(p, job); } }

/* Teilen-Blatt (Dateien, Mail, AirDrop), sonst Download. "tap" = iOS verlangt dafür einen frischen Tipp. */
export async function deliver(blob, name, second = false) {
  const file = new File([blob], name, { type: blob.type || "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return "ok"; }
    catch (e) { if (e?.name === "AbortError") return "ok"; if (e?.name === "NotAllowedError" && !second) return "tap"; }
  }
  const url = URL.createObjectURL(blob), a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return "ok";
}

/* Ein PDF-Auftrag für einen Knopf: erster Tipp baut das PDF und öffnet die Vorschau, weitere Tipps öffnen sie wieder.
   ui: { busy(on), ready(on), error(text) }; keep(format): neues Format aus der Vorschau festhalten */
export function pdfJob(get, keep) {
  let made = null, running = false;
  return async (ui) => {
    if (running) return;
    running = true;
    try {
      if (!made) {
        const p = get(); ui.busy(true);
        made = { p, blob: await (ready.get(p) || make(p)), name: pdfName(p.title), title: p.title }; ui.busy(false);
      }
      const { showPdf } = await import("./pdfview.js"), { p } = made;  /* Vorschau; Teilen und Speichern über den Knopf darin */
      showPdf(made.blob, made.name, made.title, p.form ? {} : { format: format(p.format), rebuild: async (f) => {
        const blob = await buildPdf({ ...p, format: f });
        p.format = f; made.blob = blob; ready.delete(p); keep?.(f);
        return blob;
      } });
      ui.ready(false);
    } catch (e) { ui.busy(false); ui.error(e?.message || String(e)); }
    finally { running = false; }
  };
}

/* Werkzeug für das Modell: Es schreibt den Text, Yún macht das PDF. */
/* pool: () => [{ title, url: async () => Bild als Data-URL }], Nummer = Platz in der Liste + 1 */
export function pdfTool(onMade, pool = () => [], last = () => "") {
  const F = (type, description, more) => ({ type, description, ...more });
  return {
    quiet: true, last: true,
    def: { type: "function", function: {
      name: "pdf_erstellen",
      description: "Erstellt ein PDF-Dokument für den Nutzer. Nur aufrufen, wenn er ein PDF (oder eine Datei zum Abgeben, Ausdrucken, Weitergeben) haben will. Schreib VOR dem Aufruf, was du dem Nutzer sagen willst (meist ein Satz, ohne den Inhalt zu wiederholen): danach kommst du nicht mehr zu Wort. Mehrere PDFs in einem Zug aufrufen. Das PDF erscheint unter deiner Antwort. Für ausfüllbare Formulare formular_erstellen nehmen.",
      parameters: { type: "object", properties: {
        titel: { type: "string", description: "Titel des Dokuments, kurz" },
        letzte_antwort: { type: "boolean", description: "true, wenn deine vorige Antwort in diesem Chat unverändert zum PDF werden soll („mach daraus ein PDF“). Dann inhalt weglassen, nichts noch einmal schreiben." },
        inhalt: { type: "string", description: "Nur ohne letzte_antwort. Vollständiger Inhalt in Markdown: # Überschriften, Absätze, Listen, Tabellen mit |, **fett**, `code`. Zeichnungen und Diagramme als ```svg-Block (vollständiges <svg> mit viewBox, nur Formen und Text, keine Bilder). Bilder aus diesem Chat (erzeugte Bilder und hochgeladene Fotos, siehe Liste in den Hinweisen) in einer eigenen Zeile als ![Beschriftung](bild:N), N = Nummer aus der Liste. Neue Seite: [Seitenumbruch] in einer eigenen Zeile. Formeln in LaTeX: $…$ im Satz, abgesetzt $$…$$ auf eigener Zeile. Keine Emojis, sonst kein HTML." },
        format: { type: "object", description: `Nur setzen, was der Nutzer verlangt oder die Aufgabe vorgibt; der Rest kommt aus seinem Standard. Übliche Hausarbeit ohne genaue Vorgabe: ${JSON.stringify(HAUSARBEIT)}`, properties: {
          rand: F("number", "alle Seitenränder in cm"), oben: F("number", "cm"), unten: F("number", "cm"), links: F("number", "cm"), rechts: F("number", "cm"),
          schrift: F("string", "Schriftart", { enum: ["Inter", "Arial", "Times"] }), groesse: F("number", "Schriftgröße in pt; Überschriften wachsen mit"), zeilen: F("number", "Zeilenabstand, z. B. 1.5"),
          block: F("boolean", "Blocksatz"), papier: F("string", "Papier", { enum: ["A4", "A5", "Letter"] }), quer: F("boolean", "Querformat"),
          kopf: F("string", "eigene Kopfzeile auf jeder Seite"), fuss: F("string", "eigener Text links in der Fußzeile"), seiten: F("boolean", "Seitenzahlen"), datum: F("boolean", "Datum zeigen"), titel: F("boolean", "Titel oben auf Seite 1 zeigen"),
        } },
      }, required: ["titel"] },
    } },
    run: async ({ titel, inhalt, letzte_antwort, format: raw }) => {
      const title = String(titel || "").trim().slice(0, 90), text = String(inhalt || (letzte_antwort ? last() : "") || "").trim();
      if (letzte_antwort && !text) throw new Error("In diesem Chat gibt es noch keine Antwort. Schreib den Inhalt in inhalt.");
      if (!title || text.length < 20) throw new Error("Titel und Inhalt fehlen.");
      const imgs = {}, list = pool();
      for (const n of new Set([...text.matchAll(/\]\(bild:(\d+)\)/g)].map((x) => x[1]))) {
        if (!list[n - 1]) throw new Error(`Bild ${n} gibt es in diesem Chat nicht. Verfügbar: ${list.length ? `1 bis ${list.length}` : "keine Bilder"}.`);
        imgs[n] = await list[n - 1].url();
      }
      onMade({ title, text, ...(raw && typeof raw === "object" ? { format: format(raw) } : {}), ...(Object.keys(imgs).length ? { imgs } : {}) });
      return `PDF „${title}“ ist erstellt und liegt unter der Antwort bereit.`;
    },
  };
}
