/* Seiten-Vergleich: dieselben Seiten durch alle Lese-Modelle, damit du selbst entscheidest. */
import { putFile, openPdf, renderPage } from "./files.js";
import { READERS } from "./models.js";
import { el, group, row, foot, openPage, pageOpen } from "./ui.js";

export const MAX_PAGES = 5;
const running = new Map();   /* Datei-ID → { ctrl, done, total } */
export const comparing = (id) => running.get(id) || null;

export function createCompare(app) {
  const { transcribePage, cents, getReader, setReader, onChange, applyPages } = app;
  let shown = null, draw = 0;
  const images = new Map();     /* Datei:Seite → Versprechen aufs Bild */

  const sum = (res) => Object.values(res || {}).reduce((n, r) => n + (r.cost || 0), 0);

  async function image(rec, p) {
    const key = `${rec.id}:${p.key}`;
    if (!images.has(key)) {
      if (!rec.docs[p.di]?.data) return "";
      images.set(key, openPdf(rec.docs[p.di].data).then(async (open) => {
        try { return await renderPage(open.pdf, p.n, 900, 0.8); } finally { open.task.destroy(); }
      }).catch((e) => { images.delete(key); throw e; }));
    }
    return images.get(key);
  }

  function show(rec) {
    shown = rec.id;
    const c = rec.compare, job = running.get(rec.id);
    const nodes = [], pictures = [];
    nodes.push(foot(job ? `Läuft: ${job.done} von ${job.total} · du kannst das Fenster schließen, der Vergleich läuft weiter.`
      : "Vergleich die Abschriften mit der Seite. Achte auf Formeln, Indizes, Tabellen und Auslassungen."));
    if (job) nodes.push(group(row({ lead: "xmark", title: "Stopp", cls: "danger", onClick: () => job.ctrl.abort() })));
    nodes.push(el("h2.h2k", { text: "Seiten gelesen mit" }), group(...Object.entries(READERS).map(([k, m]) => {
      const res = c.res[k] || {}, ok = c.pages.filter((p) => res[p.key]?.text), cost = sum(res);
      const secs = ok.length ? Math.round(ok.reduce((n, p) => n + res[p.key].ms, 0) / ok.length / 1000) : 0;
      return row({
        lead: "eye", title: m.name, check: true, pressed: getReader() === k,
        sub: job ? `${ok.length} von ${c.pages.length} fertig` : `${ok.length} von ${c.pages.length} gelesen · ${cents(cost)}${secs ? ` · ${secs} s je Seite` : ""}`,
        disabled: !!job || !ok.length,
        onClick: async () => { setReader(k); await applyPages(rec, ok.map((p) => ({ ...p, text: res[p.key].text }))); show(rec); onChange(rec.id); },
      });
    })), foot("Tipp auf ein Modell: Es liest ab jetzt deine Seiten, und seine Abschrift dieser Seiten wird übernommen."));
    for (const p of c.pages) {
      const img = el("img.cmp-img", { alt: `Seite ${p.n}` });
      pictures.push([img, p]);
      nodes.push(el("h2.h2k", { text: `Seite ${p.n}${p.doc ? ` · ${p.doc}` : ""}` }), img);
      for (const [k, m] of Object.entries(READERS)) {
        const r = c.res[k]?.[p.key];
        nodes.push(el("div.cmp", {},
          el("p.cmp-head", { text: `${m.short}${r?.text ? ` · ${cents(r.cost)}` : ""}` }),
          el(`div.cmp-text${r?.error ? ".bad" : ""}`, { text: r ? r.error || r.text : job ? "liest …" : "nicht gelesen" })));
      }
    }
    const keep = document.getElementById("psheet").scrollTop;
    openPage("Vergleich", nodes, { close: () => { shown = null; draw++; } });
    shown = rec.id;
    document.getElementById("psheet").scrollTop = keep;
    /* erst jetzt laden: openPage schließt die vorige Ansicht und zählt draw hoch */
    const run = ++draw;
    for (const [img, p] of pictures) image(rec, p).then((url) => { if (run !== draw) return; if (url) img.src = url; else img.remove(); }).catch(() => img.remove());
  }

  async function start(rec, pages) {
    if (running.has(rec.id) || !pages.length) return;
    const list = pages.slice(0, MAX_PAGES).map((p) => ({ key: `${p.di}:${p.n}`, di: p.di, n: p.n, doc: rec.kind === "zip" ? p.doc.split("/").pop() : "" }));
    const job = { ctrl: new AbortController(), done: 0, total: list.length * Object.keys(READERS).length };
    rec.compare = { pages: list, res: {}, ts: Date.now() };
    running.set(rec.id, job); onChange(rec.id); show(rec);
    const refresh = () => { if (shown === rec.id && pageOpen()) show(rec); onChange(rec.id); };
    try {
      for (const p of list) {
        if (job.ctrl.signal.aborted) break;
        const url = await render(rec, p);
        /* je Seite alle Modelle gleichzeitig, Seiten nacheinander */
        await Promise.all(Object.entries(READERS).map(async ([k, m]) => {
          const t0 = performance.now(), res = (rec.compare.res[k] ||= {});
          const out = await transcribePage(m, url, job.ctrl.signal);
          if (job.ctrl.signal.aborted && !out.text) { if (out.cost) res[p.key] = { error: "Gestoppt.", cost: out.cost, ms: 0 }; }
          else res[p.key] = { ...(out.error ? { error: out.error } : { text: out.text }), cost: out.cost, ms: performance.now() - t0 };
          rec.ocrCost += out.cost; job.done++;
          await putFile(rec).catch(() => {});
          refresh();
        }));
      }
    } catch (e) {
      rec.compare.error = String(e?.message || e);
    } finally {
      running.delete(rec.id);
      await putFile(rec).catch(() => {});
      refresh();
    }
  }
  async function render(rec, p) {
    const open = await openPdf(rec.docs[p.di].data);
    try { return await renderPage(open.pdf, p.n, 1600); } finally { open.task.destroy(); }
  }
  return { start, show };
}
