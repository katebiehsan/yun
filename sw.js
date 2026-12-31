/* Yún startet aus dem Speicher des Geräts. Eine Version ist ein Block: index.html und alle Skripte
   kommen aus derselben Fassung (Cache "aql-<Version>"), nie gemischt. Gibt es online eine neuere Fassung,
   lädt der Hintergrund sie komplett vor, meldet "aql-update" und schaltet erst beim nächsten Öffnen um.
   Bibliotheken ändern sich nie und liegen in einem eigenen, dauerhaften Speicher. */
const META = "aql-meta", VENDOR = "aql-vendor";
const FILES = ["app.css", "agent.js", "api.js", "app.js", "artifacts.js", "chatfind.js", "chatmenu.js", "chatsearch.js", "coach.js", "compact.js", "camera.js", "breit.js", "tableiste.js", "bereiche.js", "dateien.js", "halten.js", "hochziehen.js", "staerke.js", "credit.js", "db.js", "files.js", "firecrawl.js", "forms.js", "imagegen.js", "markdown.js", "math.js", "lernen.js", "sinn.js", "memory.js", "models.js", "pdf.js", "pdfbau.js", "pdfmathe.js", "pdfworker.js", "pdfformat.js", "pdfpanel.js", "pdfview.js", "photo.js", "projects.js", "skill-nachbereitung.js", "skills.js", "steps.js", "denken.js", "logo.js", "regen.js", "ui.js", "views.js", "voice.js", "widgets.js", "state.js", "seitenleiste.js", "einstellungen.js", "stream.js", "eingabe.js", "anhaenge.js", "blick.js", "dienste.js", "worker.js", "sync.js", "abgleich.js", "auswahl.js", "kalender.js", "kartei.js", "tag.js", "yu.js", "plan.js", "wesen.js", "wischen.js", "leiste.js", "erkennen.js", "papierkorb.js", "quellen.js", "archiv.js"];
let active = null;
/* Geöffnete Speicher behalten: beim Start kommen rund 60 Dateien, jede öffnete ihn sonst neu */
const offen = new Map();
const speicher = (n) => { let c = offen.get(n); if (!c) { c = caches.open(n); offen.set(n, c); c.catch(() => offen.delete(n)); } return c; };

const scope = (p) => new URL(p, self.registration.scope).href;
const buildOf = (html) => /name="aql-build" content="([^"]+)"/.exec(html)?.[1] || null;
const name = (b) => `aql-${b}`;
async function getActive() {
  if (active) return active;
  const r = await (await speicher(META)).match("active");
  return (active = r ? await r.text() : null);
}
async function setKey(k, v) { await (await speicher(META)).put(k, new Response(v)); }
async function getKey(k) { const r = await (await speicher(META)).match(k); return r ? r.text() : null; }
async function tell() { for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage("aql-update"); }
const fetchFresh = (url) => fetch(url, { cache: "no-cache", credentials: "same-origin" });

/* Neue Fassung komplett vorladen, erst dann melden */
async function prefetch(build, indexRes) {
  const cache = await speicher(name(build));
  await cache.put(scope("index.html"), indexRes);
  await Promise.all(FILES.map(async (f) => {
    const res = await fetchFresh(scope(f));
    if (!res.ok) throw new Error(f);
    await cache.put(scope(f), res);
  }));
  await setKey("pending", build);
  tell();
}
let checking = false;
async function check(act) {
  if (checking) return; checking = true;
  try {
    const res = await fetchFresh(scope("index.html"));
    if (!res.ok) return;
    const build = buildOf(await res.clone().text());
    if (!build || build === act || (await getKey("pending")) === build) return;
    await prefetch(build, res);
  } catch {} finally { checking = false; }
}
async function sweep(keep) {
  for (const k of await caches.keys()) if (k.startsWith("aql-") && ![META, VENDOR, name(keep)].includes(k)) { offen.delete(k); await caches.delete(k); }
}

/* Senden (POST) braucht den Service Worker nicht: Safari 27 schickt es direkt ins Netz, ohne ihn erst zu wecken */
self.addEventListener("install", (e) => {
  try { e.addRoutes?.({ condition: { requestMethod: "POST" }, source: "network" })?.catch?.(() => {}); } catch {}
  self.skipWaiting();
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

/* Mitteilung von Yǔ (worker/src/push.js): anzeigen; ein Tipp öffnet genau diese Aufgabe */
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data?.json() || {}; } catch {}
  e.waitUntil(self.registration.showNotification(d.titel || "Yǔ", { body: d.text || "", tag: d.id || "yu", icon: "icon-192.png", data: { id: d.id || "" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close(); const id = e.notification.data?.id || "";
  e.waitUntil((async () => {
    const w = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))[0];
    if (w) { await w.focus().catch(() => {}); w.postMessage({ yu: id }); } else await self.clients.openWindow(scope(`./#yu-${id}`));
  })());
});

/* PDF-Bausteine vorab holen (app.js meldet sich in einer ruhigen Minute); liegt schon alles da, passiert nichts */
const PDF = ["pdfjs/pdf.min.mjs", "pdfjs/pdf.worker.min.mjs", "pdfmake/pdfmake.min.js", "pdfmake/Inter-Regular.ttf", "pdfmake/Inter-SemiBold.ttf", "pdfmake/Inter-Italic.ttf",
  "mathjax/tex2svg.js", "katex/fonts/KaTeX_Main-Regular.ttf", "katex/fonts/KaTeX_AMS-Regular.ttf", "katex/katex.min.js", "katex/katex.min.css", ...["Main-Regular", "Math-Italic", "Main-Bold", "Size1-Regular", "Size2-Regular", "AMS-Regular"].map((f) => `katex/fonts/KaTeX_${f}.woff2`)];
self.addEventListener("message", (e) => {
  if (e.data !== "pdf-vorab") return;
  e.waitUntil((async () => {
    const v = await speicher(VENDOR);
    for (const f of PDF) { const u = scope(`vendor/${f}`); if (!(await v.match(u))) { const r = await fetch(u); if (r.ok) await v.put(u, r); } }
  })().catch(() => {}));
});

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || req.headers.has("range") || url.pathname.endsWith("/sw.js")) return;
  e.respondWith((async () => {
    if (url.pathname.includes("/vendor/")) {
      const v = await speicher(VENDOR), hit = await v.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === "basic") v.put(req.url, res.clone());
      return res;
    }
    if (req.mode === "navigate") {
      const pend = await getKey("pending");
      if (pend) { await setKey("active", pend); active = pend; await (await speicher(META)).delete("pending"); e.waitUntil(sweep(pend)); }
      const act = await getActive();
      const hit = act && (await (await speicher(name(act))).match(scope("index.html")));
      if (hit) { e.waitUntil(check(act)); return hit; }
      const res = await fetchFresh(req.url);
      const build = res.ok ? buildOf(await res.clone().text()) : null;
      if (build) {
        await (await speicher(name(build))).put(scope("index.html"), res.clone());
        await setKey("active", build); active = build;
        e.waitUntil((async () => { try { const c = await speicher(name(build)); for (const f of FILES) if (!(await c.match(scope(f)))) { const r = await fetchFresh(scope(f)); if (r.ok) await c.put(scope(f), r); } } catch {} })());
      }
      return res;
    }
    const act = await getActive();
    if (act) {
      const c = await speicher(name(act)), hit = await c.match(req.url);
      if (hit) return hit;
      const res = await fetchFresh(req.url);
      if (res.ok && res.type === "basic") c.put(req.url, res.clone());
      return res;
    }
    return fetch(req);
  })());
});
