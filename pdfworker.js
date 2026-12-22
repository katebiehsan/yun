/* Eigener Thread für den PDF-Bau (pdfbau.js) */
import { bauen } from "./pdfbau.js";
self.onmessage = async ({ data: { id, job } }) => {
  try { self.postMessage({ id, blob: await bauen(job) }); }
  catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
/* pdfmake wirft manche Fehler außerhalb des Aufrufs: ohne das bliebe der Knopf ewig auf „wird erstellt“ */
self.addEventListener("unhandledrejection", (e) => { e.preventDefault(); self.postMessage({ id: 0, error: String(e.reason?.message || e.reason) }); });
