/* Lokaler Test: Attrappe für OpenRouter + wrangler dev. Prüft Auth, CORS, Proxy, Sync (mit Löschmarken und
   Geräte-Kennung) und den Hintergrund-Auftrag (Client reißt ab, kommt später wieder, nichts fehlt). */
import http from "node:http"; import { spawn } from "node:child_process"; import fs from "node:fs";
const MOCK = 8791, W = 8792, T = "testtoken-123", base = `http://127.0.0.1:${W}`;
let fail = 0; const ok = (c, m) => { console.log((c ? "  ok   " : "  FEHL ") + m); if (!c) fail++; };
const words = Array.from({ length: 24 }, (_, i) => `w${i} `);
const mock = http.createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", async () => {
    if (req.headers.authorization !== "Bearer sk-or-geheim") { res.writeHead(401).end('{"error":{"message":"key"}}'); return; }
    if (req.url.endsWith("/key")) { res.writeHead(200, { "content-type": "application/json" }).end('{"data":{"usage":1}}'); return; }
    if (b.includes('"model":"kaputt"')) { res.writeHead(402, { "content-type": "application/json" }).end('{"error":{"message":"kein Guthaben"}}'); return; }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(": OPENROUTER PROCESSING\n\n");
    for (const w of words) { res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`); await new Promise((r) => setTimeout(r, 120)); }
    res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { cost: 0.001 } })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
}).listen(MOCK);
fs.rmSync(".wrangler/state", { recursive: true, force: true });
fs.writeFileSync(".dev.vars", `YUN_TOKEN=${T}\nOPENROUTER_KEY=sk-or-geheim\n`);
const wr = spawn("npx", ["wrangler", "dev", "--port", String(W), "--var", `UPSTREAM:http://127.0.0.1:${MOCK}/api/v1/`, "--var", "ALLOWED_ORIGINS:http://localhost:8000"], { stdio: ["ignore", "pipe", "pipe"] });
let log = ""; wr.stdout.on("data", (d) => (log += d)); wr.stderr.on("data", (d) => (log += d));
const H = { authorization: `Bearer ${T}`, "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* Liest einen Auftrags-Stream; stopAfter: nach so vielen Zeilen die Verbindung kappen (App geht in den Hintergrund) */
async function readJob(res, stopAfter = Infinity) {
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = "", lines = [], end = null;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l) continue; const o = JSON.parse(l); if (o.yun) end = o; else lines.push(o); }
    if (lines.length >= stopAfter) { await rd.cancel(); break; }
  }
  return { lines, end, text: lines.map((o) => o.choices?.[0]?.delta?.content || "").join("") };
}
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + "/health", { headers: H })).ok) break; } catch {} await sleep(500); }
  ok((await fetch(base + "/health")).status === 401, "ohne Token: 401");
  ok((await fetch(base + "/health", { headers: { authorization: "Bearer falsch" } })).status === 401, "falscher Token: 401");
  const pre = await fetch(base + "/health", { method: "OPTIONS", headers: { origin: "http://localhost:8000" } });
  ok(pre.headers.get("access-control-allow-origin") === "http://localhost:8000", "CORS: erlaubte Herkunft");
  const bad = await fetch(base + "/health", { method: "OPTIONS", headers: { origin: "https://boese.example" } });
  ok(!bad.headers.get("access-control-allow-origin"), "CORS: fremde Herkunft bekommt nichts");

  const pr = await fetch(base + "/or/chat/completions", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  const txt = await pr.text(); ok(pr.status === 200 && txt.includes("w23") && txt.includes("[DONE]"), "Proxy: Stream kommt vollständig durch, Schlüssel stammt aus dem Secret");
  ok((await fetch(base + "/or/key", { headers: H })).status === 200, "Proxy: Guthaben-Abfrage (GET /or/key)");
  ok((await fetch(base + "/or/models/irgendwas", { headers: H })).status === 404, "Proxy: andere Pfade gesperrt");

  /* Sync */
  const post = (b) => fetch(base + "/sync", { method: "POST", headers: H, body: JSON.stringify(b) }).then((r) => r.json());
  const get = (since, dev = "") => fetch(base + `/sync?since=${since}&dev=${dev}`, { headers: H }).then((r) => r.json());
  await post({ dev: "A", chats: [{ id: "c1", title: "Hallo", messages: [{ role: "user", content: "Hi" }] }, { id: "c2", title: "Zwei", messages: [] }] });
  const g = await get(0, "B");
  ok(g.chats.length === 2 && g.chats[0].data.title === "Hallo", "Sync: Chats gespeichert, anderes Gerät holt sie");
  ok((await get(0, "A")).chats.length === 0, "Sync: eigene Änderungen kommen nicht zurück");
  ok((await get(g.next, "B")).chats.length === 0, "Sync: nur Neues seit dem Stand");
  await post({ dev: "A", del: ["c1"] });
  const d = await get(g.next, "B");
  ok(d.chats.length === 1 && d.chats[0].id === "c1" && d.chats[0].data === null, "Sync: Löschen kommt als Löschmarke beim anderen Gerät an");
  ok((await post({ dev: "A", chats: [{ id: "../x", messages: [] }] })).ok, "Sync: ungültige ID wird übergangen");

  /* Daten (Projekte, Kartei, Kalender …) */
  const dpost = (b) => fetch(base + "/data", { method: "POST", headers: H, body: JSON.stringify(b) }).then((r) => r.json());
  const dget = (since, dev = "") => fetch(base + `/data?since=${since}&dev=${dev}`, { headers: H }).then((r) => r.json());
  await dpost({ dev: "A", items: [{ k: "karten", id: "k1", data: { id: "k1", f: "Frage", box: 2 } }, { k: "fristen", id: "f1", data: { id: "f1", titel: "Blatt 7" } }] });
  const dg = await dget(0, "B");
  ok(dg.items.length === 2 && dg.items.some((i) => i.k === "karten" && i.data.box === 2), "Daten: Einträge gespeichert, anderes Gerät holt sie");
  ok((await dget(0, "A")).items.length === 0, "Daten: eigene Änderungen kommen nicht zurück");
  await dpost({ dev: "A", del: [{ k: "fristen", id: "f1" }], items: [{ k: "BÖSE", id: "x", data: {} }, { k: "karten", id: "../x", data: {} }] });
  const dd = await dget(dg.next, "B");
  ok(dd.items.length === 1 && dd.items[0].id === "f1" && dd.items[0].data === null, "Daten: Löschmarke kommt an, ungültige Bereiche und IDs werden übergangen");

  /* Auftrag: Client kappt nach 5 Zeilen, holt später ab Zeile 5 den Rest */
  const st = await fetch(base + "/job/j1", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  ok(st.status === 200, "Auftrag: gestartet, streamt sofort");
  const a = await readJob(st, 5);
  ok(a.lines.length >= 5 && !a.end, `Auftrag: ${a.lines.length} Zeilen live, dann Verbindung gekappt`);
  await sleep(4000);   // App ist zu
  const b = await readJob(await fetch(base + `/job/j1?from=${a.lines.length}`, { headers: H }));
  ok(b.end?.state === "done" && a.text + b.text === words.join(""), "Auftrag: ohne Client fertig, Rest ab Zeile n vollständig und ohne Lücke");
  ok(b.lines.at(-1)?.usage?.cost === 0.001, "Auftrag: Kosten-Zeile kommt mit");
  /* Wiederaufnahme mitten im laufenden Auftrag */
  const s2 = await fetch(base + "/job/j3", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  const a2 = await readJob(s2, 3); await sleep(600);
  const b2 = await readJob(await fetch(base + `/job/j3?from=${a2.lines.length}`, { headers: H }));
  ok(b2.end?.state === "done" && a2.text + b2.text === words.join(""), "Auftrag: Wiederaufnahme während er noch läuft, nahtlos");
  /* Fehler von OpenRouter */
  const e = await readJob(await fetch(base + "/job/j4", { method: "POST", headers: H, body: JSON.stringify({ model: "kaputt", messages: [] }) }));
  ok(e.end?.state === "error" && e.end.status === 402 && e.end.error === "kein Guthaben", "Auftrag: Fehler von OpenRouter mit Status und Text");
  /* Abbrechen */
  const s5 = await fetch(base + "/job/j2", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  await readJob(s5, 2);
  await fetch(base + "/job/j2", { method: "DELETE", headers: H });
  ok((await fetch(base + "/job/j2", { headers: H })).status === 404, "Auftrag: abbrechen und löschen");
} catch (e) { console.log("FEHLER", e); fail++; log += "\n" + e; }
finally { wr.kill("SIGTERM"); mock.close(); fs.rmSync(".dev.vars", { force: true }); if (fail) console.log(log.slice(-2500)); console.log(fail ? `${fail} Fehler` : "Ergebnis: alles in Ordnung"); process.exit(fail ? 1 : 0); }
