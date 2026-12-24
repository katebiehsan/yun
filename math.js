/* Formeln ($…$, $$…$$, \(…\), \[…\]) mit KaTeX. Liegt lokal (vendor/katex) und lädt erst bei der ersten Formel;
   bis dahin steht der Quelltext da. Kein DOM beim Import. */
const at = (f) => new URL(`vendor/katex/${f}`, import.meta.url).href;
/* Code zuerst: darin ist ein $ nur ein Zeichen. Ein einzelnes $ zählt nur ohne Leerzeichen innen und ohne Ziffer danach („5 $“, „$5-$10“ bleiben Geld). */
const FIND = /(```[\s\S]*?(?:```|$)|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?![\d$])/g;

/* Nimmt die Formeln aus dem Text und setzt Platzhalter, damit Markdown _ * | darin nicht anfasst */
export function takeMath(text) {
  const list = [];
  const out = text.replace(FIND, (m, code, dd, br, par, one) => {
    if (code) return m;
    const tex = (dd ?? br ?? par ?? one).replace(/\n[ \t]*>[ \t]?/g, "\n").trim();
    if (!tex) return m;
    list.push({ tex, block: dd !== undefined || br !== undefined, raw: m });
    return `\u0003${list.length - 1}\u0003`;
  });
  return { out, list };
}
/* Steckt der Text mitten in einer abgesetzten Formel? Dann darf der Stream ihn dort nicht teilen. */
export function openMath(text) {
  const t = text.replace(/```[\s\S]*?(```|$)|`[^`\n]+`/g, "");
  return (t.split("$$").length - 1) % 2 === 1 || t.split("\\[").length > t.split("\\]").length;
}

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const done = new Map();   /* beim Streamen wird derselbe Absatz oft neu gezeichnet: jede Formel nur einmal rechnen */
function draw(tex, block) {
  const key = (block ? "D" : "I") + tex;
  let html = done.get(key);
  if (html === undefined) {
    html = self.katex.renderToString(tex, { displayMode: block, throwOnError: false, errorColor: "#f49090", strict: "ignore" });
    if (done.size > 500) done.clear();
    done.set(key, html);
  }
  return html;
}
let lib = null, ready = false;
function load() {
  lib ||= Promise.all([
    import(at("katex.min.js")),
    new Promise((ok, fail) => {
      const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: at("katex.min.css"), onload: ok, onerror: () => { l.remove(); fail(new Error("css")); } });
      document.head.append(l);
    }),
  ]).then(() => {
    ready = true;
    for (const n of document.querySelectorAll(".math.wait")) { n.classList.remove("wait"); n.innerHTML = draw(n.dataset.tex, n.classList.contains("d")); }
    dispatchEvent(new CustomEvent("yun:math"));
  }).catch(() => { lib = null; });   /* kein Netz: Quelltext bleibt, nächste Formel versucht es wieder */
}
export function mathHtml({ tex, block, raw }) {
  const cls = block ? "math d" : "math";
  if (ready) return `<span class="${cls}">${draw(tex, block)}</span>`;
  load();
  return `<span class="${cls} wait" data-tex="${attr(tex)}">${attr(raw)}</span>`;
}
