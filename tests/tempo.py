"""Tempo und Ausfälle prüfen (ohne echte KI, ohne Kosten): Start python3 tests/tempo.py
PDF aus der letzten Antwort, Werkzeuge gleichzeitig, Merk-Marken, Ersatzmodell, Verdichten vorab, tote Verbindung."""
import asyncio, json, re, subprocess, sys, time
from playwright.async_api import async_playwright
import run as R

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8125"], cwd=R.ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(.8); t = R.T()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(); ctx = await b.new_context(viewport={"width": 402, "height": 874}, is_mobile=True, has_touch=True)
            await ctx.add_init_script(R.FAKE)
            async def no_csp(route):
                r = await route.fetch(); await route.fulfill(response=r, body=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", await r.text()))
            await ctx.route("**/index.html", no_csp)
            pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(R.URL); await pg.wait_for_timeout(2500)
            plan = lambda *x: pg.evaluate("p => window.__plan.push(...p)", list(x))
            calls = lambda: pg.evaluate("window.__calls.filter(c => c.max_tokens > 100)")

            print("PDF aus der letzten Antwort")
            TEXT = "# Schleifen\n\nEine Schleife wiederholt Code. " * 1 + "Satz mit Inhalt. " * 60 + "\n\n```widget\n<!-- Titel: X --><b>nur Bildschirm</b>\n```\n\nSchluss."
            await plan({"chunks": R.words(TEXT, 8), "gap": 1}, {"chunks": [{"content": "Titel"}]})
            await R.send(pg, "Erklär Schleifen"); await R.idle(pg)
            n0 = len(await calls())
            await plan({"chunks": [{"content": "Hier ist es."}, {"tool_calls": [{"index": 0, "id": "p1", "function": {"name": "pdf_erstellen", "arguments": json.dumps({"titel": "Schleifen", "letzte_antwort": True})}}]}], "finish": "tool_calls"})
            await R.send(pg, "Mach daraus ein PDF"); await R.idle(pg)
            got = await pg.evaluate("import('./state.js').then(({S}) => S.cur.messages.at(-1).pdf?.[0]?.text || '')")
            t.ok("Satz mit Inhalt." in got and got.endswith("Schluss."), "PDF enthält die ganze vorige Antwort, ohne dass das Modell sie neu schreibt")
            t.ok("nur Bildschirm" not in got, "Widgets bleiben draußen")
            t.ok(len(await calls()) == n0 + 1, "nur eine Runde")

            print("Werkzeuge gleichzeitig")
            r = await pg.evaluate("""async () => { const { converse } = await import('./agent.js'); const tool = (n, ms) => ({ def: { type: 'function', function: { name: n } }, run: () => new Promise((ok) => setTimeout(() => ok(n), ms)) });
              let round = 0, seen = null; const ask = async (body, on) => { if (round++ === 0) on({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'a', function: { name: 'a', arguments: '{}' } }, { index: 1, id: 'b', function: { name: 'b', arguments: '{}' } }] } }] }); else { seen = body.messages.filter((m) => m.role === 'tool').map((m) => m.content); on({ choices: [{ delta: { content: 'ok' } }] }); } };
              const t = performance.now(); await converse({ ask, body: { messages: [] }, tools: [tool('a', 400), tool('b', 300)], totals: {}, onChunk() {} }); return [Math.round(performance.now() - t), seen]; }""")
            t.ok(r[0] < 600, f"zwei Aufrufe mit 400 und 300 ms brauchen zusammen {r[0]} ms"); t.ok(r[1] == ["a", "b"], "Ergebnisse in der Reihenfolge der Aufrufe")

            print("Anbieter, Marken, Ersatz")
            c = (await calls())[-1]
            t.ok(c["provider"]["preferred_min_throughput"]["p50"] == 150 and "models" not in c, "DeepSeek: schnelle Anbieter bevorzugt, kein Ersatz nötig")
            t.ok(isinstance(c["messages"][0]["content"], str), "DeepSeek: keine Marken (merkt sich den Anfang selbst)")
            await pg.evaluate("import('./state.js').then(({S}) => { S.choice = 'sonnet'; })")
            await plan({"chunks": R.words("Kurze Antwort.", 1)}); await R.send(pg, "Und jetzt?"); await R.idle(pg); c = (await calls())[-1]
            t.ok(c["models"] == ["anthropic/claude-sonnet-5.6", "deepseek/deepseek-v4.1-flash-1214"], "Sonnet: DeepSeek springt bei Ausfall ein")
            m = c["messages"]; t.ok(m[0]["content"][-1].get("cache_control") and m[-1]["content"][0].get("cache_control") and all(isinstance(x["content"], str) for x in m[1:-1]), "Sonnet: Anleitung und Verlauf werden gemerkt")
            await pg.evaluate("""() => { const f = window.fetch; window.__alt = f; window.fetch = async (u, o) => { if (!String(u).includes('chat/completions')) return f(u, o); const e = new TextEncoder();
              return new Response(new ReadableStream({ start(c) { c.enqueue(e.encode('data: ' + JSON.stringify({ model: 'deepseek/deepseek-v4.1-flash-1214', choices: [{ delta: { content: 'Ersatz.' } }] }) + '\\n\\ndata: [DONE]\\n\\n')); c.close(); } })); }; }""")
            await R.send(pg, "Noch da?"); await R.idle(pg)
            t.ok("Sonnet ausgefallen, DeepSeek hat geantwortet" in await pg.evaluate("document.querySelector('.msg.bot:last-child .meta')?.textContent || ''"), "Ausfall steht in der Infozeile")
            await pg.evaluate("window.fetch = window.__alt; import('./state.js').then(({S}) => { S.choice = 'ds'; })")

            print("Verdichten vorab")
            await pg.evaluate("import('./seitenleiste.js').then(m => m.newChat())"); await pg.wait_for_timeout(200)
            await plan({"chunks": [{"content": "Hallo"}]}, {"chunks": [{"content": "Titel"}]}); await R.send(pg, "Start"); await R.idle(pg)
            await pg.evaluate("""import('./state.js').then(({S}) => { const c = S.cur; const old = []; for (let i = 0; i < 7; i++) old.push({ role: 'user', content: 'Frage ' + i, ts: 1 }, { role: 'assistant', content: 'Antwort ' + i, ts: 1 }); c.messages.unshift(...old); })""")
            n0 = len(await calls())
            await plan({"chunks": [{"content": "Letzte Antwort"}]}, {"chunks": [{"content": "Zusammenfassung: alles."}], "gap": 300})
            await R.send(pg, "Weiter so"); await R.idle(pg); await pg.wait_for_timeout(900)
            cs = (await calls())[n0:]
            up = await pg.evaluate("import('./state.js').then(({S}) => [S.cur.summary?.text, S.cur.summary?.upto, S.cur.ahead != null])")
            komp = ["Fasse den bisherigen Verlauf" in json.dumps(x, ensure_ascii=False) for x in cs]
            t.ok(komp == [False, True] and up == ["Zusammenfassung: alles.", 10, True], f"erst die Antwort, dann verdichten im Hintergrund {komp} {up}")
            n0 = len(await calls()); await plan({"chunks": [{"content": "Sofort"}]}); await R.send(pg, "Nächste Frage"); await R.idle(pg)
            cs = (await calls())[n0:]
            t.ok(len(cs) == 1 and "Zusammenfassung: alles." in json.dumps(cs[0], ensure_ascii=False) and len(cs[0]["messages"]) < 12, "die nächste Frage geht sofort raus, mit Zusammenfassung")
            t.ok(await pg.evaluate("import('./state.js').then(({S}) => S.cur.ahead == null && S.cur.messages.at(-1).squeezed === true)"), "Hinweiszeile „Chat komprimiert“ bleibt")

            print("Tote Verbindung")
            q = await ctx.new_page(); await q.clock.install(); await q.goto(R.URL); await q.clock.run_for(2500)
            await q.evaluate("""() => { window.__job = []; const e = new TextEncoder(), line = (s) => JSON.stringify({ choices: [{ delta: { content: s } }] }) + '\\n';
              window.fetch = async (u, o = {}) => { window.__job.push([o.method || 'GET', String(u).split('/job/')[1]?.replace(/^[a-z0-9]+/, 'ID')]);
                if (o.method === 'POST') return new Response(new ReadableStream({ start(c) { c.enqueue(e.encode(line('Hallo ') + line('du'))); } }));     // danach Stille, ohne Ende
                return new Response(line(' da.') + JSON.stringify({ yun: 'end', state: 'done' }) + '\\n'); };
              window.__out = ''; window.__fertig = false; import('./api.js').then((m) => m.askBg({ model: 'x', messages: [] }, (j) => { window.__out += j.choices[0].delta.content; }, new AbortController().signal)).then(() => { window.__fertig = true; }, (x) => { window.__fertig = String(x); }); }""")
            await q.clock.run_for(5000); early = await q.evaluate("[window.__out, window.__fertig]")
            await q.clock.run_for(32000); await q.wait_for_timeout(200); late = await q.evaluate("[window.__out, window.__fertig, window.__job]")
            t.ok(early == ["Hallo du", False] and late[0] == "Hallo du da." and late[1] is True, f"verbindet nach 30 s Stille neu und liest ab Zeile 2 weiter: {late[2]}")
            t.ok(not errs, f"keine Fehler {errs[:2]}")
            await b.close()
        print("\nErgebnis:", "alles in Ordnung" if not t.fail else f"{t.fail} FEHLER"); return t.fail
    finally: srv.terminate()

if __name__ == "__main__": sys.exit(1 if asyncio.run(main()) else 0)
