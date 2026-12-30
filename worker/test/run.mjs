/* Lokaler Test: Attrappe für OpenRouter + wrangler dev. Prüft Auth, CORS, Proxy, Sync (mit Löschmarken und
   Geräte-Kennung) und den Hintergrund-Auftrag (Client reißt ab, kommt später wieder, nichts fehlt). */
import http from "node:http"; import { spawn } from "node:child_process"; import fs from "node:fs";
const MOCK = 8791, W = 8792, T = "testtoken-123", base = `http://127.0.0.1:${W}`;
let fail = 0; const ok = (c, m) => { console.log((c ? "  ok   " : "  FEHL ") + m); if (!c) fail++; };
const words = Array.from({ length: 24 }, (_, i) => `w${i} `);
const yu = [];
const mock = http.createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", async () => {
    if (req.url === "/seite") { res.writeHead(200, { "content-type": "application/json" }).end('{"success":true,"result":"# Preis 49 Euro"}'); return; }
    if (req.headers.authorization !== "Bearer sk-or-geheim") { res.writeHead(401).end('{"error":{"message":"key"}}'); return; }
    if (req.url.endsWith("/key")) { res.writeHead(200, { "content-type": "application/json" }).end('{"data":{"usage":1}}'); return; }
    if (b.includes('"model":"kaputt"')) { res.writeHead(402, { "content-type": "application/json" }).end('{"error":{"message":"kein Guthaben"}}'); return; }
    if (b.includes('"session_id":"yu-')) {   /* Agenten */
      const q = JSON.parse(b); yu.push(q); const auf = q.messages[0].content;
      if (auf.includes("WERKZEUG") || auf.includes("FRAGEN") || auf.includes("ANLAUF")) {   /* ruft eigene Werkzeuge, in Stücken wie im echten Strom */
        const da = q.messages.filter((m) => m.role === "tool"), ruf = (n, a) => { const t = JSON.stringify(a), h = t.length >> 1; res.writeHead(200, { "content-type": "text/event-stream" });
          for (const f of [{ id: "c1", function: { name: n, arguments: t.slice(0, h) } }, { function: { arguments: t.slice(h) } }]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, ...f }] } }] })}\n\n`);
          res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { cost: 0.01 } })}\n\n`); };
        if (auf.includes("FRAGEN")) return ruf("rueckfrage", { frage: "Welche Stadt?", antworten: ["Bremen", "Berlin"] });
        if (!da.length && !auf.includes("brach ab")) return ruf("zwischenstand", { titel: "Preise geprüft", ergebnis: "A kostet 49 Euro" });
        if (auf.includes("ANLAUF") && !auf.includes("brach ab")) { res.writeHead(503, { "content-type": "application/json" }).end('{"error":{"message":"weg"}}'); return; }
        if (da.length === 1) return ruf("seite_oeffnen", { url: "https://a.de/preis", zweck: "Preis" });
        if (da.length === 2) return ruf("entwurf_vorlegen", { art: "mail", an: "info@a.de", betreff: "Angebot", text: "Guten Tag" });
      }
      if (auf.includes("KAPUTT") || (auf.includes("WACKELT") && yu.filter((x) => x.messages[0].content.includes("WACKELT")).length === 1)) { res.writeHead(503, { "content-type": "application/json" }).end('{"error":{"message":"überlastet"}}'); return; }
      res.writeHead(200, { "content-type": "text/event-stream" }); if (auf.includes("LANGSAM")) await new Promise((r) => setTimeout(r, 1500));
      const say = auf.includes("STILL") ? "[nichts Neues]" : `Ergebnis ${yu.length}: **fertig**.`;
      res.write(`data: ${JSON.stringify({ model: "m1", choices: [{ delta: { content: say, annotations: [{ type: "url_citation", url_citation: { url: "https://a.de/x", title: "Quelle A" } }] } }] })}\n\n`);
      res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { cost: 0.4, server_tool_use_details: { web_search_requests: 2 } } })}\n\ndata: [DONE]\n\n`); return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(": OPENROUTER PROCESSING\n\n");
    for (const w of words) { res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`); await new Promise((r) => setTimeout(r, 120)); }
    res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { cost: 0.001 } })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
}).listen(MOCK);
fs.rmSync(".wrangler/state", { recursive: true, force: true });
fs.writeFileSync(".dev.vars", `YUN_TOKEN=${T}\nOPENROUTER_KEY=sk-or-geheim\n`);
const wr = spawn("npx", ["wrangler", "dev", "--port", String(W), "--var", `UPSTREAM:http://127.0.0.1:${MOCK}/api/v1/`, "--var", "ALLOWED_ORIGINS:http://localhost:8000", "--var", "PAUSE_MS:300", "--var", `BROWSER_TEST:http://127.0.0.1:${MOCK}/seite`], { stdio: ["ignore", "pipe", "pipe"] });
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
  /* Feste Adresse (Fassung 2) */
  const w0 = await fetch(base + "/job", { method: "POST", headers: { ...H, "x-yun-job": "wach" } });
  ok(w0.ok && (await w0.json()).ok === true && (await fetch(base + "/job/wach", { headers: H })).status !== 404, "feste Adresse: Aufwecken ohne Auftrag");
  const f6 = await readJob(await fetch(base + "/job", { method: "POST", headers: { ...H, "x-yun-job": "j6" }, body: JSON.stringify({ model: "x", messages: [] }) }));
  ok(f6.end?.state === "done" && (await readJob(await fetch(base + "/job/j6", { headers: H }))).lines.length === f6.lines.length, "feste Adresse: Auftrag startet und liegt unter seiner Nummer");
  ok((await fetch(base + "/job", { method: "POST", headers: H, body: "{}" })).status === 400, "feste Adresse ohne Nummer: 400");
  ok((await (await fetch(base + "/health", { headers: H })).json()).v === 3, "Fassung 3 gemeldet");
  /* Abbrechen */
  const s5 = await fetch(base + "/job/j2", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  await readJob(s5, 2);
  await fetch(base + "/job/j2", { method: "DELETE", headers: H });
  ok((await fetch(base + "/job/j2", { headers: H })).status === 404, "Auftrag: abbrechen und löschen");

  /* Agenten */
  const ag = (p = "", o) => fetch(`${base}/agent${p}`, o ? { method: "POST", headers: H, body: JSON.stringify(o) } : { headers: H }).then((r) => r.json());
  const bis = async (id, f, ms = 9000) => { for (let i = 0; i < ms / 150; i++) { const a = await ag(`/${id}`); if (f(a)) return a; await sleep(150); } return ag(`/${id}`); };
  const neu = (auftrag, x = {}) => ({ name: auftrag, auftrag, tz: "Europe/Berlin", modell: "ds", anfrage: { model: "x/y", reasoning: { effort: "low" } }, plan: { art: "jetzt" }, ...x });
  await dpost({ dev: "A", items: [{ k: "gedaechtnis", id: "profil", data: { id: "profil", art: "profil", text: "Studiert in Bremen" } }, { k: "termine", id: "tx", data: { id: "tx", title: "Zahnarzt", date: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }), start: "23:58" } }] });
  ok((await ag("/a1", neu("Suche etwas", { sofort: true }))).ok, "Agent: angelegt und angestoßen");
  const a1 = await bis("a1", (a) => a.runden?.length && a.state === "ruht");
  ok(a1.runden?.[0]?.text.includes("fertig") && a1.neu === 1 && a1.next === null, `Agent: lief ohne Client, Ergebnis ist ungelesen (${a1.runden?.[0]?.text})`);
  ok(a1.runden[0].meta.usd === .4 && a1.runden[0].meta.suchen === 2 && a1.runden[0].meta.quellen[0].url === "https://a.de/x", "Agent: Kosten, Suchen und Quellen liegen dabei");
  ok(yu[0].messages[0].content.includes("Studiert in Bremen") && yu[0].messages[0].content.includes("23:58 Zahnarzt") && yu[0].tools.map((x) => x.function?.name || x.type).join() === "openrouter:web_search,openrouter:web_fetch,zwischenstand,entwurf_vorlegen,rueckfrage,seite_oeffnen", "Agent: kennt das Profil, darf suchen und lesen");
  { const v = await ag("?verlauf=1"); ok(v.runden?.at(-1)?.agent === "a1" && v.runden.at(-1).neu === 1 && (await ag()).runden === undefined, "Agent: gemeinsamer Verlauf kommt nur auf Wunsch mit"); }
  await ag("/a1/gelesen", {}); ok((await ag()).agenten[0].neu === 0, "Agent: gelesen gilt für alle Geräte");
  await ag("/a1/los", { text: "Und günstiger?" }); const a1b = await bis("a1", (a) => a.runden?.length === 3 && a.state === "ruht");
  const l = yu.at(-1).messages; ok(a1b.runden.map((r) => r.rolle).join() === "yu,du,yu" && l.at(-1).content.includes("Und günstiger?") && l.at(-2).role === "assistant", "Agent: Rückfrage kennt das frühere Ergebnis");
  await ag("/a2", neu("STILL beobachten", { plan: { art: "tage", tage: [1, 2, 3, 4, 5, 6, 7], zeit: "08:00" }, sofort: true })); const a2x = await bis("a2", (a) => a.geprueft);
  ok(a2x.neu === 0 && a2x.runden.length === 0 && a2x.next > Date.now() && a2x.next < Date.now() + 25 * 3600e3, "Agent: nichts Neues bleibt still, nächster Termin steht");
  await ag("/a3", neu("WACKELT", { sofort: true })); const a3 = await bis("a3", (a) => a.runden?.length);
  ok(a3.runden[0]?.text.includes("fertig") && !a3.runden[0].meta.fehler, "Agent: zweiter Versuch nach Serverfehler klappt");
  await ag("/a4", neu("KAPUTT", { sofort: true })); const a4 = await bis("a4", (a) => a.runden?.length);
  ok(a4.runden[0]?.meta.fehler && a4.runden[0].text.includes("überlastet") && a4.state === "ruht", "Agent: gibt nach zwei Versuchen auf und sagt warum");
  await ag("/a5", neu("LANGSAM", { sofort: true })); await sleep(500); const vor = await ag("/a5"); await ag("/a5/stopp", {}); await sleep(1800); const nach = await ag("/a5");
  ok(vor.state === "läuft" && nach.state === "ruht" && nach.runden.length === 0, "Agent: Stopp bricht ab");
  { const d = new Date(Date.now() + 62_000), f = (o) => d.toLocaleString("sv-SE", { timeZone: "Europe/Berlin", ...o });
    const p = await ag("/a8", neu("Pünktlich", { plan: { art: "einmal", datum: f({ year: "numeric", month: "2-digit", day: "2-digit" }), zeit: f({ hour: "2-digit", minute: "2-digit" }) } }));
    const a = await bis("a8", (x) => x.runden?.length, 75_000), late = a.runden?.[0]?.ts - p.next; ok(late >= 0 && late < 4000, `Agent: der Wecker startet ihn von selbst zur geplanten Minute (${late} ms danach)`); }
  await ag("/_limit", { limit: 1 }); await ag("/a6", neu("Teuer", { sofort: true })); const a6 = await bis("a6", (a) => a.runden?.length), vorher = yu.length;
  ok(a6.runden[0]?.meta.limit && (await ag()).kosten.usd >= 1, `Agent: Monatslimit hält an (${(await ag()).kosten.usd.toFixed(2)} $)`);
  await ag("/a6/los", {}); await sleep(900); ok((await ag("/a6")).runden.length === 1 && yu.length === vorher, "Agent: Limit wird nur einmal gemeldet, keine Anfrage geht raus");
  ok((await ag("/a7", neu("", {}))).error && (await ag("/a7", neu("x", { tz: "Mond/Krater" }))).error, "Agent: unvollständig oder falsche Zeitzone wird abgelehnt");
  await fetch(base + "/agent/a1", { method: "DELETE", headers: H }); ok((await ag()).agenten.every((a) => a.id !== "a1"), "Agent: gelöscht");
  await ag("/a1", neu("Suche etwas", { runden: a1b.runden, plan: { art: "jetzt" } })); ok((await ag("/a1")).runden.length === 3, "Agent: aus dem Papierkorb samt Verlauf zurück");
  ok((await ag("/_abo", { endpoint: "http://x.de", keys: { p256dh: "a", auth: "b" } })).error && (await ag("/_abo", { endpoint: "https://web.push.apple.com/x", keys: { p256dh: "a", auth: "b" } })).ok, "Push: nur https-Abos");
  /* Schritte, Entwürfe, Regeln, Rückfragen */
  await ag("/_limit", { limit: 50 }); await ag("/_regeln", { text: "Nie vor 8 Uhr anrufen." }); ok((await ag()).regeln === "Nie vor 8 Uhr anrufen.", "Regeln: gespeichert");
  await ag("/w1", neu("WERKZEUG", { sofort: true })); const w1 = await bis("w1", (a) => a.runden?.length && a.state === "ruht"), m1 = w1.runden[0].meta;
  ok(m1.schritte?.map((s) => s[1]).join() === "Angefangen,Preise geprüft,Öffnet Seite: Preis,Entwurf geschrieben,Im Netz gesucht" && m1.schritte.every((s) => s[0] > 1e12), `Schritte mit Uhrzeit (${m1.schritte?.map((s) => s[1])})`);
  ok(m1.entwuerfe?.[0].an === "info@a.de" && m1.entwuerfe[0].text === "Guten Tag" && Math.abs(m1.usd - .43) < 1e-9, `Entwurf liegt bereit, Kosten aller Runden zählen (${m1.usd})`);
  const wq = yu.filter((q) => q.messages[0].content.includes("WERKZEUG")); ok(wq.length === 4 && wq[0].messages[0].content.includes("Nie vor 8 Uhr") && wq[2].messages.at(-1).content.includes("49 Euro") && wq[0].tools.some((t) => t.function?.name === "seite_oeffnen"), "Regeln stehen im Auftrag, Browser liefert den Seitentext");
  ok((await ag("/w1/entwurf", { nr: w1.runden[0].nr, i: 0 })).ok && (await ag("/w1")).runden[0].meta.entwuerfe[0].ok > 1e12 && (await fetch(base + "/agent/w1/entwurf", { method: "POST", headers: H, body: '{"nr":1,"i":9}' })).status === 404, "Entwurf: Freigabe bleibt gespeichert");
  await ag("/w2", neu("FRAGEN", { sofort: true })); const w2 = await bis("w2", (a) => a.runden?.length && a.state === "ruht"); ok(w2.runden[0].text === "Welche Stadt?" && w2.runden[0].meta.frage.join() === "Bremen,Berlin", "Rückfrage beendet die Runde, Antworten zum Antippen");
  await ag("/w3", neu("ANLAUF", { sofort: true })); const w3 = await bis("w3", (a) => a.runden?.length && a.state === "ruht"); ok(w3.runden[0].text.includes("fertig") && yu.at(-1).messages[0].content.includes("A kostet 49 Euro") && w3.runden[0].meta.schritte.some((s) => s[1] === "Neuer Anlauf"), "Abbruch: der zweite Anlauf macht beim Zwischenstand weiter");

  /* Dateien */
  const teil = (n, stand, teile, x) => fetch(`${base}/datei/f1/${n}?stand=${stand}&teile=${teile}`, { method: "POST", headers: { authorization: H.authorization }, body: x }), hol = (p = "") => fetch(`${base}/datei/f1${p}`, { headers: H });
  const gross = new Uint8Array(1_500_000).map((_, i) => i % 251); ok((await hol()).status === 404, "Datei: unbekannt gibt 404");
  await teil(0, "s1", 2, gross); ok((await hol()).status === 404, "Datei: halb hochgeladen gilt noch nicht"); ok((await (await teil(1, "s1", 2, new Uint8Array([7, 8]))).json()).fertig, "Datei: letztes Stück macht sie gültig");
  const dm = await (await hol()).json(), d0 = new Uint8Array(await (await hol("/0")).arrayBuffer()); ok(dm.teile === 2 && dm.size === 1_500_002 && d0.length === 1_500_000 && d0[1234] === 1234 % 251, "Datei: kommt unverändert zurück");
  await teil(0, "s2", 1, new Uint8Array([1])); ok((await (await hol()).json()).stand === "s2" && (await teil(0, "s2", 1, new Uint8Array([1]))).ok, "Datei: neuer Stand ersetzt den alten"); ok((await teil(0, "s3", 1, new Uint8Array(1_700_000))).status === 413, "Datei: zu großes Stück abgelehnt");
  ok((await fetch(`${base}/datei/f1`, { method: "DELETE", headers: H })).ok && (await hol()).ok, "Datei: gelöscht, 30 Tage lang noch holbar");
} catch (e) { console.log("FEHLER", e); fail++; log += "\n" + e; }
finally { wr.kill("SIGTERM"); mock.close(); fs.rmSync(".dev.vars", { force: true }); if (fail) console.log(log.slice(-2500)); console.log(fail ? `${fail} Fehler` : "Ergebnis: alles in Ordnung"); process.exit(fail ? 1 : 0); }
