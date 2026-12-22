/* PDF-Vorschau im Vollbild: alle Seiten untereinander, mit zwei Fingern oder Doppeltipp zoomen, oben Schließen und Teilen.
   Zeichnet mit pdf.js aus vendor/pdfjs (dasselbe wie beim Auslesen von Anhängen).
   Gezeichnet wird nur, was sichtbar ist oder gleich kommt; weit entfernte Seiten geben ihren Speicher wieder frei. Sonst hielten 60 Folien
   mehrere hundert MB, und iOS wirft die App dann raus oder zeigt leere Seiten. */
import { openPdf } from "./files.js";
import { deliver } from "./pdf.js";
import { formatPanel } from "./pdfpanel.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const MIN = 1, MAX = 3, MAX_PX = 12e6;   /* größte Zeichenfläche je Seite; iOS kann höchstens rund 16,7 Mio. Pixel */
let open = null;

/* ZIP: keine Vorschau, nur Name und Hinweis (wie in Claude, ohne den Knopf „Datei ansehen“) */
export function showNone(name) {
  open?.close(true);
  const view = document.createElement("div");
  view.className = "pv none"; view.setAttribute("role", "dialog"); view.setAttribute("aria-label", name);
  view.innerHTML = `<div class="pv-none"><svg class="ic" aria-hidden="true"><use href="#sf-text-document"/></svg><strong></strong><small>ZIP</small><p>Dateivorschau nicht verfügbar</p></div>
    <div class="pv-head"><button type="button" class="circle pv-x" aria-label="Schließen"><svg class="ic"><use href="#sf-xmark"/></svg></button><span class="pv-title"></span></div>`;
  view.querySelector(".pv-title").textContent = name;
  view.querySelector("strong").textContent = name.replace(/\.zip$/i, "");
  document.body.append(view);
  requestAnimationFrame(() => view.classList.add("on"));
  const key = (e) => { if (e.key === "Escape") close(); };
  const close = (now) => {
    open = null; removeEventListener("keydown", key);
    if (now || calm()) { view.remove(); return; }
    view.classList.remove("on");
    setTimeout(() => view.remove(), 200);
  };
  addEventListener("keydown", key);
  open = { close };
  view.querySelector(".pv-x").addEventListener("click", () => close());
}

/* photo: ein Bild, mittig. more: Knopf für das, was zur Datei noch dazugehört (Datei-Sheet).
   poster: kleines Bild von Seite 1, steht sofort da, bis die scharfe Seite gezeichnet ist.
   format, rebuild(format) → Blob: von Yún gebautes PDF, dessen Format sich hier ändern lässt. */
export async function showPdf(blob, name, title, { photo, more, format, rebuild, poster } = {}) {
  open?.close(true);
  const view = document.createElement("div");
  view.className = photo ? "pv photo" : "pv"; view.setAttribute("role", "dialog"); view.setAttribute("aria-label", `Vorschau ${title || name}`);
  view.innerHTML = `<div class="pv-scroll"><div class="pv-pages"></div></div>
    <div class="pv-head"><button type="button" class="circle pv-x" aria-label="Schließen"><svg class="ic"><use href="#sf-xmark"/></svg></button>
    <span class="pv-title"></span>${more ? '<button type="button" class="circle pv-more" aria-label="Details zur Datei"><svg class="ic"><use href="#sf-ellipsis"/></svg></button>' : ""}${rebuild ? '<button type="button" class="circle pv-fmt" aria-label="Format" aria-expanded="false"><svg class="ic"><use href="#sf-slider-horizontal-3"/></svg></button>' : ""}<button type="button" class="circle pv-share" aria-label="Teilen oder speichern"><svg class="ic"><use href="#sf-square-and-arrow-up"/></svg></button></div>`;
  view.querySelector(".pv-title").textContent = title || name.replace(/\.pdf$/, "");
  const scroll = view.querySelector(".pv-scroll"), pages = view.querySelector(".pv-pages");
  document.body.append(view);
  const first = poster ? Object.assign(new Image(), { src: poster, alt: "" }) : null;
  if (first) { const p = document.createElement("div"); p.className = "pv-page"; p.append(first); pages.append(p); }
  requestAnimationFrame(() => view.classList.add("on"));

  let zoom = 1, doc = null, gone = false, timer = 0, sheets = [], busy = null, run = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(pump, 120); };
  const close = (now) => {
    if (gone) return; gone = true; open = null; run++;
    removeEventListener("keydown", key); removeEventListener("resize", later); clearTimeout(timer);
    near.disconnect(); busy?.cancel(); sheets.forEach(drop); doc?.task.destroy();
    if (now || calm()) { view.remove(); return; }
    view.classList.remove("on");
    setTimeout(() => view.remove(), 200);
  };
  const key = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", key);
  open = { close };
  view.querySelector(".pv-x").addEventListener("click", () => close());
  view.querySelector(".pv-share").addEventListener("click", () => deliver(blob, name, true));
  view.querySelector(".pv-more")?.addEventListener("click", () => { close(); more(); });

  /* ---------- Seiten: jede hat von Anfang an ihre Größe, die Zeichenfläche kommt erst in Sichtweite ---------- */
  const drop = (s) => { if (s.cv) { s.cv.width = s.cv.height = 0; s.cv.remove(); s.cv = null; s.w = 0; } };
  const near = new IntersectionObserver((list) => {
    for (const e of list) { const s = e.target._s; s.near = e.isIntersecting; if (!s.near) drop(s); }
    pump();
  }, { root: scroll, rootMargin: "120% 0px" });
  const wanted = (s) => {
    const w = s.el.clientWidth * Math.min(3, devicePixelRatio || 1);
    return Math.round(Math.min(w, Math.sqrt((MAX_PX * s.vw) / s.vh)));
  };
  /* Erst die sichtbaren Seiten von oben nach unten, dann die nächstgelegenen; was schon scharf genug ist, bleibt */
  let moved = 0;
  const next = () => {
    const still = performance.now() - moved > 100, mid = scroll.scrollTop + scroll.clientHeight / 2;
    let best = null, dist = Infinity;
    for (const s of sheets) {
      if (!s.near || Math.abs(s.w - wanted(s)) < 2 || (!still && !onScreen(s)) || (zoom > 1 && !onScreen(s) && s.w)) continue;   /* beim Wischen nur, was man sieht; der Vorrat kommt danach */
      const d = onScreen(s) ? s.n / 1e4 : 1 + Math.abs(s.el.offsetTop + s.el.offsetHeight / 2 - mid);
      if (d < dist) { best = s; dist = d; }
    }
    return best;
  };
  const onScreen = (s) => s.el.offsetTop < scroll.scrollTop + scroll.clientHeight && s.el.offsetTop + s.el.offsetHeight > scroll.scrollTop;
  let pumping = false;
  async function pump() {
    if (pumping || !doc || gone) return;
    pumping = true;
    const mine = run;
    try {
      for (let s; mine === run && (s = next());) {
        const w = wanted(s), page = await doc.pdf.getPage(s.n), vp = page.getViewport({ scale: w / s.vw });
        if (mine !== run) break;
        const cv = document.createElement("canvas"); cv.width = w; cv.height = Math.round(vp.height);
        busy = page.render({ canvas: cv, canvasContext: cv.getContext("2d"), viewport: vp });
        let ok = true;
        try { await busy.promise; } catch (e) { ok = false; if (e?.name !== "RenderingCancelledException") s.near = false; }
        busy = null; page.cleanup?.();
        if (mine !== run || !ok || !s.near) { cv.width = cv.height = 0; continue; }
        drop(s); s.cv = cv; s.w = w; s.el.replaceChildren(cv);
      }
    } finally { pumping = false; if (mine !== run && !gone) pump(); }
  }
  async function load(data) {
    const fresh = await openPdf(new Uint8Array(await data.arrayBuffer()));
    if (gone) { fresh.task.destroy(); return; }
    /* Seite 1 gibt das Maß vor, damit sofort etwas dasteht; abweichende Seiten bekommen ihres gleich danach */
    const size = async (n) => { const v = (await fresh.pdf.getPage(n)).getViewport({ scale: 1 }); return [v.width, v.height]; };
    const sizes = Array(fresh.pdf.numPages).fill(await size(1));
    if (gone) { fresh.task.destroy(); return; }
    /* Neu gebaut (Format geändert): an derselben Stelle weiterlesen */
    const part = scroll.scrollHeight > scroll.clientHeight ? scroll.scrollTop / (scroll.scrollHeight - scroll.clientHeight) : 0;
    run++; busy?.cancel(); near.disconnect();
    const old = doc, was = sheets; doc = fresh;
    sheets = sizes.map(([vw, vh], i) => {
      const s = { n: i + 1, vw, vh, w: 0, cv: null, near: false, el: document.createElement("div") };
      s.el.className = "pv-page"; s.el.style.aspectRatio = `${vw} / ${vh}`; s.el._s = s;
      if (was[i]?.cv) { s.cv = was[i].cv; s.el.append(s.cv); was[i].cv = null; }   /* altes Bild bleibt stehen, bis das neue da ist */
      return s;
    });
    was.forEach(drop);
    if (first?.isConnected && !sheets[0].cv) sheets[0].el.append(first);
    pages.replaceChildren(...sheets.map((s) => s.el));
    if (part) scroll.scrollTop = part * (scroll.scrollHeight - scroll.clientHeight);
    old?.task.destroy();
    sheets.forEach((s) => near.observe(s.el));
    const mine = run, all = sheets;
    (async () => {
      for (let i = 1; i < all.length; i += 16) {
        const part = await Promise.all(all.slice(i, i + 16).map((s) => size(s.n)));
        if (mine !== run || gone) return;
        part.forEach(([vw, vh], k) => { const s = all[i + k]; if (Math.abs(vw - s.vw) > .5 || Math.abs(vh - s.vh) > .5) { Object.assign(s, { vw, vh, w: 0 }); s.el.style.aspectRatio = `${vw} / ${vh}`; } });
      }
      later();
    })().catch(() => {});
  }
  addEventListener("resize", later);
  scroll.addEventListener("scroll", () => { moved = performance.now(); later(); }, { passive: true });

  if (rebuild) {
    const btn = view.querySelector(".pv-fmt");
    const panel = formatPanel(format, async (f) => { blob = await rebuild(f); if (!gone) await load(blob); });
    view.append(panel); panel.inert = true;
    btn.addEventListener("click", () => {
      const on = !view.classList.contains("fmt"); view.classList.toggle("fmt", on);
      btn.setAttribute("aria-expanded", String(on)); panel.inert = !on;
    });
  }

  /* Zoom um einen Punkt (Bildschirmkoordinaten): Breite ändern, Scroll so verschieben, dass der Punkt stehen bleibt */
  const setZoom = (z, cx, cy) => {
    z = Math.min(MAX, Math.max(MIN, z));
    if (z === zoom) return;
    const r = scroll.getBoundingClientRect(), px = scroll.scrollLeft + cx - r.left, py = scroll.scrollTop + cy - r.top, k = z / zoom;
    zoom = z; pages.style.width = `${z * 100}%`;
    scroll.scrollLeft = px * k - (cx - r.left); scroll.scrollTop = py * k - (cy - r.top);
    later();
  };
  /* Zwei Finger: höchstens ein Umbau pro Bild */
  let start = 1, pinch = null, raf = 0;
  view.addEventListener("gesturestart", (e) => { e.preventDefault(); start = zoom; });
  view.addEventListener("gesturechange", (e) => {
    e.preventDefault(); pinch = [start * e.scale, e.clientX, e.clientY];
    raf ||= requestAnimationFrame(() => { raf = 0; setZoom(...pinch); });
  });
  view.addEventListener("gestureend", (e) => e.preventDefault());
  let last = 0, lx = 0, ly = 0;
  scroll.addEventListener("touchend", (e) => {
    if (e.touches.length || e.changedTouches.length !== 1) return;
    const now = Date.now(), t = e.changedTouches[0], close2 = Math.hypot(t.clientX - lx, t.clientY - ly) < 40;   /* zwei schnelle Wischer sind kein Doppeltipp */
    lx = t.clientX; ly = t.clientY;
    if (now - last < 300 && close2) { e.preventDefault(); setZoom(zoom > 1.2 ? 1 : 2, t.clientX, t.clientY); last = 0; } else last = now;
  });
  scroll.addEventListener("dblclick", (e) => setZoom(zoom > 1.2 ? 1 : 2, e.clientX, e.clientY));

  try { await load(blob); }
  catch (e) { if (gone) return; pages.innerHTML = '<p class="pv-err"></p>'; pages.firstChild.textContent = e?.message || "PDF lässt sich nicht anzeigen."; }
}
