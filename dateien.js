/* Anhänge zwischen Geräten abgleichen (seit 6.4), über /datei im eigenen Worker. Hochgeladen wird im Hintergrund, was ein Chat oder
   Projekt benutzt; Inkognito bleibt hier. Heruntergeladen wird erst, wenn eine Datei gebraucht wird und auf diesem Gerät fehlt.
   Auf dem Weg ist eine Datei ein Block: Länge der Kopfdaten (4 Byte), Kopfdaten als JSON, dann die Originale hintereinander. */
import { S, store } from "./state.js";
import { getKv, setKv } from "./db.js";
import { getFile, putFileStill, onFileSaved } from "./files.js";
import { syncOn, wFetch } from "./worker.js";
import { hashOf } from "./abgleich.js";
import { toast } from "./ui.js";

const TEIL = 1_500_000, MAX = 28_000_000, HOCH = "dateien.hoch", WEG = "yun.dateiweg";
let hoch = null, aus = false;   /* hoch: id → zuletzt hochgeladener Stand · aus: Worker kennt /datei nicht oder ist voll */
const laden = async () => (hoch ||= (await getKv(HOCH).catch(() => null)) || {});
const sichern = () => setKv(HOCH, hoch).catch(() => {});
onFileSaved((id) => laden().then(() => { if (hoch[id]) { delete hoch[id]; sichern(); } }));

const hatOriginal = (r) => !!(r.orig || r.docs.some((d) => d.data));
export function packe(rec) {
  const teile = [], leg = (x) => { const b = x instanceof Uint8Array ? x : new Uint8Array(x); teile.push(b); return teile.length - 1; };
  const { orig, ...rest } = rec, r = { ...rest, docs: rec.docs.map(({ data, ...d }) => (data ? { ...d, _d: leg(data) } : d)) };
  if (orig) r._o = leg(orig);
  const kopf = new TextEncoder().encode(JSON.stringify({ rec: r, len: teile.map((b) => b.length) }));
  return { blob: new Blob([new Uint32Array([kopf.length]), kopf, ...teile]), stand: hashOf([teile.map((b) => b.length), rec.name, rec.docs.map((d) => d.pages.map((p) => [p.text.length, !!p.ocr]))]) };
}
export function entpacke(buf) {
  const n = new DataView(buf).getUint32(0, true), { rec, len } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let pos = 4 + n; const teile = len.map((l) => { const b = new Uint8Array(buf.slice(pos, pos + l)); pos += l; return b; });
  if (pos !== buf.byteLength) throw new Error("Datei unvollständig.");
  const { _o, ...r } = rec; r.docs = rec.docs.map(({ _d, ...d }) => (_d === undefined ? d : { ...d, data: teile[_d] }));
  if (_o !== undefined) r.orig = teile[_o];
  return r;
}

/* Datei vom Worker holen; gleichzeitige Anfragen teilen sich einen Weg, ein Fehlschlag ruht eine Minute */
const unterwegs = new Map(), fehlt = new Map();
export function hole(id) {
  if (!syncOn() || Date.now() - (fehlt.get(id) || 0) < 60_000) return Promise.resolve(null);
  if (!unterwegs.has(id)) unterwegs.set(id, (async () => {
    try {
      const r = await wFetch(`/datei/${id}`, { cache: "no-store" }); if (!r.ok) throw new Error(String(r.status));
      const { stand, teile } = await r.json(), stuecke = [];
      for (let i = 0; i < teile; i++) { const t = await wFetch(`/datei/${id}/${i}`, { cache: "no-store" }); if (!t.ok) throw new Error(`Stück ${i}: ${t.status}`); stuecke.push(await t.arrayBuffer()); }
      const rec = entpacke(await new Blob(stuecke).arrayBuffer()); if (rec.id !== id) throw new Error("Falsche Datei.");
      await putFileStill(rec); await laden(); hoch[id] = stand; sichern(); return rec;
    } catch (e) { fehlt.set(id, Date.now()); if (e.message !== "404") console.warn("Datei holen:", e.message); return null; }
    finally { unterwegs.delete(id); }
  })());
  return unterwegs.get(id);
}
/* Nirgends mehr benutzt: beim Worker in den Papierkorb, dort nach 30 Tagen weg */
const wegListe = () => { try { return JSON.parse(store.get(WEG, "[]")); } catch { return []; } };
export function weg(ids) { if (syncOn() && ids.length) store.set(WEG, JSON.stringify([...new Set([...wegListe(), ...ids])])); }

export async function dateiSync(benutzt, beschaeftigt) {
  if (aus || !syncOn()) return;
  await laden();
  const da = new Set(benutzt);
  for (const id of wegListe()) { if (!da.has(id)) { const r = await wFetch(`/datei/${id}`, { method: "DELETE" }); if (!r.ok) { aus = r.status === 404; return; } delete hoch[id]; } store.set(WEG, JSON.stringify(wegListe().filter((x) => x !== id))); }
  for (const id of da) {
    if (hoch[id] || beschaeftigt(id)) continue;
    const rec = await getFile(id).catch(() => null); if (!rec) continue;
    /* Ohne Original (aus einem Backup): erst nachsehen, ob drüben das vollständige liegt, sonst überschriebe die leere Fassung es */
    if (rec.kind !== "zip" && !hatOriginal(rec)) { const voll = await hole(id); if (voll && hatOriginal(voll)) continue; }
    const { blob, stand } = packe(rec); if (blob.size > MAX) { hoch[id] = "gross"; sichern(); continue; }
    const teile = Math.ceil(blob.size / TEIL);
    for (let i = 0; i < teile; i++) {
      const r = await wFetch(`/datei/${id}/${i}?stand=${stand}&teile=${teile}`, { method: "POST", body: blob.slice(i * TEIL, (i + 1) * TEIL) });
      if (r.ok) { if ((await r.json()).da) break; continue; }
      if (r.status === 404 || r.status === 507) { aus = true; if (r.status === 507) toast("Der Dateispeicher bei Cloudflare ist voll."); return; }
      throw new Error(`Datei hochladen: ${r.status}`);
    }
    hoch[id] = stand; await sichern();
  }
}
