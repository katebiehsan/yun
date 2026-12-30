/* Alle Modelle an einer Stelle. Preise: OpenRouter, Stand Dez. 2026, je nach Anbieter verschieden.
   est = Dollar je Mio. Tokens rein und raus beim Hersteller selbst. */
export const MODELS = {
  ds:   { name: "DeepSeek V4.1 Flash 1214", slug: "deepseek/deepseek-v4.1-flash-1214", short: "DeepSeek", use: "Alltag und Uni, schnell und günstig", ver: "V4.1 Flash", inUsd: 0.05, est: [0.15, 0.6], minTps: 150, noMid: true, cap: [0.15, 0.6], quant: ["fp8", "fp16", "bf16", "fp32", "unknown"] },
  k32:    { name: "Kimi K3.2 Flash",   slug: "moonshotai/kimi-k3.2-flash",  short: "Kimi",   use: "Lange Texte und knifflige Fragen, günstig", ver: "K3.2 Flash", inUsd: 0.3, est: [0.3, 1.2], noTemp: true, always: true },
  gemini: { name: "Gemini Helium",     slug: "google/gemini-helium",        short: "Gemini", use: "Widgets und PDFs", ver: "Helium", inUsd: 1.5, est: [1.5, 7.5], always: true },
  sonnet: { name: "Claude Sonnet 5.6", slug: "anthropic/claude-sonnet-5.6", short: "Sonnet", use: "Starke Allrounder-Antworten und Code", ver: "5.6", inUsd: 2, est: [2, 10], noTemp: true, always: true },
};
/* Die vier Modelle in der Reihenfolge des Menüs, vom günstigsten zum stärksten (DeepSeek ist der Standard). */
export const SHOWN = ["ds", "k32", "gemini", "sonnet"];
/* Frühere Modelle: Namen für die Zeilen in alten Chats; wer eines davon gewählt hatte, bekommt Sonnet, bei Haiku Kimi K3.2 Flash. Haiku liest weiter Fotos und Seiten (READER). */
export const OLD = { max: "Qwen 4 Max", kimi: "Kimi K3.1 Pro", glm: "GLM 5.4", haiku: "Claude Haiku 5.5" };
export const keyOf = (key) => (MODELS[key] ? key : key === "haiku" ? "k32" : key ? "sonnet" : "ds");
/* Aufwand = wie lange das Modell nachdenkt (reasoning.effort bei OpenRouter). "off" = nicht nachdenken. */
export const EFFORTS = [{ key: "off", label: "Aus" }, { key: "low", label: "Niedrig" }, { key: "medium", label: "Mittel" }, { key: "high", label: "Hoch" }];
/* noMid = das Modell kennt laut OpenRouter (supported_efforts, 25.12.2026) nur low, high und max. „Mittel“ hat dort keine Bedeutung, Vorgabe
   wäre high oder max. Darum bietet Yún es dort nicht an, und ein gemerktes „Mittel“ gilt als „Niedrig“. */
export const levelFor = (key, level) => (level === "medium" && MODELS[key]?.noMid ? "low" : level);
export const effortsOf = (key) => EFFORTS.filter((e) => !(MODELS[key]?.always && e.key === "off") && !(MODELS[key]?.noMid && e.key === "medium"));
/* always = das Modell lässt sich nicht abschalten (Sonnet, Gemini, Kimi): ohne Nachdenken "low", Temperatur weglassen.
   minTps = Anbieter mit mindestens so vielen Token pro Sekunde und erstem Wort binnen 1 s bevorzugen, darunter zählt weiter der Preis.
   (Stand 24.12.2026: DeepSeek 62 bis 514 Token/s je Anbieter, 37 von 61 schaffen 150 zum gleichen Preis.)
   cap = Höchstpreis in Dollar je Mio. Tokens [rein, raus], der Preis beim Hersteller. Teurere Schnell-Endpunkte (bis Faktor 2 bis 5) fallen weg.
   quant = nur Anbieter mit diesen Zahlenformaten; die stark gekürzten 4-Bit-Fassungen antworten oft schlechter.
   schnell (Blitz im Stärke-Regler) = der Anbieter mit den meisten Token pro Sekunde zuerst, höchstens zum Preis beim Hersteller (cap oder est).
   Fällt ein Modell bei allen Anbietern aus, antwortet DeepSeek (models); in der Infozeile steht es dann dabei. */
export function params(key, think, level = "high", schnell = false) {
  const m = MODELS[key];
  const provider = {
    ...(schnell ? { sort: "throughput" } : m.minTps ? { preferred_min_throughput: { p50: m.minTps }, preferred_max_latency: { p50: 1 } } : {}),
    ...(m.cap || schnell ? { max_price: { prompt: (m.cap || m.est)[0], completion: (m.cap || m.est)[1] } } : {}),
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

/* Schreibt Fotos und Seiten ab: immer Haiku. pageCt = Schätzung je Seite, wird nach dem ersten Lauf ersetzt. */
export const READER = { short: "Haiku", slug: "anthropic/claude-haiku-5.5", pageCt: 0.1, reasoning: { enabled: false } };
/* Günstiges Modell für Nebenaufgaben (Verdichten, Skill-Entwurf) */
export const HELPER = "ds";
export const LIMIT = 16000, LIMIT_THINK = 32000, MAX_CONTEXT = 200000;
/* Websuche von OpenRouter: Parallel "basic" kann Deutsch (turbo nur Englisch und Japanisch), 0,5 ct je Suche. */
export const WEB_TOOL = { type: "openrouter:web_search", parameters: { engine: "parallel", mode: "basic", max_results: 5, max_uses: 2 } };
/* Seiten lesen über OpenRouters eigenen Abruf: kostet nur die Tokens der Seite (geprüft 30.12.2026). Geht mit, wenn die Websuche an ist oder ein Link in der Frage steht. */
export const FETCH_TOOL = { type: "openrouter:web_fetch", parameters: { engine: "openrouter", max_uses: 3, max_content_tokens: 12000 } };
export const LINK = /https?:\/\/[^\s<>"]{4,}/i;
