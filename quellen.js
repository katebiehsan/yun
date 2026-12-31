/* Quellen unter einer Antwort (Chat und Yǔ): zwei Karten, ab der dritten liegt der Rest als Stapel daneben; ein Tipp darauf zeigt alle im Blatt */
import { el, openPage } from "./ui.js";

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const gueltig = (list) => (list || []).filter((s) => /^https?:\/\//i.test(s?.url));
/* Manche Suchen liefern statt eines Titels nur die Adresse: dann steht sie einmal da, nicht doppelt */
const teile = (s) => { const h = host(s.url), t = (s.title || "").trim() || h; return [t, /^[\w-]+(\.[\w-]+)+$/.test(t) ? "" : h]; };
const link = (s, cls) => { const [t, h] = teile(s); return el(`a.${cls}`, { href: s.url, target: "_blank", rel: "noopener noreferrer" }, el("b", { text: t }), ...(h ? [el("small", { text: h })] : [])); };

export function quellen(list, neu) {
  const q = gueltig(list);
  if (!q.length) return null;
  const rest = q.length - 2;
  return el(`div.sources${neu ? ".neu" : ""}`, {}, ...q.slice(0, 2).map((s) => link(s, "qk")),
    ...(rest > 0 ? [el("button.qs", { type: "button", "aria-label": `Alle ${q.length} Quellen anzeigen`, onclick: (e) => { e.stopPropagation(); openPage(`${q.length} Quellen`, q.map((s) => link(s, "qz")), { compact: true, blatt: true }); } }, el("i"), el("i"), el("span", { text: `+${rest}` }))] : []));
}
