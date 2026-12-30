/* Papierkorb: gelöschte Chats, Notizen, Termine und Fristen bleiben 30 Tage (kv „papierkorb“, nur auf diesem Gerät).
   Eintrag: { id, art "chat"|"notiz"|"termin"|"frist"|"agent", items [Original(e)], weg (Zeitpunkt) }. Eine Serie ist ein Eintrag. */
import { getKv, setKv } from "./db.js";

export const TAGE = 30;
export const chatDateien = (list) => list.filter((x) => x.art === "chat").flatMap((x) => x.items.flatMap((c) => c.files || []));
/* Anhänge endgültig entfernter Chats aufräumen */
const aufraeumen = (gone) => { const ids = chatDateien(gone); if (ids.length) import("./seitenleiste.js").then((m) => m.dropUnused(ids)); };
/* Schreiben nacheinander, damit sich mehrere Löschungen nicht gegenseitig überschreiben */
let kette = Promise.resolve();
const nacheinander = (fn) => { const p = kette.then(fn); kette = p.catch(() => {}); return p; };

async function lesen() {
  const all = await getKv("papierkorb").catch(() => null) || [];
  const keep = all.filter((x) => x.weg > Date.now() - TAGE * 864e5);
  if (keep.length !== all.length) { await setKv("papierkorb", keep); aufraeumen(all.filter((x) => !keep.includes(x))); }
  return keep;
}
export const inhalt = () => nacheinander(lesen);
/* Jede weitere Liste wird ein eigener Eintrag; zurück kommt die Kennung des ersten */
export const wegwerfen = (art, ...gruppen) => nacheinander(async () => {
  const neu = gruppen.filter((g) => g.length).map((items) => ({ id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, art, items, weg: Date.now() }));
  if (!neu.length) return null;
  await setKv("papierkorb", [...neu, ...await lesen()]);
  return neu[0].id;
});
export const entfernen = (id) => nacheinander(async () => {
  const all = await lesen(), hit = all.find((x) => x.id === id);
  if (hit) await setKv("papierkorb", all.filter((x) => x.id !== id));
  return hit || null;
});
export async function loeschen(id) { const hit = await entfernen(id); if (hit) aufraeumen([hit]); }
export async function leeren() {
  const all = await nacheinander(async () => { const l = await lesen(); await setKv("papierkorb", []); return l; });
  aufraeumen(all);
}
/* Backup laden: Fehlendes ergänzen */
export async function ergaenzen(list) {
  if (!Array.isArray(list)) return;
  const all = await inhalt(), have = new Set(all.map((x) => x.id));
  const add = list.filter((x) => x?.id && !have.has(x.id) && Array.isArray(x.items));
  if (add.length) await setKv("papierkorb", [...all, ...add].sort((a, b) => b.weg - a.weg));
}
