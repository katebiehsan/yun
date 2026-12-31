/* Chats zwischen Geräten abgleichen, über den eigenen Worker (worker/). Hängt sich an den Chat-Speicher (S.vault):
   jedes Speichern merkt den Chat zum Hochladen vor, jedes Löschen schickt eine Löschmarke.
   Regeln: Inkognito-Chats und Antworten, die gerade laufen, gehen nicht hoch. Bei zwei Ständen gewinnt der neuere
   (c.mod); hat der ältere Nachrichten, die dem neueren fehlen, bleibt er als „(Kopie)“ erhalten. Anhänge gleicht dateien.js ab. */
import { S, store } from "./state.js";
import { syncOn, workerOn, wFetch, devId } from "./worker.js";
import { renderList, openChat, newChat } from "./seitenleiste.js";
import { jobs } from "./stream.js";
import { kvSync, kvReset, setKick } from "./abgleich.js";
import { dateiSync } from "./dateien.js";
import { ocr } from "./anhaenge.js";
import { wegwerfen } from "./papierkorb.js";
import { toast } from "./ui.js";
import { projects } from "./dienste.js";

const SINCE = "yun.since", DIRTY = "yun.dirty", GONE = "yun.gone", BATCH = 2_500_000, MAX_CHAT = 4_000_000;   /* MAX_CHAT wie im Worker */
const zuGross = new Set();   /* einmal je Chat und Start gesagt */
const readSet = (k) => { try { return new Set(JSON.parse(store.get(k, "[]"))); } catch { return new Set(); } };
const dirty = readSet(DIRTY), gone = readSet(GONE);
const keep = () => { store.set(DIRTY, JSON.stringify([...dirty])); store.set(GONE, JSON.stringify([...gone])); };
let raw = null, timer = 0, running = null, again = false, tick = 0;

const born = (c) => c.mod || c.ts || parseInt(c.id, 36) || 0;
const same = (a, b) => a.role === b.role && JSON.stringify(a.content) === JSON.stringify(b.content);
const covers = (long, short) => short.length <= long.length && short.every((m, i) => same(m, long[i]));
const valid = (c) => c && typeof c.id === "string" && Array.isArray(c.messages);

/* Einmal nach dem Laden der Chats: Speicher umhüllen und Abgleich starten */
export function startSync() {
  const v = S.vault; if (!v || raw) return;
  setKick(() => syncNow());
  raw = { save: v.save, remove: v.remove };
  /* Vorgemerkt wird nur mit Worker; wer ihn später verbindet, lädt beim ersten Abgleich ohnehin alles hoch (syncReset) */
  v.save = (list, all) => {
    const now = Date.now();
    for (const c of list) if (c && !c.temp) { c.mod = now; if (workerOn()) { dirty.add(c.id); gone.delete(c.id); } }
    if (workerOn()) { keep(); soon(); }
    return raw.save(list, all);
  };
  v.remove = (id, all) => { if (workerOn()) { dirty.delete(id); gone.add(id); keep(); soon(); } return raw.remove(id, all); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncNow(); });
  addEventListener("online", () => syncNow());
  clearInterval(tick); tick = setInterval(() => { if (document.visibilityState === "visible") syncNow(); }, 60_000);
  syncNow();
}
const soon = () => { clearTimeout(timer); timer = setTimeout(syncNow, 1500); };

/* Neuer Worker oder getrennt: beim nächsten Mal alles neu abgleichen (eigene Chats gehen dabei hoch) */
export function syncReset() {
  store.del(SINCE); gone.clear(); dirty.clear();
  for (const c of S.chats) if (!c.temp) dirty.add(c.id);
  keep();
  kvReset();
}

/* Erst holen, dann hochladen; läuft schon ein Abgleich, folgt genau einer danach */
export function syncNow() {
  if (!syncOn() || !raw) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    try { await pull(); await push(); await kvSync(); await dateiSync([...S.chats.flatMap((c) => (c.temp ? [] : c.files || [])), ...(projects?.usedFiles() || [])], (id) => ocr.has(id)); }
    catch (e) { console.warn("Abgleich:", e?.message || e); }
    finally { running = null; if (again) { again = false; syncNow(); } }
  })();
  return running;
}

async function pull() {
  let since = +store.get(SINCE, 0), more = true;
  while (more) {
    const r = await wFetch(`/sync?since=${since}&dev=${devId()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`Holen: ${r.status}`);
    const b = await r.json();
    if (b.chats?.length) await apply(b.chats);
    since = b.next ?? since; more = !!b.more;
    store.set(SINCE, String(since));
  }
}

async function apply(rows) {
  const save = [], drop = [];
  let reopen = false, left = false;
  for (const { id, data } of rows) {
    const i = S.chats.findIndex((c) => c.id === id), loc = S.chats[i];
    if (loc && jobs.has(loc)) { dirty.add(id); continue; }        /* läuft gerade: der eigene Stand geht nach der Antwort hoch */
    if (data === null) {                                           /* anderswo gelöscht */
      if (!loc) continue;
      /* Hier steht etwas, das drüben nie ankam: in den Papierkorb statt ins Nichts. Klappt das nicht, bleibt der Chat. */
      if (dirty.has(id)) {
        try { await wegwerfen("chat", [loc]); } catch { continue; }
        toast(`„${loc.title}“ wurde auf einem anderen Gerät gelöscht. Deine letzte Fassung liegt im Papierkorb.`);
      }
      S.chats.splice(i, 1); drop.push(id); dirty.delete(id);
      if (S.cur === loc) left = true;
      continue;
    }
    if (!valid(data) || data.id !== id) continue;
    if (!loc) { if (!gone.has(id)) { S.chats.push(data); save.push(data); } continue; }
    if (born(data) <= born(loc)) {                                 /* eigener Stand ist neuer */
      if (!covers(loc.messages, data.messages)) keepCopy(data, save);
      dirty.add(id); continue;
    }
    let mine = false;
    if (!covers(data.messages, loc.messages)) {                    /* eigener Stand hat Nachrichten, die drüben fehlen */
      if (covers(loc.messages, data.messages)) { data.messages = loc.messages; data.mod = Date.now(); mine = true; }
      else keepCopy(loc, save);
    }
    for (const k of Object.keys(loc)) if (!(k in data)) delete loc[k];
    Object.assign(loc, data); save.push(loc);
    if (mine) dirty.add(id); else dirty.delete(id);
    if (S.cur === loc) reopen = true;
  }
  keep();
  for (const id of drop) await raw.remove(id, S.chats).catch(() => {});
  if (save.length) await raw.save(save, S.chats);
  if (!save.length && !drop.length) return;
  S.chats.sort((a, b) => (b.ts || born(b)) - (a.ts || born(a)));
  if (left) newChat();
  else if (reopen && S.cur && !jobs.has(S.cur)) openChat(S.cur.id);
  renderList(); S.tabs?.refresh();
}
function keepCopy(c, save) {
  const id = `${c.id}-k${Date.now().toString(36)}`;
  if (S.chats.some((x) => x.id === id)) return;
  const copy = { ...c, id, title: `${c.title} (Kopie)`, mod: Date.now() };
  S.chats.push(copy); save.push(copy); dirty.add(id);
}

async function push() {
  const del = [...gone], ids = [...dirty];
  while (ids.length || del.length) {
    const chats = [], sent = new Map(); let size = 0;
    while (ids.length && size < BATCH) {
      const id = ids.shift(), c = S.chats.find((x) => x.id === id);
      if (!c || c.temp) { dirty.delete(id); continue; }
      if (c.messages.some((m) => m.pending) || jobs.has(c)) continue;   /* erst wenn die Antwort fertig ist */
      const t = JSON.stringify(c);
      if (t.length > MAX_CHAT) {                       /* gar nicht erst hochladen; der Worker nähme ihn nicht */
        dirty.delete(id);
        if (!zuGross.has(id)) { zuGross.add(id); toast(`„${c.title}“ ist zu groß für den Abgleich und bleibt nur auf diesem Gerät.`); }
        continue;
      }
      size += t.length;
      chats.push(c); sent.set(id, c.mod);
    }
    const dels = del.splice(0);
    if (!chats.length && !dels.length) break;
    const r = await wFetch("/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dev: devId(), chats, del: dels }) });
    if (!r.ok) throw new Error(`Hochladen: ${r.status}`);
    const b = await r.json().catch(() => ({}));
    for (const [id, mod] of sent) if (S.chats.find((x) => x.id === id)?.mod === mod && !(b.skipped || []).includes(id)) dirty.delete(id);
    for (const id of b.skipped || []) dirty.delete(id);   /* zu groß für den Worker (über 4 MB): bleibt nur hier */
    for (const id of dels) gone.delete(id);
    keep();
  }
}
