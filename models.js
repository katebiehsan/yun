/* Alle Modelle an einer Stelle. Preise: OpenRouter, Stand Dez. 2026, je nach Anbieter verschieden.
   est = Dollar je Mio. Tokens rein und raus beim Hersteller selbst, für die Preisanzeige beim Hinzufügen. */
export const MODELS = {
  ds:   { name: "DeepSeek V4.1 Flash 1214", slug: "deepseek/deepseek-v4.1-flash-1214", short: "DeepSeek", use: "Alltag und Uni, schnell und günstig", ver: "V4.1 Flash", inUsd: 0.05, est: [0.15, 0.6], minTps: 150, noMid: true, cap: [0.15, 0.6], quant: ["fp8", "fp16", "bf16", "fp32", "unknown"] },
  max:  { name: "Qwen 4 Max",                slug: "qwen/qwen4-max",                    short: "Qwen", use: "Lange Texte und genaue Struktur", ver: "4 Max",     inUsd: 1.43, est: [1.43, 4.3], noMid: true },
  kimi: { name: "Kimi K3.1 Pro",            slug: "moonshotai/kimi-k3.1-pro",          short: "Kimi", use: "Nachbereitung und tiefes Nachdenken", ver: "K3.1 Pro",     inUsd: 2, est: [2, 10], noTemp: true, minTps: 90, noMid: true, cap: [2, 10] },
  glm:  { name: "GLM 5.4",                  slug: "z-ai/glm-5.4",                      short: "GLM", use: "Code und Aufgaben in Schritten", ver: "5.4",      inUsd: 1.4, est: [1.4, 4.4], always: true, noMid: true },
  haiku:  { name: "Claude Haiku 5.5",  slug: "anthropic/claude-haiku-5.5",  short: "Haiku",  use: "Sehr schnell, kurze Fragen und Alltag", ver: "5.5", inUsd: 0.1, est: [0.1, 0.5], noTemp: true },
  sonnet: { name: "Claude Sonnet 5.6", slug: "anthropic/claude-sonnet-5.6", short: "Sonnet", use: "Starke Allrounder-Antworten und Code", ver: "5.6", inUsd: 2, est: [2, 10], noTemp: true, always: true },
};
/* Im Modellmenü sichtbar sind nur diese vier; die übrigen stehen unter „Weitere Modelle“. */
export const SHOWN = ["ds", "sonnet", "max", "kimi"];
/* Aufwand = wie lange das Modell nachdenkt (reasoning.effort bei OpenRouter). "off" = nicht nachdenken. */
export const EFFORTS = [{ key: "off", label: "Aus" }, { key: "low", label: "Niedrig" }, { key: "medium", label: "Mittel" }, { key: "high", label: "Hoch" }];
/* noMid = das Modell kennt laut OpenRouter (supported_efforts, 25.12.2026) nur low, high und max. „Mittel“ hat dort keine Bedeutung, Vorgabe
   wäre high oder max. Darum bietet Yún es dort nicht an, und ein gemerktes „Mittel“ gilt als „Niedrig“. */
export const levelFor = (key, level) => (level === "medium" && MODELS[key]?.noMid ? "low" : level);
export const effortsOf = (key) => EFFORTS.filter((e) => !(MODELS[key]?.always && e.key === "off") && !(MODELS[key]?.noMid && e.key === "medium"));
/* always = das Modell lässt sich nicht abschalten (Sonnet, GLM): ohne Nachdenken "low", Temperatur weglassen.
   minTps = Anbieter mit mindestens so vielen Token pro Sekunde und erstem Wort binnen 1 s bevorzugen, darunter zählt weiter der Preis.
   (Stand 24.12.2026: DeepSeek 62 bis 514 Token/s je Anbieter, 37 von 61 schaffen 150 zum gleichen Preis; Kimi 29 bis 168.)
   cap = Höchstpreis in Dollar je Mio. Tokens [rein, raus], der Preis beim Hersteller. Teurere Schnell-Endpunkte (bis Faktor 2 bis 5) fallen weg.
   quant = nur Anbieter mit diesen Zahlenformaten; die stark gekürzten 4-Bit-Fassungen antworten oft schlechter.
   Fällt ein Modell bei allen Anbietern aus, antwortet DeepSeek (models); in der Infozeile steht es dann dabei. */
export function params(key, think, level = "high") {
  const m = MODELS[key];
  const provider = {
    ...(m.minTps ? { preferred_min_throughput: { p50: m.minTps }, preferred_max_latency: { p50: 1 } } : {}),
    ...(m.cap ? { max_price: { prompt: m.cap[0], completion: m.cap[1] } } : {}),
    ...(m.quant ? { quantizations: m.quant } : {}),
  };
  return {
    model: m.slug,
    ...(m.always || m.noTemp ? {} : { temperature: 0.4 }),
    reasoning: think ? { effort: levelFor(key, level) } : m.always ? { effort: "low" } : { enabled: false },
    ...(m.slug === MODELS[HELPER].slug ? {} : { models: [m.slug, MODELS[HELPER].slug] }),
    ...(Object.keys(provider).length ? { provider } : {}),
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
/* Schreibt Fotos und Seiten ab: immer Haiku. pageCt = Schätzung je Seite, wird nach dem ersten Lauf ersetzt. */
export const READER = { short: "Haiku", slug: "anthropic/claude-haiku-5.5", pageCt: 0.1, reasoning: { enabled: false } };
/* Günstiges Modell für Nebenaufgaben (Verdichten, Skill-Entwurf) */
export const HELPER = "ds";
export const LIMIT = 16000, LIMIT_THINK = 32000, MAX_CONTEXT = 200000;
/* Websuche von OpenRouter: Parallel "basic" kann Deutsch (turbo nur Englisch und Japanisch), 0,5 ct je Suche. */
export const WEB_TOOL = { type: "openrouter:web_search", parameters: { engine: "parallel", mode: "basic", max_results: 5, max_uses: 2 } };
