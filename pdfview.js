/* PDF-Vorschau im Vollbild: alle Seiten untereinander, mit zwei Fingern oder Doppeltipp zoomen, oben Schließen und Teilen.
   Zeichnet mit pdf.js aus vendor/pdfjs (dasselbe wie beim Auslesen von Anhängen). */
import { openPdf } from "./files.js";
import { deliver } from "./pdf.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const MIN = 1, MAX = 3;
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

/* photo: ein Bild, mittig. more: Knopf für das, was zur Datei noch dazugehört (Datei-Sheet). */
export async function showPdf(blob, name, title, { photo, more } = {}) {
  open?.close(true);
  const view = document.createElement("div");
  view.className = photo ? "pv photo" : "pv"; view.setAttribute("role", "dialog"); view.setAttribute("aria-label", `Vorschau ${title || name}`);
  view.innerHTML = `<div class="pv-scroll"><div class="pv-pages"></div></div>
    <div class="pv-head"><button type="button" class="circle pv-x" aria-label="Schließen"><svg class="ic"><use href="#sf-xmark"/></svg></button>
    <span class="pv-title"></span>${more ? '<button type="button" class="circle pv-more" aria-label="Details zur Datei"><svg class="ic"><use href="#sf-ellipsis"/></svg></button>' : ""}<button type="button" class="circle pv-share" aria-label="Teilen oder speichern"><svg class="ic"><use href="#sf-square-and-arrow-up"/></svg></button></div>`;
  view.querySelector(".pv-title").textContent = title || name.replace(/\.pdf$/, "");
  const scroll = view.querySelector(".pv-scroll"), pages = view.querySelector(".pv-pages");
  document.body.append(view);
  requestAnimationFrame(() => view.classList.add("on"));

  let zoom = 1, doc = null, gone = false, timer = 0;
  const resize = () => { if (!gone) { clearTimeout(timer); timer = setTimeout(draw, 250); } };
  const close = (now) => {
    if (gone) return; gone = true; open = null;
    removeEventListener("keydown", key); removeEventListener("resize", resize); clearTimeout(timer);
    doc?.task.destroy();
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

  /* Seiten in Bildschirmauflösung zeichnen; nach dem Zoomen schärfer nachzeichnen */
  const draw = async () => {
    if (!doc || gone) return;
    const w = pages.clientWidth, ratio = Math.min(3, devicePixelRatio || 1);
    for (let n = 1; n <= doc.pdf.numPages && !gone; n++) {
      const page = await doc.pdf.getPage(n), v1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (w * ratio) / v1.width });
      let cv = pages.children[n - 1];
      if (!cv) { cv = document.createElement("canvas"); cv.className = "pv-page"; cv.style.aspectRatio = `${v1.width} / ${v1.height}`; pages.append(cv); }
      if (cv.width === Math.round(vp.width)) continue;
      const off = document.createElement("canvas");
      off.width = Math.round(vp.width); off.height = Math.round(vp.height);
      await page.render({ canvasContext: off.getContext("2d"), viewport: vp }).promise;
      cv.width = off.width; cv.height = off.height; cv.getContext("2d").drawImage(off, 0, 0);
    }
  };
  try { doc = await openPdf(new Uint8Array(await blob.arrayBuffer())); if (gone) { doc.task.destroy(); return; } await draw(); }
  catch (e) { pages.innerHTML = '<p class="pv-err"></p>'; pages.firstChild.textContent = e?.message || "PDF lässt sich nicht anzeigen."; }

  /* Zoom um einen Punkt (Bildschirmkoordinaten): Breite ändern, Scroll so verschieben, dass der Punkt stehen bleibt */
  const setZoom = (z, cx, cy) => {
    z = Math.min(MAX, Math.max(MIN, z));
    const r = scroll.getBoundingClientRect(), px = scroll.scrollLeft + cx - r.left, py = scroll.scrollTop + cy - r.top, k = z / zoom;
    zoom = z; pages.style.width = `${z * 100}%`;
    scroll.scrollLeft = px * k - (cx - r.left); scroll.scrollTop = py * k - (cy - r.top);
    clearTimeout(timer); timer = setTimeout(draw, 250);
  };
  let start = 1;
  view.addEventListener("gesturestart", (e) => { e.preventDefault(); start = zoom; });
  view.addEventListener("gesturechange", (e) => { e.preventDefault(); setZoom(start * e.scale, e.clientX, e.clientY); });
  view.addEventListener("gestureend", (e) => e.preventDefault());
  let last = 0;
  scroll.addEventListener("touchend", (e) => {
    if (e.touches.length || e.changedTouches.length !== 1) return;
    const now = Date.now(), t = e.changedTouches[0];
    if (now - last < 300) { e.preventDefault(); setZoom(zoom > 1.2 ? 1 : 2, t.clientX, t.clientY); last = 0; } else last = now;
  });
  scroll.addEventListener("dblclick", (e) => setZoom(zoom > 1.2 ? 1 : 2, e.clientX, e.clientY));
  addEventListener("resize", resize);
}
