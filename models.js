/* Alle Modelle an einer Stelle. Preise: OpenRouter, Stand Dez. 2026, je nach Anbieter verschieden.
   est = Dollar je Mio. Tokens rein und raus beim Hersteller selbst, für die Preisanzeige beim Hinzufügen. */
export const MODELS = {
  ds:   { name: "DeepSeek V4.1 Flash 1214", slug: "deepseek/deepseek-v4.1-flash-1214", short: "DeepSeek", use: "Alltag und Uni, schnell und günstig", ver: "V4.1 Flash", inUsd: 0.05, est: [0.15, 0.6] },
  max:  { name: "Qwen4 Max",                slug: "qwen/qwen4-max",                    short: "Qwen", use: "Lange Texte und genaue Struktur", ver: "4 Max",     inUsd: 1.43, est: [1.43, 4.3] },
  kimi: { name: "Kimi K3.1 Pro",            slug: "moonshotai/kimi-k3.1-pro",          short: "Kimi", use: "Nachbereitung und tiefes Nachdenken", ver: "K3.1 Pro",     inUsd: 2, est: [2, 10], always: true },
  glm:  { name: "GLM 5.4",                  slug: "z-ai/glm-5.4",                      short: "GLM", use: "Code und Aufgaben in Schritten", ver: "5.4",      inUsd: 1.4, est: [1.4, 4.4] },
  haiku:  { name: "Claude Haiku 5.5",  slug: "anthropic/claude-haiku-5.5",  short: "Haiku",  use: "Sehr schnell, kurze Fragen und Alltag", ver: "5.5", inUsd: 0.1, est: [0.1, 0.5], noTemp: true },
  sonnet: { name: "Claude Sonnet 5.5", slug: "anthropic/claude-sonnet-5.5", short: "Sonnet", use: "Starke Allrounder-Antworten und Code", ver: "5.5", inUsd: 2, est: [2, 10], noTemp: true },
};
/* Im Modellmenü sichtbar sind nur diese vier; die übrigen stehen unter „Weitere Modelle“. */
export const SHOWN = ["ds", "sonnet", "max", "kimi"];
/* Aufwand = wie lange das Modell nachdenkt (reasoning.effort bei OpenRouter). "off" = nicht nachdenken. */
export const EFFORTS = [{ key: "off", label: "Aus" }, { key: "low", label: "Niedrig" }, { key: "medium", label: "Mittel" }, { key: "high", label: "Hoch" }];
/* Kimi denkt immer: ohne Nachdenken ausdrücklich "low" (Standard wäre "max"), Temperatur weglassen. */
export function params(key, think, level = "high") {
  const m = MODELS[key];
  return {
    model: m.slug,
    ...(m.always || m.noTemp ? {} : { temperature: 0.4 }),
    reasoning: think ? { effort: level } : m.always ? { effort: "low" } : { enabled: false },
  };
}

/* Weitere Modelle: eigene OpenRouter-Modelle, nur auf diesem Gerät gespeichert (aql.extra).
   Der Preis kommt aus der öffentlichen Modellliste von OpenRouter, nichts ist geschätzt. */
const EXTRA = "aql.extra";
const readExtra = () => { try { const l = JSON.parse(localStorage.getItem(EXTRA) || "[]"); return Array.isArray(l) ? l.filter((x) => x?.key && x.slug) : []; } catch { return []; } };
const writeExtra = (l) => { try { localStorage.setItem(EXTRA, JSON.stringify(l)); } catch {} };
for (const x of readExtra()) if (!MODELS[x.key]) MODELS[x.key] = { ...x, extra: true };
export const extras = () => Object.entries(MODELS).filter(([, m]) => m.extra).map(([key]) => key);
export function addExtra(entry) {
  const key = `x-${entry.slug}`;
  MODELS[key] = { ...entry, key, extra: true };
  writeExtra([...readExtra().filter((x) => x.key !== key), MODELS[key]]);
  return key;
}
export function dropExtra(key) {
  if (!MODELS[key]?.extra) return;
  delete MODELS[key];
  writeExtra(readExtra().filter((x) => x.key !== key));
}
/* Sucht ein Modell in der Liste von OpenRouter; wirft, wenn es das nicht gibt */
export async function lookupModel(slug) {
  const r = await fetch("https://openrouter.ai/api/v1/models", { cache: "no-store", signal: AbortSignal.timeout?.(15000) });
  if (!r.ok) throw new Error(`Fehler ${r.status}`);
  const m = (await r.json()).data?.find((x) => x.id === slug);
  if (!m) throw new Error("Dieses Modell gibt es bei OpenRouter nicht.");
  const inUsd = +m.pricing?.prompt * 1e6, outUsd = +m.pricing?.completion * 1e6;
  if (!Number.isFinite(inUsd) || !Number.isFinite(outUsd)) throw new Error("OpenRouter nennt keinen Preis.");
  const round = (v) => +v.toPrecision(3);
  return { name: m.name || slug, slug, short: (m.name || slug).split(":").pop().trim().split(" ")[0], inUsd: round(inUsd), est: [round(inUsd), round(outUsd)] };
}
/* Modelle, die Seiten als Bild abschreiben. pageCt = Schätzung je Seite, wird nach dem ersten Lauf ersetzt. */
export const READERS = {
  haiku: { name: "Claude Haiku 5.5",         short: "Haiku", slug: "anthropic/claude-haiku-5.5",        pageCt: 0.1, reasoning: { enabled: false } },
  kimi: { name: "Kimi K3.1 Pro",            short: "Kimi", slug: "moonshotai/kimi-k3.1-pro",          pageCt: 1.2, reasoning: { effort: "low" } },
  ds:   { name: "DeepSeek V4.1 Flash 1214", short: "DeepSeek", slug: "deepseek/deepseek-v4.1-flash-1214", pageCt: 0.1, reasoning: { enabled: false } },
  glm:  { name: "GLM 5.3 Flash",            short: "GLM", slug: "z-ai/glm-5.3-flash",                pageCt: 0.1, reasoning: { enabled: false } },
};
/* Günstiges Modell für Nebenaufgaben (Verdichten, Skill-Entwurf) */
export const HELPER = "ds";
export const LIMIT = 16000, LIMIT_THINK = 32000, MAX_CONTEXT = 200000;
/* Websuche von OpenRouter: Parallel "basic" kann Deutsch (turbo nur Englisch und Japanisch), 0,5 ct je Suche. */
export const WEB_TOOL = { type: "openrouter:web_search", parameters: { engine: "parallel", mode: "basic", max_results: 5, max_uses: 2 } };
