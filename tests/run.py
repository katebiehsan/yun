"""Abläufe von Yún im Headless-Browser prüfen (ohne echte KI, ohne Kosten).
Start: python3 tests/run.py  (startet selbst einen Server auf Port 8125)
Die Antworten des Modells werden im Browser vorgespielt (fetch auf chat/completions)."""
import asyncio, json, re, subprocess, sys, os, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "http://localhost:8125/index.html"

FAKE = r"""
(() => {
  if (window.top !== window) return;   // nur die App selbst, nicht Widgets
  localStorage.setItem('yun.worker','https://test.workers.dev'); localStorage.setItem('yun.token','test-token-0123456789'); localStorage.setItem('yun.bg','0'); localStorage.setItem('yun.sync','0'); localStorage.setItem('aql.think','0');
  const real = window.fetch;
  window.__calls = [];
  window.__plan = [];           // je Aufruf: {status, chunks:[delta...], finish, gap}
  window.fetch = async (url, opt) => {
    if (String(url).includes("api.firecrawl.dev")) {
      window.__fc = (window.__fc || []).concat([[String(url), JSON.parse(opt.body)]]);
      return new Response(JSON.stringify(String(url).endsWith("/scrape") ? { success: true, data: { markdown: "# Beispielseite\n\nInhalt der Seite." } } : { success: true, data: { web: [{ url: "https://a.de", title: "Treffer A", description: "Kurztext" }] } }), { headers: { "content-type": "application/json" } });
    }
    if (!String(url).includes("chat/completions")) {
      if (String(url).includes("openrouter") || String(url).includes("workers.dev")) return new Response('{"data":{}}', { headers: { "content-type": "application/json" } });
      return real(url, opt);
    }
    const body = JSON.parse(opt.body); window.__calls.push(body);
    const step = window.__plan.shift() || { chunks: [{ content: "Leer." }] };
    if (step.json) return new Response(JSON.stringify(step.json), { headers: { "content-type": "application/json" } });
    if (step.status && step.status !== 200) return new Response(JSON.stringify({ error: { message: "Testfehler" } }), { status: step.status });
    const enc = new TextEncoder(), gap = step.gap ?? 5;
    const stream = new ReadableStream({ async start(c) {
      for (const d of step.chunks) { await new Promise((r) => setTimeout(r, gap)); c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`)); }
      c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: step.finish || "stop" }], usage: { cost: 0.0001, completion_tokens: 10 } })}\n\ndata: [DONE]\n\n`));
      c.close();
    } });
    return new Response(stream, { headers: { "content-type": "text/event-stream" } });
  };
})();
"""

def words(t, n=3):
    w = t.split(" "); return [{"content": " ".join(w[i:i + n]) + (" " if i + n < len(w) else "")} for i in range(0, len(w), n)]

LONG = ("Erster Absatz mit etwas Text über Klassen.\n\nZweiter Absatz.\n\n```java\nclass A {\n\n  int x;\n}\n```\n\n"
        "- Punkt eins\n- Punkt zwei\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Überschrift\n\nLetzter Absatz am Ende.")

class T:
    def __init__(s): s.fail = 0
    def ok(s, cond, msg):
        print(("  ok   " if cond else "  FEHL ") + msg); s.fail += 0 if cond else 1

async def send(pg, text):
    await pg.fill("#input", text); await pg.press("#input", "Enter")

async def idle(pg, ms=8000):
    await pg.wait_for_function("!document.querySelector('.steps.live') && !document.body.classList.contains('busy')", timeout=ms)
    await pg.wait_for_timeout(300)

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8125"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8); t = T()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            await ctx.add_init_script(FAKE)
            # Playwright wertet Bedingungen per eval aus; die CSP der Seite (index.html) wird nur hier entfernt, die der Widgets bleibt
            async def no_csp(route):
                r = await route.fetch(); body = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", await r.text())
                await route.fulfill(response=r, body=body)
            await ctx.route("**/index.html", no_csp)
            pg = await ctx.new_page(); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
            pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:200]))
            pg.on("requestfailed", lambda r: print("   REQFAIL", r.url[:120], r.failure))
            await pg.goto(URL); await pg.wait_for_timeout(3300)

            print("Lange Antwort, schrittweise gezeichnet")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words(LONG, 2), "gap": 25})
            await send(pg, "Erklär Klassen")
            seen = False
            for _ in range(40):
                await pg.wait_for_timeout(100)
                if await pg.evaluate("!!document.querySelector('.msg.bot .sx-h:not(:empty)')"): seen = True; break
            t.ok(seen, "fertige Absätze stehen fest, nur der Rest wird neu gezeichnet")
            await idle(pg)
            final = await pg.evaluate("document.querySelectorAll('.msg.bot')[0].innerHTML")
            t.ok(".sx" not in final, "am Ende steht die normale Darstellung")
            t.ok(all(x in final for x in ["<pre>", "<table>", "<ul>", "Letzter Absatz"]), "Code, Tabelle, Liste und Schluss sind da")

            print("Neuversuch nach Serverfehler")
            await pg.evaluate("p => window.__plan.push(...p)", [{"status": 503}, {"chunks": words("Klappt beim zweiten Mal.")}])
            await send(pg, "Noch was"); await idle(pg)
            last = await pg.evaluate("[...document.querySelectorAll('.msg')].pop().innerText")
            t.ok("zweiten Mal" in last, "Antwort kommt nach einem leisen zweiten Versuch")
            t.ok(not await pg.evaluate("!!document.querySelector('.msg.error')"), "keine Fehlermeldung")

            print("Werkzeug mit Etappen-Anzeige")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "c1", "function": {"name": "skill_laden", "arguments": json.dumps({"name": "Nachbereitung"})}}]}], "finish": "tool_calls", "gap": 400},
                {"chunks": words("Skill ist geladen, los geht es."), "gap": 60}])
            await send(pg, "Bereite mir die Vorlesung nach")
            await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("!!document.querySelector('.steps.live')"), "Live-Zeile erscheint")
            await idle(pg)
            sm = await pg.evaluate("[...document.querySelectorAll('.msg.bot .steps summary')].map(x=>x.innerText)")
            t.ok(any("Schritte" in x for x in sm), f"Zusammenfassung über der Antwort: {sm}")

            print("Automatisch merken mit Rückgängig")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"content": "Alles klar, viel Erfolg in PG."}, {"tool_calls": [{"index": 0, "id": "m1", "function": {"name": "merken", "arguments": json.dumps({"ziel": "profil", "text": "Studiert Wirtschaftsinformatik in Bremen"})}}]}], "finish": "tool_calls"}])
            await send(pg, "Ich studiere WInf in Bremen"); await idle(pg)
            card = await pg.evaluate("document.querySelector('.memo.auto')?.innerText || ''")
            t.ok("Gemerkt" in card, f"Karte zeigt Gemerkt: {card[:60]!r}")
            calls = await pg.evaluate("window.__calls.length")
            mem = await pg.evaluate("new Promise(r=>{const q=indexedDB.open('aql-data');q.onsuccess=()=>{const g=q.result.transaction('kv').objectStore('kv').get('memory');g.onsuccess=()=>r(g.result)}})")
            t.ok("Wirtschaftsinformatik" in (mem or {}).get("profil", ""), "steht im Profil")
            await pg.click(".memo.auto .act-btn"); await pg.wait_for_timeout(400)
            mem = await pg.evaluate("new Promise(r=>{const q=indexedDB.open('aql-data');q.onsuccess=()=>{const g=q.result.transaction('kv').objectStore('kv').get('memory');g.onsuccess=()=>r(g.result)}})")
            t.ok("Wirtschaftsinformatik" not in (mem or {}).get("profil", ""), "Rückgängig entfernt die Zeile")
            sysmsg = await pg.evaluate("window.__calls[window.__calls.length-1].messages[0].content")
            t.ok("speichere es von dir aus" in sysmsg and "Schon abgelehnt" not in sysmsg, "Prompt: selbst merken, keine Ablehnungsliste")

            print("Gedächtnisdateien")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"content": "Notiert."}, {"tool_calls": [{"index": 0, "id": "f1", "function": {"name": "merken", "arguments": json.dumps({"ziel": "datei", "datei": "Fitness", "beschreibung": "Training und Ziele", "text": "Trainiert zweimal pro Woche"})}}]}], "finish": "tool_calls"},
                {"chunks": [{"tool_calls": [{"index": 0, "id": "r1", "function": {"name": "gedaechtnis_lesen", "arguments": json.dumps({"datei": "Fitness"})}}]}], "finish": "tool_calls"},
                {"chunks": words("Zweimal pro Woche.")}])
            await send(pg, "Ich trainiere zweimal die Woche"); await idle(pg)
            await send(pg, "Wie oft trainiere ich?"); await idle(pg)
            sysmsg = await pg.evaluate("window.__calls[window.__calls.length-1].messages[0].content")
            t.ok("- Fitness: Training und Ziele" in sysmsg and "Trainiert zweimal" not in sysmsg, "nur Name und Beschreibung im Prompt")
            res = await pg.evaluate("window.__calls[window.__calls.length-1].messages.filter(m=>m.role==='tool').map(m=>m.content).join('|')")
            t.ok("Trainiert zweimal" in res, "Inhalt kommt per gedaechtnis_lesen")

            print("Widget im abgeschotteten Rahmen")
            W = ("Hier zum Ausprobieren:\n\n```widget\n<p id=o>0</p><button id=b>Plus eins</button>\n<div style=\"height:180px\"></div>\n"
                 "<script>let n=0;b.onclick=()=>{o.textContent=++n};fetch('https://example.com').then(()=>document.body.dataset.net='offen',()=>document.body.dataset.net='zu');"
                 "try{parent.document.title}catch(e){document.body.dataset.aql='zu'}</script>\n```\n\nTipp auf den Knopf.")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "w1", "function": {"name": "widget_regeln", "arguments": "{}"}}]}], "finish": "tool_calls"},
                {"chunks": words(W, 2), "gap": 20}])
            await send(pg, "Zeig mir einen Zähler"); 
            wait_seen = False
            for _ in range(120):
                await pg.wait_for_timeout(25)
                st = await pg.evaluate("[...document.querySelectorAll('.msg.bot')].pop()?.innerHTML.slice(-300)")
                if "wdg-wait" in (st or ""): wait_seen = True; break
            if not wait_seen: print("    zuletzt:", st)
            t.ok(wait_seen, "während des Schreibens steht ein Platzhalter statt rohem Code")
            await idle(pg); await pg.wait_for_timeout(800)
            t.ok(await pg.evaluate("document.querySelectorAll('iframe.wdg').length") == 1, "ein Widget-Rahmen")
            h = await pg.evaluate("parseInt(document.querySelector('iframe.wdg').style.height)")
            t.ok(h and h > 200, f"Höhe passt sich an ({h}px)")
            fr = [f for f in pg.frames if f != pg.main_frame][0]
            await fr.click("#b"); await fr.click("#b")
            t.ok(await fr.evaluate("o.textContent") == "2", "Knopf im Widget funktioniert")
            t.ok(await fr.evaluate("document.body.dataset.net") == "zu", "kein Netz im Widget")
            t.ok(await fr.evaluate("document.body.dataset.aql") == "zu", "kein Zugriff auf Yún")
            sysmsg = await pg.evaluate("window.__calls[window.__calls.length-1].messages[0].content")
            t.ok("widget_regeln" in sysmsg and "Regeln für Widgets" not in sysmsg, "Regeln nur bei Bedarf, nicht im System-Prompt")

            print("Neu laden")
            await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            n = await pg.evaluate("document.querySelectorAll('.msg.bot').length")
            t.ok(n == 7, f"alle sieben Antworten sind wieder da ({n})")

            print("Modellwechsel-Zeile")
            await pg.evaluate("localStorage.setItem('aql.model','kimi')"); await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("Jetzt antwortet Kimi.")})
            await send(pg, "Und mit Kimi?"); await idle(pg)
            line = await pg.evaluate("[...document.querySelectorAll('.swl')].map(x=>x.innerText)")
            t.ok(line == ["Zu Kimi K3.1 Pro gewechselt"], f"Zeile beim Wechsel: {line}")
            await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            pos = await pg.evaluate("(()=>{const l=document.querySelector('.swl');return l && l.nextElementSibling.classList.contains('user') && l.nextElementSibling.innerText})()")
            t.ok(pos == "Und mit Kimi?", f"bleibt nach Neuladen vor der ersten Kimi-Frage ({pos})")
            await pg.evaluate("localStorage.setItem('aql.model','ds')")

            print("Mikrofon oder Senden")
            await pg.evaluate("document.querySelector('#input').value='';document.querySelector('#input').dispatchEvent(new Event('input'))"); await pg.wait_for_timeout(300)
            st = await pg.evaluate("(()=>{const o=(i)=>{const c=getComputedStyle(document.getElementById(i));return c.display!=='none'&&c.visibility!=='hidden'&&+c.opacity>.5?1:0};return [o('act'),o('send')]})()")
            t.ok(st == [0, 1], f"leer: ein Kreis, der Diktieren startet (Mikrofon-Zeile weg, Kreis da) ({st})")
            t.ok(await pg.evaluate("document.getElementById('send').getAttribute('aria-label')") == "Diktieren", "leer: Kreis heißt für Screenreader „Diktieren“, nicht „Senden“")
            await pg.fill("#input", "Hallo"); await pg.wait_for_timeout(400)
            st = await pg.evaluate("(()=>{const o=(i)=>{const c=getComputedStyle(document.getElementById(i));return c.display!=='none'&&c.visibility!=='hidden'&&+c.opacity>.5?1:0};return [o('micBtn'),o('send')]})()")
            t.ok(st == [1, 1], f"mit Text: Senden im Feld, Mikrofon bleibt ({st})")
            await pg.fill("#input", ""); await pg.wait_for_timeout(400)

            print("Plus-Menü")
            await pg.click("#addBtn"); await pg.wait_for_timeout(500)
            titles = await pg.evaluate("[...document.querySelectorAll('.pop-menu button span')].map(x=>x.innerText)")
            t.ok(titles == ["Kamera", "Fotos", "Dateien", "Projekt", "Konnektoren", "Skills", "Mehr"], f"Plus-Menü: {titles}")
            await pg.click(".pop-menu button:has-text('Projekt')"); await pg.wait_for_timeout(400)
            ic = await pg.evaluate("[document.getElementById('pTitle').textContent, document.querySelector('#pX use').getAttribute('href'), document.querySelectorAll('.pop').length]")
            t.ok(ic == ["Projekt", "#sf-xmark", 0], f"Projektwahl öffnet als Sheet, Popover zu ({ic})")
            await pg.click("#pX"); await pg.wait_for_timeout(400)
            await pg.click("#addBtn"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Mehr')"); await pg.wait_for_timeout(500)
            ic = await pg.evaluate("document.getElementById('pTitle').textContent")
            t.ok(ic == "Mehr", f"Mehr öffnet das Sheet ({ic})")
            await pg.click("#pBody .opt:has-text('Gedächtnis')"); await pg.wait_for_timeout(200)
            off = await pg.evaluate("[...document.querySelectorAll('#pBody .opt')].find(x=>x.innerText.includes('Gedächtnis')).getAttribute('aria-checked')")
            t.ok(off == "false", f"Gedächtnis für den Chat aus ({off})")
            foto = await pg.evaluate("""async()=>{const m=await import('./photo.js');const F=await import('./files.js');const c=document.createElement('canvas');c.width=300;c.height=200;const g=c.getContext('2d');g.fillStyle='#c33';g.fillRect(0,0,150,100);
              const b=await new Promise(r=>c.toBlob(r,'image/png'));const f=await m.photoToJpeg(new File([b],'IMG_1.png',{type:'image/png'}));
              const rec=await F.importFile(f,undefined,()=>{});const d=await F.openPdf(rec.docs[0].data);const url=await F.renderPage(d.pdf,1,100);d.task.destroy();
              return [f.name,f.type,rec.kind,rec.docs[0].pages[0].flag,url.startsWith('data:image/jpeg')]}""")
            t.ok(foto[1] == "image/jpeg" and foto[0].startswith("Foto ") and foto[2] == "foto" and foto[3] == "leer" and foto[4], f"Foto bleibt Foto: JPEG, Seite ungelesen, wieder als Bild renderbar ({foto})")

            print("Bild erzeugen")
            if await pg.evaluate("document.querySelector('#psheet')?.classList.contains('open') || !!document.querySelector('#pBody')?.children.length"):
                await pg.click("#pX"); await pg.wait_for_timeout(500)
            png = await pg.evaluate("(()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.fillStyle='#c33';g.fillRect(0,0,640,360);return c.toDataURL('image/png')})()")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "b1", "function": {"name": "bild_erstellen", "arguments": json.dumps({"beschreibung": "a red cat on a sofa", "format": "16:9", "titel": "Rote Katze"})}}]}], "finish": "tool_calls"},
                {"json": {"choices": [{"message": {"images": [{"type": "image_url", "image_url": {"url": png}}]}}], "usage": {"cost": 0.034}}},
                {"chunks": words("Hier ist dein Bild.")}])
            n0 = await pg.evaluate("window.__calls.length")
            await send(pg, "Mal mir eine rote Katze"); await idle(pg)
            gen = await pg.evaluate("window.__calls.slice(%d)" % n0)
            t.ok(len(gen) == 3 and gen[1].get("model") == "google/gemini-nano-banana-3" and gen[1].get("modalities") == ["image", "text"] and gen[1].get("stream") is False and gen[1]["image_config"]["aspect_ratio"] == "16:9", f"Bildanfrage: Modell, Modalitäten, ohne Stream, 16:9 ({[c.get('model') for c in gen]})")
            card = await pg.evaluate("(()=>{const i=document.querySelector('.msg.bot:last-of-type .gen-img img');return i?[i.src.startsWith('data:image/jpeg'),i.alt]:null})()")
            t.ok(card and card[0] and card[1] == "Rote Katze", f"Bild liegt unter der Antwort ({card})")
            await pg.click(".msg.bot:last-of-type .gen-img"); await pg.wait_for_timeout(400)
            iv = await pg.evaluate("!!document.querySelector('.iv.on .iv-img')")
            t.ok(iv, "Tippen öffnet die Vollansicht")
            await pg.click(".iv .pv-x"); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("!document.querySelector('.iv')"), "Schließen entfernt sie")
            meta = await pg.evaluate("document.querySelector('.msg.bot:last-of-type .meta')?.innerText || ''")
            t.ok("3,4" in meta or "3.4" in meta, f"Kosten des Bildes stehen im Meta ({meta[-60:]!r})")

            print("PDF mit Bild")
            await pg.evaluate("document.getElementById('dNew').click()"); await pg.wait_for_timeout(500)
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "b2", "function": {"name": "bild_erstellen", "arguments": json.dumps({"beschreibung": "a red cat on a sofa", "titel": "Rote Katze"})}}]}], "finish": "tool_calls"},
                {"json": {"choices": [{"message": {"images": [{"type": "image_url", "image_url": {"url": png}}]}}], "usage": {"cost": 0.034}}},
                {"chunks": words("Hier ist dein Bild.")}])
            await send(pg, "Mal mir eine rote Katze"); await idle(pg)
            await pg.wait_for_timeout(2500)
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "p1", "function": {"name": "pdf_erstellen", "arguments": json.dumps({"titel": "Katzenbericht", "inhalt": "# Katzenbericht\n\nDie Katze sitzt auf dem Sofa und schaut aus dem Fenster.\n\n![Die rote Katze](bild:1)\n\nEnde des Berichts."})}}]}], "finish": "tool_calls"},
                {"chunks": words("Das PDF ist fertig.")}])
            await send(pg, "Mach daraus ein PDF mit dem Bild"); await idle(pg)
            sysmsg = await pg.evaluate("window.__calls.slice(-2)[0].messages[0].content")
            t.ok("1 = Rote Katze" in sysmsg, "Bildliste steht in den Hinweisen")
            pdfmsg = await pg.evaluate("(()=>{const c=window.__calls.slice(-1)[0].messages;return c[c.length-1].content})()")
            t.ok("ist erstellt" in pdfmsg, f"PDF-Werkzeug meldet Erfolg ({pdfmsg[:80]!r})")
            await pg.click(".msg.bot:last-of-type .act-btn"); await pg.wait_for_selector(".pv.on canvas", timeout=15000)
            await pg.wait_for_timeout(1200)
            red = await pg.evaluate("(()=>{const c=document.querySelector('.pv-page');const g=c.getContext('2d');const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>170&&d[i+1]<90&&d[i+2]<90)n++;return n})()")
            t.ok(red > 5000, f"Das Bild steht im PDF (rote Pixel: {red})")
            await pg.click(".pv-x"); await pg.wait_for_timeout(400)

            print("Firecrawl")
            await pg.wait_for_timeout(2500)
            await pg.evaluate("localStorage.setItem('aql.fc','fc-test1234567890abcdef')")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "w1", "function": {"name": "seite_lesen", "arguments": json.dumps({"url": "https://example.org/artikel"})}}]}], "finish": "tool_calls"},
                {"chunks": words("Die Seite handelt von einem Beispiel.")}])
            await send(pg, "Lies https://example.org/artikel"); await idle(pg)
            names = await pg.evaluate("window.__calls.slice(-2)[0].tools.map(x=>x.function?.name).filter(Boolean)")
            t.ok("seite_lesen" in names and "web_recherche" in names, f"Werkzeuge mit Schlüssel da ({names})")
            fc = await pg.evaluate("window.__fc")
            t.ok(fc and fc[0][0].endswith("/v2/scrape") and fc[0][1]["url"] == "https://example.org/artikel", f"Firecrawl-Aufruf {fc}")
            tm = await pg.evaluate("(()=>{const c=window.__calls.slice(-1)[0].messages;return c[c.length-1].content})()")
            t.ok("Inhalt der Seite" in tm and tm.startswith("Quelle:"), f"Ergebnis geht zurück ans Modell ({tm[:50]!r})")
            await pg.evaluate("localStorage.removeItem('aql.fc'); window.__plan.push({chunks:[{content:'ok'}]})")
            await send(pg, "Nur eine Frage"); await idle(pg)
            names = await pg.evaluate("(window.__calls.slice(-1)[0].tools||[]).map(x=>x.function?.name)")
            t.ok("seite_lesen" not in names, "ohne Schlüssel keine Firecrawl-Werkzeuge")

            errs = [x for x in errs if "example.com" not in x]   # gewollt: Widget-Test prüft, dass Netz gesperrt ist
            t.ok(not errs, f"keine Konsolenfehler {errs}")
            await b.close()
    finally:
        srv.terminate()
    print("Ergebnis:", "alles in Ordnung" if not t.fail else f"{t.fail} Fehler")
    sys.exit(1 if t.fail else 0)

if __name__ == "__main__": asyncio.run(main())
