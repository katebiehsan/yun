/* Firecrawl als Werkzeug: Webseiten lesen und im Web recherchieren. Der Schlüssel liegt nur auf diesem Gerät;
   ohne Schlüssel gibt es die Werkzeuge nicht. Die Seite geht dabei an Firecrawl (api.firecrawl.dev). */
const BASE = "https://api.firecrawl.dev/v2", KEY = "aql.fc", MAX = 12000;
export const fcKey = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
export const fcSet = (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} };
export const fcValid = (v) => /^fc-[A-Za-z0-9_-]{16,}$/.test(v);

async function call(path, body, signal) {
  let r;
  try { r = await fetch(`${BASE}/${path}`, { method: "POST", signal, headers: { Authorization: `Bearer ${fcKey()}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch (e) { if (e?.name === "AbortError") throw e; throw new Error("Keine Verbindung zu Firecrawl."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) {
    const why = { 401: "Firecrawl-Schlüssel ungültig.", 402: "Firecrawl-Guthaben aufgebraucht.", 429: "Firecrawl: zu viele Anfragen, kurz warten." }[r.status] || `Firecrawl-Fehler ${r.status}.`;
    throw new Error(j.error ? `${why} (${String(j.error).slice(0, 120)})` : why);
  }
  return j;
}
const clip = (t) => (t.length > MAX ? `${t.slice(0, MAX)}\n\n[Gekürzt: Die Seite ist länger als ${MAX} Zeichen.]` : t);

export function firecrawlTools(signal) {
  if (!fcKey()) return [];
  return [
    { def: { type: "function", function: {
      name: "seite_lesen",
      description: "Liest eine einzelne Webseite (oder ein PDF im Netz) und gibt den Text als Markdown zurück. Nimm es, wenn der Nutzer einen Link gibt oder du eine bestimmte Seite genau lesen musst. Zum Finden von Seiten web_recherche nehmen.",
      parameters: { type: "object", properties: { url: { type: "string", description: "Vollständige Adresse mit https://" } }, required: ["url"] },
    } },
    run: async ({ url }) => {
      const u = String(url || "").trim();
      if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(u)) throw new Error("Das ist keine gültige Adresse.");
      const j = await call("scrape", { url: u, formats: ["markdown"], onlyMainContent: true }, signal);
      const md = j.data?.markdown || "";
      if (!md.trim()) throw new Error("Die Seite hat keinen lesbaren Text geliefert.");
      return `Quelle: ${u}\n\n${clip(md)}`;
    } },
    { def: { type: "function", function: {
      name: "web_recherche",
      description: "Sucht im Web und gibt bis zu 6 Treffer mit Titel, Adresse und Kurztext zurück. Danach die besten Seiten mit seite_lesen lesen. Nenne in der Antwort die Quellen.",
      parameters: { type: "object", properties: { suche: { type: "string", description: "Suchanfrage, kurz und konkret" } }, required: ["suche"] },
    } },
    run: async ({ suche }) => {
      const q = String(suche || "").trim().slice(0, 300);
      if (!q) throw new Error("Die Suchanfrage fehlt.");
      const j = await call("search", { query: q, limit: 6 }, signal);
      const list = Array.isArray(j.data) ? j.data : j.data?.web || [];
      if (!list.length) return "Keine Treffer.";
      return list.map((x, i) => `${i + 1}. ${x.title || x.url}\n${x.url}\n${String(x.description || x.snippet || "").slice(0, 300)}`).join("\n\n");
    } },
  ];
}
