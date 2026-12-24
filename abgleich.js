/* Abgleich der eigenen Daten zwischen Geräten über den Worker (/data): Projekte, Artefakte, Skills,
   Kartei, Termine, Fristen und Gedächtnis. Jeder Bereich ist eine Liste von Einträgen mit id. Verglichen wird mit dem
   Stand des letzten Abgleichs (je Eintrag ein kurzer Prüfwert): was sich hier geändert hat, geht hoch,
   was drüben neu ist, kommt herunter. Ändern beide Geräte denselben Eintrag, gilt der eigene, noch nicht
   hochgeladene Stand. Dateien (PDFs, Fotos) gehen nie mit; sie bleiben auf dem Gerät. */
import { store } from "./state.js";
import { getKv, setKv, setKvQuiet, onKvSaved } from "./db.js";
import { syncOn, wFetch, devId } from "./worker.js";

export const SYNC_KEYS = ["projects", "saved", "skills", "karten", "termine", "fristen", "gedaechtnis"];
const SINCE = "yun.kvsince", DIRTY = "yun.kvdirty", SNAP = "abgleich.snap", BATCH = 1_500_000;
/* Neuere zuerst: so liegen sie auch nach dem Abgleich in der gewohnten Reihenfolge */
const NEWEST_FIRST = new Set(["saved"]);

const readDirty = () => { try { return new Set(JSON.parse(store.get(DIRTY, "[]"))); } catch { return new Set(); } };
const dirty = readDirty();
const keepDirty = () => store.set(DIRTY, JSON.stringify([...dirty]));
/* Ändern beide Geräte denselben Eintrag, darf ein Bereich beide Stände zusammenführen, statt den fremden zu verwerfen */
const mergers = new Map();
export const mergeWith = (k, fn) => mergers.set(k, fn);
let timer = 0, kick = () => {};
const gen = new Map();   /* zählt eigenes Speichern je Bereich, damit ein Speichern während des Hochladens nicht verloren geht */

/* Prüfwert (FNV-1a) über den Inhalt eines Eintrags */
export function hashOf(v) {
  const s = JSON.stringify(v); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + s.length.toString(36);
}
const okId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);
const list = async (k) => { const v = await getKv(k).catch(() => null); return Array.isArray(v) ? v : []; };
const snapshot = async () => { const v = await getKv(SNAP).catch(() => null); return v && typeof v === "object" ? v : {}; };

/* Jedes eigene Speichern eines Bereichs merkt ihn vor; der Abgleich folgt kurz danach */
onKvSaved((k) => {
  if (!SYNC_KEYS.includes(k)) return;
  dirty.add(k); keepDirty(); gen.set(k, (gen.get(k) || 0) + 1);
  if (syncOn()) { clearTimeout(timer); timer = setTimeout(() => kick(), 1500); }
});
export const setKick = (fn) => { kick = fn; };

/* Neuer Worker oder getrennt: alles noch einmal abgleichen */
export async function kvReset() {
  store.del(SINCE);
  for (const k of SYNC_KEYS) dirty.add(k);
  keepDirty();
  await setKv(SNAP, {}).catch(() => {});
}

export async function kvSync() {
  if (!syncOn()) return;
  await pull();
  await push();
}

async function pull() {
  let since = +store.get(SINCE, 0), more = true;
  while (more) {
    const r = await wFetch(`/data?since=${since}&dev=${devId()}`, { cache: "no-store" });
    if (r.status === 404) return;                 /* Worker noch ohne /data: erst neu ausrollen */
    if (!r.ok) throw new Error(`Daten holen: ${r.status}`);
    const b = await r.json();
    if (b.items?.length) await apply(b.items);
    since = b.next ?? since; more = !!b.more;
    store.set(SINCE, String(since));
  }
}

async function apply(rows) {
  const snap = await snapshot(), byKey = new Map();
  for (const it of rows) if (SYNC_KEYS.includes(it.k) && okId(it.id)) { if (!byKey.has(it.k)) byKey.set(it.k, []); byKey.get(it.k).push(it); }
  for (const [k, items] of byKey) {
    const arr = await list(k), s = (snap[k] ||= {});
    let changed = false;
    for (const { id, data } of items) {
      const i = arr.findIndex((x) => x?.id === id), loc = arr[i];
      const mine = loc ? hashOf(loc) !== s[id] : !!s[id] && dirty.has(k);
      if (mine && loc && data?.id === id && mergers.has(k)) {
        const both = mergers.get(k)(loc, data);
        s[id] = hashOf(data); arr[i] = both; changed = true;
        if (hashOf(both) !== s[id]) { dirty.add(k); keepDirty(); }   /* das Ergebnis geht gleich hoch */
        continue;
      }
      if (mine && (loc || data === null)) continue;   /* eigene Änderung, noch nicht oben: geht gleich hoch */
      if (data === null) { if (loc) { arr.splice(i, 1); changed = true; } delete s[id]; continue; }
      if (data?.id !== id) continue;
      if (loc) arr[i] = data; else arr.push(data);
      s[id] = hashOf(data); changed = true;
    }
    if (!changed) continue;
    if (NEWEST_FIRST.has(k)) arr.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    await setKvQuiet(k, arr);
  }
  await setKvQuiet(SNAP, snap);
}

async function push() {
  const keys = [...dirty];
  if (!keys.length) return;
  const snap = await snapshot(), started = new Map(keys.map((k) => [k, gen.get(k) || 0]));
  const items = [], dels = [];
  for (const k of keys) {
    const arr = await list(k), s = (snap[k] ||= {}), seen = new Set();
    for (const x of arr) {
      if (!okId(x?.id) || seen.has(x.id)) continue;
      seen.add(x.id);
      const h = hashOf(x);
      if (s[x.id] !== h) items.push({ k, id: x.id, data: x, h });
    }
    for (const id of Object.keys(s)) if (!seen.has(id)) dels.push({ k, id });
  }
  while (items.length || dels.length) {
    const part = [], gone = dels.splice(0, 500); let size = 0;
    while (items.length && size < BATCH) { const it = items.shift(); size += JSON.stringify(it.data).length; part.push(it); }
    const r = await wFetch("/data", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dev: devId(), items: part.map(({ k, id, data }) => ({ k, id, data })), del: gone }) });
    if (r.status === 404) return;
    if (!r.ok) throw new Error(`Daten hochladen: ${r.status}`);
    const b = await r.json().catch(() => ({}));
    const skipped = new Set((b.skipped || []).map((x) => `${x.k}/${x.id}`));
    for (const it of part) if (!skipped.has(`${it.k}/${it.id}`)) snap[it.k][it.id] = it.h;
    for (const d of gone) delete snap[d.k][d.id];
  }
  await setKvQuiet(SNAP, snap);
  for (const k of keys) if ((gen.get(k) || 0) === started.get(k)) dirty.delete(k);
  keepDirty();
}
