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

/* Einen Auftrag starten. Ab Fassung 2 des Workers immer an dieselbe Adresse: der Browser fragt sonst vor jeder Frage erst um Erlaubnis
   (CORS-Vorabfrage), weil jede Auftragsnummer eine neue Adresse ist. Ein älterer Worker bekommt weiter /job/<Nummer>. */
const fest = () => store.get("yun.wv") === `2 ${wUrl()}`;
export async function startJob(id, init) {
  if (!fest()) return wFetch(`/job/${id}`, init);
  let r;
  try { r = await wFetch("/job", { ...init, headers: { "Content-Type": "application/json", ...(init.headers || {}), "x-yun-job": id } }); }
  catch (e) { if (e?.name !== "AbortError") store.del("yun.wv"); throw e; }   /* Netz weg oder Worker zurückgesetzt: der nächste Versuch nimmt den alten Weg */
  if (r.status !== 400) return r;
  store.del("yun.wv"); return id === "wach" ? r : wFetch(`/job/${id}`, init);   /* 400 kennt nur ein älterer Worker: er liest die Kopfzeile nicht */
}
/* Beim Öffnen der App und beim Antippen des Eingabefelds schon verbinden (Adresse, Verschlüsselung, Vorabfrage, Worker und Speicher wecken):
   die Frage geht dann ohne Anlauf raus */
let warmAt = 0;
export function warm(neu) {
  if (!workerOn() || (!neu && Date.now() - warmAt < 45000)) return;
  warmAt = Date.now();
  if (!bgOn()) { wFetch("/health", { cache: "no-store" }).catch(() => { warmAt = 0; }); return; }
  if (fest()) { startJob("wach", { method: "POST" }).catch(() => { warmAt = 0; }); return; }
  const url = wUrl();
  wFetch("/health", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (j?.v >= 2) { store.set("yun.wv", `2 ${url}`); warm(true); } else return wFetch("/sync?since=9000000000000000&dev=x", { cache: "no-store" }); }).catch(() => { warmAt = 0; });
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
