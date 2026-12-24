/* Suche nach Bedeutung in alten Chats: jedes Paar aus Frage und Antwort bekommt einen Vektor (Embedding über OpenRouter,
   0,01 $ je Mio. Tokens). Die Vektoren liegen nur auf dem Gerät, gekürzt auf 512 Werte zu je einem Byte. Fällt das aus,
   bleibt die Stichwortsuche in chatsearch.js. */
import { orFetch, workerOn } from "./worker.js";
import { getKv, setKv } from "./db.js";

const MODEL = "qwen/qwen3-embedding-8b", DIM = 512, STAPEL = 16, RUNDE = 96;
const strip = (s) => String(s || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/```[\s\S]*?(```|$)/g, (b) => b.slice(0, 200)).trim();
const hash = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };

/* Matrjoschka-Vektor: die ersten Werte tragen das meiste; kürzen, auf Länge 1 bringen, auf ganze Bytes runden */
function klein(v) {
  let n = 0; for (let i = 0; i < DIM; i++) n += (v[i] || 0) ** 2; n = Math.sqrt(n) || 1;
  const out = new Int8Array(DIM); let max = 0; for (let i = 0; i < DIM; i++) max = Math.max(max, Math.abs(v[i] || 0) / n);
  for (let i = 0; i < DIM; i++) out[i] = Math.round(((v[i] || 0) / n / (max || 1)) * 127);
  return out;
}
const nah = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < DIM; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
async function vektoren(input, signal) {
  const r = await orFetch("embeddings", { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: MODEL, input }) });
  if (!r.ok) throw Object.assign(new Error(`Embedding ${r.status}`), { status: r.status });
  const d = (await r.json()).data;
  if (!Array.isArray(d) || d.length !== input.length) throw new Error("Embedding unvollständig");
  return [...d].sort((a, b) => a.index - b.index).map((x) => klein(x.embedding));
}

/* Paare aus Frage und Antwort; "bis" begrenzt beim laufenden Chat auf den verdichteten Teil */
export function paare(c, bis = c.messages.length) {
  const out = [];
  for (let i = 0; i + 1 < bis; i++) {
    const q = c.messages[i], a = c.messages[i + 1];
    if (q.role !== "user" || a.role !== "assistant" || a.pending || !a.content) continue;
    const text = `${c.title || ""}\nFrage: ${strip(q.content).slice(0, 500)}\nAntwort: ${strip(a.content).slice(0, 1200)}`;
    out.push({ key: `${c.id}:${hash(text)}`, text, c, q: strip(q.content), a: strip(a.content) });
  }
  return out;
}
let map = null;
const lade = async () => (map ||= new Map((await getKv("sinn").catch(() => null)) || []));

let laeuft = false, pause = 0;
/* Neues nachtragen, in kleinen Runden und nur in Ruhe */
export async function indexiere(chats, busy) {
  if (laeuft || !workerOn() || navigator.onLine === false || Date.now() < pause || busy()) return;
  laeuft = true;
  try {
    const m = await lade(), alle = chats.filter((c) => !c.temp).flatMap((c) => paare(c)), da = new Set(alle.map((p) => p.key));
    let neu = false;
    for (const k of m.keys()) if (!da.has(k)) { m.delete(k); neu = true; }
    const offen = alle.filter((p) => !m.has(p.key)).slice(0, RUNDE);
    for (let i = 0; i < offen.length && !busy(); i += STAPEL) {
      const teil = offen.slice(i, i + STAPEL), v = await vektoren(teil.map((p) => p.text));
      teil.forEach((p, k) => m.set(p.key, v[k])); neu = true;
    }
    if (neu) await setKv("sinn", [...m]);
  } catch (e) { pause = Date.now() + 36e5; console.info("Bedeutungssuche:", e?.message || e); }
  finally { laeuft = false; }
}
/* Die ähnlichsten Paare, beste zuerst; leer, wenn es (noch) keinen Index gibt */
export async function aehnlich(frage, list, n = 8) {
  const m = await lade(), da = list.filter((p) => m.has(p.key));
  if (!da.length || !workerOn()) return [];
  try {
    const [q] = await vektoren([`Instruct: Given a question, retrieve earlier chat passages about the same topic\nQuery: ${frage}`], AbortSignal.timeout?.(6000));
    const hits = da.map((p) => ({ ...p, s: nah(q, m.get(p.key)) })).sort((a, b) => b.s - a.s).slice(0, n);
    return hits.filter((h) => h.s > hits[0].s - 0.15);
  } catch { return []; }
}
export function startSinn(chats, busy) {
  const los = () => setTimeout(() => { if (document.visibilityState === "visible") indexiere(chats(), busy); }, 25000);
  los(); setInterval(() => { if (document.visibilityState === "visible") indexiere(chats(), busy); }, 5 * 60000);
}
