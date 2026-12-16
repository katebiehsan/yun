/* Papierkorb: gelöschte Notizen, Termine und Fristen bleiben 30 Tage (kv „papierkorb“, nur auf diesem Gerät).
   Eintrag: { id, art "notiz"|"termin"|"frist", items [Original(e)], weg (Zeitpunkt) }. Eine Serie ist ein Eintrag. */
import { getKv, setKv } from "./db.js";

export const TAGE = 30;
export async function inhalt() {
  const all = await getKv("papierkorb").catch(() => null) || [];
  const keep = all.filter((x) => x.weg > Date.now() - TAGE * 864e5);
  if (keep.length !== all.length) await setKv("papierkorb", keep);
  return keep;
}
export async function wegwerfen(art, items) {
  if (!items.length) return null;
  const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await setKv("papierkorb", [{ id, art, items, weg: Date.now() }, ...await inhalt()]);
  return id;
}
export async function entfernen(id) {
  const all = await inhalt(), hit = all.find((x) => x.id === id);
  if (hit) await setKv("papierkorb", all.filter((x) => x.id !== id));
  return hit || null;
}
export async function leeren() { await setKv("papierkorb", []); }
/* Backup laden: Fehlendes ergänzen */
export async function ergaenzen(list) {
  if (!Array.isArray(list)) return;
  const all = await inhalt(), have = new Set(all.map((x) => x.id));
  const add = list.filter((x) => x?.id && !have.has(x.id) && Array.isArray(x.items));
  if (add.length) await setKv("papierkorb", [...all, ...add].sort((a, b) => b.weg - a.weg));
}
