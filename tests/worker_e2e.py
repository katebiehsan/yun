"""Start: cd worker && npm i; dann python3 tests/worker_e2e.py  (Chrome-Pfad optional über CHROME=...)
Ende-zu-Ende: Yún im Browser + lokaler Worker (wrangler dev) + Attrappe für OpenRouter.
Prüft Proxy, Hintergrund-Auftrag mit Netzabbruch, Neustart mitten in der Antwort, Abgleich zwischen zwei Geräten."""
import asyncio, json, re, subprocess, sys, os, time, threading, shutil
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.async_api import async_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); APP = os.path.join("/tmp", "yun-e2e")
WORDS = [f"wort{i}" for i in range(40)]; FULL = " ".join(WORDS)
calls = []

class Mock(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def do_GET(self):
        b = b'{"data":{"usage":0.5,"usage_daily":0.1,"usage_monthly":0.2}}'
        self.send_response(200); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        n = int(self.headers.get("content-length") or 0); body = json.loads(self.rfile.read(n) or b"{}")
        calls.append({"auth": self.headers.get("authorization"), "path": self.path, "msgs": len(body.get("messages", []))})
        if self.headers.get("authorization") != "Bearer sk-or-geheim":
            self.send_response(401); self.end_headers(); return
        sysmsg = (body.get("messages") or [{}])[0].get("content", "")
        if "kurzen deutschen Titel" in sysmsg:   # Titel-Anfrage: kurz
            parts = ["Testtitel"]; gap = 0
        else:
            parts = [w + (" " if i < len(WORDS) - 1 else "") for i, w in enumerate(WORDS)]; gap = 0.1
        self.send_response(200); self.send_header("content-type", "text/event-stream"); self.send_header("transfer-encoding", "chunked"); self.end_headers()
        def put(s):
            d = s.encode(); self.wfile.write(f"{len(d):x}\r\n".encode() + d + b"\r\n"); self.wfile.flush()
        try:
            for p in parts:
                put("data: " + json.dumps({"choices": [{"delta": {"content": p}}]}) + "\n\n"); time.sleep(gap)
            put("data: " + json.dumps({"choices": [{"delta": {}, "finish_reason": "stop"}], "usage": {"cost": 0.0002, "completion_tokens": 40}}) + "\n\ndata: [DONE]\n\n")
            self.wfile.write(b"0\r\n\r\n"); self.wfile.flush()
        except Exception: pass

class T:
    def __init__(s): s.fail = 0
    def ok(s, c, m): print(("  ok   " if c else "  FEHL ") + m); s.fail += 0 if c else 1

INIT = """
localStorage.setItem('yun.worker','http://localhost:8792'); localStorage.setItem('yun.token','e2e-token-0123456789');
localStorage.setItem('aql.think','0'); localStorage.setItem('aql.key','sk-or-alt-vom-geraet'); localStorage.setItem('aql.model', localStorage.getItem('aql.model') || 'ds');
"""

async def main():
    shutil.rmtree(APP, ignore_errors=True); shutil.copytree(REPO, APP, ignore=shutil.ignore_patterns(".git", "node_modules", ".wrangler"))
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8126"], cwd=APP, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    mock = ThreadingHTTPServer(("127.0.0.1", 8791), Mock); threading.Thread(target=mock.serve_forever, daemon=True).start()
    wdir = f"{REPO}/worker"; shutil.rmtree(f"{wdir}/.wrangler/state", ignore_errors=True)
    open(f"{wdir}/.dev.vars", "w").write("YUN_TOKEN=e2e-token-0123456789\nOPENROUTER_KEY=sk-or-geheim\n")
    wr = subprocess.Popen(["npx", "wrangler", "dev", "--port", "8792", "--var", "UPSTREAM:http://127.0.0.1:8791/api/v1/", "--var", "ALLOWED_ORIGINS:http://localhost:8126"], cwd=wdir, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    t = T(); direct = []
    try:
        import urllib.request
        for _ in range(80):
            try:
                urllib.request.urlopen(urllib.request.Request("http://localhost:8792/health", headers={"authorization": "Bearer e2e-token-0123456789"}), timeout=1); break
            except Exception: time.sleep(0.5)
        async with async_playwright() as p:
            b = await p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}), args=["--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessChecks,BlockInsecurePrivateNetworkRequests"])
            async def no_csp(route):
                r = await route.fetch(); body = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", await r.text())
                await route.fulfill(response=r, body=body)
            async def device():
                ctx = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
                await ctx.add_init_script(INIT)
                await ctx.route("**/index.html", no_csp)
                async def block(route): direct.append(route.request.url); await route.abort()
                await ctx.route("https://openrouter.ai/**", block)
                pg = await ctx.new_page(); errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
                pg.on("console", lambda m: m.type == "error" and "ERR_INTERNET_DISCONNECTED" not in m.text and "Failed to load resource" not in m.text and errs.append(m.text[:200]))
                await pg.goto("http://localhost:8126/index.html"); await pg.wait_for_timeout(2500)
                return ctx, pg, errs
            last = lambda pg: pg.evaluate("() => (document.querySelectorAll('.msg.bot') ?? []).length ? [...document.querySelectorAll('.msg.bot')].pop().innerText : ''")
            async def send(pg, text):
                await pg.fill("#input", text); await pg.press("#input", "Control+Enter")
            async def idle(pg, ms=20000):
                await pg.wait_for_function("!window.__yun.state().busy", timeout=ms)
                await pg.wait_for_timeout(400)
            mods = "(async () => ({ st: await import('./state.js'), sl: await import('./seitenleiste.js'), sy: await import('./sync.js') }))()"

            A, pa, ea = await device()
            print("Proxy (Hintergrund aus)")
            await pa.evaluate("localStorage.setItem('yun.bg','0')")
            await send(pa, "Erste Frage"); await pa.wait_for_timeout(800)
            try: await idle(pa)
            except Exception: pass
            txt = await last(pa)
            t.ok(FULL in txt, "Antwort kommt über den Worker vollständig an")
            t.ok(all(c["auth"] == "Bearer sk-or-geheim" for c in calls) and calls, "OpenRouter sieht nur den Schlüssel aus dem Secret")
            t.ok(not [u for u in direct if "chat/completions" in u], "Kein direkter Aufruf an openrouter.ai")

            print("Hintergrund-Auftrag mit Netzabbruch mitten in der Antwort")
            await pa.evaluate("localStorage.setItem('yun.bg','1')")
            await send(pa, "Zweite Frage"); await pa.wait_for_timeout(1500)
            await A.set_offline(True); await pa.wait_for_timeout(2500); await A.set_offline(False)
            await idle(pa, 30000)
            txt = await last(pa)
            t.ok(FULL in txt and txt.count("wort7 ") == 1, f"nach dem Abbruch vollständig und ohne Doppel ({len(txt)} Zeichen)")

            print("Neustart der App mitten in der Antwort")
            await send(pa, "Dritte Frage"); await pa.wait_for_timeout(1500)
            await pa.reload(); await pa.wait_for_timeout(1500)
            await pa.wait_for_function("() => { const l = [...document.querySelectorAll('#dList button, #dList a, #dList [role=button]')]; return true; }")
            # Chat öffnen, falls die App leer startet
            n = await pa.evaluate(f"{mods}.then(m => {{ const c = m.st.S.chats.find(x => x.messages.some(y => y.content === 'Dritte Frage')); if (c) m.sl.openChat(c.id); return c ? c.messages.length : 0; }})")
            for _ in range(60):
                if await pa.evaluate(f"{mods}.then(m => {{ const c = m.st.S.chats.find(x => x.messages.some(y => y.content === 'Dritte Frage')); const a = c?.messages.at(-1); return !!a && !a.pending; }})"): break
                await pa.wait_for_timeout(500)
            a = await pa.evaluate(f"{mods}.then(m => m.st.S.chats.find(x => x.messages.some(y => y.content === 'Dritte Frage')).messages.at(-1))")
            t.ok(a["content"].strip() == FULL, "Antwort nach Neustart vollständig abgeholt")
            t.ok("im Hintergrund fertig" in a.get("meta", ""), f"Infozeile sagt es ({a.get('meta','')})")
            t.ok("job" not in a, "Auftragsnummer danach entfernt")

            print("Abgleich zwischen zwei Geräten")
            await pa.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pa.wait_for_timeout(800)
            B, pb, eb = await device()
            await pb.wait_for_timeout(1500); await pb.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pb.wait_for_timeout(800)
            ta = await pa.evaluate(f"{mods}.then(m => m.st.S.chats.filter(c => !c.temp).map(c => c.id).sort())")
            tb = await pb.evaluate(f"{mods}.then(m => m.st.S.chats.map(c => c.id).sort())")
            t.ok(len(ta) >= 1 and ta == tb, f"Gerät B hat alle Chats von A ({len(tb)} von {len(ta)})")
            # Gerät B: Nachricht anhängen; Gerät A: danach umbenennen (neuerer Stand, aber ohne B's Nachricht)
            cid = ta[0]
            await pb.evaluate(f"{mods}.then(m => {{ const c = m.st.S.chats.find(x => x.id === '{cid}'); c.messages.push({{ role: 'user', content: 'von B' }}, {{ role: 'assistant', content: 'Antwort B' }}); return m.sl.persist(c); }})")
            await pa.wait_for_timeout(50)
            await pa.evaluate(f"{mods}.then(m => {{ const c = m.st.S.chats.find(x => x.id === '{cid}'); c.title = 'Umbenannt auf A'; return m.sl.persist(c); }})")
            for _ in range(2):
                await pa.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pa.wait_for_timeout(500)
                await pb.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pb.wait_for_timeout(500)
            ca = await pa.evaluate(f"{mods}.then(m => m.st.S.chats.find(x => x.id === '{cid}'))")
            cb = await pb.evaluate(f"{mods}.then(m => m.st.S.chats.find(x => x.id === '{cid}'))")
            t.ok(ca["title"] == cb["title"] == "Umbenannt auf A", "Neuerer Titel gilt auf beiden Geräten")
            t.ok(any(x["content"] == "von B" for x in ca["messages"]) and any(x["content"] == "von B" for x in cb["messages"]), "Nachricht von B geht dabei nicht verloren")
            # Löschen auf B kommt auf A an
            await pb.evaluate(f"{mods}.then(m => m.sl.removeChat(m.st.S.chats.find(x => x.id === '{cid}')))"); await pb.wait_for_timeout(300)
            await pb.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pb.wait_for_timeout(500)
            await pa.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pa.wait_for_timeout(500)
            gone = await pa.evaluate(f"{mods}.then(m => !m.st.S.chats.some(x => x.id === '{cid}'))")
            t.ok(gone, "Auf B gelöscht: auf A auch weg")
            await pa.reload(); await pa.wait_for_timeout(2500)
            gone2 = await pa.evaluate(f"{mods}.then(m => !m.st.S.chats.some(x => x.id === '{cid}'))")
            t.ok(gone2, "… und bleibt nach Neustart weg")

            print("Dateien auf zwei Geräten")
            await pa.evaluate("""async () => { const f = await import('./files.js'), st = await import('./state.js'), sl = await import('./seitenleiste.js');
              const orig = new Uint8Array(3_400_000).map((_, i) => (i * 7 + (i >> 9)) & 255);
              await f.putFile({ id: 'fe2e1', name: 'Vertrag ä.pdf', kind: 'pdf', size: orig.length, orig, docs: [{ name: 'Vertrag', data: orig.slice(0, 1000), pages: [{ n: 1, text: 'Miete 900 €' }] }] });
              await f.putFile({ id: 'fe2e2', name: 'geheim.pdf', kind: 'pdf', docs: [{ name: 'g', pages: [{ n: 1, text: 'inkognito' }] }] });
              const c = { id: 'ce2e1', title: 'Mit Datei', messages: [{ role: 'user', content: 'Lies', files: ['fe2e1'] }, { role: 'assistant', content: 'ok' }], files: ['fe2e1'], ts: Date.now() }; st.S.chats.push(c); await sl.persist(c);
              st.S.chats.push({ id: 'ce2e2', temp: true, title: 'Inkognito', messages: [], files: ['fe2e2'], ts: Date.now() }); }""")
            await pa.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pa.wait_for_timeout(1500)
            await pb.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pb.wait_for_timeout(800)
            t.ok(await pb.evaluate("import('./files.js').then(f => f.getFile('fe2e1')).then(x => !x)"), "Datei wird nicht auf Vorrat geladen")
            z = await pb.evaluate("""async () => { const r = await (await import('./dateien.js')).hole('fe2e1'); if (!r) return null; const da = await (await import('./files.js')).getFile('fe2e1');
              return [da.name, da.docs[0].pages[0].text, da.docs[0].data.length, da.orig.length, da.orig.every((x, i) => x === ((i * 7 + (i >> 9)) & 255))]; }""")
            t.ok(z == ["Vertrag ä.pdf", "Miete 900 €", 1000, 3400000, True], f"Gerät B holt sie bei Bedarf, Byte für Byte gleich ({z})")
            t.ok(await pb.evaluate("import('./dateien.js').then(m => m.hole('fe2e2')).then(x => x === null)"), "Inkognito-Datei verlässt Gerät A nicht")

            print("Gedächtnis auf zwei Geräten")
            put = lambda text: f"import('./state.js').then(async (m) => {{ await m.memory.ready; await m.memory.apply({{ ziel: 'profil', text: '{text}' }}); await m.memory.apply({{ ziel: 'datei', datei: 'Uni', beschreibung: 'Studium', text: 'Uni: {text}' }}); }})"
            await pa.evaluate(put("Weiß nur A")); await pb.evaluate(put("Weiß nur B"))
            await pa.evaluate("import('./state.js').then((m) => m.memory.lerneRegel({ text: 'Regel von A', grund: '', geprueft: true }))")
            for _ in range(3):
                await pa.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pa.wait_for_timeout(500)
                await pb.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pb.wait_for_timeout(500)
            look = "import('./state.js').then((m) => { const x = m.memory.exportMemory(); return [x.profil.split('\\n').sort(), x.files.map((f) => [f.name, f.text.split('\\n').sort()]), x.regeln.map((r) => r.text)]; })"
            ga, gb = await pa.evaluate(look), await pb.evaluate(look)
            t.ok(ga == gb and ga[0] == ["Weiß nur A", "Weiß nur B"] and ga[1] == [["Uni", ["Uni: Weiß nur A", "Uni: Weiß nur B"]]], f"verschiedene Stände werden vereint, nichts geht verloren {ga[:2]}")
            t.ok(gb[2] == ["Regel von A"], "gelernte Regel gilt auch auf B")
            await pb.evaluate("import('./state.js').then((m) => m.memory.undo({ ziel: 'profil', text: 'Weiß nur A' }))"); await pb.wait_for_timeout(200)
            await pb.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pb.wait_for_timeout(500)
            await pa.evaluate(f"{mods}.then(m => m.sy.syncNow())"); await pa.wait_for_timeout(500)
            t.ok((await pa.evaluate(look))[0] == ["Weiß nur B"], "auf B gelöschte Zeile verschwindet auch auf A")

            print("Yǔ: Aufgabe über den echten Worker")
            await pa.evaluate("document.querySelector('#tabs [data-tab=yu]').click()"); await pa.wait_for_timeout(1500); await pa.fill("#yuInput", "Vergleiche drei Dinge"); await pa.evaluate("document.querySelector('#yuSend').click()"); await pa.wait_for_timeout(1500); await A.set_offline(True)
            await pa.wait_for_timeout(6000); await A.set_offline(False); await pa.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pa.wait_for_timeout(1500)
            z = await pa.evaluate("[document.querySelector('.yc.du .yc-b')?.textContent, document.querySelector('.yc.yu .yc-b')?.innerText.slice(0, 11)]")
            t.ok(z == ["Vergleiche drei Dinge", "wort0 wort1"], f"lief ohne Netz am Gerät fertig, Ergebnis steht im Verlauf ({z})")
            await pb.evaluate("document.querySelector('#tabs [data-tab=yu]').click()"); await pb.wait_for_timeout(1800); t.ok("wort39" in await pb.evaluate("document.querySelector('.yc.yu .yc-b')?.innerText || ''"), "zweites Gerät zeigt dasselbe Ergebnis")
            await pb.evaluate("document.querySelector('#tabs [data-tab=chat]').click()"); await pa.evaluate("document.querySelector('#tabs [data-tab=chat]').click()"); await pa.wait_for_timeout(400)

            print("Einstellungen")
            await pa.evaluate("document.getElementById('avatar').click()"); await pa.wait_for_timeout(500)
            st = await pa.inner_text("#wkState")
            t.ok("Verbunden mit localhost" in st, f"Status: {st[:60]}")
            t.ok(await pa.get_attribute("#bgBtn", "aria-checked") == "true" and await pa.get_attribute("#syncBtn", "aria-checked") == "true", "Schalter an")
            t.ok(not await pa.query_selector("#keyIn") and await pa.evaluate("localStorage.getItem('aql.key') === null"), "Kein OpenRouter-Schlüssel in den Einstellungen und auf dem Gerät")
            await pa.fill("#wkUrl", "http://evil.example"); await pa.fill("#wkTok", "x" * 20); await pa.click("#wkForm button[type=submit]"); await pa.wait_for_timeout(300)
            t.ok("workers.dev" in await pa.inner_text("#wkState"), "falsche Adresse wird abgelehnt")
            t.ok(not ea and not eb, f"keine Konsolenfehler {ea + eb}")
            await b.close()
    finally:
        os.killpg(wr.pid, 15); srv.terminate(); mock.shutdown()
        try: os.remove(f"{wdir}/.dev.vars")
        except Exception: pass
    print("Ergebnis: alles in Ordnung" if not t.fail else f"{t.fail} Fehler"); sys.exit(1 if t.fail else 0)

asyncio.run(main())
