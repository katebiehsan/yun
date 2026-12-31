"""Bereich Yǔ, Tableiste und neue Formen prüfen (ohne echte KI, ohne Kosten): python3 tests/yu.py"""
import asyncio, json, os, re, subprocess, sys, time
from playwright.async_api import async_playwright
import run as R

# Attrappe für /agent im Worker, mit denselben Feldern wie worker/src/agenten.js
AGENT = r"""(() => { if (window.top !== window) return; const f = window.fetch, S = { agenten: [], kosten: { usd: .42, limit: 3 }, push: "BAAA" }, R = {}; window.__yu = { S, R, calls: [], alt: false, tot: false };
window.fetch = async (u, o) => { u = String(u); if (!u.includes("workers.dev/agent")) return f(u, o);
  const p = u.split("/agent")[1].split("?")[0].split("/").filter(Boolean), m = o?.method || "GET", b = o?.body ? JSON.parse(o.body) : null, J = (x, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { "content-type": "application/json" } });
  if (window.__yu.tot) throw new TypeError("netz"); if (window.__yu.alt) return J({ error: "Unbekannt." }, 404);
  window.__yu.calls.push([m, p.join("/"), b]); if (!p.length) return J(window.__yu.ohneVerlauf ? S : { ...S, runden: Object.entries(R).flatMap(([agent, l]) => l.map((x) => ({ ...x, agent }))).sort((a, b) => a.ts - b.ts) }); const a = S.agenten.find((x) => x.id === p[0]);
  if (m === "GET") return J({ ...a, runden: R[p[0]] || [] }); if (m === "DELETE") { S.agenten = S.agenten.filter((x) => x !== a); return J({ ok: true }); }
  if (p[1] === "gelesen") { a.neu = 0; return J({ ok: true }); } if (p[1] === "stopp") { a.state = "ruht"; return J({ ok: true }); }
  if (p[1] === "los") { if (b.text) (R[a.id] ||= []).push({ nr: Date.now(), ts: Date.now(), rolle: "du", text: b.text, meta: {} }); a.state = "läuft"; return J({ ok: true }); }
  if (p[0] === "_limit") { S.kosten.limit = b.limit; return J({ ok: true }); } if (p[0] === "_regeln") { S.regeln = b.text; return J({ ok: true }); } if (p[1] === "entwurf") return J({ ok: true });
  if (p[0][0] !== "_") { if (a) Object.assign(a, b); else S.agenten.unshift({ ...b, id: p[0], state: b.sofort ? "läuft" : "ruht", next: b.sofort ? null : Date.now() + 9 * 36e5, neu: 0, last: null, geprueft: null }); if (b.runden) R[p[0]] = b.runden; } return J({ ok: true }); };
window.__fertig = (id, text) => { const a = S.agenten.find((x) => x.id === id); a.state = "ruht"; a.neu = 1; a.last = { ts: Date.now(), text }; (R[id] ||= []).push({ nr: Date.now(), ts: Date.now(), rolle: "yu", text, meta: { usd: .004, suchen: 2, quellen: [{ url: "https://a.de/q", title: "Quelle A" }] } }); }; })();"""

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8125"], cwd=R.ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(.8); t = R.T()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            async def neu(w=402, h=874, **k):
                ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True, **k)
                await ctx.add_init_script(R.FAKE.replace("localStorage.setItem('yun.tag','1');", "")); await ctx.add_init_script(AGENT)
                async def no_csp(route):
                    r = await route.fetch(); await route.fulfill(response=r, body=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", await r.text()))
                await ctx.route("**/index.html", no_csp)
                pg = await ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:200]))
                await pg.goto(R.URL); await pg.wait_for_timeout(2300); return pg
            errs = []; pg = await neu(); ev = pg.evaluate

            print("Tableiste und Tag")
            tabs = "[...document.querySelectorAll('#tabs [data-tab]')].filter(b => b.offsetWidth).map(b => b.dataset.tab)"
            t.ok(await ev(tabs) == ["chat", "yu", "bereiche"], "drei Tabs: Chat, Yǔ, Bereiche")
            x = await ev("[...document.querySelectorAll('#tabs button')].map(b => { const r = b.getBoundingClientRect(); return Math.round(r.x + r.width / 2); })"); t.ok(x == [82, 201, 320], f"Abstände wie auf dem Foto: 119 pt ({x})")
            await ev("import('./db.js').then(m => m.setKv('tag', { todos: [{ id: 'x1', t: 'Alte Notiz', done: false, ts: 1 }], fit: {} }))")
            await pg.tap("#tabs [data-tab=bereiche]"); st = await ev("[document.querySelectorAll('.tpill').length, document.querySelector('.tpill')?.getAnimations().length, document.body.dataset.tab]")
            t.ok(st[0] == 1 and st[1] >= 1 and st[2] == "bereiche", f"Pille gleitet, der Bereich ist sofort da ({st})")
            await pg.wait_for_timeout(700); t.ok(await ev("document.querySelectorAll('.tpill,.tcopy').length") == 0, "danach ist die Leiste wieder in Ruhe")
            await ev("(() => { const o = Element.prototype.animate; window.__an = {}; Element.prototype.animate = function (...a) { const b = this.closest?.('#tabs :is(button, .tcopy)'); if (b) (window.__an[b.dataset.tab] ||= []).push(this.getAttribute('class')); return o.apply(this, a); }; })()")
            for x in ["yu", "bereiche", "chat"]: await pg.tap(f"#tabs [data-tab={x}]"); await pg.wait_for_timeout(700)
            st = await ev("['chat', 'yu', 'bereiche'].map(k => window.__an[k]?.length || 0)"); t.ok(all(n >= 2 and n % 2 == 0 for n in st), f"jedes Symbol bewegt sich beim Antippen, samt Kopie ({st})")
            await pg.tap("#tabs [data-tab=yu]"); await pg.wait_for_timeout(1500); n0 = await ev("window.__an.yu.length"); await pg.wait_for_timeout(9500); t.ok(await ev("window.__an.yu.length") == n0 and not any("auge" in (x or "") for x in await ev("window.__an.yu")), "Wolke in der Tableiste blinzelt und zwinkert nicht"); await pg.tap("#tabs [data-tab=chat]"); await pg.wait_for_timeout(600)
            blase = "(() => { const b = document.querySelector('#tabs .tdenk'), i = document.querySelector('#tabs [data-tab=yu] .ti'); const war = i.classList.contains('arb'); i.classList.add('arb'); b.getAnimations().forEach(a => a.finish()); const o = getComputedStyle(b).opacity; if (!war) i.classList.remove('arb'); return o; })()"
            await pg.tap("#tabs [data-tab=yu]"); await pg.wait_for_timeout(700); hier = await ev(blase); await pg.tap("#tabs [data-tab=chat]"); await pg.wait_for_timeout(700); t.ok([hier, await ev(blase)] == ["0", "1"], f"Denkblase nur, wenn Yǔ arbeitet und ein anderer Bereich offen ist ({hier})")
            print("Bereiche"); await pg.tap("#tabs [data-tab=bereiche]"); await pg.wait_for_timeout(600)
            t.ok(await ev("[...document.querySelectorAll('.kachel')].map(k => k.dataset.go)") == ["projekte", "artefakte", "kartei", "kalender", "skills", "gedaechtnis"] and await ev("new Set([...document.querySelectorAll('.kachel .ti')].map(s => getComputedStyle(s).color)).size") == 1, "sechs Kacheln, Symbole einfarbig")
            for go, tab in [("projekte", "projects"), ("artefakte", "artifacts")]:
                await pg.tap(f"[data-go={go}]"); await pg.wait_for_timeout(500); st = await ev("[document.body.dataset.tab, document.querySelector('#tabs [aria-current]').dataset.tab]"); await pg.tap("#tabs [data-tab=bereiche]"); await pg.wait_for_timeout(500)
                t.ok(st == [tab, "bereiche"] and await ev("document.body.dataset.tab") == "bereiche", f"{go}: öffnet, die vier Punkte bleiben aktiv und führen zurück")
            for go, titel in [("kartei", "Kartei"), ("kalender", None), ("skills", "Skills"), ("gedaechtnis", "Gedächtnis")]:
                await pg.tap(f"[data-go={go}]"); await pg.wait_for_timeout(700); st = await ev("[document.body.classList.contains('psheet-open'), document.querySelector('#pTitle').textContent]"); await ev("document.querySelector('#pX').click()"); await pg.wait_for_timeout(500)
                t.ok(st[0] and (titel is None or st[1] == titel), f"{go}: öffnet ({st[1]})")
            await pg.tap("#tabs [data-tab=chat]"); await pg.wait_for_timeout(500)
            for x in ["chat", "bereiche", "yu", "bereiche", "chat"]: await pg.tap(f"#tabs [data-tab={x}]"); await pg.wait_for_timeout(60)
            await pg.wait_for_timeout(700); t.ok(await ev("[document.body.dataset.tab, document.querySelectorAll('.tpill,.tcopy').length, document.querySelectorAll('#tabs [aria-current]').length]") == ["chat", 0, 1], "fünf schnelle Tipps enden sauber")

            print("Chat mit Yǔ")
            await pg.tap("#tabs [data-tab=yu]"); await pg.wait_for_timeout(2600)
            k = await ev("(() => { const f = document.querySelector('.yu-fig').getBoundingClientRect(), n = document.querySelector('#yuName').getBoundingClientRect(), m = document.querySelector('#menuBtn').getBoundingClientRect(); return [Math.abs(f.x + f.width / 2 - innerWidth / 2) < 1, Math.abs(n.x + n.width / 2 - innerWidth / 2) < 1, n.y > f.y + f.height * .6, f.y < m.y + 10, document.querySelector('#yuName').textContent]; })()")
            t.ok(k == [True, True, True, True, "Yǔ"], f"Figur oben mittig, Name darunter ({k})")
            t.ok(await ev("[document.querySelectorAll('.yc.yu').length, document.querySelectorAll('.yc-bsp button').length, document.querySelector('#yuPh').textContent]") == [2, 3, "Nachricht an Yǔ"], "leer: Begrüßung und Beispiele als Blasen")
            px = await ev("(() => { const c = document.querySelector('.yu-fig'), x = document.createElement('canvas'); x.width = x.height = 60; return new Promise((ok) => requestAnimationFrame(() => { x.getContext('2d').drawImage(c, 0, 0, 60, 60); ok([...x.getContext('2d').getImageData(0, 0, 60, 60).data].filter((v, i) => i % 4 === 3 && v > 200).length); })); })()")
            t.ok(px > 300, f"Figur ist wirklich gezeichnet ({px} Punkte)")
            await pg.tap(".yc-bsp button:first-child"); await pg.wait_for_timeout(300)
            t.ok(await ev("[document.querySelector('#yuInput').value, document.activeElement.id, document.querySelector('#yuKindTxt').textContent, document.querySelector('#yuKindBtn').textContent]") == ["Jeden Morgen um 7 die KI-Nachrichten", "yuInput", "Täglich um 07:00", "Ändern"], "Beispiel steht im Feld, Zeitplan erkannt")
            await pg.tap("#yuKindBtn"); await pg.wait_for_timeout(600)
            t.ok(await ev("[document.querySelector('.yu-ta').value, document.querySelector('#pBody .val').textContent, document.querySelector('.yu-los').textContent]") == ["Jeden Morgen um 7 die KI-Nachrichten", "Täglich um 07:00", "Planen"], "Ändern öffnet Zeitplan und Modell mit demselben Text")
            await pg.fill(".yu-ta", ""); t.ok(await ev("document.querySelector('.yu-los').disabled"), "leere Aufgabe lässt sich nicht starten"); await pg.tap("#pX"); await pg.wait_for_timeout(500)
            await pg.fill("#yuInput", "Vergleiche drei Kassensysteme"); await pg.wait_for_timeout(100)
            t.ok(not await ev("document.querySelector('#yuKind').classList.contains('on')"), "ohne Zeitangabe: kein Hinweis, startet sofort")
            await pg.tap("#yuSend"); await pg.wait_for_timeout(300)
            t.ok(await ev("[document.querySelector('.yc.du .yc-b').textContent, document.querySelectorAll('.yc.tippt .yc-b i').length === 3, document.querySelector('#yuInput').value, document.querySelectorAll('.yc-bsp').length]") == ["Vergleiche drei Kassensysteme", True, "", 0], "Nachricht steht sofort da, Yǔ tippt")
            c = await ev("window.__yu.calls.find(c => c[0] === 'POST')[2]")
            t.ok(c["sofort"] and c["name"] == "Drei Kassensysteme" and c["anfrage"]["model"].startswith("deepseek/") and c["anfrage"]["reasoning"] == {"effort": "low"} and c["plan"] == {"art": "jetzt"}, "Anfrage an den Worker stimmt")
            await pg.wait_for_timeout(1500); t.ok(await ev("document.querySelector('small.yc-n').textContent") == "Gesehen", "„Gesehen“, sobald Yǔ dran ist")

            print("Ergebnis und Rückfrage")
            await pg.tap("#tabs [data-tab=chat]"); await pg.wait_for_timeout(600); aid = await ev("window.__yu.S.agenten[0].id")
            await ev("id => window.__fertig(id, '**A ist am günstigsten.** Siehe [Test](https://b.de/t).')", aid); await pg.wait_for_timeout(3200)
            t.ok(await ev("document.querySelector('#tabs [data-tab=yu]').classList.contains('unread')"), "blauer Punkt, während du im Chat bist")
            await pg.tap("#tabs [data-tab=yu]"); await pg.wait_for_timeout(900)
            t.ok(await ev("[document.querySelector('.yc.yu .yc-b :is(b,strong)')?.textContent, document.querySelectorAll('.yc.tippt').length]") == ["A ist am günstigsten.", 0], "Ergebnis steht als Blase da, Tippen ist weg")
            t.ok(await ev("[document.querySelectorAll('.yc .sources a').length, document.querySelector('.yc.auf .yc-m small').textContent.includes('0,4 ct')]") == [1, True], "Quelle und Kosten stehen darunter")
            t.ok(not await ev("!!document.querySelector('.yc.breit')"), "kurzes Ergebnis bleibt eine Blase")
            t.ok(await ev("window.__yu.S.agenten[0].neu") == 0 and not await ev("document.querySelector('#tabs [data-tab=yu]').classList.contains('unread')"), "gelesen, Punkt ist weg")
            await pg.fill("#yuInput", "Und ohne Vertrag?"); await pg.wait_for_timeout(100)
            t.ok(await ev("document.querySelector('#yuKindTxt').textContent") == "Rückfrage zu „Drei Kassensysteme“", "gleich nach einem Ergebnis gilt die Nachricht als Rückfrage")
            await pg.tap("#yuKindBtn"); t.ok(not await ev("document.querySelector('#yuKind').classList.contains('on')"), "ein Tipp macht daraus eine neue Aufgabe")
            await pg.fill("#yuInput", ""); await pg.fill("#yuInput", "Und ohne Vertrag?"); await pg.tap("#yuSend"); await pg.wait_for_timeout(900)
            t.ok(await ev("[document.querySelectorAll('.yc.du').length, !!document.querySelector('.yc.tippt'), window.__yu.S.agenten.length]") == [2, True, 1], "Rückfrage hängt sich an, Yǔ arbeitet")
            await ev("id => window.__fertig(id, 'Dann B.')", aid); await pg.wait_for_timeout(3200); t.ok(await ev("[...document.querySelectorAll('.yc.yu .yc-b')].pop().innerText.includes('Dann B.')"), "Antwort erscheint von selbst")
            h = await ev("(() => { const l = [...document.querySelectorAll('.yc')].pop().getBoundingClientRect(), d = document.querySelector('#yuDock').getBoundingClientRect(); return l.bottom <= d.top; })()"); t.ok(h, "die letzte Blase liegt nicht hinter der Schreibleiste")
            await pg.tap(".yc:last-of-type [aria-label='Im Chat weiterführen']"); await pg.wait_for_timeout(700)
            t.ok(await ev("[document.body.dataset.tab, document.querySelectorAll('#chat .msg').length, document.body.classList.contains('psheet-open')]") == ["chat", 2, False], "Ergebnis geht mit einem Tipp in den Chat")

            print("Eine Aufgabe, Löschen, Fehler, Einstellungen"); await ev("document.activeElement.blur()"); await pg.wait_for_timeout(400)
            await pg.tap("#tabs [data-tab=yu]"); await pg.wait_for_timeout(500); await pg.fill("#yuInput", "Jeden Tag um 6 das Wetter"); await pg.tap("#yuSend"); await pg.wait_for_timeout(700)
            t.ok(await ev("document.querySelector('button.yc-n').textContent") == "Täglich um 06:00", "geplante Aufgabe trägt ihren Zeitplan unter der Blase")
            await pg.tap("button.yc-n"); await pg.wait_for_timeout(400); t.ok(await ev("[document.querySelector('#yuName b').textContent, document.querySelectorAll('.yc.du').length, document.querySelector('#yuPh').textContent]") == ["Das Wetter", 1, "Rückfrage stellen"], "Tipp zeigt nur diese Aufgabe, ihr Name steht unter der Figur")
            await pg.tap("#yuName"); await pg.wait_for_timeout(400); t.ok(await ev("[document.querySelector('#yuName b').textContent, document.querySelectorAll('.yc.du').length]") == ["Yǔ", 3], "Tipp auf den Namen führt zurück zu allen")
            await pg.tap("#vMore"); await pg.wait_for_timeout(600); await pg.tap(f".yu-z[data-id='{aid}']"); await pg.wait_for_timeout(700); await pg.tap("#vMore"); await pg.wait_for_timeout(300)
            await pg.tap(".pop-menu .danger"); await pg.wait_for_timeout(300); await pg.tap(".ask .danger"); await pg.wait_for_timeout(700)
            t.ok(await ev("[window.__yu.S.agenten.length, document.querySelector('#yuName b').textContent]") == [1, "Yǔ"], "gelöscht, erst nach Rückfrage"); await pg.tap(".toast button"); await pg.wait_for_timeout(900)
            t.ok(await ev("id => [window.__yu.S.agenten.length, window.__yu.R[id]?.length]", aid) == [2, 3], "Rückgängig bringt Aufgabe und Verlauf zurück")
            await ev("window.__yu.ohneVerlauf = true; window.__fertig(window.__yu.S.agenten[0].id, 'Vom alten Worker.')"); await ev("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(700)
            t.ok(await ev("document.querySelector('.yc-v').innerText.includes('Vom alten Worker.')"), "Worker ohne gemeinsamen Verlauf: holt je Aufgabe"); await ev("window.__yu.ohneVerlauf = false")
            await ev("window.__yu.alt = true"); await ev("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(500)
            t.ok("alten Stand" in await ev("document.querySelector('.yu-f')?.textContent || ''"), "alter Worker: sagt, was zu tun ist")
            await ev("window.__yu.alt = false; window.__yu.tot = true"); await ev("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(500)
            t.ok(await ev("document.querySelectorAll('.yc.du').length") == 3, "ohne Netz bleibt der Verlauf stehen")
            await pg.fill("#yuInput", "Geht nicht raus"); await pg.tap("#yuSend"); await pg.wait_for_timeout(500); t.ok(await ev("[document.querySelector('#yuInput').value, document.querySelectorAll('.yc.du').length]") == ["Geht nicht raus", 3], "ohne Netz kommt der Text zurück ins Feld"); await ev("window.__yu.tot = false"); await pg.fill("#yuInput", "")
            await pg.tap("#vMore"); await pg.wait_for_timeout(500); await pg.tap("[data-fig=jade]"); await pg.wait_for_timeout(900)
            t.ok(await ev("[localStorage['yun.figur'], document.querySelector('[data-fig=jade]').getAttribute('aria-pressed'), document.querySelectorAll('.yu-fig').length, document.querySelectorAll('.yu-figs img').length]") == ["jade", "true", 1, 4], "andere Figur mit einem Tipp")
            t.ok(await ev("[...document.querySelectorAll('.yu-figs img')].every(i => i.complete && i.naturalWidth > 0)"), "alle vier Bilder laden"); await pg.tap("[data-fig=koi]"); await pg.wait_for_timeout(900); t.ok(await ev("[localStorage['yun.figur'], document.querySelector('.yu-buehne.ohne, #yuFigur.ohne') === null]") == ["koi", True], "Koi ist wählbar und wird gezeichnet")
            if os.environ.get("BILD"): await pg.screenshot(path=os.environ["BILD"])
            await pg.tap("#pX"); await pg.wait_for_timeout(500)

            print("Schritte, Entwurf, Rückfrage, Regeln")
            await ev("""() => { const S = window.__yu.S, R = window.__yu.R, t = Date.now(); S.regeln = ""; S.agenten = [{ id: "e1", name: "Angebot", auftrag: "Angebot holen", plan: { art: "jetzt" }, state: "läuft", neu: 0, next: null, last: null, schritte: [[t - 9e4, "Angefangen"], [t - 3e4, "Im Netz gesucht"]] }]; for (const k in R) delete R[k]; }"""); await ev("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(700)
            t.ok(await ev("[document.querySelector('.yu-st').textContent, document.querySelectorAll('.tippt .yc-b i').length, document.querySelectorAll('.tippt .yc-s').length]") == ["Sucht im Netz", 3, 0] and await ev("!!document.querySelector('#tabs [data-tab=yu] .ti.arb')"), "unter dem Namen steht, was sie tut, beim Schreiben drei Punkte, die Wolke in der Leiste schaut umher")
            await ev("""() => { const S = window.__yu.S, t = Date.now(); Object.assign(S.agenten[0], { state: "ruht", neu: 1, last: { ts: t, text: "x" } }); window.__yu.R.e1 = [{ nr: 7, ts: t, rolle: "yu", text: "Fertig.", meta: { usd: .01, ms: 65000, quellen: [], schritte: [[t - 9e4, "Angefangen"], [t - 3e4, "Im Netz gesucht"], [t, "Entwurf geschrieben"]], entwuerfe: [{ art: "mail", an: "info@a.de", betreff: "Angebot & Preis", text: "Guten Tag,\\nbitte." }], frage: ["Zwei", "Drei"] } }]; }"""); await pg.wait_for_timeout(3200)
            t.ok(await ev("[document.querySelector('.yc-weg summary').textContent, document.querySelector('.yc-e .haupt').getAttribute('href')]") == ["3 Schritte in 1 Min.", "mailto:info@a.de?subject=Angebot%20%26%20Preis&body=Guten%20Tag%2C%0Abitte."], "Schritte zugeklappt, Mail fertig ausgefüllt")
            t.ok(await ev("document.querySelector('#yuName').offsetWidth") < 90, "in Ruhe ist die Kapsel nur so breit wie der Name")
            await pg.tap("#yuName"); await pg.wait_for_timeout(900)
            t.ok(await ev("[document.querySelector('.yu-blatt.auf .yu-auftrag b')?.textContent, document.querySelector('.yu-auftrag em')?.textContent, document.querySelectorAll('.yu-blatt canvas').length]") == ["Angebot", "Aktion erforderlich · ", 1], "Blatt „Wird bearbeitet“ mit Aktion erforderlich")
            await pg.tap(".yu-kl"); await pg.wait_for_timeout(500); t.ok(await ev("document.querySelector('.yu-falt').offsetHeight") == 0, "Abschnitt klappt ein")
            await pg.tap(".yu-rund.links"); await pg.wait_for_timeout(700); t.ok(await ev("document.querySelectorAll('.yu-blatt').length") == 0, "Blatt schließt")
            await ev("document.querySelector('.yc-e .haupt').addEventListener('click', e => e.preventDefault())"); await ev("document.querySelector('.yc-e .haupt').click()"); await pg.wait_for_timeout(300)
            t.ok(await ev("document.querySelector('.yc-e').classList.contains('ok')") and ["POST", "e1/entwurf", {"nr": 7, "i": 0}] in await ev("window.__yu.calls"), "Freigabe wird gemerkt")
            await ev("document.querySelector('.yc-wahl button').click()"); await pg.wait_for_timeout(900); t.ok(await ev("[[...document.querySelectorAll('.yc.du .yc-b')].pop().textContent, document.querySelectorAll('.yc-wahl').length]") == ["Zwei", 0], "Antwort mit einem Tipp")
            await ev("document.querySelector('#vMore').click()"); await pg.wait_for_timeout(600); await pg.tap("#pBody .opt:has-text('Regeln')"); await pg.wait_for_timeout(600); await pg.fill(".yu-ta", "Preise brutto."); await pg.tap(".yu-los"); await pg.wait_for_timeout(700)
            t.ok(["POST", "_regeln", {"text": "Preise brutto."}] in await ev("window.__yu.calls") and "Preise brutto." in await ev("document.querySelector('#pBody').innerText"), "Regeln gespeichert"); await ev("document.querySelector('#pX').click()"); await pg.wait_for_timeout(500)

            print("Tag zurückholen")
            await ev("import('./einstellungen.js').then(m => m.setSheet(true))"); await pg.wait_for_timeout(500); await ev("document.querySelector('#tagBtn').click()"); await ev("import('./einstellungen.js').then(m => m.setSheet(false))"); await pg.wait_for_timeout(500)
            await pg.tap("#tabs [data-tab=bereiche]"); await pg.wait_for_timeout(600); await pg.tap("[data-go=tag]"); await pg.wait_for_timeout(700); t.ok(await ev("document.querySelector('.tg-todo')?.innerText.trim()") == "Alte Notiz", "Schalter bringt Tag samt Notizen zurück, als Kachel")

            print("Seitenleiste und Eingabe")
            await pg.tap("#tabs [data-tab=chat]"); await pg.wait_for_timeout(500); await ev("import('./seitenleiste.js').then(m => m.setDrawer(true))"); await pg.wait_for_timeout(600)
            await pg.tap(".d-search"); await pg.wait_for_timeout(450); w = await ev("[document.activeElement.id, document.querySelector('.d-search').offsetWidth, document.querySelector('.drawer .avatar').offsetWidth]")
            t.ok(w[0] == "dQuery" and w[1] > 200 and w[2] == 0, f"Lupe klappt das Suchfeld auf und schreibt sofort ({w})")
            await pg.fill("#dQuery", "Kassen"); await pg.wait_for_timeout(300); t.ok(await ev("document.querySelectorAll('#dList .d-row').length") == 1, "Suche findet den übernommenen Chat")
            await pg.fill("#dQuery", ""); await ev("document.activeElement.blur()"); await pg.wait_for_timeout(350); t.ok(await ev("document.querySelector('.d-search').offsetWidth") < 70, "leer und verlassen: klappt wieder zu")
            await pg.tap("#dNew"); await pg.wait_for_timeout(700); h = await ev("[document.querySelector('#form .box').offsetHeight, document.querySelector('.composer').getBoundingClientRect().left, document.querySelector('#addBtn').offsetWidth]"); t.ok(h[0] == 52 and h[2] >= 36, f"leere Eingabe ist 52 pt hoch ({h})")

            print("Links lesen")
            await ev("p => window.__plan.push(...p)", [{"chunks": R.words("Gelesen.", 1)}, {"chunks": R.words("Ohne.", 1)}]); n = await ev("window.__calls.length")
            await R.send(pg, "Fass https://example.com/artikel zusammen"); await R.idle(pg); await R.send(pg, "Danke dir"); await R.idle(pg)
            ty = await ev("n => window.__calls.slice(n).filter(c => c.max_tokens > 1000).map(c => (c.tools || []).map(x => x.type).filter(x => x !== 'function'))", n); t.ok(ty == [["openrouter:web_fetch"], []], f"Link in der Frage: Seite wird gelesen, sonst nicht ({ty})")

            print("Lange Ergebnisse über die volle Breite"); pb = await neu(); await pb.tap("#tabs [data-tab=yu]"); await pb.wait_for_timeout(1500)
            for q, a, soll in [("Kurz", "Nur Kasse A.", False), ("Lang", "Das ist ein Satz mit etwas Text darin. " * 7, True), ("Tabelle", "| A | B |\n|---|---|\n| 1 | 2 |", True), ("Sehr lang", "Das ist ein Satz mit etwas Text darin. " * 40, True)]:
                await pb.fill("#yuInput", q); await pb.tap("#yuSend"); await pb.wait_for_timeout(700); await pb.evaluate("t => window.__fertig(window.__yu.S.agenten[0].id, t)", a); await pb.wait_for_timeout(3300)
                st = await pb.evaluate("(() => { const e = [...document.querySelectorAll('.yc.yu')].pop(), v = e.parentElement; return [e.classList.contains('breit'), Math.round(v.clientWidth - e.querySelector('.yc-b').offsetWidth), document.documentElement.scrollWidth <= innerWidth, !!e.querySelector('.yc-mehr')]; })()")
                t.ok(st[0] == soll and (st[1] <= 1) == soll and st[2] and st[3] == (q == "Sehr lang"), f"{q}: {'volle Breite' if soll else 'Blase'} ({st})")
            await pb.screenshot(path="/tmp/yu-lang.png"); await pb.tap(".yc-mehr"); await pb.wait_for_timeout(300); t.ok(await pb.evaluate("!document.querySelector('.yc-mehr, .yc-b.lang')"), "Weiterlesen klappt den langen Text auf"); await pb.close()
            print("Quellen als Karten und Stapel"); QN = [("https://www.bundesbank.de/a", "Leitzinsen und Geldpolitik"), ("https://ecb.europa.eu/b", "Key ECB interest rates"), ("https://destatis.de/c", ""), ("https://finanztip.de/d", "finanztip.de"), ("https://tagesschau.de/e", "<b>Zins</b> und Kredite"), ("javascript:alert(1)", "Böse")]
            pq = await neu(); lies = "(() => { const s = [...document.querySelectorAll('.sources')].pop(); return s && [s.querySelectorAll('.qk').length, s.querySelector('.qs span')?.textContent || '', s.scrollWidth <= s.clientWidth + 1, s.getBoundingClientRect().right <= innerWidth]; })()"
            for n, soll in [(1, [1, ""]), (2, [2, ""]), (6, [2, "+3"])]:
                await pq.evaluate("q => { window.__plan = [{ chunks: [{ content: 'Tagesgeld folgt dem Leitzins.' }, { annotations: q.map(([url, title]) => ({ type: 'url_citation', url_citation: { url, title } })) }] }]; }", QN[:n]); await R.send(pq, f"Zins {n}?"); await pq.wait_for_timeout(2500); st = await pq.evaluate(lies); t.ok(st == soll + [True, True], f"{n} gefunden: {st}")
            await pq.evaluate("document.activeElement.blur()"); await pq.wait_for_timeout(500); await pq.screenshot(path="/tmp/q-chat.png")
            await pq.tap(".qs"); await pq.wait_for_timeout(700); st = await pq.evaluate("[document.querySelector('#pTitle').textContent, [...document.querySelectorAll('#pBody .qz')].map(a => a.innerText.split('\\n').filter(Boolean).join('|')), document.querySelectorAll('#pBody .qz b b').length]")
            t.ok(st == ["5 Quellen", ["Leitzinsen und Geldpolitik|bundesbank.de", "Key ECB interest rates|ecb.europa.eu", "destatis.de", "finanztip.de", "<b>Zins</b> und Kredite|tagesschau.de"], 0], f"Blatt zeigt alle, ohne Dopplung und ohne fremden Code ({st})"); await pq.screenshot(path="/tmp/q-blatt.png"); await pq.evaluate("import('./ui.js').then(m => m.closePage())"); await pq.wait_for_timeout(500)
            await pq.tap("#tabs [data-tab=yu]"); await pq.wait_for_timeout(1500); await pq.fill("#yuInput", "Zins?"); await pq.tap("#yuSend"); await pq.wait_for_timeout(700)
            await pq.evaluate("q => { const y = window.__yu, a = y.S.agenten[0]; window.__fertig(a.id, 'Er sinkt.'); y.R[a.id].at(-1).meta.quellen = q.map(([url, title]) => ({ url, title })); }", QN); await pq.wait_for_timeout(3300); st = await pq.evaluate(lies); t.ok(st == [2, "+3", True, True], f"Yǔ zeigt sie genauso ({st})"); await pq.screenshot(path="/tmp/q-yu.png")
            await pq.set_viewport_size({"width": 320, "height": 568}); await pq.wait_for_timeout(500); t.ok((await pq.evaluate(lies))[2:] == [True, True], "passt auch auf 320 pt"); await pq.close()
            print("iPad und kleines iPhone")
            for w, h in [(834, 1210), (320, 568)]:
                q = await neu(w, h); await q.evaluate("import('./dienste.js').then(m => 1)"); await q.evaluate("window.innerWidth > 700 ? document.querySelector('[data-nav=yu]').click() : document.querySelector('#tabs [data-tab=yu]').click()"); await q.wait_for_timeout(1500)
                r = await q.evaluate("[document.body.dataset.tab, document.documentElement.scrollWidth <= innerWidth, document.querySelector('.yu-fig').offsetWidth > 90, document.querySelector('#vBody').scrollWidth <= document.querySelector('#vBody').clientWidth]"); t.ok(r == ["yu", True, True, True], f"{w} × {h}: passt ({r})"); await q.screenshot(path=f"/tmp/yu-{w}.png"); await q.context.close()
            r = await neu(reduced_motion="reduce"); await r.tap("#tabs [data-tab=yu]"); await r.wait_for_timeout(900); t.ok(await r.evaluate("document.body.dataset.tab === 'yu' && !document.querySelector('.tpill') && !!document.querySelector('.yu-fig')"), "weniger Bewegung: ohne Gleiten, Figur steht")
            t.ok(not errs, f"keine Fehler {errs[:4]}"); await b.close()
    finally: srv.kill()
    print("Ergebnis: alles in Ordnung" if not t.fail else f"Ergebnis: {t.fail} Fehler"); sys.exit(1 if t.fail else 0)
if __name__ == "__main__": asyncio.run(main())
