/* Verbindung zum eigenen Cloudflare-Worker (Ordner worker/). Alle OpenRouter-Aufrufe laufen über ihn,
   der OpenRouter-Schlüssel liegt nur dort (Secret), nie auf dem Gerät. */
import { store } from "./state.js";

export const wUrl = () => store.get("yun.worker", "");
export const wToken = () => store.get("yun.token", "");
export const workerOn = () => !!(wUrl() && wToken());
export const syncOn = () => workerOn() && store.get("yun.sync") !== "0";
export const bgOn = () => workerOn() && store.get("yun.bg") !== "0";
/* Kennung dieses Geräts: so schickt der Worker eigene Änderungen nicht zurück */
export const devId = () => store.get("yun.dev") || (store.set("yun.dev", Math.random().toString(36).slice(2, 12)), store.get("yun.dev"));

/* Nur https und *.workers.dev: andere Adressen blockt die Inhaltsrichtlinie (CSP) der App */
export function cleanUrl(v) {
  try {
    const u = new URL(v.trim().replace(/^(?!https?:\/\/)/, "https://"));
    return u.protocol === "https:" && /\.workers\.dev$/.test(u.hostname) ? u.origin : "";
  } catch { return ""; }
}

/* Anfrage an den Worker mit dem Zugangs-Token */
export function wFetch(path, init = {}, url = wUrl(), token = wToken()) {
  return fetch(url + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
}

/* Beim Antippen des Eingabefelds schon verbinden (Adresse, Verschlüsselung, Worker und Speicher wecken): die Frage geht dann ohne Anlauf raus */
let warmAt = 0;
export function warm() {
  if (!workerOn() || Date.now() - warmAt < 45000) return;
  warmAt = Date.now();
  wFetch(bgOn() ? "/sync?since=9000000000000000&dev=x" : "/health", { cache: "no-store" }).catch(() => { warmAt = 0; });
}

/* OpenRouter-Pfad (z. B. "chat/completions") über den Worker */
export function orFetch(path, init = {}) {
  if (!workerOn()) return Promise.reject(Object.assign(new Error("Erst Cloudflare in den Einstellungen verbinden."), { status: 401 }));
  return wFetch(`/or/${path}`, init);
}
/* Früher lag der OpenRouter-Schlüssel auf dem Gerät: mit verbundenem Worker wird er gelöscht */
if (workerOn()) store.del("aql.key");

/* Prüft Adresse und Token, bevor sie gespeichert werden */
export async function testWorker(url, token) {
  try {
    const r = await wFetch("/health", { cache: "no-store", signal: AbortSignal.timeout?.(10000) }, url, token);
    if (r.ok) return "";
    if (r.status === 401) return "Der Token stimmt nicht.";
    let m = ""; try { m = (await r.json()).error || ""; } catch {}
    return m || `Der Worker antwortet mit Fehler ${r.status}.`;
  } catch { return "Der Worker ist nicht erreichbar. Adresse und Netz prüfen."; }
}
