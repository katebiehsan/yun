/* Format eines PDFs: Papier, Ränder, Schrift, Größe, Zeilenabstand … Das Modell setzt es im Werkzeug, du änderst es in der Vorschau. */
import { store } from "./state.js";

export const STANDARD = { papier: "A4", quer: false, oben: 2, unten: 2, links: 2, rechts: 2, schrift: "Inter", groesse: 11, zeilen: 1.4, block: false, kopf: "", fuss: "", seiten: true, datum: true, titel: true };
/* Übliche Vorgabe für Hausarbeiten: Times 12, 1,5-zeilig, Blocksatz, links Platz für die Bindung */
export const HAUSARBEIT = { oben: 2.5, unten: 2, links: 3, rechts: 2.5, schrift: "Times", groesse: 12, zeilen: 1.5, block: true, datum: false };
const KEY = "yun.pdf.format";
const num = (v, d, lo, hi) => { const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : v; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : d; };
const bool = (v, d) => (typeof v === "boolean" ? v : d);
const line = (v, d) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 120) : d);
const font = (v, d) => (/times|serif|tinos/i.test(v || "") && !/sans/i.test(v) ? "Times" : /arial|helvetica|liberation|calibri|sans/i.test(v || "") ? "Arial" : /inter/i.test(v || "") ? "Inter" : d);

const saved = () => { try { return JSON.parse(store.get(KEY) || "{}") || {}; } catch { return {}; } };
export const saveStandard = (f) => store.set(KEY, JSON.stringify(f));
/* Fehlendes kommt aus deinem Standard, Unsinniges wird in Grenzen gebracht: nichts davon darf das PDF zum Absturz bringen */
export function format(raw = {}, base = { ...STANDARD, ...saved() }) {
  const r = raw || {}, all = num(r.rand, null, 0.5, 6), side = (k) => num(r[k], all ?? base[k], 0.5, 6);
  return {
    papier: ["A4", "A5", "Letter"].find((p) => p.toLowerCase() === String(r.papier || "").toLowerCase()) || base.papier, quer: bool(r.quer, base.quer),
    oben: side("oben"), unten: side("unten"), links: side("links"), rechts: side("rechts"),
    schrift: font(r.schrift, base.schrift), groesse: num(r.groesse, base.groesse, 7, 24), zeilen: num(r.zeilen, base.zeilen, 1, 3), block: bool(r.block, base.block),
    kopf: line(r.kopf, base.kopf), fuss: line(r.fuss, base.fuss), seiten: bool(r.seiten, base.seiten), datum: bool(r.datum, base.datum), titel: bool(r.titel, base.titel),
  };
}
