/* Markdown → HTML für Antworten. Widgets (```widget) werden als abgeschotteter Rahmen gezeigt, Karteikarten (```karten) als Platzhalter für kartei.js. */
import { widgetFrame, widgetHalb, widgetsOn, diaFrame } from "./widgets.js";
import { takeMath, mathHtml } from "./math.js";

export function esc(s) { return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }

/* Markdown → HTML: Überschriften, Absätze, Listen (auch verschachtelt), Tabellen, Zitate, Trennlinien, Code.
   Der Text wird zuerst maskiert; zwischen den Blöcken steht kein Leerraum, weil .msg Zeilenumbrüche sichtbar lässt. */
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return `\u0002${codes.length - 1}\u0002`; });
  s = s.replace(/\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/g, (_, a, b) => `<b>${a ?? b}</b>`)
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![*\w])/g, "$1<i>$2</i>")
    .replace(/(^|[^\w])_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)/g, "$1<i>$2</i>")
    .replace(/~~([^~\n]+?)~~/g, "<del>$1</del>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)"'<>]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return s.replace(/\u0002(\d+)\u0002/g, (_, i) => `<code>${codes[+i]}</code>`);
}
/* Farben des Codes nach Vorlage (Schlüsselwörter, Strings, Zahlen, Kommentare, Typen, Methoden, Namen); der Text ist schon maskiert */
const KW = new Set("abstract as assert async await boolean break byte case catch char class const continue def default del do double elif else enum except export extends false final finally float fn for from function if implements import in instanceof int interface is lambda let long new nil none not null of or package pass private protected public pub raise return self short static struct super switch this throw throws true try typeof var void while with yield".split(" "));
const CTRL = new Set("if else elif for while do switch case default break continue return yield new throw throws raise try catch except finally".split(" "));
const PRIM = new Set("boolean byte char double float int long short void".split(" "));
const HASH = new Set(["python", "py", "sh", "bash", "shell", "yaml", "yml", "ruby", "rb", "toml"]);
function paint(code, lang) {
  const named = !["", "text", "txt", "md", "markdown"].includes(lang);
  const re = /(&(?:amp|lt|gt);)|(\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?:^|\n)[ \t]*#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/g;
  return code.replace(re, (m, ent, c, str, num, id, at, all) => {
    if (ent) return m;
    if (c) return !c.includes("//") && !c.includes("/*") && !HASH.has(lang) ? m : `<i class="c">${c}</i>`;
    if (str) return `<i class="s">${str}</i>`;
    if (num) return `<i class="n">${num}</i>`;
    if (!id) return m;
    if (KW.has(id.toLowerCase()) && (lang !== "java" || KW.has(id))) return `<i class="${CTRL.has(id.toLowerCase()) ? "x" : PRIM.has(id) ? "t" : "k"}">${id}</i>`;
    if (!named) return m;
    const rest = all.slice(at + m.length);
    /* Großgeschrieben ist ein Typ; vor einem Punkt und als KONSTANTE zählt es wie ein Name */
    const cls = /^[A-Z]/.test(id) ? (/^\s*\./.test(rest) || /^[A-Z][A-Z0-9_]+$/.test(id) ? "v" : "t") : /^\s*\(/.test(rest) ? "f" : "v";
    return `<i class="${cls}">${id}</i>`;
  });
}
const LANG = { js: "JavaScript", javascript: "JavaScript", ts: "TypeScript", typescript: "TypeScript", py: "Python", python: "Python", java: "Java", sh: "Shell", bash: "Shell", html: "HTML", css: "CSS", json: "JSON", sql: "SQL", c: "C", cpp: "C++", yaml: "YAML", yml: "YAML", md: "Markdown" };
const codeHead = (lang) => `<div class="cbh"><span>${LANG[lang] || (lang ? lang : "Code")}</span></div>`;
/* Zeilennummern stehen neben dem <pre> und kommen aus dem Stil (::before): so werden sie nie mitkopiert und bleiben beim seitlichen Scrollen stehen */
export const lineNums = (code) => Array.from({ length: code.split("\n").length }, (_, i) => i + 1).join("\n");
/* Nur bei echtem Code: neben einer Zahlentabelle oder Textskizze (ohne Sprache) sähen die Nummern wie eine weitere Spalte aus */
const plainLang = (lang) => ["", "text", "txt", "plaintext"].includes(lang);
const codeBody = (nums, html, lang) => `<div class="cbb">${plainLang(lang) ? "" : `<span class="ln" aria-hidden="true" data-n="${nums.replace(/\n/g, "&#10;")}"></span>`}<pre>${html}</pre></div>`;
const codeBlock = (code, lang) => `<div class="cb">${codeHead(lang)}${codeBody(lineNums(code), paint(code, lang), lang)}</div>`;
/* Code ohne Kopfzeile, mit denselben Zeilennummern (Ansicht eines Artefakts) */
export const codeView = (code, lang) => codeBody(lineNums(code), paint(esc(code), lang), lang);
/* Beim Streamen: leerer Codeblock und eine Zeile zum Anhängen (stream.js) */
export const codeShell = (lang) => `<div class="cb">${codeHead(lang)}${codeBody("1", "", lang)}</div>`;
export const codeLine = (text, lang) => paint(esc(text), lang);
/* Karteikarten (```karten): der Text ist schon maskiert; im Attribut fehlen nur die Anführungszeichen. kartei.js macht daraus die Karten. */
const deckFrame = (code, live) => live ? `<div class="kdeck wait">Erstellt Karteikarten …</div>` : `<div class="kdeck" data-src="${code.replace(/"/g, "&quot;")}"></div>`;
export function render(text, live = false) {
  const fences = [];
  const math = takeMath(text.replace(/<think>[\s\S]*?(<\/think>|$)/g, ""));
  const t = esc(math.out)
    .replace(/```([a-zA-Z]*)\n?([\s\S]*?)(```|$)/g, (_, lang, code, end) => {
      const w = lang.toLowerCase() === "widget" && widgetsOn(), k = lang.toLowerCase() === "karten", d = widgetsOn() && /^(svg|xml|html|)$/i.test(lang) && /^\s*(&lt;\?xml[^\n]*\n)?\s*&lt;svg[\s&]/i.test(code);
      fences.push(d ? { d: code.replace(/\n$/, "") } : k ? { k: code.replace(/\n$/, ""), open: !end } : w ? { w: code.replace(/\n$/, ""), open: !end } : { code: code.replace(/\n$/, ""), lang: lang.toLowerCase() });
      return `\n\u0001${fences.length - 1}\u0001\n`;
    });
  const L = t.split("\n"), out = [];
  const starts = (l) => /^\u0001\d+\u0001$|^ {0,3}#{1,4} |^ {0,3}&gt;|^ {0,3}([-*_])( *\1){2,} *$/.test(l) || ITEM.test(l);
  for (let i = 0; i < L.length; i++) {
    const line = L[i];
    if (!line.trim()) continue;
    let m;
    if ((m = line.match(/^\u0001(\d+)\u0001$/))) { const f = fences[+m[1]]; out.push(f.d !== undefined ? diaFrame(f.d) : f.code !== undefined ? codeBlock(f.code, f.lang) : f.k !== undefined ? deckFrame(f.k, live || f.open) : f.open && !live ? widgetHalb() : widgetFrame(f.w, live)); }
    else if ((m = line.match(/^ {0,3}(#{1,4}) +(.+?)\s*#*\s*$/))) { const n = m[1].length < 3 ? 3 : 4; out.push(`<h${n} class="h h${m[1].length}">${inline(m[2])}</h${n}>`); }
    else if (/^ {0,3}([-*_])( *\1){2,} *$/.test(line)) out.push("<hr>");
    else if (line.includes("|") && TABLE_SEP.test(L[i + 1] || "") && (L[i + 1] || "").includes("-")) {
      const head = cells(line), rows = [];
      for (i += 2; i < L.length && L[i].includes("|") && L[i].trim(); i++) rows.push(cells(L[i]));
      i--;
      const n = Math.max(head.length, ...rows.map((r) => r.length)), row = (r, tag) => `<tr>${Array.from({ length: n }, (_, k) => `<${tag}>${inline(r[k] || "")}</${tag}>`).join("")}</tr>`;
      out.push(`<div class="tbl"><table><thead>${row(head, "th")}</thead><tbody>${rows.map((r) => row(r, "td")).join("")}</tbody></table></div>`);
    } else if (/^ {0,3}&gt;/.test(line)) {
      const q = [];
      for (; i < L.length && /^ {0,3}&gt;/.test(L[i]); i++) q.push(L[i].replace(/^ {0,3}&gt; ?/, ""));
      i--;
      out.push(`<blockquote>${inline(q.join("\n"))}</blockquote>`);
    } else if (ITEM.test(line)) {
      const items = [];
      for (; i < L.length; i++) {
        const k = L[i].match(ITEM);
        if (k) items.push({ indent: k[1].replace(/\t/g, "  ").length, tag: /\d/.test(k[2]) ? "ol" : "ul", start: parseInt(k[2], 10) || 1, text: k[3] });
        else if (!L[i].trim()) { const nx = L.slice(i + 1).find((x) => x.trim()); if (nx && (ITEM.test(nx) || /^\s{2,}\S/.test(nx))) continue; break; }
        else if (/^\s{2,}\S/.test(L[i]) && !starts(L[i])) items[items.length - 1].text += `\n${L[i].trim()}`;
        else break;
      }
      i--;
      let html = "";
      const stack = [];
      for (const it of items) {
        while (stack.length && it.indent < stack[stack.length - 1].indent) html += `</li></${stack.pop().tag}>`;
        const top = stack[stack.length - 1], open = () => { html += `<${it.tag}${it.tag === "ol" && it.start !== 1 ? ` start="${it.start}"` : ""}><li>${inline(it.text)}`; stack.push({ indent: it.indent, tag: it.tag }); };
        if (!top || it.indent > top.indent) open();
        else if (top.tag !== it.tag) { html += `</li></${stack.pop().tag}>`; open(); }
        else html += `</li><li>${inline(it.text)}`;
      }
      while (stack.length) html += `</li></${stack.pop().tag}>`;
      out.push(html);
    } else {
      const p = [line];
      while (i + 1 < L.length && L[i + 1].trim() && !starts(L[i + 1]) && !(L[i + 1].includes("|") && TABLE_SEP.test(L[i + 2] || ""))) p.push(L[++i]);
      out.push(`<p>${inline(p.join("\n"))}</p>`);
    }
  }
  return out.join("").replace(/\u0003(\d+)\u0003/g, (m, i) => (math.list[+i] ? mathHtml(math.list[+i]) : m));
}
