/* Format-Leiste in der PDF-Vorschau: Schrift, Größe, Abstand, Ränder. Jede Änderung baut das PDF neu, die Vorschau darüber zeigt sie gleich. */
import { el, icon } from "./ui.js";
import { format, STANDARD, HAUSARBEIT, saveStandard } from "./pdfformat.js";

const de = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
const SIDES = [["oben", "Oben"], ["unten", "Unten"], ["links", "Links"], ["rechts", "Rechts"]];

export function formatPanel(start, apply) {
  let F = { ...start }, timer = 0, chain = Promise.resolve(), single = new Set(SIDES.map(([k]) => F[k])).size > 1;
  const state = el("p.pf-state", { role: "status" }), body = el("div.pf-in"), draws = [];
  const draw = () => draws.forEach((d) => d());
  const commit = () => {
    state.textContent = "Wird neu gebaut …";
    const f = { ...F };
    /* nacheinander, und nur der letzte Stand zählt: schnelles Tippen auf Plus baut nicht zehnmal */
    chain = chain.then(async () => {
      if (f.stamp !== F.stamp) return;
      try { delete f.stamp; await apply(f); state.textContent = ""; }
      catch (e) { state.textContent = `Ging nicht: ${e?.message || e}`; }
    });
  };
  let stamp = 0;
  const set = (patch) => { F = { ...format(patch, F), stamp: ++stamp }; draw(); clearTimeout(timer); timer = setTimeout(commit, 220); };

  const seg = (label, options, now, pick) => {
    const box = el("div.pf-seg", { role: "radiogroup", "aria-label": label }, ...options.map(([k, t]) => el("button", { type: "button", role: "radio", text: t, onclick: () => set(pick(k)) })));
    draws.push(() => [...box.children].forEach((b, i) => b.setAttribute("aria-checked", String(now() === options[i][0]))));
    return box;
  };
  const step = (label, unit, value, by, pick) => {
    const out = el("output"), btn = (dir) => el("button", { type: "button", "aria-label": `${label} ${dir > 0 ? "größer" : "kleiner"}`, html: icon(dir > 0 ? "add" : "minus"), onclick: () => set(pick(Math.round((value() + dir * by) * 100) / 100)) });
    draws.push(() => { out.textContent = `${de(value())}${unit}`; });
    return el("div.pf-row", {}, el("span", { text: label }), el("div.pf-step", {}, btn(-1), out, btn(1)));
  };
  const flip = (label, k) => {
    const b = el("button.pf-row", { type: "button", role: "switch", onclick: () => set({ [k]: !F[k] }) }, el("span", { text: label }), el("i.sw"));
    draws.push(() => b.setAttribute("aria-checked", String(F[k])));
    b.classList.add("opt"); return b;
  };
  const all = step("Ränder", " cm", () => F.links, .5, (v) => ({ rand: v }));
  const sides = el("div", {}, ...SIDES.map(([k, t]) => step(`Rand ${t.toLowerCase()}`, " cm", () => F[k], .5, (v) => ({ [k]: v }))));
  const more = el("button.pf-row.pf-link", { type: "button", onclick: () => { single = !single; if (!single) set({ rand: F.links }); else draw(); } });
  draws.push(() => { all.hidden = single; sides.hidden = !single; more.textContent = single ? "Alle Ränder gleich" : "Ränder einzeln"; });
  const keep = el("button.pf-row.pf-link", { type: "button", text: "Als Standard für neue PDFs", onclick: () => { const { stamp: _, ...f } = F; saveStandard({ ...f, kopf: "", fuss: "" }); state.textContent = "Gilt jetzt für neue PDFs."; } });
  const is = (o) => Object.entries(o).every(([k, v]) => F[k] === v);

  body.append(
    seg("Vorlage", [["std", "Standard"], ["haus", "Hausarbeit"]], () => (is(HAUSARBEIT) ? "haus" : is(STANDARD) ? "std" : ""), (k) => { single = k === "haus"; return k === "haus" ? { ...STANDARD, ...HAUSARBEIT } : STANDARD; }),
    seg("Schrift", [["Inter", "Inter"], ["Arial", "Arial"], ["Times", "Times"]], () => F.schrift, (k) => ({ schrift: k })),
    step("Schriftgröße", " pt", () => F.groesse, .5, (v) => ({ groesse: v })),
    step("Zeilenabstand", "", () => F.zeilen, .1, (v) => ({ zeilen: v })),
    all, sides, more,
    flip("Blocksatz", "block"), flip("Seitenzahlen", "seiten"), flip("Datum", "datum"), flip("Titel auf Seite 1", "titel"),
    keep);
  draw();
  return el("div.pf", { role: "group", "aria-label": "Format" }, state, body);
}
