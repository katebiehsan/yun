/* PDF aus Markdown. Jedes Modell kann Text schreiben, das PDF baut Yún selbst auf dem Gerät.
   Die Bibliothek (pdfmake) und die Schrift Inter werden erst beim ersten PDF geladen. */
import { buildForm } from "./forms.js";
/* pdfmake lädt Schriften nur über volle Adressen */
const font = (f) => new URL(`vendor/pdfmake/${f}`, document.baseURI).href;
const fonts = () => ({ Inter: { normal: font("Inter-Regular.ttf"), bold: font("Inter-SemiBold.ttf"), italics: font("Inter-Italic.ttf"), bolditalics: font("Inter-Italic.ttf") } });
const INK = "#171717", GREY = "#6f6f6f", HINT = "#8f8f8f", LINE = "#e2e2e2", SURFACE = "#f8f8f8", MARGIN = 57;   /* 20 mm */

let lib = null;
function load() {
  if (window.pdfMake) return Promise.resolve(window.pdfMake);
  return (lib ||= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "vendor/pdfmake/pdfmake.min.js";
    s.onload = () => ok(window.pdfMake);
    s.onerror = () => { lib = null; s.remove(); fail(new Error("Der PDF-Baustein ließ sich nicht laden. Netz prüfen und nochmal tippen.")); };
    document.head.append(s);
  }));
}

const clean = (t) => String(t)
  .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
  .replace(/\p{Extended_Pictographic}\uFE0F?/gu, "")
  .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
  .replace(/\\text\{([^}]*)\}/g, "$1").replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)").replace(/\\sqrt\{([^}]*)\}/g, "√($1)")
  .replace(/\\times/g, "×").replace(/\\cdot/g, "·").replace(/\\leq?/g, "≤").replace(/\\geq?/g, "≥").replace(/\\neq/g, "≠").replace(/\\(?:rightarrow|to)\b/g, "→").replace(/\\pm/g, "±")
  .replace(/\$\$?/g, "")
  .replace(/€(?=[ \t]*(?:\||$))/gm, "€\u200B");   /* pdfmake lässt ein € am Zeilen- oder Zellenende sonst weg */

/* Fett, kursiv, Code und Links innerhalb einer Zeile */
const INLINE = /\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\((https?:[^)\s]+)\)|(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])|(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/g;
function runs(s, base = {}) {
  const out = [], re = new RegExp(INLINE.source, "g");   /* eigene Regex je Aufruf: die Rekursion darf lastIndex nicht verstellen */
  let i = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push({ text: s.slice(i, m.index), ...base });
    if (m[1] || m[2]) out.push(...runs(m[1] || m[2], { ...base, bold: true }));
    else if (m[3]) out.push({ text: m[3], ...base, background: "#f0f0f0", fontSize: (base.fontSize || 11) * 0.92 });
    else if (m[4]) out.push({ text: m[4], ...base, link: m[5], decoration: "underline", decorationColor: "#c7c7c7" });
    else out.push(...runs(m[6] || m[7], { ...base, italics: true }));
    i = re.lastIndex;
  }
  if (i < s.length) out.push({ text: s.slice(i), ...base });
  return out.length ? out : [{ text: "", ...base }];
}

const TABLE = { hLineWidth: (i) => (i === 0 ? 0 : 0.75), vLineWidth: () => 0, hLineColor: () => LINE, paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 4, paddingBottom: () => 4, fillColor: (r) => (r === 0 ? SURFACE : null) };
const QUOTE = { hLineWidth: () => 0, vLineWidth: (i) => (i === 0 ? 2 : 0), vLineColor: () => LINE, paddingLeft: () => 10, paddingRight: () => 0, paddingTop: () => 2, paddingBottom: () => 2 };
const HEAD = { 1: [18, 14, 6], 2: [15, 14, 5], 3: [13, 12, 4], 4: [11.5, 10, 3] };
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/* SVG-Zeichnung als Bild im PDF. Skripte, Ereignisse und fremde Adressen fliegen raus; Breite höchstens Seitenbreite. */
function svgNode(src) {
  let svg = src.replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<!--[\s\S]*?-->/g, "").replace(/<(script|foreignObject|iframe|image)\b[\s\S]*?(<\/\1>|\/>)/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "").replace(/(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "").trim();
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) return null;
  if (!/xmlns=/.test(svg)) svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const vb = svg.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i), w0 = parseFloat(svg.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i)?.[1]);
  const width = Math.min(481, Math.max(120, w0 || (vb ? parseFloat(vb[1]) : 400)));
  return { svg, width, alignment: "center", margin: [0, 6, 0, 12] };
}

/* Markdown → pdfmake-Inhalt. Unterstützt Überschriften, Absätze, Listen, Tabellen, Zitate, Code, Trennlinien. */
function toContent(md, imgs = {}) {
  const lines = clean(md).replace(/\r/g, "").split("\n"), out = [];
  const special = (l) => /^\s*(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s|\||!\[[^\]]*\]\(bild:\d+\)|(-{3,}|\*{3,}|_{3,})\s*$)/.test(l);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let m;
    if ((m = line.match(/^\s*!\[([^\]]*)\]\(bild:(\d+)\)\s*$/))) {
      if (imgs[m[2]]) {
        out.push({ image: `bild${m[2]}`, fit: [481, 420], alignment: "center", margin: [0, 6, 0, m[1].trim() ? 3 : 12], ...(m[1].trim() ? { keepWithNext: true } : {}) });
        if (m[1].trim()) out.push({ text: runs(m[1].trim(), { fontSize: 9, color: GREY }), alignment: "center", margin: [0, 0, 0, 12] });
      }
    } else if (/^\s*```/.test(line)) {
      const lang = line.replace(/^\s*```\s*/, "").trim().toLowerCase(), code = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i]);
      const svg = lang === "svg" || /^\s*<svg[\s>]/.test(code[0] || "") ? svgNode(code.join("\n")) : null;
      if (svg) out.push(svg);
      else out.push({ table: { widths: ["*"], body: [[{ text: code.join("\n") || " ", preserveLeadingSpaces: true, fontSize: 9, lineHeight: 1.3 }]] }, layout: { hLineWidth: () => 0.75, vLineWidth: () => 0.75, hLineColor: () => LINE, vLineColor: () => LINE, fillColor: () => SURFACE, paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 6, paddingBottom: () => 6 }, margin: [0, 2, 0, 10] });
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      const [size, top, bottom] = HEAD[Math.min(m[1].length, 4)];
      out.push({ text: runs(m[2].replace(/\s*#+\s*$/, ""), { bold: true, fontSize: size }), margin: [0, top, 0, bottom], ...(m[1].length <= 2 ? { headlineLevel: 1 } : {}), keepWithNext: true });
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: 481, y2: 0, lineWidth: 0.75, lineColor: LINE }], margin: [0, 8, 0, 8] });
    } else if (line.trim().startsWith("|") && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] || "")) {
      const head = cells(line), rows = [];
      for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i]));
      i--;
      const n = Math.max(head.length, ...rows.map((r) => r.length));
      const fix = (r, h) => Array.from({ length: n }, (_, k) => ({ text: runs(r[k] || "", { fontSize: 9.5, ...(h ? { bold: true } : {}) }) }));
      out.push({ table: { headerRows: 1, dontBreakRows: true, widths: Array(n).fill("*"), body: [fix(head, true), ...rows.map((r) => fix(r))] }, layout: TABLE, margin: [0, 4, 0, 12] });
    } else if (/^>/.test(line)) {
      const q = [];
      for (; i < lines.length && /^>/.test(lines[i]); i++) q.push(lines[i].replace(/^>\s?/, ""));
      i--;
      out.push({ table: { widths: ["*"], body: [[{ text: runs(q.join(" "), { color: GREY }) }]] }, layout: QUOTE, margin: [0, 2, 0, 10] });
    } else if ((m = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/))) {
      const items = [];
      for (; i < lines.length; i++) {
        const k = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (k) items.push({ level: Math.min(3, Math.floor(k[1].replace(/\t/g, "  ").length / 2)), mark: /\d/.test(k[2]) ? k[2].replace(")", ".") : "•", text: k[3] });
        else if (items.length && /^\s+\S/.test(lines[i]) && !special(lines[i])) items[items.length - 1].text += ` ${lines[i].trim()}`;
        else break;
      }
      i--;
      items.forEach((it, k) => out.push({ columns: [{ width: 16, text: it.mark, color: GREY }, { width: "*", text: runs(it.text) }], margin: [it.level * 16, 0, 0, k === items.length - 1 ? 10 : 3] }));
    } else {
      const p = [line.trim()];
      while (i + 1 < lines.length && lines[i + 1].trim() && !special(lines[i + 1])) p.push(lines[++i].trim());
      out.push({ text: runs(p.join(" ")), margin: [0, 0, 0, 8] });
    }
  }
  return out;
}

const today = () => new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const pdfName = (title) => `${String(title).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "Yún"}.pdf`;

/* A4, 20 mm Rand, Inter 11 pt, Kopfzeile ab Seite 2, Fußzeile mit Datum und Seitenzahl */
async function buildPdf(title, text, imgs = {}) {
  const pdfMake = await load();
  let body = toContent(text, imgs);
  const first = body[0]?.headlineLevel && body[0].text?.map?.((r) => r.text).join("").trim().toLowerCase();
  if (first && first === String(title).trim().toLowerCase()) body = body.slice(1);
  const doc = {
    pageSize: "A4", pageMargins: [MARGIN, MARGIN, MARGIN, 64],
    info: { title, creator: "Yún" },
    defaultStyle: { font: "Inter", fontSize: 11, lineHeight: 1.4, color: INK },
    header: (page) => (page === 1 ? null : { text: title, fontSize: 8, color: GREY, margin: [MARGIN, 28, MARGIN, 0], noWrap: true }),
    footer: (page, pages) => ({ columns: [{ text: `Stand: ${today()}` }, { text: `Seite ${page} von ${pages}`, alignment: "right" }], fontSize: 8, color: HINT, margin: [MARGIN, 24, MARGIN, 0] }),
    images: Object.fromEntries(Object.entries(imgs).map(([n, u]) => [`bild${n}`, u])),
    content: [{ text: title, fontSize: 22, bold: true, lineHeight: 1.15, margin: [0, 0, 0, 4] }, { text: today(), fontSize: 10, color: GREY, margin: [0, 0, 0, 16] }, ...body],
  };
  return new Promise((ok, fail) => { try { pdfMake.createPdf(doc, null, fonts()).getBlob(ok); } catch (e) { fail(e); } });
}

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
   ui: { busy(on), ready(on), error(text) } */
export function pdfJob(get) {
  let made = null, second = false, running = false;
  return async (ui) => {
    if (running) return;
    running = true;
    try {
      if (!made) { const { title, text, form, imgs } = get(); ui.busy(true); made = { blob: form ? await buildForm(form) : await buildPdf(title, text, imgs), name: pdfName(title), title }; ui.busy(false); }
      const { showPdf } = await import("./pdfview.js");  /* Vorschau; Teilen und Speichern über den Knopf darin */
      showPdf(made.blob, made.name, made.title); ui.ready(false);
    } catch (e) { ui.busy(false); ui.error(e?.message || String(e)); }
    finally { running = false; }
  };
}

/* Werkzeug für das Modell: Es schreibt den Text, Yún macht das PDF. */
/* pool: () => [{ title, url: async () => Bild als Data-URL }], Nummer = Platz in der Liste + 1 */
export function pdfTool(onMade, pool = () => []) {
  return {
    quiet: true,
    def: { type: "function", function: {
      name: "pdf_erstellen",
      description: "Erstellt ein PDF-Dokument für den Nutzer. Nur aufrufen, wenn er ein PDF (oder eine Datei zum Abgeben, Ausdrucken, Weitergeben) haben will. Das PDF erscheint unter deiner Antwort zum Speichern; sag das in einem Satz und wiederhole den Inhalt nicht. Für ausfüllbare Formulare formular_erstellen nehmen.",
      parameters: { type: "object", properties: {
        titel: { type: "string", description: "Titel des Dokuments, kurz" },
        inhalt: { type: "string", description: "Vollständiger Inhalt in Markdown: # Überschriften, Absätze, Listen, Tabellen mit |, **fett**, `code`. Zeichnungen und Diagramme als ```svg-Block (vollständiges <svg> mit viewBox, nur Formen und Text, keine Bilder). Bilder aus diesem Chat (erzeugte Bilder und hochgeladene Fotos, siehe Liste in den Hinweisen) in einer eigenen Zeile als ![Beschriftung](bild:N), N = Nummer aus der Liste. Keine LaTeX-Formeln, keine Emojis, sonst kein HTML." },
      }, required: ["titel", "inhalt"] },
    } },
    run: async ({ titel, inhalt }) => {
      const title = String(titel || "").trim().slice(0, 90), text = String(inhalt || "").trim();
      if (!title || text.length < 20) throw new Error("Titel und Inhalt fehlen.");
      const imgs = {}, list = pool();
      for (const n of new Set([...text.matchAll(/\]\(bild:(\d+)\)/g)].map((x) => x[1]))) {
        if (!list[n - 1]) throw new Error(`Bild ${n} gibt es in diesem Chat nicht. Verfügbar: ${list.length ? `1 bis ${list.length}` : "keine Bilder"}.`);
        imgs[n] = await list[n - 1].url();
      }
      onMade({ title, text, ...(Object.keys(imgs).length ? { imgs } : {}) });
      return `PDF „${title}“ ist erstellt und liegt unter der Antwort bereit.`;
    },
  };
}
