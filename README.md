# Yún

Persönlicher KI-Client als Web-App (PWA), gemacht für iPhone und iPad. Er spricht über OpenRouter mit den Modellen, speichert Chats auf dem Gerät und braucht keinen Build-Schritt: reines JavaScript mit ES-Modulen. Alle Anfragen laufen über einen eigenen Cloudflare-Worker (Ordner `worker/`, kostenloser Plan, nötig zum Antworten): Schlüssel nicht auf dem Gerät, Abgleich von Chats, Projekten, Kartei und Kalender zwischen Geräten, Antworten laufen weiter, wenn die App zu ist.

Live: https://katebiehsan.github.io/yun/

## Starten

```bash
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen. Zum Antworten braucht die App den Worker: Adresse und Token in den Einstellungen eintragen (Einrichtung in `worker/README.md`). Der OpenRouter-Schlüssel liegt nur dort als Secret, nie im Browser und nie im Repo. Ohne echten Zugang testen: `python3 tests/run.py`, die Antworten sind vorgespielt.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `app.js` | Einstieg: lädt die Module und startet sie der Reihe nach |
| `state.js` | Gemeinsamer Zustand `S` (aktueller Chat, Modell, Entwurf …), DOM-Anker, `store` |
| `stream.js` | Antworten: Nachrichten zeichnen, Senden, Streaming, Fehler, Abschluss |
| `eingabe.js` | Eingabefeld: Größe, Tastatur, Entwürfe, Warteschlange, Slash-Liste, Kürzel |
| `breit.js` | iPad-Ansicht: feste Seitenleiste, Projekte darin |
| `seitenleiste.js` | Chat-Verlauf: Liste, Öffnen, Neu, Archiv, Löschen, Wischgesten, Inkognito; am iPhone liegt sie über der stehenden Seite, die mit dem Finger unschärfer und dunkler wird |
| `einstellungen.js` | Menü, Schlüssel, Modell und Aufwand, Guthaben, Schalter, Backup |
| `anhaenge.js` | Dateien: Import, Chips, Datei-Sheet, Abschreiben |
| `blick.js` | Werkzeug `seite_ansehen`: eine PDF-Seite oder ein Foto gezielt mit einer Frage ansehen lassen |
| `quellen.js` | Quellen unter Antworten (Chat und Yǔ): zwei Karten, der Rest als Stapel, der das Blatt mit allen öffnet |
| `hochziehen.js` | Geste am Chatende oder von der Eingabezeile aus: hochziehen und loslassen öffnet einen neuen Chat, das Plus der Eingabezeile zeigt es an |
| `camera.js` | Kamera unter dem Eingabefeld, Ausweich auf die Systemkamera; läuft bei erteilter Erlaubnis schon beim Öffnen des Plus-Menüs an |
| `dienste.js` | Verdrahtet Skills, Projekte, Artefakte, Coach, Chat-Menü, Diktat, Tabs |
| `api.js` | OpenRouter-Anfragen (SSE) mit einmaligem Neuversuch; Hintergrund-Aufträge beim Worker (`askBg`, `resumeJob`) |
| `worker.js` | Verbindung zum eigenen Worker: Adresse, Token, `orFetch` (immer über den Worker) |
| `sync.js` | Chats zwischen Geräten abgleichen (hängt sich an den Chat-Speicher) |
| `abgleich.js` | Eigene Daten abgleichen (`/data`): Projekte, Artefakte, Skills, Kartei, Termine, Fristen |
| `dateien.js` | Anhänge abgleichen (`/datei`): lädt hoch, was Chats und Projekte benutzen (ohne Inkognito), holt fehlende Dateien erst bei Bedarf |
| `halten.js` | Halten in der Eingabe: Plus öffnet die Fotoauswahl; Mikrofon antippen nimmt freihändig auf, halten nimmt auf und sendet beim Loslassen, nach links ziehen verwirft (Chat und Yǔ) |
| `staerke.js` | Stärke-Regler: wächst aus dem Modell-Knopf, folgt dem Finger, rastet mit Feder ein; der Name darüber öffnet die Modelle, der Pfeil setzt die Stärke zurück |
| `tableiste.js` | Tableiste mit drei Tabs (Chat, Yǔ, Bereiche): Drücken, Wischen (Linse, Namensschild), Halten öffnet ein Menü mit dem zuletzt Benutzten |
| `bereiche.js` | Tab „Bereiche“: Kacheln für Projekte, Artefakte, Kartei, Kalender, Skills, Gedächtnis (und Tag, falls eingeschaltet) |
| `yu.js`, `plan.js` | Bereich „Yǔ“: ein Chat mit dem Agenten, Figur und Name oben, Aufgaben laufen ohne geöffnete App (Verlauf, Zeitplan, Mitteilungen, Schritte mit Uhrzeit, Entwürfe zum Freigeben, Rückfragen, eigene Regeln); Zeitplan aus dem Text lesen |
| `wesen.js` | Yǔs Figur: 3D in WebGL, blinzelt, zwinkert, dreht sich, knautscht sich beim Antippen, hört beim Diktieren zu und schläft ein; vier Figuren: Wolke, Tau, Jade, Koi (Bilder für die Auswahl in `figuren/`); lädt erst bei Bedarf |
| `logo.js` | Wortmarke YUN: Zeichnung und wandernde Streckung, läuft beim Öffnen der Leiste und solange etwas arbeitet |
| `denken.js` | Denk-Anzeige „Vier Tropfen“: räumlich, je Schritt ein Zustand (denkt, sucht, baut, schreibt, fertig) |
| `regen.js` | Regenfeld: Platzhalter, solange ein Bild oder eine Visualisierung entsteht (WebGL); das fertige Bild regnet von oben herein |
| `tag.js` | Bereich „Tag“: Woche als Tagesschalter mit Tagesplan, Fristen, Notizen, Fitness. Seit 6.0 ausgeblendet, Schalter in den Einstellungen (`yun.tag`); Stand davor: Commit `c3758d4` (5.66) |
| `kalender.js` | Kalender (Monat, Tag, Termine mit Serien), Fristen, islamischer Kalender, Werkzeuge für das Modell |
| `kartei.js` | Karteikarten (```` ```karten ````-Block im Chat), Lernkasten mit 6 Fächern, Lernrunden, Übernahme aus Second Brain |
| `lernen.js` | Lernschleife: Rückmeldungen notieren, täglich auswerten, neue Regeln prüfen und übernehmen; wöchentlich Gedächtnis aufräumen |
| `sinn.js` | Suche nach Bedeutung in alten Chats (Embeddings, Vektoren nur auf dem Gerät) |
| `math.js` | Formeln mit KaTeX (`vendor/katex`, lädt erst bei der ersten Formel) |
| `db.js`, `files.js` | Chats und Dateien in IndexedDB |
| `pdf.js`, `pdfbau.js`, `pdfworker.js` | PDF erstellen: Auftrag und Werkzeug, Bau aus Markdown, eigener Thread dafür |
| `pdfmathe.js` | Formeln im PDF: abgesetzt als Zeichnung (`vendor/mathjax`), im Satz als Text |
| `pdfformat.js`, `pdfpanel.js` | Format (Ränder, Schrift, Größe, Abstand …) und die Leiste dafür in der Vorschau |
| `pdfview.js` | PDF-Vorschau: zeichnet nur Seiten in Sichtweite |
| `widgets.js` | Zeichnungen (```` ```svg ````, erscheinen beim Schreiben) und Widgets zum Bedienen |
| `sw.js` | Service Worker: startet aus dem Speicher, lädt neue Fassungen im Hintergrund vor |

Die Module hängen gegenseitig voneinander ab (zum Beispiel braucht das Streaming die Seitenleiste und umgekehrt). Darum läuft Code, der beim Laden etwas starten würde, in je einer `start…()`-Funktion, die `app.js` aufruft, sobald alle Module geladen sind.

Neue Moduldatei? Dann in `sw.js` (`FILES`) und als `modulepreload` in `index.html` eintragen, sonst fehlt sie offline.

## Tests

```bash
pip install playwright && playwright install chromium
python3 tests/run.py
```

Die Tests starten einen lokalen Server, öffnen die App in einem Handy-Fenster, ersetzen `fetch` durch eine Attrappe und prüfen etwa 40 Abläufe (Streaming, Neuversuch, Werkzeuge, Warteschlange, Eingabe …).

Zusammenspiel mit dem Worker (braucht `cd worker && npm i`): `python3 tests/worker_e2e.py`. Startet App, `wrangler dev` und eine OpenRouter-Attrappe und prüft Proxy, Netzabbruch und Neustart mitten in einer Hintergrund-Antwort sowie den Abgleich zwischen zwei Geräten (Konflikt, Löschen, Dateien).

Bedienung mit echten Berührungen (Eingabe, Stärke-Regler, Sprechen, Seitenleiste, Figur): `python3 tests/bedienung.py`. Bereich Yǔ, Tableiste, Seitenleiste: `python3 tests/yu.py`. Wortmarke, Denk-Anzeige, Regenfeld, feste Auftragsadresse: `python3 tests/stil.py`. Zeitplan aus dem Text: `node tests/plan.mjs` (braucht kurz eine `package.json` mit `"type": "module"`).

## Version erhöhen

Die Version steht nur an einer Stelle: `<meta name="aql-build" content="…">` in `index.html`. Sie erscheint in den Einstellungen und ist zugleich der Name des Caches. Der Meta-Name bleibt `aql-build`, weil schon installierte Service Worker genau dieses Feld lesen.

## Alte Namen (`aql`, `si`)

Die App hieß früher Aql und Sī. Diese Namen stecken noch in Speicherschlüsseln: `aql.*` in localStorage, die IndexedDB-Namen `aql` und `aql-data`, die Cache-Namen `aql-*`. Sie bleiben absichtlich, sonst wären die Chats und Einstellungen auf jedem Gerät weg. Neue Dateien und Texte heißen `yun`. Alte Backups (`si-backup-….json`) lassen sich weiter laden.

## Sicherheit

- Kein Schlüssel im Repo. Auf OpenRouter am besten ein Limit am Schlüssel setzen.
- Eine Content-Security-Policy im `<meta>` von `index.html` begrenzt, wohin die Seite Verbindungen aufbauen darf.
- Widgets und Artefakte laufen in abgeschotteten iframes.
- Chats liegen auf dem Gerät, mit Worker zusätzlich in deinem eigenen Cloudflare-Konto. Ein Backup (Einstellungen) ist eine Datei ohne Schlüssel.
- Mit Worker liegt der OpenRouter-Schlüssel nur dort (Secret). Die App kennt nur Adresse und Token (`yun.worker`, `yun.token` in localStorage). Inkognito-Chats gehen nie an den Worker.
