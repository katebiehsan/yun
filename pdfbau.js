/* PDF-Bau: Markdown und Format → fertiges PDF. Läuft in einem eigenen Thread (pdfworker.js), damit Yún dabei flüssig bleibt;
   kann der Browser das nicht, läuft derselbe Code im Hauptthread (pdf.js). Kein DOM. pdfmake und die Schriften laden erst beim ersten PDF. */
import { takeMath } from "./math.js";
import { loadMath, inlineRuns, blockNode } from "./pdfmathe.js";
const at = (f) => new URL(f, import.meta.url).href;   /* pdfmake lädt Schriften nur über volle Adressen */
const four = (dir, r, b, i, bi) => ({ normal: at(dir + r), bold: at(dir + b), italics: at(dir + i), bolditalics: at(dir + bi) });
const FONTS = {
  Inter: four("vendor/pdfmake/", "Inter-Regular.ttf", "Inter-SemiBold.ttf", "Inter-Italic.ttf", "Inter-Italic.ttf"),
  Arial: four("vendor/pdfjs/standard_fonts/", "LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf", "LiberationSans-BoldItalic.ttf"),   /* gleiche Zeichenbreiten wie Arial */
  Times: four("vendor/pdfmake/", "Tinos-Regular.ttf", "Tinos-Bold.ttf", "Tinos-Italic.ttf", "Tinos-BoldItalic.ttf"),                                                      /* gleiche Zeichenbreiten wie Times New Roman */
};
/* nur für Zeichen in Formeln, die den Textschriften fehlen */
const ttf = (f) => { const u = at(`vendor/katex/fonts/${f}`); return { normal: u, bold: u, italics: u, bolditalics: u }; };
const MATH_FONTS = { Math: ttf("KaTeX_Main-Regular.ttf"), MathBoard: ttf("KaTeX_AMS-Regular.ttf") };
const INK = "#171717", GREY = "#6f6f6f", HINT = "#8f8f8f", LINE = "#e2e2e2", SURFACE = "#f8f8f8";
const CM = 72 / 2.54, SIZES = { A4: [595.28, 841.89], A5: [419.53, 595.28], Letter: [612, 792] };

let lib = null;
const load = () => (lib ||= import("./vendor/pdfmake/pdfmake.min.js").then(() => self.pdfMake).catch((e) => { lib = null; throw new Error("Der PDF-Baustein ließ sich nicht laden. Netz prüfen und nochmal tippen."); }));

const clean = (t) => String(t)
  .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
  .replace(/\p{Extended_Pictographic}\uFE0F?/gu, "")
  .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
  .replace(/\\text\{([^}]*)\}/g, "$1").replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)").replace(/\\sqrt\{([^}]*)\}/g, "√($1)")
  .replace(/\\times/g, "×").replace(/\\cdot/g, "·").replace(/\\leq?/g, "≤").replace(/\\geq?/g, "≥").replace(/\\neq/g, "≠").replace(/\\(?:rightarrow|to)\b/g, "→").replace(/\\pm/g, "±")
  .replace(/€(?=[ \t]*(?:\||$))/gm, "€\u00A0");   /* pdfmake lässt ein € am Zeilen- oder Zellenende sonst weg */

/* Fett, kursiv, Code und Links innerhalb einer Zeile */
const INLINE = /\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\((https?:[^)\s]+)\)|(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])|(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/g;
function runs(s, base, F) {
  if (s.includes("\u0003")) return s.split(/\u0003(\d+)\u0003/).flatMap((part, i) => (i % 2 ? inlineRuns(F.math[+part].tex, { ...base, size: F.groesse }) : part ? runs(part, base, F) : []));
  const out = [], re = new RegExp(INLINE.source, "g");   /* eigene Regex je Aufruf: die Rekursion darf lastIndex nicht verstellen */
  let i = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push({ text: s.slice(i, m.index), ...base });
    if (m[1] || m[2]) out.push(...runs(m[1] || m[2], { ...base, bold: true }, F));
    else if (m[3]) out.push({ text: m[3], ...base, background: "#f0f0f0", fontSize: (base.fontSize || F.groesse) * 0.92 });
    else if (m[4]) out.push({ text: m[4], ...base, link: m[5], decoration: "underline", decorationColor: "#c7c7c7" });
    else out.push(...runs(m[6] || m[7], { ...base, italics: true }, F));
    i = re.lastIndex;
  }
  if (i < s.length) out.push({ text: s.slice(i), ...base });
  return out.length ? out : [{ text: "", ...base }];
}

const TABLE = { hLineWidth: (i) => (i === 0 ? 0 : 0.75), vLineWidth: () => 0, hLineColor: () => LINE, paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 4, paddingBottom: () => 4, fillColor: (r) => (r === 0 ? SURFACE : null) };
const QUOTE = { hLineWidth: () => 0, vLineWidth: (i) => (i === 0 ? 2 : 0), vLineColor: () => LINE, paddingLeft: () => 10, paddingRight: () => 0, paddingTop: () => 2, paddingBottom: () => 2 };
const HEAD = { 1: [18, 14, 6], 2: [15, 14, 5], 3: [13, 12, 4], 4: [11.5, 10, 3] };
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

const PAPER = { ink: INK, "text-2": GREY, line: "#c9c9c9", card: SURFACE, raised: "#ececec", mark: INK, c1: "#8b7ce0", c2: "#3dba80", c3: "#5b9be6", c4: "#ec8455", c5: "#e6739f", t1: "#e6e3f9", t2: "#d8f1e5", t3: "#deebfa", t4: "#fbe4da", t5: "#fae0ea", auf: INK };
/* SVG-Zeichnung als Bild im PDF. Skripte, Ereignisse und fremde Adressen fliegen raus; Breite höchstens Seitenbreite. */
function svgNode(src, CW, CH) {
  let svg = src.replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<!--[\s\S]*?-->/g, "").replace(/<(script|foreignObject|iframe|image)\b[\s\S]*?(<\/\1>|\/>)/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "").replace(/(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "").trim();
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) return null;
  if (!/xmlns=/.test(svg)) svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  /* Yúns Farben gelten für den dunklen Chat; auf Papier werden sie zu Tinte, Grau und hellen Flächen */
  /* Festes Schwarz und Weiß tauschen mit: im Chat steht Schwarz nur auf der hellen Akzentfläche, und die ist auf Papier dunkel */
  if (/var\(--/.test(svg)) svg = svg.replace(/(fill\s*[=:]\s*["']?\s*)(#000000|#000|black|#ffffff|#fff|white)(?![\w])/gi, (_, p, c) => p + (/^(#0|b)/i.test(c) ? "#ffffff" : INK));
  svg = svg.replace(/var\(\s*--([\w-]+)\s*(?:,[^)]*)?\)/g, (_, k) => PAPER[k] || INK).replace(/currentColor/g, INK);
  const vb = svg.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i), w0 = parseFloat(svg.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i)?.[1]);
  const width = Math.min(CW, Math.max(120, w0 || (vb ? parseFloat(vb[1]) : 400)));
  const high = vb ? (width * vb[2]) / vb[1] : 0;
  return { svg, width: high > CH ? (width * CH) / high : width, alignment: "center", margin: [0, 6, 0, 12] };
}

/* Markdown → pdfmake-Inhalt. Unterstützt Überschriften, Absätze, Listen, Tabellen, Zitate, Code, Trennlinien. */
function toContent(md, imgs, F, CW, CH, mj) {
  const k0 = F.groesse / 11, z = (n) => Math.round(n * k0 * 10) / 10, al = F.block ? { alignment: "justify" } : {};   /* alles wächst mit der Schriftgröße mit */
  /* Formeln zuerst herausnehmen; eine abgesetzte Formel auf eigener Zeile wird zur Zeichnung */
  const math = takeMath(md);
  F = { ...F, math: math.list };
  const own = math.out.replace(/^([ \t]*)\u0003(\d+)\u0003[ \t]*$/gm, (m, sp, i) => (math.list[+i].block ? `\n\u0004${i}\n` : m));
  const lines = clean(own).replace(/\r/g, "").split("\n"), out = [];
  let brk = false;
  /* [Seitenumbruch] gilt für das nächste Stück Inhalt */
  const put = (n) => { if (brk && out.length) n.pageBreak = "before"; brk = false; out.push(n); };
  const special = (l) => /^\u0004|^\s*(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s|\||!\[[^\]]*\]\(bild:\d+\)|\[Seitenumbruch\]\s*$|(-{3,}|\*{3,}|_{3,})\s*$)/.test(l);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let m;
    if (/^\s*\[Seitenumbruch\]\s*$/i.test(line)) { brk = true; continue; }
    if ((m = line.match(/^\u0004(\d+)$/))) {
      const { tex } = math.list[+m[1]];
      put(blockNode(mj, tex, F.groesse, CW) || { text: inlineRuns(tex, { size: F.groesse }), alignment: "center", margin: [0, 6, 0, 10] });
      continue;
    }
    if ((m = line.match(/^\s*!\[([^\]]*)\]\(bild:(\d+)\)\s*$/))) {
      if (imgs[m[2]]) {
        put({ image: `bild${m[2]}`, fit: [CW, Math.min(420, CH)], alignment: "center", margin: [0, 6, 0, m[1].trim() ? 3 : 12] });
        if (m[1].trim()) put({ text: runs(m[1].trim(), { fontSize: z(9), color: GREY }, F), alignment: "center", margin: [0, 0, 0, 12] });
      }
    } else if (/^\s*```/.test(line)) {
      const lang = line.replace(/^\s*```\s*/, "").trim().toLowerCase(), code = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i]);
      const svg = lang === "svg" || /^\s*<svg[\s>]/.test(code[0] || "") ? svgNode(code.join("\n"), CW, CH) : null;
      if (svg) put(svg);
      else put({ table: { widths: ["*"], body: [[{ text: code.join("\n") || " ", preserveLeadingSpaces: true, fontSize: z(9), lineHeight: 1.3 }]] }, layout: { hLineWidth: () => 0.75, vLineWidth: () => 0.75, hLineColor: () => LINE, vLineColor: () => LINE, fillColor: () => SURFACE, paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 6, paddingBottom: () => 6 }, margin: [0, 2, 0, 10] });
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      const [size, top, bottom] = HEAD[Math.min(m[1].length, 4)];
      put({ text: runs(m[2].replace(/\s*#+\s*$/, ""), { bold: true, fontSize: z(size) }, F), lineHeight: 1.25, margin: [0, z(top), 0, z(bottom)], headlineLevel: Math.min(m[1].length, 4) });
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      put({ canvas: [{ type: "line", x1: 0, y1: 0, x2: CW, y2: 0, lineWidth: 0.75, lineColor: LINE }], margin: [0, 8, 0, 8] });
    } else if (line.trim().startsWith("|") && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] || "")) {
      const head = cells(line), rows = [];
      for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i]));
      i--;
      const n = Math.max(head.length, ...rows.map((r) => r.length));
      const fix = (r, h) => Array.from({ length: n }, (_, k) => ({ text: runs(r[k] || "", { fontSize: z(9.5), ...(h ? { bold: true } : {}) }, F), lineHeight: 1.3 }));
      put({ table: { headerRows: 1, dontBreakRows: true, widths: Array(n).fill("*"), body: [fix(head, true), ...rows.map((r) => fix(r))] }, layout: TABLE, margin: [0, 4, 0, 12] });
    } else if (/^>/.test(line)) {
      const q = [];
      for (; i < lines.length && /^>/.test(lines[i]); i++) q.push(lines[i].replace(/^>\s?/, ""));
      i--;
      put({ table: { widths: ["*"], body: [[{ text: runs(q.join(" "), { color: GREY }, F) }]] }, layout: QUOTE, margin: [0, 2, 0, 10] });
    } else if ((m = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/))) {
      const items = [];
      for (; i < lines.length; i++) {
        const k = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (k) items.push({ level: Math.min(3, Math.floor(k[1].replace(/\t/g, "  ").length / 2)), mark: /\d/.test(k[2]) ? k[2].replace(")", ".") : "•", text: k[3] });
        else if (items.length && /^\s+\S/.test(lines[i]) && !special(lines[i])) items[items.length - 1].text += ` ${lines[i].trim()}`;
        else break;
      }
      i--;
      items.forEach((it, k) => put({ columns: [{ width: z(/\d\d/.test(it.mark) ? 22 : 16), text: it.mark, color: GREY }, { width: "*", text: runs(it.text, {}, F), ...al }], margin: [z(it.level * 16), 0, 0, z(k === items.length - 1 ? 10 : 3)] }));
    } else {
      const p = [line.trim()];
      while (i + 1 < lines.length && lines[i + 1].trim() && !special(lines[i + 1])) p.push(lines[++i].trim());
      put({ text: runs(p.join(" "), {}, F), ...al, margin: [0, 0, 0, z(8)] });
    }
  }
  return out;
}

const today = () => new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

/* F: fertiges Format aus pdfformat.js (alle Werte gesetzt und in Grenzen). Liefert ein Blob. */
export async function bauen({ title, text, imgs = {}, F }) {
  const pdfMake = await load();
  const [a, b] = SIZES[F.papier], [W, H] = F.quer ? [b, a] : [a, b];
  const m = { l: F.links * CM, r: F.rechts * CM, o: F.oben * CM, u: F.unten * CM }, CW = W - m.l - m.r, CH = H - m.o - m.u - 40;
  const mj = /\$\$|\\\[/.test(text) ? await loadMath() : null;
  let body = toContent(text, imgs, F, CW, CH, mj);
  /* Wiederholt der Text den Titel als erste Überschrift, steht er nur einmal da */
  const first = body[0]?.headlineLevel <= 2 && body[0].text.map((r) => r.text).join("").trim().toLowerCase();
  if (F.titel && first && first === String(title).trim().toLowerCase()) body = body.slice(1);
  const k = F.groesse / 11, small = Math.max(7, Math.min(10, 8 * k));
  const kopf = F.kopf || (F.titel ? title : "");
  const doc = {
    pageSize: F.papier.toUpperCase(), pageOrientation: F.quer ? "landscape" : "portrait", pageMargins: [m.l, m.o, m.r, m.u],
    info: { title, creator: "Yún" },
    defaultStyle: { font: F.schrift, fontSize: F.groesse, lineHeight: F.zeilen, color: INK },
    header: (page) => (!kopf || (page === 1 && !F.kopf) ? null : { text: kopf, fontSize: small, lineHeight: 1, color: GREY, margin: [m.l, Math.max(8, m.o * 0.5), m.r, 0], noWrap: true }),
    footer: (page, pages) => {
      const left = F.fuss || (F.datum ? `Stand: ${today()}` : ""), right = F.seiten ? `Seite ${page} von ${pages}` : "";
      return left || right ? { columns: [{ text: left }, { text: right, alignment: "right" }], fontSize: small, lineHeight: 1, color: HINT, margin: [m.l, Math.max(6, m.u * 0.4), m.r, 0] } : null;
    },
    /* Eine Überschrift bleibt nie allein unten auf der Seite stehen */
    pageBreakBefore: (node, after) => !!node.headlineLevel && node.pageNumbers.length === 1 && !after.length && node.startPosition.verticalRatio > 0.2,
    images: Object.fromEntries(Object.entries(imgs).map(([n, u]) => [`bild${n}`, u])),
    content: [...(F.titel ? [{ text: title, fontSize: 22 * k, bold: true, lineHeight: 1.15, margin: [0, 0, 0, F.datum ? 4 * k : 16 * k] }] : []), ...(F.titel && F.datum ? [{ text: today(), fontSize: 10 * k, color: GREY, margin: [0, 0, 0, 16 * k] }] : []), ...body],
  };
  return new Promise((ok, fail) => { try { pdfMake.createPdf(doc, null, { [F.schrift]: FONTS[F.schrift], ...MATH_FONTS }).getBlob(ok); } catch (e) { fail(e); } });
}
