/* Chats und eigene Einträge in IndexedDB "aql-data". Anhänge bleiben unverändert in "aql" (files.js).
   Bis Version 22 lagen die Chats in localStorage. Diese Kopie bleibt als Rückfall liegen: sie wird nur
   gelesen, außer beim Löschen eines Chats oder wenn IndexedDB nicht antwortet. */
const LEGACY = "aql.chats", MOVED = "aql.moved", GONE = "aql.gone";

let dbp = null;
function db() {
  return (dbp ||= new Promise((ok, fail) => {
    const timer = setTimeout(() => { dbp = null; fail(new Error("Speicher antwortet nicht.")); }, 5000);
    const r = indexedDB.open("aql-data", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("chats", { keyPath: "id" }); r.result.createObjectStore("kv"); };
    r.onsuccess = () => { clearTimeout(timer); r.result.onclose = () => { dbp = null; }; ok(r.result); };
    r.onerror = () => { clearTimeout(timer); dbp = null; fail(r.error); };
  }));
}
async function tx(name, mode, fn) {
  const d = await db();
  return new Promise((ok, fail) => {
    const t = d.transaction(name, mode), req = fn(t.objectStore(name));
    t.oncomplete = () => ok(req?.result);
    t.onabort = t.onerror = () => fail(t.error || new Error("Speichern fehlgeschlagen. Speicher voll?"));
  });
}
export const getKv = (key) => tx("kv", "readonly", (s) => s.get(key));
/* Abgleich: jedes eigene Speichern meldet den Schlüssel (abgleich.js merkt ihn vor). Was vom Worker kommt,
   wird still gespeichert und an die Beobachter des Schlüssels gemeldet, damit sie neu laden. */
const kvHooks = new Set(), kvWatch = new Map();
export const onKvSaved = (fn) => kvHooks.add(fn);
export const watchKv = (key, fn) => { if (!kvWatch.has(key)) kvWatch.set(key, new Set()); kvWatch.get(key).add(fn); };
export async function setKv(key, value) {
  const r = await tx("kv", "readwrite", (s) => s.put(value, key));
  for (const fn of kvHooks) try { fn(key); } catch {}
  return r;
}
export async function setKvQuiet(key, value) {
  await tx("kv", "readwrite", (s) => s.put(value, key));
  for (const fn of kvWatch.get(key) || []) try { await fn(value); } catch (e) { console.warn("Neu laden:", key, e?.message || e); }
}

const readChats = () => tx("chats", "readonly", (s) => s.getAll());
const writeChats = (list) => tx("chats", "readwrite", (s) => { for (const c of list) s.put(c); });
const dropChats = (ids) => tx("chats", "readwrite", (s) => { for (const id of ids) s.delete(id); });

const local = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  list: (k) => { try { const l = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(l) ? l : null; } catch { return null; } },
};
const valid = (c) => c && c.id && Array.isArray(c.messages);
const born = (c) => parseInt(c.id, 36) || c.ts || 0;
const newestFirst = (list) => list.sort((a, b) => born(b) - born(a));
const same = (a, b) => a.role === b.role && a.content === b.content;
const startsWith = (long, short) => short.length <= long.length && short.every((m, i) => same(m, long[i]));

/* Liefert, was aus "add" gespeichert werden muss. Nichts wird überschrieben, was mehr enthält:
   Gehen zwei Stände auseinander, bleibt der zweite als Kopie erhalten. */
function mergeChats(have, add) {
  const byId = new Map(have.map((c) => [c.id, c])), changed = [];
  for (const c of add) {
    const old = byId.get(c.id);
    if (!old) { byId.set(c.id, c); changed.push(c); continue; }
    if (startsWith(old.messages, c.messages)) continue;
    if (startsWith(c.messages, old.messages)) { const next = { ...old, ...c }; byId.set(c.id, next); changed.push(next); continue; }
    const id = `${c.id}-k${c.messages.length}`;
    if (!byId.has(id)) { const copy = { ...c, id, title: `${c.title} (Kopie)` }; byId.set(id, copy); changed.push(copy); }
  }
  return changed;
}

/* safe: IndexedDB wird benutzt. moved: es gab schon einmal einen Umzug. */
export async function openChats() {
  const legacy = (local.list(LEGACY) || []).filter(valid), gone = local.list(GONE) || [];
  const wanted = legacy.filter((c) => !gone.includes(c.id));
  let safe = false, chats = wanted;
  try {
    if (gone.length) await dropChats(gone);
    let stored = await readChats();
    const changed = wanted.length ? mergeChats(stored, wanted) : [];
    if (changed.length) { await writeChats(changed); stored = await readChats(); }   /* nur nach einem Umzug noch einmal lesen */
    const ids = new Set(stored.map((c) => c.id));
    if (!wanted.every((c) => ids.has(c.id))) throw new Error("Umzug unvollständig.");
    chats = newestFirst(stored); safe = true;
    try { localStorage.removeItem(GONE); localStorage.setItem(MOVED, "1"); } catch {}
  } catch (e) { console.warn("Chat-Speicher:", e?.message || e); }

  /* Rückfall wie früher: alles zusammen in localStorage. Ein unlesbarer alter Stand wird nicht überschrieben. */
  const writeLegacy = (all) => {
    if (local.list(LEGACY) === null && !local.get(LEGACY + ".defekt")) localStorage.setItem(LEGACY + ".defekt", local.get(LEGACY));
    localStorage.setItem(LEGACY, JSON.stringify(all));
  };
  return {
    chats, safe, moved: local.get(MOVED) === "1",
    async save(list, all) { if (safe) await writeChats(list); else writeLegacy(all); },
    async remove(id, all) {
      try { localStorage.setItem(GONE, JSON.stringify([...(local.list(GONE) || []), id])); } catch {}
      if (!safe) return writeLegacy(all);
      await dropChats([id]);
      const old = local.list(LEGACY);
      if (old) try { localStorage.setItem(LEGACY, JSON.stringify(old.filter((c) => c?.id !== id))); } catch {}
      try { localStorage.setItem(GONE, JSON.stringify((local.list(GONE) || []).filter((x) => x !== id))); } catch {}
    },
  };
}
