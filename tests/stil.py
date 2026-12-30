"""Neues aus 6.1: Vier Tropfen, Wortmarke, Regenfeld, feste Auftragsadresse, Widget-Höhen. Start: python3 tests/stil.py"""
import asyncio, json, subprocess, sys, time, re
import run as R
from playwright.async_api import async_playwright

PNG = """(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#2c6e8f'; g.fillRect(0, 0, 400, 300); return c.toDataURL('image/png'); })()"""

async def main():
    t = R.T(); srv = subprocess.Popen([sys.executable, "-m", "http.server", "8125"], cwd=R.ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(.8)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            ctx = await b.new_context(viewport={"width": 402, "height": 812}, is_mobile=True, has_touch=True, device_scale_factor=2); await ctx.add_init_script(R.FAKE)
            async def no_csp(route):
                r = await route.fetch(); await route.fulfill(response=r, body=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", await r.text()))
            await ctx.route("**/index.html", no_csp)
            pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); await pg.goto(R.URL); await pg.wait_for_timeout(1200)
            plan = lambda *s: pg.evaluate("p => window.__plan.push(...p)", list(s))
            ev = pg.evaluate

            async def sende(x):   # am iPhone macht Enter eine neue Zeile: hier zählt der Knopf
                await pg.fill("#input", x); await pg.tap("#send")

            print("Nachdenken und Wortmarke")
            await plan({"chunks": R.words(R.LONG, 2), "gap": 420}); await sende("Erklär Klassen"); await pg.wait_for_timeout(300)
            t.ok(await ev("document.querySelectorAll('.steps.live .denk i').length") == 8 and await ev("document.querySelectorAll('canvas.think3d').length") == 0, "Vier Tropfen in zwei Ebenen statt Zeichenfläche")
            t.ok(await ev("[document.querySelectorAll('.d-run').length, getComputedStyle(document.querySelector('.d-run')).animationName]") == [1, "none"], "der Kringel in der geschlossenen Leiste steht still")
            t.ok(await ev("[...document.querySelectorAll('.steps.live .denk i')].every(i => i.getAnimations().every(a => a.effect.getKeyframes().every(k => !('left' in k) && !('top' in k))))"), "bewegt nur transform und opacity")
            await ev("window.__d = new Set(); setInterval(() => window.__d.add(document.getElementById('logoWeg').getAttribute('d')), 30)")
            await pg.wait_for_timeout(500); zu = await ev("window.__d.size")
            await ev("import('./seitenleiste.js').then(m => m.setDrawer(true))"); await pg.wait_for_timeout(2600)
            t.ok(zu == 1 and await ev("window.__d.size") > 15 and await ev("document.getElementById('logo').classList.contains('an')"), "Logo läuft nur bei offener Leiste, solange eine Antwort läuft")
            await R.idle(pg, 20000); await pg.wait_for_timeout(1700); await ev("window.__d.clear()"); await pg.wait_for_timeout(600)
            t.ok(await ev("window.__d.size") == 1 and not await ev("document.getElementById('logo').classList.contains('an')"), "danach steht es still")
            await ev("import('./seitenleiste.js').then(m => m.setDrawer(false))"); await pg.wait_for_timeout(400)

            print("Zustände der Tropfen")
            z = await ev("import('./denken.js').then(m => ['Denkt nach', 'Verdichtet den Verlauf', 'Recherchiert im Web', 'Liest eine Webseite', 'Durchsucht alte Chats', 'Schreibt PDF', 'Erstellt Bild', 'Schreibt Antwort'].map(m.zuSchritt))")
            t.ok(z == ["denkt", "denkt", "sucht", "sucht", "sucht", "baut", "baut", "schreibt"], f"jeder Schritt hat seine Bewegung {z}")
            s = await ev("""import('./denken.js').then(async (m) => { const t = m.tropfen('denkt'); document.body.append(t.el); const lage = () => [...t.el.children].map((n) => { const c = getComputedStyle(n), q = new DOMMatrix(c.transform); return [q.e, q.f, +c.opacity]; }), warte = (ms) => new Promise((r) => setTimeout(r, ms)); let max = 0;
                await warte(500); for (const z of ['sucht', 'baut', 'schreibt', 'denkt', 'sucht']) { const a = lage(); t.zustand(z); await new Promise(requestAnimationFrame); const b = lage(); for (let i = 0; i < 4; i++) { const v = a[i][2] > a[i + 4][2] ? i : i + 4, w = b[i][2] > b[i + 4][2] ? i : i + 4; max = Math.max(max, Math.hypot(a[v][0] - b[w][0], a[v][1] - b[w][1])); } await warte(160); }
                await warte(700); const n = t.el.getAnimations({ subtree: true }).length; t.el.remove(); return [+max.toFixed(1), n]; })""")
            t.ok(s[0] < 4 and s[1] == 16, f"schnelle Wechsel springen nicht (höchstens {s[0]} px), danach läuft je Ebene genau eine Animation ({s[1]})")
            await plan({"chunks": R.words("Kurz und fertig.", 1)}); await sende("Kurz"); await pg.wait_for_function("!!document.querySelector('.denk-ende')", timeout=5000)
            t.ok(await ev("!!document.querySelector('.msg.bot.last .actions, .msg.bot:last-of-type .actions')"), "beim Ausklang stehen Text und Knöpfe schon da"); await pg.wait_for_timeout(1300)
            t.ok(await ev("document.querySelectorAll('.denk-ende, .msg .denk').length") == 0, "danach ist nichts übrig")

            print("Regenfeld")
            await ev("""src => { const f = window.fetch; window.fetch = async (u, o) => { const b = o?.body && String(u).includes('chat/completions') ? JSON.parse(o.body) : null;
                if (b?.modalities) { await new Promise((r) => setTimeout(r, 900)); if (window.__bildfehler) return new Response(JSON.stringify({ error: { message: 'kaputt' } }), { status: 400 }); return new Response(JSON.stringify({ choices: [{ message: { images: [{ image_url: { url: src } }] } }], usage: { cost: .03 } })); }
                return f(u, o); }; }""", await ev(PNG))
            bild = {"chunks": [{"tool_calls": [{"index": 0, "id": "b1", "function": {"name": "bild_erstellen", "arguments": json.dumps({"beschreibung": "a quiet mountain lake", "format": "4:3", "titel": "See"})}}]}], "finish": "tool_calls"}
            await plan(bild, {"chunks": R.words("Das Bild liegt unter der Antwort und zeigt einen See.", 1), "gap": 160}); await sende("Mal einen See"); await pg.wait_for_timeout(700)
            r = await ev("(() => { const f = document.querySelector('.regen.bild .rg-feld'), c = f?.querySelector('canvas'); return f && [c?.width > 0, +(f.clientWidth / f.clientHeight).toFixed(2)]; })()")
            t.ok(r == [True, 1.33], f"Bild: Regen im richtigen Format {r}")
            await pg.wait_for_timeout(1000)
            t.ok(await ev("!!document.querySelector('.regen.bild img') && !document.querySelector('.gen-img')"), "das Bild erscheint, während der Text noch schreibt")
            await R.idle(pg); await pg.wait_for_timeout(500)
            t.ok(await ev("[document.querySelectorAll('.regen').length, document.querySelectorAll('.gen-img').length]") == [0, 1], "am Ende steht die normale Bildkarte")
            await ev("window.__bildfehler = true"); await plan(bild, {"chunks": R.words("Das ging leider nicht.")}); await sende("Nochmal"); await R.idle(pg); await pg.wait_for_timeout(300)
            t.ok(await ev("document.querySelectorAll('.regen').length") == 0, "bei einem Fehler verschwindet der Platzhalter")
            code = "```widget\n<!-- Titel: Test -->\n" + "\n".join(f"<p>Zeile {i}</p>" for i in range(14)) + "\n<script>1</script>\n```"
            await plan({"chunks": R.words(code, 1), "gap": 45}); await sende("Zeig ein Widget"); await pg.wait_for_function("/· \\d+ Zeilen$/.test(document.querySelector('.regen.spaet .rg-text')?.textContent || '')", timeout=3000)
            t.ok(await ev("!!document.querySelector('.regen.spaet canvas') && /^Baut ein Widget · \\d+ Zeilen$/.test(document.querySelector('.regen .rg-text').textContent)"), "Widget: Regen mit Zeilenzähler")
            await R.idle(pg); await pg.wait_for_timeout(1500)
            h = await ev("document.querySelector('iframe.wdg').offsetHeight"); hs = await ev("JSON.parse(localStorage.getItem('yun.wh') || '{}')")
            t.ok(await ev("document.querySelectorAll('.regen').length") == 0 and h > 200 and h in hs.values(), f"Widget steht, Höhe {h} gemerkt")
            await pg.reload(); await pg.wait_for_timeout(1200)
            await ev("import('./state.js').then(({S}) => import('./seitenleiste.js').then(m => m.openChat(S.chats[0].id)))"); await pg.wait_for_timeout(60)
            t.ok(await ev("document.querySelector('iframe.wdg')?.style.height") == f"{h}px" and await ev("document.querySelector('iframe.wdg').loading") == "lazy", "beim Öffnen steht die Höhe sofort, geladen wird erst in der Nähe")

            print("Feste Auftragsadresse")
            await ev("""() => { localStorage.setItem('yun.bg', '1'); window.__w = []; window.__neu = true; const ende = () => new Response(JSON.stringify({ choices: [{ delta: { content: 'Hallo' } }] }) + '\\n' + JSON.stringify({ yun: 'end', state: 'done' }) + '\\n');
                window.fetch = async (u, o = {}) => { const p = new URL(u, location).pathname, h = new Headers(o.headers || {}); window.__w.push([o.method || 'GET', p.replace(/\\/job\\/\\w+/, '/job/ID'), h.has('x-yun-job') ? (h.get('x-yun-job') === 'wach' ? 'wach' : 'nr') : '']);
                  if (p === '/health') return new Response(JSON.stringify(window.__neu ? { ok: true, v: 2 } : { ok: true }));
                  if (p === '/job' && !window.__neu) return new Response('{"error":"ID fehlt."}', { status: 400 });
                  if (p === '/job' && h.get('x-yun-job') === 'wach') return new Response('{"ok":true}');
                  if (p.startsWith('/job')) return ende(); return new Response('{"chats":[],"next":0}'); }; }""")
            frage = "import('./api.js').then(async (m) => { let s = ''; await m.askBg({ model: 'x', messages: [] }, (j) => { s += j.choices[0].delta.content; }, new AbortController().signal, true, () => {}); return s; })"
            await ev("import('./worker.js').then(m => m.warm(true))"); await pg.wait_for_timeout(200); w = await ev("window.__w")
            t.ok(w == [["GET", "/health", ""], ["POST", "/job", "wach"]], f"Aufwärmen fragt die Fassung einmal und weckt dann die feste Adresse {w}")
            await ev("window.__w.length = 0"); s = await ev(frage); w = await ev("window.__w")
            t.ok(s == "Hallo" and w == [["POST", "/job", "nr"]], f"neuer Worker: immer dieselbe Adresse {w}")
            await ev("window.__neu = false; window.__w.length = 0"); s = await ev(frage); w = await ev("window.__w")
            t.ok(s == "Hallo" and [x[1] for x in w] == ["/job", "/job/ID"], f"älterer Worker: fällt von selbst zurück {w}")
            await ev("window.__w.length = 0"); s = await ev(frage); w = await ev("window.__w")
            t.ok(s == "Hallo" and [x[1] for x in w] == ["/job/ID"], "und bleibt danach beim alten Weg")
            t.ok(not errs, f"keine Fehler {errs[:2]}")
            await b.close()
        print("\nErgebnis:", "alles in Ordnung" if not t.fail else f"{t.fail} FEHLER"); return t.fail
    finally: srv.terminate()

if __name__ == "__main__": sys.exit(1 if asyncio.run(main()) else 0)
