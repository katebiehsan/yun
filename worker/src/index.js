/* Yún-Worker. Drei Aufgaben:
   1. Schlüssel-Proxy (/or/...): der OpenRouter-Schlüssel liegt hier als Secret, nicht im Browser.
   2. Sync (/sync): Chats als JSON in SQLite (ein Durable Object, ein Nutzer). Gelöschte Chats bleiben als
      Löschmarke stehen, damit andere Geräte sie auch löschen.
   2b. Daten (/data): Projekte, Artefakte, Skills, Kartei, Kalender und Fristen als einzelne Einträge (Bereich k, id).
      Gelöschtes bleibt als Löschmarke stehen. Dateien gehen nie hierher, sie bleiben auf dem Gerät.
   3. Hintergrund-Antwort (/job/:id, beim Start auch /job mit der Kopfzeile x-yun-job: bei fester Adresse merkt sich der Browser
      die Vorabfrage (CORS) und spart je Frage einen Weg hin und zurück): der Auftrag holt die Antwort von OpenRouter und speichert sie Stück für Stück.
      POST startet und streamt sofort mit. Reißt die Verbindung ab (App im Hintergrund), läuft der Auftrag weiter;
      GET /job/:id?from=n streamt ab Zeile n weiter. Jede Zeile ist ein unverändertes OpenRouter-Stück (JSON),
      die letzte Zeile ist {"yun":"end",...}.
   4. Agenten (/agent, agenten.js): Aufgaben mit Zeitplan, die ohne geöffnete App laufen.
   Alle Routen brauchen "Authorization: Bearer <YUN_TOKEN>". */
import { DurableObject } from "cloudflare:workers";
import { Agenten } from "./agenten.js";

const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...h } });
const same = (a, b) => { // Token-Vergleich in gleicher Zeit
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
};
const cors = (req, env) => {
  const o = req.headers.get("origin") || "", ok = (env.ALLOWED_ORIGINS || "").split(",").includes(o);
  return ok ? { "access-control-allow-origin": o, "access-control-allow-headers": "authorization,content-type,x-yun-job", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "access-control-max-age": "86400", "vary": "origin" } : {};
};
/* Nur diese OpenRouter-Pfade reicht der Worker durch */
const OR_PATHS = new Set(["chat/completions", "audio/speech", "audio/transcriptions", "embeddings", "key", "credits"]);
const upstream = (env, path, init) => fetch(env.UPSTREAM + path, { ...init,
  headers: { authorization: `Bearer ${env.OPENROUTER_KEY}`, "x-title": "Yun", ...(init.type ? { "content-type": init.type } : {}) } });
/* Fassung der Schnittstelle: 2 = Aufträge auch über die feste Adresse POST /job (Kopfzeile x-yun-job). Die App fragt sie über /health ab. */
const FASSUNG = 2;
const okId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);

export default {
  async fetch(req, env) {
    const h = cors(req, env), url = new URL(req.url), p = url.pathname.split("/").filter(Boolean);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (!env.YUN_TOKEN || !env.OPENROUTER_KEY) return json({ error: "Worker nicht eingerichtet (Secrets fehlen)." }, 500, h);
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    if (!same(tok, env.YUN_TOKEN)) return json({ error: "Nicht erlaubt." }, 401, h);
    let r;
    if (p[0] === "health") r = json({ ok: true, v: FASSUNG });
    else if (p[0] === "or") r = await proxy(req, env, p.slice(1).join("/"));   // ohne Durable Object: reines Durchreichen
    else if (p[0] === "sync" || p[0] === "job" || p[0] === "data" || p[0] === "agent") r = await env.YUN.get(env.YUN.idFromName("main")).fetch(req);
    else r = json({ error: "Unbekannt." }, 404);
    const out = new Response(r.body, r); for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
    return out;
  },
};

async function proxy(req, env, path) {
  if (!OR_PATHS.has(path)) return json({ error: "Pfad nicht erlaubt." }, 404);
  const up = await upstream(env, path, { method: req.method, body: req.method === "GET" ? undefined : req.body, type: req.headers.get("content-type"), signal: req.signal });
  return new Response(up.body, { status: up.status, headers: { "content-type": up.headers.get("content-type") || "application/json" } });
}

const MAX_ITEM = 2_000_000, okKey = (k) => typeof k === "string" && /^[a-z]{1,24}$/.test(k);
const MAX_CHAT = 4_000_000, MAX_PULL = 3_000_000, FLUSH_MS = 400, KEEP_JOBS = 2 * 864e5;
const enc = new TextEncoder();

export class Yun extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.live = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, data TEXT);
      CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, state TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', err TEXT);
      CREATE TABLE IF NOT EXISTS items (k TEXT NOT NULL, id TEXT NOT NULL, ts INTEGER NOT NULL, dev TEXT, data TEXT, PRIMARY KEY (k, id));
      CREATE TABLE IF NOT EXISTS parts (job TEXT NOT NULL, seq INTEGER NOT NULL, start INTEGER NOT NULL, cnt INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (job, seq));`);
    /* Spalten, die nach der ersten Version dazukamen */
    const cols = (t) => [...this.sql.exec(`PRAGMA table_info(${t})`)], has = (t, c) => cols(t).some((r) => r.name === c);
    /* Erste Version: data war NOT NULL, Löschmarken gingen nicht. Tabelle einmal umbauen, Inhalt bleibt. */
    if (cols("chats").find((r) => r.name === "data")?.notnull) this.ctx.storage.transactionSync(() => {
      this.sql.exec(`ALTER TABLE chats RENAME TO chats_alt;
        CREATE TABLE chats (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, data TEXT);
        INSERT INTO chats (id, ts, data) SELECT id, ts, data FROM chats_alt; DROP TABLE chats_alt;`);
    });
    if (!has("chats", "dev")) this.sql.exec("ALTER TABLE chats ADD COLUMN dev TEXT");
    if (!has("jobs", "lines")) this.sql.exec("ALTER TABLE jobs ADD COLUMN lines INTEGER NOT NULL DEFAULT 0");
    if (!has("jobs", "status")) this.sql.exec("ALTER TABLE jobs ADD COLUMN status INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS chats_ts ON chats (ts)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS items_ts ON items (ts)");
    this.agenten = new Agenten(this.sql, env, () => this.wecken());
    this.clock = Math.max([...this.sql.exec("SELECT COALESCE(MAX(ts), 0) AS t FROM chats")][0].t, [...this.sql.exec("SELECT COALESCE(MAX(ts), 0) AS t FROM items")][0].t);
  }
  /* Jeder Schreibvorgang bekommt einen eigenen, steigenden Zeitstempel: so verliert "seit ts" nie einen Eintrag */
  tick() { this.clock = Math.max(Date.now(), this.clock + 1); return this.clock; }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname.split("/").filter(Boolean);
    try {
      if (p[0] === "sync") return await this.sync(req, url);
      if (p[0] === "job") return await this.job(req, url, p[1] || req.headers.get("x-yun-job"));
      if (p[0] === "data") return await this.data(req, url);
      if (p[0] === "agent") return await this.agenten.route(req, p);
      return json({ error: "Unbekannt." }, 404);
    } catch (e) { return json({ error: String(e?.message || e) }, 500); }
  }

  /* 2. Sync. GET /sync?since=ts&dev=X liefert alles nach ts, außer was Gerät X selbst geschrieben hat.
        POST /sync {dev, chats: [...], del: [ids]} schreibt; gelöscht = data NULL. */
  async sync(req, url) {
    if (req.method === "GET") {
      const since = Number(url.searchParams.get("since")) || 0, dev = url.searchParams.get("dev") || "";
      const out = []; let next = since, size = 0, more = false;
      for (const r of this.sql.exec("SELECT id, ts, dev, data FROM chats WHERE ts > ? ORDER BY ts", since)) {
        if (size > MAX_PULL) { more = true; break; }
        next = r.ts;
        if (dev && r.dev === dev) continue;
        out.push(`{"id":${JSON.stringify(r.id)},"ts":${r.ts},"data":${r.data ?? "null"}}`); size += (r.data?.length || 0) + 40;
      }
      return new Response(`{"chats":[${out.join(",")}],"next":${next},"more":${more}}`, { headers: { "content-type": "application/json" } });
    }
    if (req.method !== "POST") return json({ error: "Methode nicht erlaubt." }, 405);
    const b = await req.json(), dev = typeof b.dev === "string" ? b.dev.slice(0, 40) : "";
    const skipped = [];
    for (const c of Array.isArray(b.chats) ? b.chats : []) {
      if (!okId(c?.id) || !Array.isArray(c.messages)) continue;
      const t = JSON.stringify(c);
      if (t.length > MAX_CHAT) { skipped.push(c.id); continue; }
      this.sql.exec("INSERT INTO chats (id, ts, dev, data) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, dev = excluded.dev, data = excluded.data", c.id, this.tick(), dev, t);
    }
    for (const id of Array.isArray(b.del) ? b.del : []) {
      if (okId(id)) this.sql.exec("INSERT INTO chats (id, ts, dev, data) VALUES (?, ?, ?, NULL) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, dev = excluded.dev, data = NULL", id, this.tick(), dev);
    }
    return json({ ok: true, skipped });
  }

  /* 2b. Daten. GET /data?since=ts&dev=X wie bei den Chats. POST /data {dev, items: [{k, id, data}], del: [{k, id}]}. */
  async data(req, url) {
    if (req.method === "GET") {
      const since = Number(url.searchParams.get("since")) || 0, dev = url.searchParams.get("dev") || "";
      const out = []; let next = since, size = 0, more = false;
      for (const r of this.sql.exec("SELECT k, id, ts, dev, data FROM items WHERE ts > ? ORDER BY ts", since)) {
        if (size > MAX_PULL) { more = true; break; }
        next = r.ts;
        if (dev && r.dev === dev) continue;
        out.push(`{"k":${JSON.stringify(r.k)},"id":${JSON.stringify(r.id)},"ts":${r.ts},"data":${r.data ?? "null"}}`); size += (r.data?.length || 0) + 60;
      }
      return new Response(`{"items":[${out.join(",")}],"next":${next},"more":${more}}`, { headers: { "content-type": "application/json" } });
    }
    if (req.method !== "POST") return json({ error: "Methode nicht erlaubt." }, 405);
    const b = await req.json(), dev = typeof b.dev === "string" ? b.dev.slice(0, 40) : "";
    const skipped = [];
    for (const it of Array.isArray(b.items) ? b.items : []) {
      if (!okKey(it?.k) || !okId(it.id) || it.data === undefined || it.data === null) continue;
      const t = JSON.stringify(it.data);
      if (t.length > MAX_ITEM) { skipped.push({ k: it.k, id: it.id }); continue; }
      this.sql.exec("INSERT INTO items (k, id, ts, dev, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(k, id) DO UPDATE SET ts = excluded.ts, dev = excluded.dev, data = excluded.data", it.k, it.id, this.tick(), dev, t);
    }
    for (const d of Array.isArray(b.del) ? b.del : []) {
      if (okKey(d?.k) && okId(d.id)) this.sql.exec("INSERT INTO items (k, id, ts, dev, data) VALUES (?, ?, ?, ?, NULL) ON CONFLICT(k, id) DO UPDATE SET ts = excluded.ts, dev = excluded.dev, data = NULL", d.k, d.id, this.tick(), dev);
    }
    return json({ ok: true, skipped });
  }

  /* 3. Aufträge */
  async job(req, url, id) {
    if (!okId(id)) return json({ error: "ID fehlt." }, 400);
    if (id === "wach") return json({ ok: true });   // nur aufwecken: die nächste Frage trifft auf ein waches Objekt
    if (req.method === "POST") {
      if (!this.live.has(id) && ![...this.sql.exec("SELECT 1 FROM jobs WHERE id = ?", id)].length) this.start(id, await req.json());
      return this.stream(id, 0);
    }
    if (req.method === "GET") {
      if (!this.live.has(id) && ![...this.sql.exec("SELECT 1 FROM jobs WHERE id = ?", id)].length) return json({ error: "Kein solcher Auftrag." }, 404);
      return this.stream(id, Math.max(0, Number(url.searchParams.get("from")) || 0));
    }
    if (req.method === "DELETE") {
      this.live.get(id)?.ac.abort();
      this.sql.exec("DELETE FROM jobs WHERE id = ?", id); this.sql.exec("DELETE FROM parts WHERE job = ?", id);
      return json({ ok: true });
    }
    return json({ error: "Methode nicht erlaubt." }, 405);
  }

  start(id, body) {
    const old = Date.now() - KEEP_JOBS;   // alte Aufträge aufräumen
    this.sql.exec("DELETE FROM parts WHERE job IN (SELECT id FROM jobs WHERE ts < ?)", old); this.sql.exec("DELETE FROM jobs WHERE ts < ?", old);
    this.sql.exec("INSERT INTO jobs (id, ts, state, lines) VALUES (?, ?, 'running', 0)", id, Date.now());
    const j = { ac: new AbortController(), subs: new Set(), lines: 0, pend: [], pendStart: 0, seq: 0, last: Date.now() };
    this.live.set(id, j);
    this.beat();
    this.run(id, body, j);   // läuft weiter, auch wenn der Client längst weg ist
  }

  /* Herzschlag: solange ein Auftrag läuft, weckt ein Alarm das Objekt alle 20 s */
  beat() { return this.wecken(); }
  /* Ein Durable Object hat nur einen Alarm: er gilt dem Früheren aus Herzschlag und nächster Agenten-Aufgabe */
  wecken() {
    const t = Math.min(this.live.size ? Date.now() + 20_000 : Infinity, this.agenten.naechsteZeit() ?? Infinity);
    return t === Infinity ? this.ctx.storage.deleteAlarm() : this.ctx.storage.setAlarm(Math.max(Date.now(), t));
  }
  async alarm() { try { await this.agenten.alarm(); } finally { await this.wecken(); } }

  flush(id, j) {
    if (!j.pend.length) return;
    this.sql.exec("INSERT INTO parts (job, seq, start, cnt, data) VALUES (?, ?, ?, ?, ?)", id, j.seq++, j.pendStart, j.pend.length, j.pend.join("\n"));
    this.sql.exec("UPDATE jobs SET lines = ? WHERE id = ?", j.lines, id);
    j.pendStart = j.lines; j.pend = []; j.last = Date.now();
  }
  send(j, text) { for (const w of j.subs) w.write(enc.encode(text)).catch(() => j.subs.delete(w)); }
  end(id, j, state, status = null, err = null) {
    this.flush(id, j);
    this.sql.exec("UPDATE jobs SET state = ?, status = ?, err = ? WHERE id = ?", state, status, err, id);
    const tail = JSON.stringify({ yun: "end", state, status, error: err }) + "\n";
    for (const w of j.subs) { w.write(enc.encode(tail)).catch(() => {}); w.close().catch(() => {}); }
    j.subs.clear(); this.live.delete(id);
  }

  async run(id, body, j) {
    try {
      const r = await upstream(this.env, "chat/completions", { method: "POST", signal: j.ac.signal, type: "application/json", body: JSON.stringify({ ...body, stream: true }) });
      if (!r.ok) {
        let m = ""; try { m = JSON.parse(await r.text())?.error?.message || ""; } catch {}
        return this.end(id, j, "error", r.status, m);
      }
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", ended = false;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const got = []; let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;   // Kommentare wie ": OPENROUTER PROCESSING"
          const d = line.slice(5).trim(); if (!d) continue;
          if (d === "[DONE]") { ended = true; continue; }
          if (/"finish_reason":\s*"/.test(d) || /"error":\s*\{/.test(d)) ended = true;
          got.push(d);
        }
        if (got.length) { j.pend.push(...got); j.lines += got.length; this.send(j, got.join("\n") + "\n"); }
        if (Date.now() - j.last > FLUSH_MS) this.flush(id, j);
      }
      if (ended) this.end(id, j, "done");
      else this.end(id, j, "error", 0, "Verbindung abgerissen.");   // ohne Abschluss geschlossen: nicht als fertig melden
    } catch (e) {
      if (j.ac.signal.aborted) { for (const w of j.subs) w.close().catch(() => {}); j.subs.clear(); this.live.delete(id); return; }   // gelöscht: nichts mehr speichern
      this.end(id, j, "error", 0, String(e?.message || e));
    }
  }

  /* Liefert gespeicherte Zeilen ab "from", danach live weiter, bis der Auftrag endet */
  stream(id, from) {
    const { readable, writable } = new TransformStream(), w = writable.getWriter(), out = [];
    for (const r of this.sql.exec("SELECT start, cnt, data FROM parts WHERE job = ? AND start + cnt > ? ORDER BY seq", id, from)) {
      const lines = r.data.split("\n"); out.push(...(r.start < from ? lines.slice(from - r.start) : lines));
    }
    const j = this.live.get(id);
    if (j) {
      out.push(...j.pend.slice(Math.max(0, from - j.pendStart)));
      if (out.length) w.write(enc.encode(out.join("\n") + "\n")).catch(() => {});
      j.subs.add(w);
    } else {
      let row = [...this.sql.exec("SELECT state, status, err FROM jobs WHERE id = ?", id)][0];
      if (row?.state === "running") {   // Objekt wurde mitten im Auftrag neu gestartet: der Auftrag ist verloren
        this.sql.exec("UPDATE jobs SET state = 'error', err = ? WHERE id = ?", "Auftrag abgebrochen (Server neu gestartet).", id);
        row = { state: "error", status: 0, err: "Auftrag abgebrochen (Server neu gestartet)." };
      }
      out.push(JSON.stringify({ yun: "end", state: row?.state || "error", status: row?.status ?? null, error: row?.err ?? null }));
      w.write(enc.encode(out.join("\n") + "\n")).catch(() => {}); w.close().catch(() => {});
    }
    return new Response(readable, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
  }
}
