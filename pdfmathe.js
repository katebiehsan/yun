/* Formeln im PDF. Abgesetzte Formeln werden als Zeichnung gesetzt (MathJax → SVG, lädt erst dann);
   Formeln im Satz als Text mit Hoch- und Tiefstellung, denn pdfmake kann keine Zeichnung in eine Zeile setzen. Kein DOM. */
let lib = null;
export const loadMath = () => (lib ||= import("./vendor/mathjax/tex2svg.js").catch(() => { lib = null; return null; }));

const WORDS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  cdot: "·", times: "×", div: "÷", pm: "±", mp: "∓", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼", propto: "∝", ll: "≪", gg: "≫",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔", Rightarrow: "⇒", implies: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", iff: "⇔", mapsto: "↦",
  sum: "∑", prod: "∏", int: "∫", infty: "∞", partial: "∂", nabla: "∇", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", supset: "⊃", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅", setminus: "∖",
  forall: "∀", exists: "∃", neg: "¬", lnot: "¬", land: "∧", wedge: "∧", lor: "∨", vee: "∨", oplus: "⊕", circ: "∘", ast: "∗", mid: "|", ldots: "…", dots: "…", cdots: "⋯",
  lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉", langle: "⟨", rangle: "⟩", quad: "  ", qquad: "    ",
};
const SKIP = new Set("left right displaystyle textstyle limits nolimits big Big bigg Bigg".split(" "));
const BOARD = /[ℕℤℚℝℂ]/;
/* Zeichen, die den Textschriften fehlen, kommen aus den Formelschriften */
const SYMBOL = /([⇒⇐⇔↦∇∈∉⊂⊆⊃∪∩∅∖∀∃∧∨⊕∘∗∼∝≪≫≡∓⋯⌊⌋⌈⌉⟨⟩ϑℕℤℚℝℂ]+)/;

/* Ein Argument ab Position i: {…} mit Klammertiefe, ein Befehl oder ein Zeichen */
function arg(s, i) {
  while (s[i] === " ") i++;
  if (s[i] === "{") {
    let d = 0, j = i;
    for (; j < s.length; j++) { if (s[j] === "\\") { j++; continue; } if (s[j] === "{") d++; else if (s[j] === "}" && !--d) break; }
    return [s.slice(i + 1, j), j + 1];
  }
  const cmd = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
  return cmd ? [cmd[0], i + cmd[0].length] : [s[i] || "", i + 1];
}
/* TeX → Stücke { t, sup?, sub?, it? } */
function parts(tex, up = {}) {
  const out = [], add = (t, more) => { if (t) out.push({ t, ...up, ...more }); };
  const group = (src) => {   /* mehr als ein Zeichen oder Rechnung: Klammern, sonst wird aus (a+b)/c ein a+b/c */
    const inner = parts(src, up), plain = inner.map((p) => p.t).join("");
    return /[+\-−=±·×/ ]/.test(plain.trim()) ? [{ t: "(", ...up }, ...inner, { t: ")", ...up }] : inner;
  };
  for (let i = 0; i < tex.length;) {
    const c = tex[i];
    if (c === "^" || c === "_") {
      const [a, next] = arg(tex, i + 1); i = next;
      out.push(...parts(a, { ...up, [c === "^" ? "sup" : "sub"]: true }));
    } else if (c === "{") {
      const [a, next] = arg(tex, i); i = next; out.push(...parts(a, up));
    } else if (c === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(tex.slice(i)), name = m ? m[1] : ""; i += m ? m[0].length : 1;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const [a, j] = arg(tex, i), [b, k] = arg(tex, j); i = k;
        out.push(...group(a), { t: "/", ...up }, ...group(b));
      } else if (name === "sqrt") {
        let root = "";
        if (tex[i] === "[") { const j = tex.indexOf("]", i); root = tex.slice(i + 1, j); i = j + 1; }
        const [a, j] = arg(tex, i); i = j;
        if (root) add(root, { sup: true });
        const inner = parts(a, up); add("√"); if (inner.map((p) => p.t).join("").length > 1) { add("("); out.push(...inner); add(")"); } else out.push(...inner);
      } else if (name === "mathbb") {
        const [a, j] = arg(tex, i); i = j; add(a.replace(/[NZQRC]/g, (x) => "ℕℤℚℝℂ"["NZQRC".indexOf(x)]));
      } else if (/^(text|mathrm|mathbf|mathit|operatorname|mathcal|boldsymbol|overline|vec|hat|bar|tilde)$/.test(name)) {
        const [a, j] = arg(tex, i); i = j; if (name === "text" || name === "operatorname") add(a); else out.push(...parts(a, up));
      } else if (SKIP.has(name)) { if (tex[i] === ".") i++; }
      else if (name in WORDS) add(WORDS[name]);
      else if (/^[,;:! \\]$/.test(name)) add(name === "!" ? "" : " ");
      else add(name);   /* \sin, \log, \max … und \{ \} \% \$ */
    } else if (c === "}" || c === "&") i++;
    else {
      const m = /^[A-Za-z]+|^[^A-Za-z\\^_{}&]+/.exec(tex.slice(i)); i += m[0].length;
      if (/^[A-Za-z]/.test(m[0])) add(m[0], { it: true });
      else add(m[0].replace(/-/g, "−").replace(/\s+/g, " ").replace(/(?<=\S) ?([=<>+−]) ?(?=\S)/g, up.sup || up.sub ? "$1" : " $1 "));
    }
  }
  return out;
}
export function inlineRuns(tex, base) {
  const out = [];
  for (const p of parts(tex)) {
    for (const [k, t] of p.t.split(SYMBOL).entries()) {
      if (!t) continue;
      const run = { ...base, text: t, ...(p.sup ? { sup: true } : {}), ...(p.sub ? { sub: true } : {}), ...(p.it ? { italics: true } : {}) };
      if (p.sup || p.sub) run.fontSize = (base.fontSize || base.size) * 0.7;
      delete run.size;
      if (k % 2) { if (BOARD.test(t)) { run.font = "MathBoard"; run.text = t.replace(/[ℕℤℚℝℂ]/g, (x) => "NZQRC"["ℕℤℚℝℂ".indexOf(x)]); } else run.font = "Math"; run.italics = false; }
      out.push(run);
    }
  }
  return out;
}
/* Abgesetzte Formel als pdfmake-Knoten; null, wenn MathJax sie nicht versteht (dann als Text) */
export function blockNode(mj, tex, size, CW) {
  if (!mj) return null;
  try {
    let svg = mj.tex2svg(tex).replace(/currentColor/g, "#171717");
    const vb = svg.match(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/);
    if (!vb) return null;
    let w = (vb[1] / 1000) * size * 1.1, h = (vb[2] / 1000) * size * 1.1;
    if (w > CW) { h *= CW / w; w = CW; }
    svg = svg.replace(/ style="[^"]*"/, "").replace(/ width="[^"]*"/, ` width="${w.toFixed(1)}"`).replace(/ height="[^"]*"/, ` height="${h.toFixed(1)}"`);
    return { svg, width: w, alignment: "center", margin: [0, 6, 0, 10] };
  } catch { return null; }
}
