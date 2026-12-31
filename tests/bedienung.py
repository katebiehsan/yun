"""Bedienung von Yún 7 mit echten Berührungen prüfen: Eingabezeile, Stärke-Regler, Modellblatt, Sprechen (tippen, halten, verwerfen),
Seitenleiste (öffnen, ziehen, tippen, Vorschau) und die Figur. Start: python3 tests/bedienung.py (eigener Server auf Port 8129)"""
import asyncio, os, re, subprocess, sys, time
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import FAKE, ROOT, T

URL = "http://localhost:8129/index.html"
SPRACHE = r"""(() => { const f = window.fetch; window.fetch = async (u, o) => {
  if (String(u).includes("audio/transcriptions")) { window.__stt = (window.__stt || 0) + 1; await new Promise((r) => setTimeout(r, 300)); return new Response(JSON.stringify({ text: "Gesprochener Satz" }), { headers: { "content-type": "application/json" } }); }
  return f(u, o); }; })();"""

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8129"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(.8); t = T()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-gl=swiftshader", "--ignore-gpu-blocklist"])
            c = await b.new_context(viewport={"width": 402, "height": 874}, device_scale_factor=2, is_mobile=True, has_touch=True)
            await c.add_init_script(FAKE); await c.add_init_script(SPRACHE)
            async def no_csp(route):
                r = await route.fetch(); await route.fulfill(response=r, body=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", await r.text()))
            await c.route("**/index.html", no_csp)
            pg = await c.new_page(); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:200]))
            await pg.goto(URL); await pg.wait_for_timeout(2500)
            cdp = await c.new_cdp_session(pg); js, warte = pg.evaluate, pg.wait_for_timeout
            async def finger(art, x=None, y=None): await cdp.send("Input.dispatchTouchEvent", {"type": f"touch{art}", "touchPoints": [] if x is None else [{"x": x, "y": y}]})
            async def mitte(sel):
                r = await pg.locator(sel).first.bounding_box(); return r["x"] + r["width"] / 2, r["y"] + r["height"] / 2

            print("Eingabezeile")
            lage = "(() => { const a = document.getElementById('ph').getBoundingClientRect(), b = document.querySelector('.box').getBoundingClientRect(); return [Math.round(a.left + a.width / 2 - b.left - b.width / 2), Math.round(a.left - b.left), document.getElementById('ph').textContent] })()"
            r = await js(lage); t.ok(abs(r[0]) <= 1 and r[2] == "Nachricht senden", f"Platzhalter steht mittig ({r[0]} px daneben)")
            await pg.tap("#input"); await warte(600); r = await js(lage)
            t.ok(r[1] == 20 and await js("document.querySelector('.box').classList.contains('tall')"), f"angetippt gleitet er nach links ({r[1]} px)")
            await pg.fill("#input", "Hallo"); await warte(200)
            t.ok(await js("getComputedStyle(document.getElementById('ph')).opacity") == "0", "mit Text ist er weg")
            r = await js("[...document.querySelectorAll('#modelChip span')].map((s) => s.scrollWidth <= s.clientWidth + 1)")
            t.ok(all(r), "Modell, Fassung und Stärke passen neben die Tasten"); await pg.fill("#input", ""); await warte(100)

            print("Stärke-Regler und Modellblatt")
            await pg.tap("#modelChip"); await warte(450)
            stk = "(() => { const b = document.querySelector('.stk-b'), g = document.querySelector('.stk-griff').getBoundingClientRect(), f = document.querySelector('.stk-fuell').getBoundingClientRect(), r = b.getBoundingClientRect(); return [Math.round(g.left + g.width / 2 - r.left), Math.round(f.right - g.right), Math.round(r.width), Math.round(r.height), document.querySelector('.stk-n span').textContent] })()"
            r = await js(stk); t.ok(r[1] == 4 and r[3] == 72, f"öffnet mit einem Tipp, Fläche endet 4 px hinter dem Knopf {r}")
            x, y = await mitte(".stk-griff"); rr = await pg.locator(".stk-b").bounding_box(); ende = rr["x"] + rr["width"] - 36
            await finger("Start", x, y)
            for i in range(1, 9): await finger("Move", x + (ende - x) * i / 8, y); await warte(20)
            mit = await js(stk); await finger("End"); await warte(500); r = await js(stk)
            t.ok(mit[4] == "Hoch" and r[4] == "Hoch" and abs(r[0] - (r[2] - 36)) <= 1, f"ziehen bis Hoch, rastet am Ende ein {r}")
            t.ok(await js("localStorage.getItem('aql.effort')") == "high" and await js("document.getElementById('chipEff').textContent") == "Hoch", "die Stärke gilt sofort und ist gemerkt")
            await finger("Start", rr["x"] + rr["width"] / 2 + 14, y); await finger("End"); await warte(500); r = await js(stk)
            t.ok(r[4] == "Niedrig" and abs(r[0] - r[2] / 2) <= 1, f"Tipp neben die Mitte springt auf die Raste {r}")
            await finger("Start", ende, y); await finger("End"); await warte(400); await pg.tap(".stk-i"); await warte(500); r = await js(stk)
            t.ok(r[4] == "Niedrig" and abs(r[0] - r[2] / 2) <= 1, f"Zurück springt auf die Vorgabe {r}")
            r = await js("(() => { const m = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top + r.height / 2 }; return [m('.stk-b') - m('#modelChip'), innerHeight - document.querySelector('.stk-b').getBoundingClientRect().bottom] })()")
            t.ok(abs(r[0]) <= 1 or 0 <= r[1] <= 3, f"Bahn liegt auf dem Modell-Knopf, nicht unter dem Rand {r}")
            await finger("Start", 200, 300); await finger("End"); await warte(400)
            t.ok(await js("!document.querySelector('.stk,.stk-nebel,.fliegt') && document.activeElement.id === 'input'"), "Tipp daneben schließt, die Tastatur bleibt")
            x, y = await mitte("#modelChip"); await finger("Start", x, y); await warte(420)
            for i in range(1, 9): await finger("Move", x - 200 * i / 8, y); await warte(20)
            await finger("End"); await warte(450)
            t.ok((await js(stk))[4] == "Aus", "gehalten zieht derselbe Finger gleich weiter")
            await pg.tap(".stk-n"); await warte(600)
            t.ok(await js("[document.getElementById('pTitle').textContent, document.querySelectorAll('#pBody .opt').length, !!document.querySelector('.stk')]") == ["Modell auswählen", 4, False], "Tipp auf den Namen öffnet die Modelle")
            await pg.locator("#pBody .opt").nth(1).tap(); await warte(250)
            t.ok(await js("[...document.querySelectorAll('#pBody .opt')].map((o) => o.getAttribute('aria-pressed'))") == ["false", "true", "false", "false"] and await js("document.getElementById('chipName').textContent") == "Kimi", "Haken wandert, Modell ist gesetzt")
            await pg.locator("#pBody .opt").first.tap(); await pg.tap(".blatt-ok"); await warte(500)
            t.ok(await js("!document.body.classList.contains('psheet-open') && document.activeElement.id === 'input'"), "„Erledigt“ schließt, die Tastatur kommt zurück")
            await js("document.activeElement.blur()"); await warte(500)

            print("Modell-Knopf unter iOS")
            # iOS: Wird pointerdown abgefangen, kommt kein mousedown mehr an, der Fokus wechselt nach dem Loslassen aber trotzdem. Nur ein abgefangenes touchend verhindert das.
            await js("""(() => { let ab = false; window.__ios = true;
              addEventListener("pointerdown", (e) => { ab = false; setTimeout(() => { ab = e.defaultPrevented; }); }, true);
              addEventListener("touchend", (e) => { const a = document.activeElement; setTimeout(() => { if (window.__ios && ab && !e.defaultPrevented && !a.contains(e.target)) a.blur(); }, 1); }, true); })()""")
            async def tipp(x, y): await finger("Start", x, y); await warte(80); await finger("End"); await warte(500)
            await pg.tap("#input"); await warte(600)
            for lauf in (1, 2):
                await tipp(*await mitte("#modelChip"))
                t.ok(await js("!!document.querySelector('.stk') && document.activeElement.id === 'input'"), f"Tipp {lauf} öffnet die Stärke, die Tastatur bleibt")
                await tipp(200, 300)
                t.ok(await js("!document.querySelector('.stk,.stk-nebel,.fliegt') && document.activeElement.id === 'input'"), f"Tipp daneben {lauf} schließt sie, die Tastatur bleibt")
            await js("window.__ios = false; document.activeElement.blur()"); await warte(500)

            print("Sprechen")
            await pg.tap("#send"); await warte(1800)   # das Testmikrofon piept nur einmal je Sekunde
            t.ok(await js("document.querySelector('.box').classList.contains('rec') && !document.querySelector('.cwrap').classList.contains('halt')"), "antippen: freihändig")
            await pg.tap("#micBtn"); await warte(900)
            r = [await pg.input_value("#input"), await js("document.querySelectorAll('.msg.user').length")]
            t.ok(r == ["Gesprochener Satz", 0], f"Stopp: Text steht im Feld, nichts gesendet {r}")
            await pg.fill("#input", ""); await js("document.activeElement.blur()"); await warte(500)
            await js("p => window.__plan.push(p)", {"chunks": [{"content": "Verstanden."}]})
            x, y = await mitte("#send"); await finger("Start", x, y); await warte(1800)
            t.ok(await js("[document.getElementById('haltTxt').textContent, getComputedStyle(document.getElementById('haltTxt')).opacity]") == ["Zum Senden loslassen", "1"], "halten: Hinweis steht über der Zeile")
            await finger("End"); await warte(1500)
            t.ok(await js("[...document.querySelectorAll('.msg.user')].pop()?.textContent") == "Gesprochener Satz", "loslassen: gesendet")
            n = await js("window.__stt"); x, y = await mitte("#send"); await finger("Start", x, y); await warte(900); await finger("Move", x - 150, y); await warte(200)
            weg = await js("document.getElementById('haltTxt').textContent"); await finger("End"); await warte(700)
            t.ok(weg == "Zum Verwerfen loslassen" and await js("window.__stt") == n and await js("!document.querySelector('.box').classList.contains('rec')") and await pg.input_value("#input") == "", "nach links gezogen: verworfen, nichts abgeschrieben")
            x, y = await mitte("#send"); await finger("Start", x, y); await warte(330); await finger("End"); await warte(900)
            t.ok(await js("document.querySelector('.box').classList.contains('rec')"), "zu kurz gehalten: läuft freihändig weiter"); await pg.tap("#addBtn"); await warte(400)

            print("Figur bei 120 Bildern je Sekunde")
            r = await js("""async () => { const { createWesen } = await import('./wesen.js'), alt = window.requestAnimationFrame, z = [];
              const lauf = (hz) => { let n = 0, zeit = 1000, cb = null; window.requestAnimationFrame = (f) => { cb = f; return 1; };
                const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:0;top:0;width:20px;height:20px'; document.body.append(c); const w = createWesen(c, { art: 'fuenf' });
                const g = c.getContext('webgl'), d = g.drawArrays.bind(g); g.drawArrays = (...a) => { n++; d(...a); }; w.start();
                for (let i = 0; i < hz; i++) { const f = cb; cb = null; zeit += 1000 / hz; f?.(zeit); } w.stop(); w.destroy(); c.remove(); return n; };
              for (const hz of [60, 120]) z.push(lauf(hz)); window.requestAnimationFrame = alt; return z; }""")
            t.ok(all(58 <= n <= 61 for n in r), f"zeichnet bei 60 und bei 120 Hz gleich oft: {r} in einer Sekunde")
            print("Kamera")
            await js("""() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__gum = []; navigator.mediaDevices.getUserMedia = async (c) => { const n = { t: performance.now(), s: null }; window.__gum.push(n); await new Promise((r) => setTimeout(r, 1000)); return n.s = await g(c); };
              navigator.permissions.query = async () => ({ state: window.__darf || 'prompt' }); }""")
            menu = lambda i: js("i => document.querySelectorAll('.pop-menu button')[i].click()", i)
            await pg.tap("#addBtn"); await warte(300); t.ok(await js("window.__gum.length") == 0, "ohne Erlaubnis läuft im Plus-Menü nichts an"); await js("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"); await warte(300)
            await js("window.__darf = 'granted'"); await pg.tap("#addBtn"); await warte(700); t0 = await js("performance.now()"); await menu(0)
            await pg.wait_for_function("document.querySelector('.cam-shot') && !document.querySelector('.cam-shot').disabled"); r = await js("performance.now()") - t0
            t.ok(r < 800 and await js("window.__gum.length") == 1, f"Kamera läuft schon beim Menü an: Bild nach {round(r)} statt über 1000 ms")
            await warte(900); await js("document.querySelector('.cam-x').click()"); await warte(300); t.ok(await js("window.__gum[0].s.getTracks().every((x) => x.readyState === 'ended')"), "zu: Kamera ist aus")
            await pg.tap("#addBtn"); await warte(200); await menu(6); await warte(1400); t.ok(await js("window.__gum.length === 2 && window.__gum[1].s.getTracks().every((x) => x.readyState === 'ended') && !document.querySelector('.cam')"), "etwas anderes gewählt: vorgewärmte Kamera geht sofort wieder aus")
            await js("document.getElementById('pX').click()"); await warte(500)
            print("Seitenleiste")
            offen = "document.body.classList.contains('drawer-open')"
            await pg.tap("#menuBtn"); await warte(600)
            r = await js("[getComputedStyle(document.getElementById('main')).transform, getComputedStyle(document.getElementById('schleier')).backdropFilter, getComputedStyle(document.getElementById('schleier'), '::before').opacity, getComputedStyle(document.getElementById('drawer')).opacity, [...document.querySelectorAll('#dNav [data-nav]')].filter((b) => b.offsetParent).map((b) => b.dataset.nav).join()]")
            t.ok(r == ["none", "blur(24px)", "1", "1", "chat,yu,bereiche"], f"Seite bleibt stehen, wird unscharf und dunkel {r}")
            await finger("Start", 390, 500)
            for i in range(1, 7): await finger("Move", 390 - 30 * i, 500); await warte(16)
            await finger("End"); await warte(500); t.ok(not await js(offen), "nach links gewischt: zu")
            await finger("Start", 4, 400)
            for i in range(1, 9): await finger("Move", 4 + 32 * i, 400); await warte(16)
            r = await js("[parseFloat(document.getElementById('schleier').style.backdropFilter.slice(5)), new DOMMatrix(document.getElementById('dNav').style.transform).m41, document.querySelector('.d-bottom').style.transform]")
            t.ok(20 < r[0] < 24 and -60 < r[1] < 0 and r[2] == "", f"unterwegs: Unschärfe und Inhalt folgen dem Finger, die Knöpfe unten stehen {r}")
            await finger("End"); await warte(500); t.ok(await js(offen), "vom Rand gezogen: auf")
            x, y = await mitte(".d-row[data-id]"); await finger("Start", x, y); await warte(800); await finger("End"); await warte(300)
            t.ok(await js("document.querySelectorAll('.cm:not(.zu)').length") == 1, "Chat halten: Vorschau bleibt nach dem Loslassen offen")
            await finger("Start", 390, 40); await finger("End"); await warte(400)
            t.ok(await js("!document.querySelector('.cm')") and await js(offen), "Tipp daneben schließt nur die Vorschau")
            await finger("Start", 396, 600); await finger("End"); await warte(500); t.ok(not await js(offen), "Tipp neben die Leiste: zu")

            print("Von der Eingabezeile hochziehen")
            CHAT = "import('/state.js').then(({ S }) => S.cur?.id || null)"
            async def neu_auf():
                await js("""(async () => { const { S } = await import('/state.js'), l = await import('/seitenleiste.js'); S.chats = S.chats.filter((c) => c.id !== 'hz');
                    S.chats.push({ id: 'hz', ts: 1, title: 'Hochziehen', att: 1, files: [], messages: Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'Zeile ' + i, meta: i % 2 ? 'DeepSeek V4.1 Flash 1214 · 1 ct' : undefined, model: 'ds' })) }); l.openChat('hz') })()"""); await js("document.activeElement.blur()"); await warte(800)
            async def zieh(weg, los=True, y0=560, x=200):
                await finger("Start", x, y0)
                for i in range(1, 11): await finger("Move", x, y0 - weg * i / 10); await warte(16)
                await warte(120)
                r = await js("(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), n = q('.ph-neu'), p = q('#addBtn .ic-plus'); return [document.querySelector('#form .box').offsetHeight, Math.round(n.left - p.right), document.querySelector('#form .box').classList.contains('bereit')]; })()")
                if los: await finger("End"); await warte(600)
                return r
            zy = (await mitte("#form .box"))[1]
            await neu_auf(); ruhig = await js("document.querySelector('#form .box').offsetHeight")
            await zieh(300, y0=560); t.ok(await js(CHAT) == "hz", "im Verlauf am Chatende gezogen: nichts passiert")
            r = await zieh(150, y0=zy); t.ok(not r[2] and await js(CHAT) == "hz" and not await js("document.querySelector('#addBtn .ic-plus').style.transform") and await js("document.activeElement.id") != "input", "150 px (reichte früher): derselbe Chat, das Plus ist zurück, keine Tastatur")
            kante = await js("(() => { const r = document.querySelector('#form .box').getBoundingClientRect(); return [r.left + r.width * .2, r.left + r.width * .8, r.left + r.width * .3, r.left + r.width * .7] })()")
            for x in kante[:2]: await zieh(260, y0=zy, x=x); t.ok(await js(CHAT) == "hz", f"am Rand der Zeile begonnen (x {round(x)}): nichts passiert")
            for x in kante[2:]: await zieh(215, y0=zy, x=x); t.ok(await js(CHAT) is None, f"in der Mitte begonnen (x {round(x)}): neuer Chat"); await neu_auf()
            await js("document.getElementById('chat').scrollTop -= 200"); await warte(200); r = await zieh(215, y0=zy)
            t.ok(r[0] == ruhig and 5 <= r[1] <= 13 and r[2], f"das Plus steht neben „Neuer Chat“, die Zeile bleibt gleich hoch {r}")
            t.ok(await js(CHAT) is None and await js("document.activeElement.id") == "input" and not await js("document.getElementById('chat').style.translate"), "losgelassen: neuer Chat, gleich schreiben, auch mitten im Verlauf")
            await js("document.activeElement.blur()"); await warte(600); await zieh(260, y0=zy); t.ok(await js("!document.querySelector('.box.zieht') && document.activeElement.id !== 'input'"), "leerer Chat: nichts passiert")
            await neu_auf(); await js("Promise.all([import('/state.js'), import('/stream.js')]).then(([{ S }, m]) => { window.__job = S.cur; m.jobs.set(S.cur, { abort: { abort() { window.__ab = true; } } }); m.setBusy(); })"); await warte(200)
            await zieh(215, y0=zy); t.ok(await js(CHAT) is None and await js("import('/stream.js').then((m) => m.jobs.has(window.__job) && !window.__ab)"), "Antwort läuft noch: neuer Chat, die Antwort läuft weiter")
            await js("import('/stream.js').then((m) => { m.jobs.delete(window.__job); m.setBusy(); })")
            await neu_auf()
            await zieh(215, y0=zy); await neu_auf(); t.ok(not await js("document.body.classList.contains('typing')"), "nach einem Wischen auf der Zeile bleibt der Schreib-Zustand nicht hängen")
            await neu_auf(); r = await js("[...document.querySelectorAll('.msg.bot')].slice(-1).map((m) => { const a = m.querySelector('.actions button').getBoundingClientRect(), b = m.querySelector('.meta').getBoundingClientRect(); return Math.abs(a.top + a.height / 2 - b.top - b.height / 2) })[0]")
            t.ok(r <= 1, f"Modell steht in der Zeile der Knöpfe ({r} px)")
            await js("import('/seitenleiste.js').then((l) => l.newChat())"); await warte(300)

            print("Figur")
            r = await js("""(async () => { const m = await import('./wesen.js'), out = {}; const bild = (p) => { const c = document.createElement('canvas'); c.style.cssText = 'width:80px;height:80px;position:fixed'; document.body.append(c);
                const w = m.createWesen(c, { art: 'fuenf', still: true, ruhig: true }); w.pose({ t: 3, yaw: 0, pit: 0, rol: 0, y: 0, sq: 0, size: 1, lx: 0, ly: 0, w: 0, ...p }); const d = c.toDataURL(); w.destroy(); c.remove(); return d; };
                const ruhe = bild({}); for (const [n, p] of Object.entries({ blinzeln: { blink: 0 }, links: { wink: -1 }, rechts: { wink: 1 }, schlaf: { muede: 1 }, hinten: { dreh: .5 } })) out[n] = bild(p) !== ruhe;
                out.ganz = bild({ dreh: 1 }) === ruhe; return out; })()""")
            t.ok(all(r.values()), f"Blinzeln, Zwinkern, Schlaf und Drehung sind zu sehen, danach steht sie wie vorher {r}")
            t.ok(not errs, f"keine Konsolenfehler {errs}"); await b.close()
    finally:
        srv.terminate()
    print("Ergebnis:", "alles in Ordnung" if not t.fail else f"{t.fail} Fehler"); sys.exit(1 if t.fail else 0)

if __name__ == "__main__": asyncio.run(main())
