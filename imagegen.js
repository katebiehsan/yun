/* Bilder erzeugen: Das Modell schreibt die Bildbeschreibung, Nano Banana 3 (über OpenRouter) malt.
   Rund 3 bis 4 Cent je Bild. Das Bild wird verkleinert gespeichert und liegt unter der Antwort. */
import { askOnce2 } from "./api.js";

export const IMAGE_MODEL = { name: "Nano Banana 3", slug: "google/gemini-nano-banana-3" };
const RATIOS = ["1:1", "3:4", "4:3", "9:16", "16:9"], LONG = 1536, QUALITY = 0.88;

/* PNG vom Anbieter → JPEG, lange Seite höchstens 1536 px (spart Platz im Speicher des Geräts) */
async function shrink(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  return { url: cv.toDataURL("image/jpeg", QUALITY), w, h };
}

/* Werkzeug für das Modell. onMade bekommt das fertige Bild, onCost die Kosten in Dollar. onStart(format) zeigt den Platzhalter (regen.js)
   und gibt ihn zurück: das Bild erscheint darin sofort, nicht erst nach dem letzten Satz der Antwort. */
export function imageTool(onMade, onCost, signal, onStart) {
  return {
    quiet: true,
    def: { type: "function", function: {
      name: "bild_erstellen",
      description: "Erzeugt ein Bild (Foto, Illustration, Logo, Poster, Skizze). Nur aufrufen, wenn der Nutzer ausdrücklich ein Bild haben will. Für Diagramme, Tabellen, Formeln und alles mit genauen Daten stattdessen SVG oder Text nehmen. Das Bild erscheint unter deiner Antwort; sag das in einem Satz und beschreibe es nicht.",
      parameters: { type: "object", properties: {
        beschreibung: { type: "string", description: "Genaue Bildbeschreibung auf Englisch: Motiv, Stil, Licht, Farben, Bildaufbau. Text im Bild wörtlich in Anführungszeichen." },
        format: { type: "string", enum: RATIOS, description: "Seitenverhältnis, Standard 1:1" },
        titel: { type: "string", description: "Kurzer deutscher Titel fürs Bild, höchstens 5 Wörter" },
      }, required: ["beschreibung"] },
    } },
    run: async ({ beschreibung, format, titel }) => {
      const prompt = String(beschreibung || "").trim().slice(0, 3000);
      if (prompt.length < 5) throw new Error("Die Bildbeschreibung fehlt.");
      const ratio = RATIOS.includes(format) ? format : "1:1", platz = onStart?.(ratio);
      try {
      const j = await askOnce2({ model: IMAGE_MODEL.slug, modalities: ["image", "text"], image_config: { aspect_ratio: ratio },
        messages: [{ role: "user", content: prompt }] }, signal);
      if (typeof j.usage?.cost === "number") onCost?.(j.usage.cost);
      const src = j.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      if (!src) throw new Error("Das Bildmodell hat kein Bild geliefert, vielleicht wegen der Inhaltsregeln. Anders beschreiben.");
      const { url, w, h } = await shrink(src);
      const bild = { url, w, h, title: String(titel || "").trim().slice(0, 60) || "Bild", prompt }, n = onMade(bild);
      platz?.zeige(bild);
      return `Bild ist erstellt und liegt unter der Antwort${n ? ` (Bild ${n}, für ein PDF mit ![Beschriftung](bild:${n}) einbaubar)` : ""}.`;
      } catch (e) { platz?.weg(); throw e; }
    },
  };
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let open = null;
const fileName = (t) => `${String(t).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "Bild"}.jpg`;
async function deliver(img) {
  const blob = await (await fetch(img.url)).blob(), name = fileName(img.title), file = new File([blob], name, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: img.title }); return; } catch (e) { if (e?.name === "AbortError") return; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* Bild im Vollbild; oben Schließen und Teilen, Doppeltipp zoomt */
export function showImage(img) {
  open?.close(true);
  const view = document.createElement("div");
  view.className = "pv iv"; view.setAttribute("role", "dialog"); view.setAttribute("aria-label", img.title);
  view.innerHTML = `<div class="pv-scroll"><img class="iv-img" alt=""></div>
    <div class="pv-head"><button type="button" class="circle pv-x" aria-label="Schließen"><svg class="ic"><use href="#sf-xmark"/></svg></button>
    <span class="pv-title"></span><button type="button" class="circle pv-share" aria-label="Teilen oder speichern"><svg class="ic"><use href="#sf-square-and-arrow-up"/></svg></button></div>`;
  view.querySelector(".pv-title").textContent = img.title;
  const pic = view.querySelector(".iv-img"), scroll = view.querySelector(".pv-scroll");
  pic.src = img.url; pic.alt = img.title;
  document.body.append(view);
  requestAnimationFrame(() => view.classList.add("on"));
  let gone = false, zoom = 1;
  const close = (now) => {
    if (gone) return; gone = true; open = null; removeEventListener("keydown", key);
    if (now || calm()) { view.remove(); return; }
    view.classList.remove("on"); setTimeout(() => view.remove(), 200);
  };
  const key = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", key);
  open = { close };
  view.querySelector(".pv-x").addEventListener("click", () => close());
  view.querySelector(".pv-share").addEventListener("click", () => deliver(img));
  const setZoom = (z, cx, cy) => {
    z = Math.min(3, Math.max(1, z));
    const r = scroll.getBoundingClientRect(), px = scroll.scrollLeft + cx - r.left, py = scroll.scrollTop + cy - r.top, k = z / zoom;
    zoom = z; pic.style.width = `${z * 100}%`;
    scroll.scrollLeft = px * k - (cx - r.left); scroll.scrollTop = py * k - (cy - r.top);
  };
  let start = 1, last = 0;
  view.addEventListener("gesturestart", (e) => { e.preventDefault(); start = zoom; });
  view.addEventListener("gesturechange", (e) => { e.preventDefault(); setZoom(start * e.scale, e.clientX, e.clientY); });
  view.addEventListener("gestureend", (e) => e.preventDefault());
  scroll.addEventListener("touchend", (e) => {
    if (e.touches.length || e.changedTouches.length !== 1) return;
    const now = Date.now(), t = e.changedTouches[0];
    if (now - last < 300) { e.preventDefault(); setZoom(zoom > 1.2 ? 1 : 2, t.clientX, t.clientY); last = 0; } else last = now;
  });
  scroll.addEventListener("dblclick", (e) => setZoom(zoom > 1.2 ? 1 : 2, e.clientX, e.clientY));
}

/* Bild unter der Antwort: antippen öffnet die Vollansicht */
export function imageCard(img) {
  const b = document.createElement("button"), pic = document.createElement("img");
  b.type = "button"; b.className = "gen-img"; b.setAttribute("aria-label", `${img.title} öffnen`);
  pic.src = img.url; pic.alt = img.title; pic.decoding = "async";
  if (img.w && img.h) pic.style.aspectRatio = `${img.w} / ${img.h}`;
  b.append(pic);
  b.addEventListener("click", () => showImage(img));
  return b;
}
