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
  localStorage.setItem('yun.worker','https://test.workers.dev'); localStorage.setItem('yun.token','test-token-0123456789'); localStorage.setItem('yun.bg','0'); localStorage.setItem('yun.sync','0'); localStorage.setItem('aql.think','0'); localStorage.setItem('yun.tag','1'); if (!localStorage.getItem('yun.lernen')) localStorage.setItem('yun.lernen','0');
  const real = window.fetch;
  window.__calls = [];
  window.__plan = [];           // je Aufruf: {status, chunks:[delta...], finish, gap}
  window.fetch = async (url, opt) => {
    if (String(url).includes("api.firecrawl.dev")) {
      window.__fc = (window.__fc || []).concat([[String(url), JSON.parse(opt.body)]]);
      return new Response(JSON.stringify(String(url).endsWith("/scrape") ? { success: true, data: { markdown: "# Beispielseite\n\nInhalt der Seite." } } : { success: true, data: { web: [{ url: "https://a.de", title: "Treffer A", description: "Kurztext" }] } }), { headers: { "content-type": "application/json" } });
    }
    if (String(url).includes("/or/embeddings")) {   // Attrappe: gleiche Themen, gleiche Richtung
      const inp = JSON.parse(opt.body).input; window.__emb = (window.__emb || 0) + inp.length;
      return new Response(JSON.stringify({ data: inp.map((t, index) => { const v = new Array(1024).fill(0.01); v[/miete|wohnung|schimmel/i.test(t) ? 0 : /java|klasse/i.test(t) ? 1 : 2] = 1; return { index, embedding: v }; }) }), { headers: { "content-type": "application/json" } });
    }
    if (!String(url).includes("chat/completions")) {
      if (String(url).includes("openrouter") || String(url).includes("workers.dev")) return new Response('{"data":{}}', { headers: { "content-type": "application/json" } });
      return real(url, opt);
    }
    const body = JSON.parse(opt.body);
    /* Verdichten im Hintergrund (nach der Antwort) zählt hier nicht als Aufruf, wenn kein Schritt dafür geplant ist */
    if (!window.__plan.length && String(body.messages?.[0]?.content).startsWith("Fasse den bisherigen Verlauf")) return new Response('data: {"choices":[{"delta":{"content":"Kurzfassung."}}]}\n\ndata: [DONE]\n\n', { headers: { "content-type": "text/event-stream" } });
    window.__calls.push(body);
    const step = window.__plan.shift() || { chunks: [{ content: "Leer." }] };
    if (step.json) return new Response(JSON.stringify(step.json), { headers: { "content-type": "application/json" } });
    if (step.status && step.status !== 200) return new Response(JSON.stringify({ error: { message: "Testfehler" } }), { status: step.status });
    const enc = new TextEncoder(), gap = step.gap ?? 5;
    const stream = new ReadableStream({ async start(c) {
      let dead = false; opt.signal?.addEventListener("abort", () => { dead = true; try { c.error(new DOMException("Aborted", "AbortError")); } catch {} });
      for (const d of step.chunks) { if (dead) return; await new Promise((r) => setTimeout(r, gap)); if (dead) return; c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`)); }
      if (step.cut) return c.close();   // Verbindung endet ohne Abschluss
      c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: step.finish || "stop" }], usage: step.usage || { cost: 0.0001, completion_tokens: 10 } })}\n\ndata: [DONE]\n\n`));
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
            b = await p.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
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

            print("Mehrere Termine in einer Antwort, unmögliches Datum")
            def rufe(liste): return {"chunks": [{"tool_calls": [{"index": i, "id": f"k{i}", "function": {"name": n, "arguments": json.dumps(x)}} for i, (n, x) in enumerate(liste)]}], "finish": "tool_calls"}
            KV = "k => import('/db.js').then((m) => m.getKv(k)).then((l) => (l || []).length)"
            await pg.evaluate("p => window.__plan.push(...p)", [rufe([("termin_anlegen", {"titel": f"T{i}", "datum": f"2027-01-0{i + 1}"}) for i in range(5)] + [("termin_anlegen", {"titel": "Falsch", "datum": "2027-02-31"}), ("frist_anlegen", {"titel": "F1", "datum": "2027-01-08"}), ("frist_anlegen", {"titel": "F2", "datum": "2027-01-09"})]), {"chunks": words("Eingetragen.")}])
            await send(pg, "Trag das ein"); await idle(pg)
            t.ok(await pg.evaluate(KV, "termine") == 5, "alle fünf Termine gespeichert, der 31.02. nicht")
            t.ok(await pg.evaluate(KV, "fristen") == 2, "beide Fristen gespeichert")
            await pg.evaluate("import('/db.js').then((m) => Promise.all([m.setKv('termine', []), m.setKv('fristen', [])]))")

            print("Seite ansehen")
            strom = b"BT /F1 12 Tf 20 100 Td (Die Abbildung zeigt den Verlauf von Kosten und Erloesen in Abhaengigkeit von der Menge, siehe unten.) Tj ET 20 20 m 180 90 l S"
            pdf = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length " + str(len(strom)).encode() + b">>stream\n" + strom + b"\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"
            t.ok(not await pg.evaluate("window.__calls.some((b) => (b.tools || []).some((x) => x.function?.name === 'seite_ansehen'))"), "ohne Unterlagen geht das Werkzeug nicht mit")
            await pg.set_input_files("#fileIn", files=[{"name": "Folien.pdf", "mimeType": "application/pdf", "buffer": pdf}]); await pg.wait_for_timeout(1500)
            ab = await pg.evaluate("window.__calls.length")
            await pg.evaluate("p => window.__plan.push(...p)", [rufe([("seite_ansehen", {"datei": "Folien.pdf", "seite": 1, "frage": "Wohin geht die Linie?"}), ("seite_ansehen", {"datei": "Folien.pdf", "seite": 7, "frage": "Was steht da?"})]), {"chunks": words("Die Linie steigt.")}, {"chunks": words("Sie steigt nach rechts.")}])
            await send(pg, "Wie verläuft die Linie?"); await idle(pg)
            neue = await pg.evaluate("n => window.__calls.slice(n)", ab)
            blick = [b for b in neue if "haiku" in b["model"]]
            t.ok(len(blick) == 1 and "Wohin geht die Linie?" in blick[0]["messages"][0]["content"][0]["text"] and blick[0]["messages"][0]["content"][1]["image_url"]["url"].startswith("data:image/jpeg"), "Haiku bekommt genau die eine Seite als Bild mit der Frage")
            zurueck = [m["content"] for b in neue for m in b["messages"] if m["role"] == "tool"]
            t.ok(any("Die Linie steigt." in x for x in zurueck) and any("gibt es nicht" in x for x in zurueck), f"Ergebnis und falsche Seite gehen zurück ans Modell {zurueck}")
            await pg.evaluate("import('/seitenleiste.js').then((m) => m.newChat?.())"); await pg.wait_for_timeout(500)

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
            vorher = await pg.evaluate("window.__calls.length")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words(W, 2), "gap": 20})
            await send(pg, "Zeig mir einen Zähler"); 
            wait_seen = False
            for _ in range(120):
                await pg.wait_for_timeout(25)
                st = await pg.evaluate("[...document.querySelectorAll('.msg.bot')].pop()?.innerHTML.slice(-300)")
                if "regen" in (st or ""): wait_seen = True; break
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
            t.ok("Sprache svg" in sysmsg and "Sprache widget" in sysmsg and await pg.evaluate("window.__calls.length") == vorher + 1, "Regeln stehen in der Frage: nur eine Runde bis zum Widget")

            print("Neu laden")
            await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            n = await pg.evaluate("document.querySelectorAll('.msg.bot').length")
            t.ok(n == 7, f"alle sieben Antworten sind wieder da ({n})")

            print("Modellwechsel-Zeile")
            await pg.evaluate("localStorage.setItem('aql.model','sonnet')"); await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("Jetzt antwortet Sonnet.")})
            await send(pg, "Und mit Sonnet?"); await idle(pg)
            line = await pg.evaluate("[...document.querySelectorAll('.swl')].map(x=>x.innerText)")
            t.ok(line == ["Zu Sonnet 5.6 gewechselt"], f"Zeile beim Wechsel: {line}")
            await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            pos = await pg.evaluate("(()=>{const l=document.querySelector('.swl');return l && l.nextElementSibling.classList.contains('user') && l.nextElementSibling.innerText})()")
            t.ok(pos == "Und mit Sonnet?", f"bleibt nach Neuladen vor der ersten Sonnet-Frage ({pos})")
            await pg.evaluate("localStorage.setItem('aql.model','ds')"); await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)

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
            meta = await pg.evaluate("document.querySelector('.msg.bot:last-of-type .meta')?.textContent || ''")
            t.ok("3,4" in meta or "3.4" in meta, f"Kosten des Bildes stehen beim Antippen im Meta ({meta[-60:]!r})")

            print("PDF mit Bild")
            await pg.evaluate("document.getElementById('dNew').click()"); await pg.wait_for_timeout(500)
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "b2", "function": {"name": "bild_erstellen", "arguments": json.dumps({"beschreibung": "a red cat on a sofa", "titel": "Rote Katze"})}}]}], "finish": "tool_calls"},
                {"json": {"choices": [{"message": {"images": [{"type": "image_url", "image_url": {"url": png}}]}}], "usage": {"cost": 0.034}}},
                {"chunks": words("Hier ist dein Bild.")}])
            await send(pg, "Mal mir eine rote Katze"); await idle(pg)
            await pg.wait_for_timeout(2500)
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "p1", "function": {"name": "pdf_erstellen", "arguments": json.dumps({"titel": "Katzenbericht", "inhalt": "# Katzenbericht\n\nDie Katze sitzt auf dem Sofa und schaut aus dem Fenster.\n\n![Die rote Katze](bild:1)\n\nEnde des Berichts."})}}]}], "finish": "tool_calls"}])
            await send(pg, "Mach daraus ein PDF mit dem Bild"); await idle(pg)
            sysmsg = await pg.evaluate("window.__calls.slice(-1)[0].messages[0].content")
            t.ok("1 = Rote Katze" in sysmsg, "Bildliste steht in den Hinweisen")
            pdfmsg = await pg.evaluate("[...document.querySelectorAll('.msg.bot')].pop().innerText")
            t.ok("Das PDF liegt bereit" in pdfmsg, "PDF ist ohne zweite Runde fertig")
            await pg.click(".msg.bot:last-of-type .act-btn"); await pg.wait_for_selector(".pv.on canvas", timeout=15000)
            await pg.wait_for_timeout(1200)
            red = await pg.evaluate("(()=>{const c=document.querySelector('.pv-page canvas');const g=c.getContext('2d');const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>170&&d[i+1]<90&&d[i+2]<90)n++;return n})()")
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

            print("Karteikarten im Chat")
            os.makedirs("/tmp/shots", exist_ok=True)
            await pg.evaluate("document.getElementById('dbgp2')?.remove()")   # Testknöpfe aus main verdecken sonst die Bildschirmfotos
            deck = {"stapel": "VL 6 Rekursion", "karten": [{"frage": "Was ist ein Basisfall?", "antwort": "Der Fall, in dem die Rekursion ohne neuen Aufruf endet.", "tipp": "Denk an das Ende."},
                    {"frage": "Welche Ausgabe hat `f(3)`?", "antwort": "6", "optionen": ["3", "6", "9"], "richtig": [1]}]}
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("Hier sind die Karten.\n```karten\n" + json.dumps(deck, ensure_ascii=False) + "\n```\nZwei Karten.", 4)})
            await send(pg, "Mach mir Karteikarten"); await idle(pg); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("!!document.querySelector('.kdeck .kt-face')"), "Karten erscheinen im Chat")
            kv = "k => new Promise(r=>{const q=indexedDB.open('aql-data');q.onsuccess=()=>{const g=q.result.transaction('kv').objectStore('kv').get(k);g.onsuccess=()=>r(g.result)}})"
            cards = await pg.evaluate(kv, "karten")
            t.ok(len(cards or []) == 2, f"in der Kartei gespeichert ({len(cards or [])})")
            t.ok("In der Kartei" in await pg.evaluate("document.querySelector('.kdeck .kt-state')?.innerText || ''"), "Hinweis „In der Kartei“")
            await pg.screenshot(path="/tmp/shots/1-chat-karten.png")
            await pg.eval_on_selector(".kdeck .kt-face", "e => e.click()"); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("!!document.querySelector('.kdeck .kt-a')"), "Aufdecken zeigt die Antwort")
            await pg.eval_on_selector(".kdeck .kt-btn.p", "e => e.click()"); await pg.wait_for_timeout(400)
            cards = await pg.evaluate(kv, "karten")
            c0 = [c for c in cards if c["f"].startswith("Was ist")][0]
            t.ok(c0.get("box") == 2 and c0.get("due"), f"Gewusst: neue Karte in Fach 2, Wiedervorlage ({c0.get('box')}, {c0.get('due')})")
            await pg.eval_on_selector(".kdeck .kt-opt >> nth=1", "e => e.click()"); await pg.eval_on_selector(".kdeck .kt-link", "e => e.click()"); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("!!document.querySelector('.kdeck .kt-opt.ok') && !document.querySelector('.kdeck .kt-btn.p').disabled"), "Multiple Choice: richtige Wahl markiert, Gewusst frei")
            t.ok(await pg.evaluate("document.querySelectorAll('.kdeck .kt-acts .kt-btn').length") == 4, "Vier Noten: Nochmal, Schwer, Gut, Leicht")
            t.ok("Tage" in await pg.evaluate("document.querySelector('.kdeck .kt-acts')?.innerText || ''") or "Tag" in await pg.evaluate("document.querySelector('.kdeck .kt-acts')?.innerText || ''"), "Wiedervorlage steht auf den Knöpfen")
            cards = await pg.evaluate(kv, "karten")
            c0 = [c for c in cards if c["f"].startswith("Was ist")][0]
            t.ok(c0.get("rv") and c0["rv"][0][1] == 3, f"Protokoll: Note Gut steht im Verlauf ({c0.get('rv')})")
            await pg.eval_on_selector(".kdeck .kt-opt >> nth=1", "e => e.click()") if False else None
            await pg.eval_on_selector(".kdeck .kt-acts .kt-btn >> nth=3", "e => e.click()"); await pg.wait_for_timeout(400)
            cards = await pg.evaluate(kv, "karten")
            c1 = [c for c in cards if c["f"].startswith("Welche Ausgabe")][0]
            t.ok(c1.get("box") == 3, f"Leicht: neue Karte in Fach 3 ({c1.get('box')})")
            await pg.eval_on_selector(".kdeck .kt-ic[aria-label^='Letzte'], .kdeck .kt-link", "e => e.click()"); await pg.wait_for_timeout(400)
            cards = await pg.evaluate(kv, "karten")
            c1 = [c for c in cards if c["f"].startswith("Welche Ausgabe")][0]
            t.ok(not c1.get("box") and not c1.get("rv"), f"Zurück nimmt die Note samt Protokoll zurück ({c1.get('box')}, {c1.get('rv')})")
            await pg.evaluate("window.__plan.push({chunks:[{content:'Gern.'}]})"); await send(pg, "Danke"); await idle(pg)
            calls = await pg.evaluate("window.__calls.slice(-1)[0].messages[0].content")
            t.ok("Codeblock mit der Sprache karten" in calls, "Anleitung für Karten steht im System-Prompt")

            print("Kalender über das Modell")
            today = time.strftime("%Y-%m-%d")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "t1", "function": {"name": "termin_anlegen", "arguments": json.dumps({"titel": "PG – Übung", "datum": today, "beginn": "00:00", "ende": "23:59"})}},
                                            {"index": 1, "id": "t2", "function": {"name": "frist_anlegen", "arguments": json.dumps({"titel": "Übungsblatt 7", "datum": today, "zeit": "23:59"})}}]}], "finish": "tool_calls"},
                {"chunks": words("Eingetragen.")}])
            await send(pg, "Trag mir heute PG ein und die Frist"); await idle(pg)
            tm, fr = await pg.evaluate(kv, "termine"), await pg.evaluate(kv, "fristen")
            t.ok(len(tm or []) == 1 and tm[0]["title"] == "PG – Übung", "Termin steht im Kalender")
            t.ok(len(fr or []) == 1 and fr[0]["titel"] == "Übungsblatt 7", "Frist ist angelegt")

            print("Tag-Tab")
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('tag'))"); await pg.wait_for_timeout(120)
            await pg.wait_for_timeout(600)
            t.ok(await pg.evaluate("document.getElementById('vTitle').textContent") == "Tag", "Titel Tag")
            t.ok(await pg.evaluate("(() => { const e = document.querySelector('.tg-ev.jetzt'); return !!e && e.innerText.includes('PG – Übung') && e.innerText.includes('noch ') && !!e.querySelector('.tg-lauf i'); })()"), "laufender Termin steht oben, mit Restzeit und Balken")
            t.ok("Übungsblatt 7" in await pg.evaluate("document.querySelector('.tg-fr')?.innerText || ''"), "nächste Frist steht da")
            t.ok(await pg.evaluate("document.querySelectorAll('.u-day').length") == 7, "Wochenleiste mit 7 Tagen")
            t.ok(await pg.evaluate("[...document.querySelectorAll('.u-day i')].every(i => !i.textContent)"), "Wochenleiste ohne Zahlen")
            await pg.screenshot(path="/tmp/shots/2-tag.png")
            korb = "async () => (await (await import('./db.js')).getKv('tag'))?.todos || []"
            async def tippen(text):
                await pg.fill("#tgInput", text); await pg.press("#tgInput", "Enter"); await pg.wait_for_timeout(700)
            await pg.fill("#tgInput", "Abgabe Test bis Montag"); await pg.wait_for_timeout(200)
            t.ok(await pg.evaluate("document.getElementById('tgKindTxt').textContent.startsWith('Frist ·')"), "Schreibleiste erkennt die Frist schon beim Tippen")
            await pg.screenshot(path="/tmp/shots/2a-leiste.png")
            await pg.click("#tgSwap"); await pg.wait_for_timeout(100)
            t.ok(await pg.evaluate("document.getElementById('tgKindTxt').textContent") == "Notiz", "Als Notiz lässt sich die Erkennung abwählen")
            await pg.fill("#tgInput", "")
            await tippen("Kaffee mit Ali heute 23:30")
            t.ok(any(x["title"] == "Kaffee mit Ali" and x["start"] == "23:30" for x in await pg.evaluate(kv, "termine")), "Termin aus der Leiste steht im Kalender")
            await pg.eval_on_selector(".toast button", "e => e.click()"); await pg.wait_for_timeout(400)
            t.ok(not any(x["title"] == "Kaffee mit Ali" for x in await pg.evaluate(kv, "termine")), "Rückgängig nimmt ihn zurück")
            await tippen("Milch kaufen"); await tippen("Brot holen")
            t.ok([x["t"] for x in await pg.evaluate(korb)][:2] == ["Brot holen", "Milch kaufen"], "Notizen werden angelegt")
            await pg.screenshot(path="/tmp/shots/2-tag-notizen.png")
            await pg.eval_on_selector(".tg-todo", "e => e.click()"); await pg.wait_for_timeout(120)
            t.ok(await pg.evaluate("document.querySelector('.tg-todo').getAttribute('aria-pressed')") == "true", "Haken sitzt")
            await pg.screenshot(path="/tmp/shots/2-haken.png")
            t.ok(await pg.evaluate("document.querySelector('.tg-box').getBoundingClientRect().width") < 30, "Kästchen bleibt quadratisch")
            await pg.wait_for_timeout(900)
            t.ok(await pg.evaluate("document.querySelectorAll('.tg-todo').length") == 1, "Abgehaktes verlässt die Liste")
            await pg.eval_on_selector(".toast button", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.querySelectorAll('.tg-todo').length") == 2, "Rückgängig holt es zurück")
            await pg.eval_on_selector(".tg-todo", "e => e.click()"); await pg.wait_for_timeout(900)
            t.ok(await pg.evaluate("document.querySelector('.tg-fit').getAttribute('aria-expanded')") == "false" and await pg.evaluate("document.querySelector('.tg-fold').inert"), "Fitness ist zugeklappt")
            await pg.eval_on_selector(".tg-fit", "e => e.click()"); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("document.querySelectorAll('.tg-ex').length") == 17 and "Glute Bridges" in await pg.evaluate("document.getElementById('vBody').textContent"), "Fitness: Mein Plan mit 17 Übungen")
            await pg.screenshot(path="/tmp/shots/2b-tag-fitness.png", full_page=False)
            await pg.eval_on_selector(".tg-ex", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.querySelector('.tg-timer').classList.contains('on') && /Pause · 0:(59|60)|Pause · 1:00|Pause · 0:5/.test(document.querySelector('.tg-timer strong').textContent)"), "Haken startet den 60-Sekunden-Timer")
            await pg.eval_on_selector(".tg-timer", "e => e.click()")
            t.ok(not await pg.evaluate("document.querySelector('.tg-timer').classList.contains('on')"), "Timer lässt sich abbrechen")
            # Fitness-Karte: Satz für Satz
            karte = "[document.querySelector('.tg-fit strong').textContent, document.querySelector('.tg-n').textContent, document.querySelectorAll('.tg-dots i.on').length, document.querySelector('.tg-go').textContent]"
            vorher = await pg.evaluate(karte)
            t.ok(vorher[1:] == ["2 von 17", 0, "Satz 1 erledigt"], f"Karte folgt dem Haken in der Liste {vorher}")
            await pg.eval_on_selector(".tg-go", "e => e.click()"); await pg.wait_for_timeout(300)
            t.ok((await pg.evaluate(karte))[2:] == [1, "Satz 2 erledigt"] and "Kurz atmen" in await pg.evaluate("document.querySelector('.tg-rest').textContent"), "Satz zählt und die Pause läuft")
            await pg.eval_on_selector(".tg-dots", "e => e.click()")
            t.ok((await pg.evaluate(karte))[2:] == [0, "Satz 1 erledigt"] and "Danach" in await pg.evaluate("document.querySelector('.tg-rest').textContent"), "Punkte antippen nimmt den Satz zurück")
            for _ in range(3): await pg.eval_on_selector(".tg-go", "e => e.click()")
            await pg.wait_for_timeout(700)
            nachher = await pg.evaluate(karte)
            t.ok(nachher[0] != vorher[0] and nachher[1:3] == ["3 von 17", 0], f"Nach 3 Sätzen kommt die nächste Übung {nachher}")
            await pg.eval_on_selector(".tg-rest", "e => e.click()")
            await pg.screenshot(path="/tmp/shots/2b2-tag-karte.png")
            await pg.evaluate("document.getElementById('vBody').scrollTo?.(0,0)")
            t.ok(not await pg.evaluate("!!document.querySelector('.tg-q')"), "Kein Zitat mehr")
            await pg.eval_on_selector(".u-day:not(.now)", "e => e.click()"); await pg.wait_for_timeout(350)
            t.ok(await pg.evaluate("document.querySelector('.u-day:not(.now)').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.u-day[aria-pressed=true]').length === 1 && document.querySelector('.tg-plan').innerText.includes('Nichts geplant') && !document.querySelector('.tg-dat').textContent.startsWith('Heute') && !document.body.classList.contains('psheet-open')"), "Tag antippen zeigt dessen Einträge darunter")
            await pg.screenshot(path="/tmp/shots/2f-peek.png", full_page=False)
            await pg.eval_on_selector(".u-day:not(.now)", "e => e.click()"); await pg.wait_for_timeout(200)
            t.ok(await pg.evaluate("document.querySelector('.u-day.now').getAttribute('aria-pressed') === 'true' && document.querySelector('.tg-dat').textContent.startsWith('Heute') && !!document.querySelector('.tg-ev.jetzt')"), "Nochmal antippen führt zurück zu heute")
            await pg.click('.tg-kn[aria-label="Neuer Termin"]'); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.body.classList.contains('psheet-open')"), "Plus öffnet einen neuen Termin für den gewählten Tag")
            await pg.evaluate("document.body.classList.remove('psheet-open')"); await pg.wait_for_timeout(300)
            # Wischen an einem To-do: Knöpfe erscheinen, Löschen entfernt die Zeile
            box = await pg.evaluate("(() => { const r = document.querySelector('.tg-todo').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; })()")
            cdp = await pg.context.new_cdp_session(pg)
            async def touch(kind, x, y):
                await cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y}] if kind != "touchEnd" else []})
            await pg.eval_on_selector(".tg-todo", "e => e.scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200)
            box = await pg.evaluate("(() => { const r = document.querySelector('.tg-todo').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; })()")
            x0 = box[0] + box[2] - 40; y0 = box[1]
            await touch("touchStart", x0, y0)
            for i in range(1, 9): await touch("touchMove", x0 - i * 18, y0); await pg.wait_for_timeout(16)
            await touch("touchEnd", 0, 0); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("document.querySelectorAll('.swb').length") == 2 and await pg.evaluate("new DOMMatrix(getComputedStyle(document.querySelector('.tg-todo')).transform).m41") < -100, "Wischen: Zeile gleitet, zwei Knöpfe dahinter")
            await pg.screenshot(path="/tmp/shots/2c-tag-wischen.png")
            await pg.eval_on_selector(".swb.danger", "e => e.click()"); await pg.wait_for_timeout(600)
            t.ok("Milch kaufen" not in await pg.evaluate("document.getElementById('vBody').innerText"), "Wischen: Löschen entfernt die Notiz")
            # Erledigtes und Papierkorb
            await pg.evaluate("document.getElementById('korbBtn').click()"); await pg.wait_for_timeout(600)
            t.ok("Brot holen" in await pg.evaluate("document.getElementById('pBody').innerText"), "Archiv zeigt Erledigtes")
            await pg.screenshot(path="/tmp/shots/6-archiv.png")
            await pg.evaluate("[...document.querySelectorAll('#pBody .opt')].find(b => b.textContent.includes('Papierkorb')).click()"); await pg.wait_for_timeout(600)
            t.ok("Milch kaufen" in await pg.evaluate("document.getElementById('pBody').innerText"), "Papierkorb zeigt Gelöschtes")
            await pg.screenshot(path="/tmp/shots/6b-korb.png")
            await pg.eval_on_selector("#pBody .opt", "e => e.click()"); await pg.wait_for_timeout(300)
            await pg.evaluate("[...document.querySelectorAll('.pop-menu button')].find(b => b.textContent.includes('Wiederherstellen')).click()"); await pg.wait_for_timeout(600)
            t.ok("Milch kaufen" in [x["t"] for x in await pg.evaluate(korb)] and "Der Papierkorb ist leer" in await pg.evaluate("document.getElementById('pBody').innerText"), "Wiederherstellen legt die Notiz zurück")
            await pg.evaluate("document.body.classList.remove('psheet-open')"); await pg.wait_for_timeout(300)
            await pg.evaluate("document.getElementById('view').scrollTo(0, 99999)"); await pg.wait_for_timeout(300)
            await pg.screenshot(path="/tmp/shots/2b-tag-unten.png")
            await pg.evaluate("document.getElementById('view').scrollTo(0, 0)")
            await pg.eval_on_selector('.tg-kn[aria-label="Monat öffnen"]', "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.querySelectorAll('#pBody .k-day').length") >= 28, "Monatsansicht öffnet")
            await pg.screenshot(path="/tmp/shots/3-monat.png")
            await pg.eval_on_selector("#pBody .k-day.now", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.querySelectorAll('#pBody .k-day.now u').length") >= 2, "Tagesform: Striche für Termin und Frist")
            t.ok("PG – Übung" in await pg.evaluate("document.getElementById('pBody').innerText"), "Unter dem Monat stehen die Einträge des gewählten Tags")
            await pg.screenshot(path="/tmp/shots/4-tag.png")
            await pg.evaluate("document.body.classList.remove('psheet-open')"); await pg.wait_for_timeout(300)

            await pg.evaluate("(async () => { const d = await import('./dienste.js'); d.kal.openEvent(d.kal.termine()[0].id); })()"); await pg.wait_for_timeout(600)
            weg = "[...document.querySelectorAll('#pBody .opt')].find(b => b.textContent.includes('Termin löschen'))"
            await pg.evaluate(f"{weg}.click()"); await pg.wait_for_timeout(300)
            await pg.evaluate("document.querySelector('#pBody .opt.confirm, #pBody .opt.armed')?.click() ?? [...document.querySelectorAll('#pBody .opt')].find(b => b.textContent.includes('Nochmal'))?.click()"); await pg.wait_for_timeout(600)
            bin = await pg.evaluate(kv, "papierkorb")
            t.ok(not await pg.evaluate(kv, "termine") and any(x["art"] == "termin" for x in bin or []), "Gelöschter Termin liegt im Papierkorb")
            await pg.eval_on_selector(".toast button", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(len(await pg.evaluate(kv, "termine") or []) == 1, "Rückgängig holt den Termin zurück")
            await pg.evaluate("document.body.classList.remove('psheet-open')"); await pg.wait_for_timeout(300)

            print("Notiz ändern, neuer Eintrag, Backup, iPad")
            await pg.fill("#tgInput", "Alte Notiz"); await pg.press("#tgInput", "Enter"); await pg.wait_for_timeout(150)
            await pg.screenshot(path="/tmp/shots/2d-neu.png")
            t.ok(await pg.evaluate("document.querySelector('.tg-todo').getAnimations().length > 0 && !document.querySelector('.tg-fly')"), "Neuer Eintrag blendet an seinem Platz ein")
            await pg.wait_for_timeout(600)
            await pg.eval_on_selector(".tg-todo", "e => e.scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200)
            box = await pg.evaluate("(() => { const r = document.querySelector('.tg-todo').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; })()")
            x0 = box[0] + box[2] - 40
            await touch("touchStart", x0, box[1])
            for i in range(1, 9): await touch("touchMove", x0 - i * 18, box[1]); await pg.wait_for_timeout(16)
            await touch("touchEnd", 0, 0); await pg.wait_for_timeout(400)
            await pg.eval_on_selector(".swb:not(.danger)", "e => e.click()"); await pg.wait_for_timeout(300)
            await pg.fill("#tgInput", "Neue Fassung bis Montag"); await pg.press("#tgInput", "Enter"); await pg.wait_for_timeout(500)
            t.ok((await pg.evaluate(korb) or [{}])[0].get("t") == "Neue Fassung bis Montag", "Bearbeiten ändert die Notiz und macht keine Frist daraus")
            fremd = {"app": "yun", "v": 3, "chats": [],
                     "termine": [{"id": "bk1", "title": "Aus dem Backup", "date": "2099-01-02", "allDay": True, "start": "", "end": "", "cal": "claude", "ts": 1}],
                     "tag": {"todos": [{"id": "bkn", "t": "Notiz aus dem Backup", "done": True, "doneAt": 1, "ts": 1}], "fit": {}},
                     "papierkorb": [{"id": "bkp", "art": "notiz", "items": [{"id": "bkx", "t": "weg", "ts": 1}], "weg": int(time.time() * 1000)}]}
            await pg.set_input_files("#bkFile", files=[{"name": "yun-backup.json", "mimeType": "application/json", "buffer": json.dumps(fremd).encode()}])
            await pg.wait_for_timeout(1000)
            t.ok(await pg.evaluate("(async () => (await import('./dienste.js')).kal.termine().some(x => x.id === 'bk1'))()"), "Backup: Kalender kennt die geladenen Termine sofort")
            t.ok(any(x["id"] == "bkn" for x in await pg.evaluate(korb)) and any(x["id"] == "bkp" for x in await pg.evaluate(kv, "papierkorb")), "Backup: Notizen und Papierkorb kommen mit")
            await pg.evaluate("(async () => { const d = await import('./dienste.js'); const k = await import('./db.js'); const t = await k.getKv('termine'); await k.setKvQuiet('termine', t.filter(x => x.id !== 'bk1')); })()")
            await pg.set_viewport_size({"width": 1180, "height": 820}); await pg.wait_for_timeout(600)
            await pg.screenshot(path="/tmp/shots/2e-ipad.png")
            await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(600)

            print("Übernahme aus Second Brain")
            sb = {"app": "Second Brain", "daten": {
                "modules": {"PG": {"titel": "Programmieren", "kuerzel": "PG", "semester": 1, "aktiv": True}, "MA": {"titel": "Mathematik", "kuerzel": "MA", "semester": 1}},
                "modules/PG/cards": {"c1": {"frage": "Was ist eine Schleife?", "antwort": "Wiederholung", "tipp": "for"}, "c2": {"frage": "Was macht break?", "antwort": "beendet die Schleife"}},
                "modules/PG/progress": {"c1": {"box": 3, "faellig": "2020-01-01", "gewusst": 2}},
                "modules/MA/cards": {}, "modules/MA/progress": {},
                "events": {"e1": {"title": "VL: Mathe", "date": today, "allDay": False, "start": "08:00", "end": "10:00", "cal": "claude"}, "e2": {"title": "Zahnarzt", "date": today, "allDay": False, "start": "18:00", "end": "19:00", "cal": "privat"}},
                "fristen": {"f1": {"titel": "Blatt 8", "datum": "2099-01-05", "zeit": "09:00", "modul": "MA"}}, "notizen": {"n1": {"text": "x"}}}}
            await pg.evaluate("document.body.classList.add('sheet-open')")
            await pg.set_input_files("#bkFile", files=[{"name": "Second-Brain-Sicherung.json", "mimeType": "application/json", "buffer": json.dumps(sb).encode()}])
            await pg.wait_for_timeout(1200)
            msg = await pg.evaluate("document.getElementById('bkState').textContent")
            t.ok("Aus Second Brain: 2 Module, 2 Karten, 2 Termine und 1 Frist" in msg, f"Meldung: {msg}")
            pr = await pg.evaluate(kv, "projects")
            t.ok(sorted(x["uni"]["kz"] for x in pr if x.get("uni")) == ["MA", "PG"], "Module sind Uni-Projekte")
            cards = await pg.evaluate(kv, "karten")
            sbc = [c for c in cards if c["id"].startswith("sb")]
            t.ok(len(sbc) == 2 and any(c.get("box") == 3 for c in sbc), "Karten mit Lernstand übernommen")
            await pg.evaluate("document.body.classList.remove('sheet-open')")
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('projects'))"); await pg.wait_for_timeout(700)
            mods = await pg.evaluate("[...document.querySelectorAll('.view .prow strong')].map(x=>x.textContent)")
            t.ok("Programmieren" in mods and "Mathematik" in mods, f"Module stehen als normale Projekte in der Liste: {mods}")
            await pg.screenshot(path="/tmp/shots/5-projekte-module.png", full_page=False)
            await pg.evaluate("[...document.querySelectorAll('.view .prow')].find(b => b.querySelector('strong').textContent === 'Mathematik').click()"); await pg.wait_for_timeout(700)
            zeilen = await pg.evaluate("[...document.querySelectorAll('#pBody strong')].map(x=>x.textContent)")
            t.ok(zeilen[:3] == ["Nachbereiten", "Kartei", "Fristen"], f"Projekt mit Lernfunktionen: {zeilen[:4]}")
            kacheln = await pg.evaluate("[...document.querySelectorAll('#pBody .tile span')].map(x=>x.textContent)")
            t.ok(kacheln == ["Anweisung", "Dateien", "Gedächtnis"], f"Kacheln: {kacheln}")
            await pg.screenshot(path="/tmp/shots/11-modul.png")
            await pg.eval_on_selector("#pX", "e => e.click()"); await pg.wait_for_timeout(600)
            t.ok(await pg.evaluate("document.body.dataset.tab") == "projects", "Zurück führt in die Projekte")
            await pg.evaluate("[...document.querySelectorAll('.view .prow')].find(b => b.querySelector('strong').textContent === 'Programmieren').click()"); await pg.wait_for_timeout(700)
            await pg.screenshot(path="/tmp/shots/9-projekt.png")
            await pg.evaluate("[...document.querySelectorAll('#pBody .opt')].find(b => b.querySelector('strong')?.textContent === 'Kartei').click()"); await pg.wait_for_timeout(700)
            await pg.screenshot(path="/tmp/shots/10-kartei.png")
            await pg.evaluate("document.body.classList.remove('psheet-open')"); await pg.wait_for_timeout(300)
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('tag'))"); await pg.wait_for_timeout(700)
            await pg.eval_on_selector(".u-big", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("!!document.querySelector('#pBody .kt-face')"), "Fällige Karten üben öffnet eine Runde")
            await pg.screenshot(path="/tmp/shots/6-ueben.png")
            await pg.evaluate("document.body.classList.remove('psheet-open')"); await pg.wait_for_timeout(300)

            print("Artefakte: Widgets lauffähig")
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('artifacts'))"); await pg.wait_for_timeout(600)
            t.ok(await pg.evaluate("!document.getElementById('vMore').hidden"), "Menü-Knopf oben auf Artefakte")
            await pg.screenshot(path="/tmp/shots/7-artefakte.png")
            await pg.click("#vMore"); await pg.wait_for_timeout(400)
            items = await pg.evaluate("[...document.querySelectorAll('.pop-menu button')].map(x=>x.textContent.trim())")
            t.ok(items[:2] == ["Raster", "Liste"] and "Neuer Ordner" in items and any(x.startswith("Filtern") for x in items) and any(x.startswith("Sortieren") for x in items) and "Auswählen" in items, f"Artefakte-Menü: {items}")
            await pg.screenshot(path="/tmp/shots/7b-menue.png")
            await pg.evaluate("[...document.querySelectorAll('.pop-menu button')].find(x=>x.textContent.startsWith('Filtern')).click()"); await pg.wait_for_timeout(500)
            chips = await pg.evaluate("[...document.querySelectorAll('.pop-menu button')].map(x=>x.textContent.trim())")
            t.ok(chips == ["Alle", "Karten", "Widgets", "Texte", "Code"], f"Filter: {chips}")
            await pg.evaluate("[...document.querySelectorAll('.pop-menu button')].find(x=>x.textContent.trim()==='Widgets').click()"); await pg.wait_for_timeout(400)
            rows = await pg.evaluate("[...document.querySelectorAll('#vBody .opt')].length")
            t.ok(rows >= 1, f"Widget-Zeile da ({rows})")
            if rows:
                await pg.eval_on_selector("#vBody .opt", "e => e.click()"); await pg.wait_for_timeout(1200)
                t.ok(await pg.evaluate("!!document.querySelector('#pBody iframe.art-frame.wdg')"), "Widget öffnet lauffähig")
                await pg.screenshot(path="/tmp/shots/8-widget.png")
                await pg.evaluate("document.body.classList.remove('psheet-open')")
            await pg.eval_on_selector("[data-tab=chat]", "e => e.click()"); await pg.wait_for_timeout(300)

            print("Projekte wie in Claude")
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('projects'))"); await pg.wait_for_timeout(600)
            await pg.click("#vAdd"); await pg.wait_for_timeout(500)
            await pg.fill("#pBody input", "Masterarbeit zur Prozessmodellierung mit sehr langem Namen"[:40]); await pg.press("#pBody input", "Enter"); await pg.wait_for_timeout(800)
            fab = await pg.evaluate("(()=>{const f=document.getElementById('pFab'),r=f.getBoundingClientRect();return [!f.hidden, getComputedStyle(f).opacity, document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#pFab')!==null]})()")
            t.ok(fab == [True, "1", True], f"Plus-Knopf auf der Projektseite ({fab})")
            await pg.screenshot(path="/tmp/shots/20-projekt-neu.png")
            await pg.click("#pActs .pact[aria-label=Anpinnen]"); await pg.wait_for_timeout(500)
            t.ok([x for x in await pg.evaluate(kv, "projects") if x.get("pinned")] != [], "Anpinnen gespeichert")
            await pg.click("#pBody .tile:has-text('Anweisung')"); await pg.wait_for_timeout(600)
            await pg.fill("#pBody textarea", "Antworte knapp."); await pg.click("#pX"); await pg.wait_for_timeout(700)
            pr = await pg.evaluate(kv, "projects")
            t.ok(any(x.get("instruction") == "Antworte knapp." for x in pr), "Anweisung beim Zurückgehen gesichert")
            await pg.click("#pBody .tile:has-text('Dateien')"); await pg.wait_for_timeout(600)
            await pg.screenshot(path="/tmp/shots/21-dateien.png")
            await pg.click("#pX"); await pg.wait_for_timeout(600)
            await pg.click("#pBody .tile:has-text('Gedächtnis')"); await pg.wait_for_timeout(600)
            await pg.screenshot(path="/tmp/shots/22-gedaechtnis.png")
            await pg.click("#pX"); await pg.wait_for_timeout(600)
            await pg.click("#pX"); await pg.wait_for_timeout(700)
            t.ok("Angepinnt" in await pg.evaluate("document.querySelector('.view').innerText"), "Liste zeigt Angepinnt")
            t.ok(await pg.evaluate("document.getElementById('pFab').hidden || getComputedStyle(document.getElementById('pFab')).opacity === '0'"), "Plus-Knopf ist nach dem Schließen weg")
            await pg.screenshot(path="/tmp/shots/23-projektliste.png")
            await pg.click("#vBody .prow"); await pg.wait_for_timeout(700)
            await pg.click("#pActs .pact[aria-label=Mehr]"); await pg.wait_for_timeout(400)
            menu = await pg.evaluate("[...document.querySelectorAll('.pop-menu button span')].map(x=>x.innerText)")
            t.ok(menu == ["Details bearbeiten", "Archivieren", "Löschen"], f"Menü: {menu}")
            await pg.screenshot(path="/tmp/shots/24-menue.png")
            await pg.click(".pop-menu button:has-text('Details')"); await pg.wait_for_timeout(600)
            await pg.screenshot(path="/tmp/shots/25-details.png")
            await pg.click("#pX"); await pg.wait_for_timeout(600)
            await pg.click("#pActs .pact[aria-label=Mehr]"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Archivieren')"); await pg.wait_for_timeout(800)
            v = await pg.evaluate("document.querySelector('.view').innerText")
            t.ok("Archiviert · 1" in v and "Angepinnt" not in v, "Archivieren: unten eingeklappt, nicht mehr angepinnt")
            await pg.screenshot(path="/tmp/shots/26-archiv.png")
            await pg.click(".view .u-fold summary"); await pg.click(".view .u-fold .prow"); await pg.wait_for_timeout(700)
            await pg.click("#pActs .pact[aria-label=Mehr]"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Wiederherstellen')"); await pg.wait_for_timeout(700)
            t.ok(not [x for x in await pg.evaluate(kv, "projects") if x.get("archived")], "Wiederhergestellt")
            vorher = len(await pg.evaluate(kv, "projects"))
            await pg.click("#pActs .pact[aria-label=Mehr]"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Löschen')"); await pg.wait_for_timeout(600)
            await pg.screenshot(path="/tmp/shots/27-loeschen.png")
            await pg.click("#pBody .opt.danger"); await pg.wait_for_timeout(800)
            t.ok(len(await pg.evaluate(kv, "projects")) == vorher - 1, "Löschen nach Rückfrage")

            print("Kamera unter dem Eingabefeld")
            await pg.eval_on_selector("[data-tab=chat]", "e => e.click()"); await pg.wait_for_timeout(500)
            await pg.fill("#input", "Was steht auf dem Blatt?"); await pg.evaluate("document.activeElement.blur()")
            n0 = await pg.evaluate("document.querySelectorAll('#files .att').length")
            await pg.click("#addBtn"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Kamera')"); await pg.wait_for_timeout(1500)
            st = await pg.evaluate("(()=>{const v=document.querySelector('.cam video'),b=document.querySelector('.box').getBoundingClientRect(),c=document.querySelector('.cam').getBoundingClientRect(),o=document.querySelector('.cam-t').getBoundingClientRect();return [!!v&&v.videoWidth>0, o.top>=b.bottom, c.bottom<=innerHeight, document.querySelector('.cam-shot').disabled]})()")
            t.ok(st == [True, True, True, False], f"Kamera läuft unter dem Feld ({st})")
            await pg.screenshot(path="/tmp/shots/28-kamera.png")
            async def griff(dy):
                x, y = await pg.evaluate("(()=>{const r=document.querySelector('.cam-grab').getBoundingClientRect();return [r.x+r.width/2,r.y+10]})()")
                await pg.mouse.move(x, y); await pg.mouse.down()
                for i in range(10): await pg.mouse.move(x, y + dy * (i + 1) / 10); await pg.wait_for_timeout(12)
                await pg.wait_for_timeout(150); await pg.mouse.up(); await pg.wait_for_timeout(600)
                return await pg.evaluate("(()=>{const r=document.querySelector('.cam').getBoundingClientRect(),o=document.querySelector('.cam-t').getBoundingClientRect();return [Math.round(o.top),Math.round(innerHeight-r.bottom)]})()")
            voll = await pg.evaluate("(()=>{const f=document.querySelector('.cam').getBoundingClientRect(),v=document.querySelector('.cam video'),r=v.getBoundingClientRect();return [r.left<=f.left+1&&r.right>=f.right-1, Math.abs(r.width/r.height-v.videoWidth/v.videoHeight)<.01]})()")
            t.ok(voll == [True, True], f"Kamerabild deckt die Fläche und hat die Form des Stroms ({voll})")
            klein = await pg.evaluate("Math.round(document.querySelector('.cam-t').getBoundingClientRect().top)")
            hoch = await griff(-500); runter = await griff(260)
            t.ok(hoch[0] < 80 and hoch[1] == 0 and runter[0] == klein, f"Griff hoch füllt den Bildschirm, runter wird klein ({hoch}, {runter}, {klein})")
            await pg.evaluate("window.__tracks = document.querySelector('.cam video').srcObject.getTracks()")
            await pg.click(".cam-shot"); await pg.wait_for_timeout(2000)
            st = await pg.evaluate("[!!document.querySelector('.cam'), window.__tracks.every(x=>x.readyState==='ended'), document.querySelectorAll('#files .att').length, document.getElementById('input').value]")
            t.ok(st == [False, True, n0 + 1, "Was steht auf dem Blatt?"], f"Foto hängt am Chat, Kamera ist aus, Entwurf bleibt ({st})")
            await pg.screenshot(path="/tmp/shots/29-foto-anhang.png")
            await pg.click("#addBtn"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Kamera')"); await pg.wait_for_timeout(1200)
            await pg.evaluate("window.__tracks = document.querySelector('.cam video').srcObject.getTracks()")
            await pg.click("#input"); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("!document.querySelector('.cam') && window.__tracks.every(x=>x.readyState==='ended')"), "Tippen ins Feld schließt die Kamera")

            print("Anhänge wie in Claude")
            await pg.wait_for_function("!document.querySelector('#files .att.busy')", timeout=8000); await pg.wait_for_timeout(400)
            kachel = await pg.evaluate("(()=>{const a=document.querySelector('#files .att'),r=a.getBoundingClientRect();return [a.offsetWidth,a.offsetHeight,!!a.querySelector('img'),!a.querySelector('.att-x').hidden]})()")
            t.ok(kachel == [79, 79, True, True], f"Foto als quadratisches Vorschaubild mit × ({kachel})")
            frei = await pg.evaluate("(()=>{const a=document.querySelector('#files .att'),r=a.getBoundingClientRect(),x=a.querySelector('.att-x');const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [!!hit.closest('.att-main'), x.offsetWidth, x.offsetHeight]})()")
            t.ok(frei == [True, 24, 24], f"Bildmitte öffnet, × sitzt in der Ecke ({frei})")
            await pg.screenshot(path="/tmp/shots/29b-kachel.png")
            await pg.click("#files .att-main"); await pg.wait_for_selector(".pv.on .pv-page", timeout=5000); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("!!document.querySelector('.pv.photo .pv-more')"), "Antippen zeigt das Foto groß")
            tt = await pg.evaluate("(()=>{const e=document.querySelector('.pv.photo .pv-title'),r=e.getBoundingClientRect(),cs=getComputedStyle(e);return [Math.abs(r.left+r.width/2-innerWidth/2)<2, cs.borderRadius!=='0px', cs.backgroundColor!=='rgba(0, 0, 0, 0)']})()")
            t.ok(tt == [True, True, True], f"Foto-Ansicht: Titel mittig im Knopf ({tt})")
            await pg.screenshot(path="/tmp/shots/29c-gross.png")
            await pg.click(".pv-x"); await pg.wait_for_timeout(400)
            await pg.evaluate("window.__plan.push({chunks:[{content:'Ein Blatt.'}]})")
            await send(pg, "Was steht auf dem Blatt?"); await idle(pg)
            st = await pg.evaluate("[document.querySelectorAll('#files .att').length, document.querySelectorAll('.msg.user:last-of-type .matt .att img, .msg.user.has-att .matt .att img').length > 0, [...document.querySelectorAll('.msg.user .utext')].pop()?.textContent, window.__calls.at(-1).messages[0].content.includes('<datei name='), window.__calls.at(-1).messages.some(m => 'files' in m)]")
            t.ok(st == [0, True, "Was steht auf dem Blatt?", True, False], f"Nach dem Senden: Eingabe leer, Bild in der Nachricht, Datei geht mit ({st})")
            t.ok(await pg.get_attribute("#send", "aria-label") == "Diktieren", "Leerer Knopf diktiert wieder")
            form = await pg.evaluate("(()=>{const i=[...document.querySelectorAll('.msg.user .matt .att img')].pop();return [i.naturalWidth/i.naturalHeight, i.offsetWidth/i.offsetHeight, i.offsetWidth]})()")
            t.ok(abs(form[0] - form[1]) < 0.02 and form[2] <= 240, f"Vorschau in der Nachricht behält das Seitenverhältnis ({form})")
            await pg.screenshot(path="/tmp/shots/29d-gesendet.png")
            await pg.evaluate("window.__plan.push({chunks:[{content:'Immer noch da.'}]})")
            await send(pg, "Und jetzt?"); await idle(pg)
            st = await pg.evaluate("[window.__calls.at(-1).messages[0].content.includes('<datei name='), document.querySelectorAll('.msg.user.has-att').length]")
            t.ok(st == [True, 1], f"Datei bleibt für die nächste Frage, Kachel nur einmal ({st})")
            titel = await pg.evaluate("document.querySelector('#dList .d-row[aria-current=true] span').textContent")
            await pg.evaluate("document.getElementById('dNew').click()"); await pg.wait_for_timeout(400)
            await pg.evaluate("t => [...document.querySelectorAll('#dList .d-row')].find(b => b.querySelector('span').textContent === t).click()", titel); await pg.wait_for_timeout(900)
            st = await pg.evaluate("[document.querySelectorAll('.msg.user .matt .att img').length, document.querySelectorAll('#files .att').length]")
            t.ok(st == [1, 0], f"Wieder geöffnet: Bild steht in der Nachricht ({st})")
            await pg.click(".msg.user .matt .att-main"); await pg.wait_for_selector(".pv.on .pv-more", timeout=5000)
            await pg.click(".pv-more"); await pg.wait_for_timeout(600)
            t.ok(await pg.evaluate("document.body.classList.contains('fsheet-open') && !document.getElementById('fDrop').hidden"), "Details mit „Aus dem Chat entfernen“")
            await pg.click("#fDrop"); await pg.wait_for_timeout(600)
            st = await pg.evaluate("[document.querySelectorAll('.msg.user.has-att .matt .att').length, document.querySelectorAll('#files .att').length, document.querySelectorAll('.msg.user .utext').length]")
            t.ok(st == [0, 0, 1], f"Entfernt: Kachel weg, Nachricht bleibt ({st})")

            print("Projekt geht ganz mit, Zeichen und Suche")
            await pg.evaluate("""async () => {
              const { setKv, getKv } = await import('/db.js'), { putFile } = await import('/files.js');
              await putFile({ id: 'testdatei', name: 'Skript.pdf', kind: 'pdf', ts: Date.now(), docs: [{ name: 'Skript.pdf', paged: true, pages: [{ n: 1, text: 'GEHEIMWORT Dateiinhalt', flag: '', ocr: false }] }], skipped: [], ocrCost: 0 });
              const all = await getKv('projects', []);
              all.push({ id: 'p-alles', name: 'Alles mit', instruction: '', files: ['testdatei'], sums: [{ id: 'z1', title: 'Kapitel 1', text: 'SUMMENWORT aus der Zusammenfassung', ts: Date.now() }], ts: Date.now() });
              await setKv('projects', all);
            }""")
            await pg.reload(); await pg.wait_for_timeout(2000)
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('projects'))"); await pg.wait_for_timeout(700)
            n = await pg.evaluate("document.querySelectorAll('.view .prow').length")
            await pg.fill(".view .psearch input", "alles"); await pg.wait_for_timeout(300)
            st = await pg.evaluate("[...document.querySelectorAll('.view .prow')].filter(r => r.offsetParent).map(r => r.querySelector('strong').textContent)")
            t.ok(st == ["Alles mit"], f"Suche zeigt nur den Treffer ({st})")
            await pg.screenshot(path="/tmp/shots/29e-suche.png")
            await pg.fill(".view .psearch input", "gibtsnicht"); await pg.wait_for_timeout(200)
            t.ok("Nichts gefunden" in await pg.evaluate("document.querySelector('.view .phits').innerText"), "Suche ohne Treffer sagt es")
            await pg.click(".view .psearch-x"); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("[...document.querySelectorAll('.view .prow')].filter(r => r.offsetParent).length") >= min(n, 1), "× zeigt wieder alle")
            await pg.click(".view .prow:has-text('Alles mit')"); await pg.wait_for_timeout(700)
            await pg.click("#pBody .tile:has-text('Dateien')"); await pg.wait_for_timeout(600)
            t.ok("bei jeder Frage mit" in await pg.inner_text("#pBody"), "Dateiseite nennt Größe und Preis")
            await pg.click("#pX"); await pg.wait_for_timeout(600)
            await pg.click(".pfab"); await pg.wait_for_timeout(700)
            await pg.evaluate("window.__plan.push({chunks:[{content:'Gelesen.'}]})")
            await send(pg, "Was steht im Projekt?"); await idle(pg)
            st = await pg.evaluate("(()=>{const c=window.__calls.find(c=>c.tools&&JSON.stringify(c.messages).includes('Was steht im Projekt?')),s=c.messages[0].content;return [s.includes('GEHEIMWORT'), s.includes('SUMMENWORT'), (c.tools||[]).some(t=>t.function?.name==='projekt_lesen'), document.querySelectorAll('#files .att').length, document.querySelector('#dList .d-row[aria-current=true] .d-proj')?.getAttribute('aria-label')]})()")
            t.ok(st == [True, True, False, 0, "Projekt Alles mit"], f"Datei und Zusammenfassung gehen mit, Zeichen in der Leiste ({st})")
            await pg.fill("#input", ""); await pg.evaluate("document.activeElement.blur()")

            print("iPad: feste Seitenleiste")
            await pg.set_viewport_size({"width": 1180, "height": 820}); await pg.wait_for_timeout(700)
            st = await pg.evaluate("[document.body.classList.contains('wide'), getComputedStyle(document.getElementById('tabs')).display, getComputedStyle(document.getElementById('drawer')).visibility, document.getElementById('main').offsetLeft]")
            t.ok(st == [True, "none", "visible", 280], f"Leiste steht fest, Inhalt daneben ({st})")
            await pg.click("[data-nav=projects]"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("!document.getElementById('dSub').hidden && document.body.dataset.tab !== 'projects'"), "Projekte klappen in der Leiste auf")
            await pg.click("#subNew"); await pg.wait_for_timeout(500)
            await pg.fill("#pBody input", "Seitenleiste"); await pg.press("#pBody input", "Enter"); await pg.wait_for_timeout(900)
            lage = "(()=>{const e=document.getElementById('psheet'),r=e.getBoundingClientRect();return [e.classList.contains('inline'), Math.round(r.left), Math.round(r.top), Math.round(r.width)]})()"
            t.ok(await pg.evaluate(lage) == [True, 280, 0, 900], f"Projekt steht rechts ({await pg.evaluate(lage)})")
            t.ok(await pg.evaluate("document.querySelector('#dSubBody [aria-current=true] strong')?.textContent") == "Seitenleiste", "offenes Projekt in der Leiste markiert")
            await pg.click("#pBody .tile:has-text('Anweisung')"); await pg.wait_for_timeout(600)
            t.ok((await pg.evaluate(lage))[:2] == [True, 280], "Unterseite bleibt neben der Leiste")
            await pg.screenshot(path="/tmp/shots/30-ipad-anweisung.png")
            await pg.click("#pX"); await pg.wait_for_timeout(600)
            await pg.click("#pActs .pact[aria-label=Mehr]"); await pg.wait_for_timeout(400)
            await pg.click(".pop-menu button:has-text('Archivieren')"); await pg.wait_for_timeout(900)
            t.ok("Archiviert · 1" in await pg.evaluate("document.getElementById('dSubBody').innerText"), "Archivierte stehen in der Leiste")
            await pg.click("#subBack"); await pg.wait_for_timeout(300)
            await pg.click("[data-nav=artifacts]"); await pg.wait_for_timeout(600)
            t.ok(await pg.evaluate("document.body.dataset.tab === 'artifacts' && !document.body.classList.contains('psheet-open')"), "Artefakte öffnen rechts")
            await pg.screenshot(path="/tmp/shots/31-ipad-artefakte.png")
            await pg.click("#sideBtn"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.getElementById('main').offsetLeft === 0 && getComputedStyle(document.getElementById('drawer')).visibility === 'hidden'"), "Leiste ausgeblendet")
            await pg.click("#menuBtn"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.getElementById('main').offsetLeft") == 280, "Leiste wieder da")
            await pg.click("#dNew"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.body.dataset.tab") == "chat", "Neuer Chat aus der Leiste")
            await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(700)
            st = await pg.evaluate("[document.body.classList.contains('wide'), getComputedStyle(document.getElementById('tabs')).display !== 'none', getComputedStyle(document.getElementById('drawer')).visibility]")
            t.ok(st == [False, True, "hidden"], f"schmal wieder wie am iPhone ({st})")

            print("Tableiste: Wischen und Halten")
            await pg.evaluate("document.activeElement?.blur()"); await pg.wait_for_timeout(400)
            cdp = await ctx.new_cdp_session(pg)
            async def touch(kind, x=None, y=None):
                await cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if x is None else [{"x": x, "y": y}]})
            async def mitte(sel):
                return await pg.evaluate("s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }", sel)
            chat, tag = await mitte("#tabs [data-tab=chat]"), await mitte("#tabs [data-tab=bereiche]")
            await touch("touchStart", *chat)
            for i in range(1, 9):
                await touch("touchMove", chat[0] + (tag[0] - chat[0]) * i / 8, chat[1]); await pg.wait_for_timeout(16)
            await pg.wait_for_timeout(300)
            st = await pg.evaluate("[document.querySelectorAll('.tpill').length, document.querySelector('.tlabel')?.textContent, document.querySelectorAll('.tcopy').length, document.querySelector('.tpill').style.clipPath.startsWith('inset(')]")
            t.ok(st == [1, "Bereiche", 3, True], f"Wischen: Linse, Namensschild und gefüllte Symbole ({st})")
            await pg.screenshot(path="/tmp/shots/32-leiste-wischen.png")
            await touch("touchEnd"); await pg.wait_for_timeout(700)
            st = await pg.evaluate("[document.body.dataset.tab, document.querySelectorAll('.tpill,.tcopy,.tlabel').length]")
            t.ok(st == ["bereiche", 0], f"Loslassen wechselt den Bereich ({st})")
            await touch("touchStart", *chat); await touch("touchEnd"); await pg.wait_for_timeout(600)
            await touch("touchStart", *chat); await pg.wait_for_timeout(700); await touch("touchEnd"); await pg.wait_for_timeout(300)
            st = await pg.evaluate("[...document.querySelectorAll('.tmenu button')].map(b => b.textContent)")
            t.ok(len(st) >= 2 and st[-1] == "Neuer Chat", f"Halten öffnet das Menü und es bleibt offen ({st})")
            await pg.screenshot(path="/tmp/shots/33-leiste-menue.png")
            await touch("touchStart", 380, 120); await touch("touchEnd"); await pg.wait_for_timeout(750)
            t.ok(await pg.evaluate("!document.querySelector('.tmenu, .tscrim, .tpill')"), "Tippen daneben schließt")
            await touch("touchStart", *tag); await pg.wait_for_timeout(700)
            ziel = await mitte(".tmenu button:last-child")
            await touch("touchMove", ziel[0], ziel[1]); await pg.wait_for_timeout(100)
            t.ok(await pg.evaluate("document.querySelector('.tmenu button.hi')?.textContent") == "Neues Projekt", "Hochziehen markiert die Zeile")
            await touch("touchEnd"); await pg.wait_for_timeout(900)
            st = await pg.evaluate("[document.body.classList.contains('psheet-open'), document.getElementById('pTitle').textContent, document.querySelectorAll('.tmenu, .tmorph').length]")
            t.ok(st == [True, "Projekt erstellen", 0], f"Loslassen wählt und öffnet die Seite ({st})")
            await pg.click("#pX"); await pg.wait_for_timeout(600)
            await pg.evaluate("document.querySelector('#tabs [data-tab=chat]').click()"); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("document.body.dataset.tab") == "chat", "danach wirkt ein normaler Klick")

            print("Zeichnung beim Schreiben, PDF in einer Runde, Format")
            await pg.evaluate("document.querySelector('[data-tab=chat]').click(); import('./seitenleiste.js').then(m => m.newChat())"); await pg.wait_for_timeout(300)
            SVG = "So läuft es:\n\n```svg\n<svg viewBox=\"0 0 360 200\"><title>Ablauf</title>" + "".join(f'<rect x="20" y="{10+i*36}" width="320" height="28" fill="var(--card)" stroke="var(--line)"/><text x="30" y="{29+i*36}">Schritt {i} &amp; mehr</text>' for i in range(5)) + "</svg>\n```\n\nDas war der Ablauf."
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": [{"content": SVG[i:i+14]} for i in range(0, len(SVG), 14)], "gap": 25})
            await send(pg, "Zeig den Ablauf"); live = 0
            for _ in range(60):
                await pg.wait_for_timeout(40)
                live = max(live, await pg.evaluate("(()=>{const i=document.querySelector('.msg.bot .rb .sx-t img.dia');return i&&i.src&&i.naturalWidth?i.src.split('rect').length-1:0})()"))
            await idle(pg)
            t.ok(live >= 1, f"Zeichnung wächst schon beim Schreiben ({live} Formen gesehen)")
            t.ok(await pg.evaluate("(()=>{const i=document.querySelector('.msg.bot img.dia');return i.complete&&i.naturalWidth>0&&Math.abs(i.offsetWidth/i.offsetHeight-1.8)<.02})()"), "am Ende steht sie im richtigen Seitenverhältnis")
            await pg.evaluate("p => window.__plan.push(...p)", [{"chunks": [{"tool_calls": [{"index": 0, "id": "k1", "function": {"name": "pdf_erstellen", "arguments": json.dumps({"titel": "Kaputt", "inhalt": "Mit Bild, das es nicht gibt.\n\n![x](bild:9)"})}}]}], "finish": "tool_calls"},
                {"chunks": [{"tool_calls": [{"index": 0, "id": "k2", "function": {"name": "pdf_erstellen", "arguments": json.dumps({"titel": "Hausarbeit", "inhalt": "# Einleitung\n\n" + "Ein Absatz über den Betrieb. " * 60 + "\n\n[Seitenumbruch]\n\n# Schluss\n\nEnde.", "format": {"links": 3, "rechts": 2.5, "schrift": "Times New Roman", "groesse": 12, "zeilen": "1,5", "block": True}})}}]}], "finish": "tool_calls"}])
            n0 = await pg.evaluate("window.__calls.length")
            await send(pg, "Mach ein PDF"); await idle(pg)
            t.ok(await pg.evaluate("window.__calls.length") == n0 + 2, "gescheitertes PDF: das Modell darf es richten; gelungenes: keine weitere Runde")
            t.ok(await pg.evaluate("document.querySelectorAll('.msg.bot:last-child .act-btn').length") == 1, "eine PDF-Karte")
            await pg.click(".msg.bot:last-child .act-btn"); await pg.wait_for_selector(".pv.on .pv-page canvas", timeout=20000); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("document.querySelectorAll('.pv-page').length") == 2, "zwei Seiten durch [Seitenumbruch]")
            await pg.click(".pv-fmt"); await pg.wait_for_timeout(350)
            fmt = await pg.evaluate("[...document.querySelectorAll('.pf output')].map(x=>x.textContent)")
            t.ok(fmt[:2] == ["12 pt", "1,5"] and "3 cm" in fmt and "2,5 cm" in fmt, f"Format aus der Bitte: {fmt}")
            await pg.click('.pf [aria-label="Schriftgröße größer"]'); await pg.wait_for_function("document.querySelector('.pf-state').textContent===''&&document.querySelector('.pf output').textContent==='12,5 pt'", timeout=15000); await pg.wait_for_timeout(900)
            kept = await pg.evaluate("import('./state.js').then(({S}) => S.cur.messages.at(-1).pdf[0].format)")
            t.ok(kept["groesse"] == 12.5 and kept["schrift"] == "Times" and kept["block"] is True, f"Änderung bleibt am PDF gespeichert ({kept['groesse']})")
            await pg.click(".pv-x"); await pg.wait_for_timeout(300)

            print("Abgleich der Daten")
            await pg.evaluate("""() => { const f = window.fetch; window.__data = []; window.fetch = async (u, o) => { if (String(u).includes('/data') && o?.method === 'POST') window.__data.push(JSON.parse(o.body)); return f(u, o); }; localStorage.setItem('yun.sync','1'); }""")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": [{"tool_calls": [{"index": 0, "id": "t3", "function": {"name": "frist_anlegen", "arguments": json.dumps({"titel": "Klausur", "datum": "2099-02-01"})}}]}], "finish": "tool_calls"})
            await pg.evaluate("window.__plan.push({chunks:[{content:'Erledigt.'}]})")
            await send(pg, "Klausur am 1.2.2099 eintragen"); await idle(pg); await pg.wait_for_timeout(2500)
            sent = await pg.evaluate("window.__data")
            keys = sorted({i["k"] for b in sent for i in b.get("items", [])})
            t.ok("fristen" in keys, f"Fristen gehen hoch ({keys})")
            await pg.evaluate("localStorage.setItem('yun.sync','0')")

            print("Blauer Punkt am Chat-Symbol")
            punkt = "document.querySelector('#tabs [data-tab=chat]').classList.contains('unread')"
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words(LONG, 2), "gap": 25})
            await send(pg, "Denk bitte nach"); await pg.wait_for_timeout(300)
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('projects'))")
            t.ok(not await pg.evaluate(punkt), "solange die Antwort läuft, kein Punkt")
            await idle(pg); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate(punkt) and await pg.evaluate("getComputedStyle(document.querySelector('.ndot')).opacity") == "1", "fertig hinter Projekte: Punkt am Chat")
            await pg.screenshot(path="/tmp/shots/punkt.png")
            await pg.eval_on_selector("#tabs [data-tab=chat]", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(not await pg.evaluate(punkt), "zurück im Chat: Punkt ist weg")
            # zweiter Weg: nicht aufs Chat-Symbol, sondern in die Seitenleiste
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words(LONG, 2), "gap": 25})
            await send(pg, "Denk noch einmal nach"); await pg.wait_for_timeout(300)
            await pg.evaluate("import('./state.js').then(m => m.S.tabs.show('projects'))")
            await idle(pg); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate(punkt), "wieder ein Punkt")
            await pg.eval_on_selector("#menuBtn", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(not await pg.evaluate(punkt), "Seitenleiste offen: Punkt am Chat-Symbol ist weg")
            t.ok(await pg.evaluate("document.querySelectorAll('#dList .d-dot').length") == 1, "in der Liste bleibt er bis zum Öffnen")
            await pg.eval_on_selector("#dList .d-row[aria-current]", "e => e.click()"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("document.querySelectorAll('#dList .d-dot').length") == 0, "Chat geöffnet: auch dort weg")
            t.ok("Letzter Absatz" in await pg.evaluate("[...document.querySelectorAll('.msg.bot')].pop().innerText"), "die Antwort steht vollständig da")

            # Inkognito: der Geist schiebt sich hinter der Eingabezeile hoch, der Rand bleibt geschlossen
            await pg.eval_on_selector("#newBtn", "e => e.click()"); await pg.wait_for_timeout(500)
            geist = "(() => { const g = document.querySelector('.eghost svg').getBoundingClientRect(), b = document.querySelector('#form .box').getBoundingClientRect(); return Math.round(b.top - g.top); })()"
            t.ok(await pg.evaluate(geist) <= 0, "ohne Inkognito steckt der Geist hinter der Zeile")
            await pg.eval_on_selector("#ghostBtn", "e => e.click()"); await pg.wait_for_timeout(800)
            t.ok(await pg.evaluate(geist) == 15 and await pg.evaluate("getComputedStyle(document.querySelector('#ghostBtn .x')).opacity") == "1", "Inkognito: Geist lugt hervor, Kreuz ist da")
            t.ok(await pg.evaluate("getComputedStyle(document.querySelector('#form .box'), '::after').maskImage") == "none", "Umrandung der Zeile ohne Lücke")
            await pg.screenshot(path="/tmp/shots/geist.png")
            for _ in range(5): await pg.eval_on_selector("#ghostBtn", "e => e.click()"); await pg.wait_for_timeout(60)
            await pg.wait_for_timeout(700)
            t.ok(await pg.evaluate(geist) <= 0 and not await pg.evaluate("document.body.classList.contains('temp')"), "schnell getippt: am Ende sauber aus")

            print("Formeln und abgerissene Antwort")
            await pg.reload(); await pg.wait_for_timeout(2500)
            md = "Lösung: $x_{1} * x_{2}$ kostet 5 $ und `$a$`.\n\n$$\\sum_{i=1}^{n} i$$"
            await pg.evaluate("p => { window.__calls = []; window.__plan = [p]; }", {"chunks": words(md, 1)})
            await send(pg, "Formel bitte"); await pg.wait_for_selector(".msg.bot .katex", timeout=8000); await idle(pg)
            got = await pg.evaluate("(() => { const m = [...document.querySelectorAll('.msg.bot')].pop(); return [m.querySelectorAll('.katex').length, m.querySelectorAll('.math.wait').length, m.querySelector('code')?.textContent, m.textContent.includes('kostet 5 $')]; })()")
            t.ok(got == [2, 0, "$a$", True], f"zwei Formeln gesetzt, Code und Geldbetrag bleiben {got}")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("Halbe Antwort ohne Ende", 1), "cut": True})
            await send(pg, "Noch was"); await idle(pg)
            meta = await pg.evaluate("[...document.querySelectorAll('.msg.bot')].pop().textContent")
            t.ok("Halbe Antwort" in meta and "unterbrochen" in meta, "ohne Abschluss geschlossen: als unterbrochen markiert")

            r = await pg.evaluate("""async () => { const { bauen } = await import('/pdfbau.js'); const { format } = await import('/pdfformat.js');
              const b = await bauen({ title: 'F', text: 'Satz $a_i \\\\in \\\\mathbb{R}$ und 5 $.\\n\\n$$\\\\frac{1}{2}$$', format: {}, F: format({}) }); return b.size; }""")
            t.ok(r > 2000, f"PDF mit Formeln wird gebaut ({r} Byte)")

            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("```java\nclass A {\n  int x;\n}\n```", 1)})
            await send(pg, "Code"); await idle(pg)
            z = await pg.evaluate("(() => { const c = [...document.querySelectorAll('.msg.bot .cb')].pop(); return [c.querySelector('.ln').dataset.n, c.querySelector('pre').textContent]; })()")
            t.ok(z == ["1\n2\n3", "class A {\n  int x;\n}"], f"Zeilennummern, beim Kopieren nicht dabei {z}")

            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("```\n1 2 3\n3 2 1\n```", 1), "gap": 20})
            await send(pg, "Zahlen"); await idle(pg)
            z = await pg.evaluate("(() => { const c = [...document.querySelectorAll('.msg.bot .cb')].pop(); return [!!c.querySelector('.ln'), c.querySelector('pre').textContent]; })()")
            t.ok(z == [False, "1 2 3\n3 2 1"], f"Block ohne Sprache: keine Zeilennummern {z}")
            await pg.evaluate("document.querySelector('#input').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))"); await pg.wait_for_timeout(200)
            t.ok(await pg.evaluate("getComputedStyle(document.querySelector('#form .box')).transform") == "none", "Eingabezeile bleibt beim Antippen ruhig (Schreibmarke wandert nicht)")

            z = await pg.evaluate("""async () => { const { diaSrc, widgetDoc } = await import('/widgets.js');
              const probe = async (src) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 40, 40); const d = x.getImageData(0, 0, 40, 40).data; let r = 0, b = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; b += d[i + 2]; } return r > b * 1.5; };
              const f = (a) => `<svg viewBox="0 0 40 40"><text x="0" y="36" font-size="50" ${a}>M</text></svg>`;
              return [await probe(diaSrc(f('fill="var(--c4)"'))), await probe(diaSrc(f(''))), widgetDoc('').includes('.reg{') && !widgetDoc('').includes('${')]; }""")
            t.ok(z == [True, False, True], f"Zeichnung: Schriftfarbe gilt, ohne Angabe hell, Bausteine im Widget {z}")

            print("Lernschleife, Aufräumen, Suche nach Bedeutung")
            await pg.evaluate("() => { localStorage.setItem('yun.lernen', '1'); window.__calls = []; window.__plan = []; Math.random = () => 0; }")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("Eine sehr lange Antwort über Bäume.", 2)})
            await send(pg, "Was ist ein Binärbaum"); await idle(pg)
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words("Kurz: ein Baum mit zwei Kindern.", 2)})
            await send(pg, "Das ist zu lang, bitte kürzer"); await idle(pg)
            n = await pg.evaluate("import('/db.js').then((d) => d.getKv('lernnotizen'))")
            t.ok(len(n or []) == 1 and n[0]["art"] == "korrektur" and "Binärbaum" in n[0]["frage"], f"Korrektur notiert ({len(n or [])})")
            j = lambda o: {"chunks": [{"content": json.dumps(o, ensure_ascii=False)}]}
            await pg.evaluate("p => { window.__calls = []; window.__plan = p; }", [j({"regeln": [{"text": "Antworte auf Definitionsfragen in höchstens drei Sätzen.", "grund": "Antwort war zu lang", "notiz": 1, "ersetzt": "", "nurSkill": False}], "verletzt": []}),
                {"chunks": [{"content": "Ein Baum, in dem jeder Knoten höchstens zwei Kinder hat."}]}, j({"besser": "A"})])
            r = await pg.evaluate("Promise.all([import('/lernen.js'), import('/state.js')]).then(([l, s]) => l.lernlauf(s.memory, () => false, { jetzt: true }).then((x) => [x.neu.map((r) => [r.state, r.geprueft]), window.__calls.length, s.memory.prompt({}).includes('höchstens drei Sätzen')]))")
            t.ok(r[0] == [["aktiv", True]] and r[2], f"Regel geprüft und aktiv {r}")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": [{"content": "Ok."}]})
            await send(pg, "Was ist ein Stapel"); await idle(pg)
            t.ok("höchstens drei Sätzen" in json.dumps(await pg.evaluate("window.__calls[window.__calls.length-1].messages[0]"), ensure_ascii=False), "die Regel geht mit der nächsten Frage mit")
            await pg.evaluate("import('/lernen.js').then((l) => l.notiere({ art: 'korrektur', frage: 'Was ist X', antwort: 'X', text: 'falsch' }))")
            await pg.evaluate("p => { window.__plan = p; }", [j({"regeln": [{"text": "Schreib immer in Reimen.", "grund": "x", "notiz": 1}], "verletzt": []}), {"chunks": [{"content": "Reim"}]}, j({"besser": "B"})])
            r = await pg.evaluate("Promise.all([import('/lernen.js'), import('/state.js')]).then(([l, s]) => l.lernlauf(s.memory, () => false, { jetzt: true }).then((x) => [x.neu[0].state, s.memory.prompt({}).includes('Reimen')]))")
            t.ok(r == ["verworfen", False], f"nicht bessere Regel wird verworfen {r}")
            r = await pg.evaluate("""import('/state.js').then(async ({ memory: m }) => { const id = m.regeln().find((x) => x.state === 'aktiv').id; await m.verletzt([id]); const a = m.regeln().find((x) => x.id === id).state; await m.verletzt([id]); return [a, m.regeln().find((x) => x.id === id).state]; })""")
            t.ok(r == ["aktiv", "wirkungslos"], f"zweimal ohne Wirkung: fliegt raus {r}")
            await pg.evaluate("""import('/state.js').then(async ({ memory: m }) => { for (let i = 0; i < 13; i++) await m.apply({ ziel: 'datei', datei: 'Uni', text: i === 12 ? 'Lernt gern abends mit Karten' : i ? `Angabe Nummer ${i}` : 'Lernt abends mit Karteikarten' }); })""")
            nr = await pg.evaluate("import('/state.js').then(({ memory: m }) => m.zeilen().map((z) => z.text))")
            x, y = nr.index("Lernt gern abends mit Karten") + 1, nr.index("Lernt abends mit Karteikarten") + 1
            await pg.evaluate("p => { window.__plan = p; }", [j({"weg": [{"nr": x, "wegen": "doppelt", "bleibt": y}, {"nr": y, "wegen": "doppelt", "bleibt": x}, {"nr": 3, "wegen": "abgelaufen", "bleibt": 0}]})])
            r = await pg.evaluate("""Promise.all([import('/lernen.js'), import('/state.js')]).then(async ([l, { memory: m }]) => { const v = m.zeilen().length, r = await l.lernlauf(m, () => false, { jetzt: true }); return [r.weg, v - m.zeilen().length, m.exportMemory().archiv.map((a) => a.text), m.zeilen().some((z) => z.text === 'Lernt abends mit Karteikarten')]; })""")
            t.ok(r == [1, 1, ["Lernt gern abends mit Karten"], True], f"Aufräumen: nur das Doppelte, ins Archiv, der Inhalt bleibt {r}")
            await pg.evaluate("import('/state.js').then(({ memory: m }) => m.showLernen())"); await pg.wait_for_timeout(500)
            await pg.screenshot(path="/tmp/gelernt.png")
            await pg.click("#pBody >> text=Lernt gern abends mit Karten"); await pg.wait_for_timeout(500)
            t.ok(await pg.evaluate("import('/state.js').then(({ memory: m }) => m.zeilen().some((z) => z.text === 'Lernt gern abends mit Karten') && !m.exportMemory().archiv.length)"), "Tippen holt Aufgeräumtes zurück")
            await pg.evaluate("import('/ui.js').then((u) => u.closePage())"); await pg.wait_for_timeout(400)
            r = await pg.evaluate("""Promise.all([import('/sinn.js'), import('/chatsearch.js')]).then(async ([s, c]) => { const chats = [
                { id: 'z1', title: 'Vermieter', ts: 1, messages: [{ role: 'user', content: 'Was tun bei Schimmel?' }, { role: 'assistant', content: 'Mangel anzeigen.' }] },
                { id: 'z2', title: 'Uni', ts: 2, messages: [{ role: 'user', content: 'Java Klasse' }, { role: 'assistant', content: 'So geht es.' }] }];
                await s.indexiere(chats, () => false); const e = window.__emb; await s.indexiere(chats, () => false);
                const tool = c.searchTool({ chats: () => chats, current: () => null }, () => {})[0]; return [await tool.run({ suchwort: 'feuchte Wohnung' }), window.__emb - e]; })""")
            t.ok("Mangel anzeigen" in r[0] and "Java" not in r[0] and r[1] == 1, "findet sinngemäß ohne gleiches Wort, Index wird nicht doppelt bezahlt")
            r = await pg.evaluate("""import('/memory.js').then(({ mergeMemory: f }) => f({ id: 'profil', text: 'Studiert WInf\\nMag Java', ts: 2 }, { id: 'profil', text: 'Studiert WInf.\\nWohnt in Bremen', ts: 1 }).text)""")
            t.ok(r.replace("\\n", "\n").split("\n") == ["Studiert WInf", "Mag Java", "Wohnt in Bremen"], f"zwei Stände werden vereint {r!r}")
            r = await pg.evaluate("import('/widgets.js').then((w) => [w.wantsViz('Erklär mir Rekursion'), w.wantsViz('Schreib Herrn Meier eine Absage'), w.VIZ_SHORT.length < 500])")
            t.ok(r == [True, False, True], f"volle Zeichenanleitung nur, wenn es ums Erklären geht {r}")
            await pg.evaluate("localStorage.setItem('yun.lernen', '0')")

            r = await pg.evaluate("import('/models.js').then((m) => [m.params('ds', true, 'medium').reasoning.effort, m.params('ds', true, 'high').reasoning.effort, m.params('sonnet', true, 'medium').reasoning.effort, m.effortsOf('ds').map((e) => e.key), m.effortsOf('sonnet').map((e) => e.key)])")
            t.ok(r == ["low", "high", "medium", ["off", "low", "high"], ["low", "medium", "high"]], f"Aufwand: nur Stufen, die das Modell kennt {r}")
            r = await pg.evaluate("""import('/models.js').then((m) => [m.params('ds', true).provider.max_price, m.params('ds', true).provider.quantizations.includes('fp4'), m.params('gemini', false).reasoning, m.SHOWN, ['max', 'kimi', 'haiku', null].map(m.keyOf), m.params('sonnet', true).provider ?? null])""")
            t.ok(r == [{"prompt": 0.15, "completion": 0.6}, False, {"effort": "low"}, ["ds", "k32", "gemini", "sonnet"], ["sonnet", "sonnet", "k32", "ds"], None], f"Anbieterwahl und vier Modelle, alte Wahl wird Sonnet {r}")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": [{"reasoning": "a"}] * 8 + [{"content": "Fertig."}], "gap": 100, "usage": {"cost": 0.001, "completion_tokens": 1000, "completion_tokens_details": {"reasoning_tokens": 900}}})
            await send(pg, "Tempo"); await idle(pg)
            meta = await pg.evaluate("[...document.querySelectorAll('.msg.bot .meta')].pop().textContent")
            v = int(re.search(r"(\d+) Token/s", meta)[1])
            t.ok(500 < v < 1600 and "900 von 1.000 Tokens gedacht" in meta, f"Tempo zählt das Nachdenken mit ({v} Token/s)")

            print("Chatliste wie in Claude: Auswählen, Anpinnen, Löschen mit Rückfrage")
            await pg.set_viewport_size({"width": 390, "height": 844}); await pg.goto(URL); await pg.wait_for_timeout(2500)
            await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(700)
            zahl = "document.querySelectorAll('#dList .d-row').length"
            n = await pg.evaluate(zahl)
            waehle = "[...document.querySelectorAll('.cm-menu button')].find(x=>x.textContent.trim()==='Auswählen').click()"
            await pg.locator("#dList .d-row").first.click(button="right"); await pg.wait_for_timeout(300)
            r = await pg.evaluate("[document.querySelectorAll('.cm-card').length, ...[...document.querySelectorAll('.cm-menu button')].map(x=>x.textContent.trim())]")
            t.ok(r[0] == 1 and "Anpinnen" in r and "Umbenennen" in r and r[-2:] == ["Auswählen", "Löschen"], f"Halten zeigt Vorschau und Menü {r}")
            await pg.evaluate(waehle); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("document.querySelector('.drawer.sel .d-count').textContent") == "1 ausgewählt", "„Auswählen“ startet die Auswahl mit diesem Chat")
            await pg.eval_on_selector(".d-more", "e => e.click()"); await pg.wait_for_timeout(400)
            menu = await pg.evaluate("[...document.querySelectorAll('.pop button')].map(x=>x.textContent.trim())")
            t.ok(menu[:2] == ["Alle auswählen", "Auswahl aufheben"] and menu[-1] == "Löschen" and "Umbenennen" in menu, f"Menü der Auswahl {menu}")
            await pg.evaluate("[...document.querySelectorAll('.pop button')].find(x=>/anpinnen/i.test(x.textContent)).click()"); await pg.wait_for_timeout(400)
            t.ok(await pg.evaluate("!!document.querySelector('.d-fold .d-row') && !document.querySelector('.drawer.sel')"), "Angepinnt, Auswahl ist beendet")
            await pg.eval_on_selector(".d-recent button", "e => e.click()"); await pg.wait_for_timeout(300)
            await pg.evaluate("[...document.querySelectorAll('.pop button')].find(x=>x.textContent.trim()==='Angepinnt').click()"); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("document.querySelector('.d-vtitle').textContent") == "Angepinnt" and await pg.evaluate(zahl) >= 1, "Ansicht Angepinnt")
            await pg.eval_on_selector(".d-vx", "e => e.click()"); await pg.wait_for_timeout(300)
            await pg.locator("#dList .d-row").first.click(button="right"); await pg.wait_for_timeout(300)
            await pg.evaluate(waehle); await pg.wait_for_timeout(300)
            await pg.eval_on_selector(".d-strash", "e => e.click()"); await pg.wait_for_timeout(300)
            await pg.eval_on_selector(".ask .ghost", "e => e.click()"); await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate(zahl) == n and await pg.evaluate("!!document.querySelector('.drawer.sel')"), "Abbrechen löscht nichts")
            await pg.eval_on_selector(".d-strash", "e => e.click()"); await pg.wait_for_timeout(300)
            await pg.eval_on_selector(".ask .danger", "e => e.click()"); await pg.wait_for_timeout(600)
            t.ok(await pg.evaluate(zahl) == n - 1 and await pg.evaluate("document.body.classList.contains('drawer-open')"), "Löschen nimmt genau einen Chat, die Leiste bleibt offen")
            r = await pg.evaluate("""import('/papierkorb.js').then(async (p) => { const hit = (await p.inhalt()).find((x) => x.art === 'chat'); if (!hit) return null;
                const s = await import('/seitenleiste.js'); await s.restoreChats((await p.entfernen(hit.id)).items); return [hit.items[0].messages.length, document.querySelectorAll('#dList .d-row').length] })""")
            t.ok(r and r[0] > 0 and r[1] == n, f"Gelöschter Chat liegt im Papierkorb und kommt zurück {r}")

            errs = [x for x in errs if "example.com" not in x]   # gewollt: Widget-Test prüft, dass Netz gesperrt ist
            t.ok(not errs, f"keine Konsolenfehler {errs}")
            await b.close()
    finally:
        srv.terminate()
    print("Ergebnis:", "alles in Ordnung" if not t.fail else f"{t.fail} Fehler")
    sys.exit(1 if t.fail else 0)

if __name__ == "__main__": asyncio.run(main())
