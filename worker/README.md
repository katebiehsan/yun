# Yún-Worker (Prototyp)

Läuft im kostenlosen Cloudflare-Plan. Vier Aufgaben:

| Route | Zweck |
| --- | --- |
| `/or/chat/completions`, `/or/audio/speech`, `/or/audio/transcriptions`, `/or/key`, `/or/credits` | Durchreichen an OpenRouter. Der Schlüssel liegt hier als Secret. Andere Pfade sind gesperrt. |
| `GET /sync?since=ts&dev=X`, `POST /sync` | Chats zwischen Geräten abgleichen (SQLite im Durable Object). Gelöschte Chats bleiben als Löschmarke, eigene Änderungen kommen nicht zurück. |
| `GET /data?since=ts&dev=X`, `POST /data` | Eigene Daten abgleichen: Projekte, Artefakte, Skills, Kartei, Termine, Fristen, je Eintrag mit Bereich und ID. Wie bei den Chats mit Löschmarken. Anhänge laufen über `/datei`. |
| `GET/DELETE /datei/:id`, `GET/POST /datei/:id/:nr` | Anhänge abgleichen, in Stücken bis 1,6 MB, höchstens 30 MB je Datei und 4 GB zusammen (Gratisgrenze des Durable Objects: 5 GB). Gelöschtes bleibt 30 Tage im Papierkorb. |
| `POST /job` mit der Kopfzeile `x-yun-job: <id>` | Wie `POST /job/:id`, aber immer dieselbe Adresse: der Browser merkt sich dann die CORS-Vorabfrage. `x-yun-job: wach` weckt nur das Durable Object. |
| `POST /job/:id`, `GET /job/:id?from=n`, `DELETE /job/:id` | Antwort im Hintergrund. POST startet und streamt sofort; reißt die Verbindung ab, läuft der Auftrag weiter und GET streamt ab Zeile `n` weiter. Aufträge werden nach 2 Tagen gelöscht. |
| `GET /agent`, `GET/POST/DELETE /agent/:id`, `POST /agent/:id/los·stopp·gelesen·entwurf`, `POST /agent/_limit·_regeln·_abo·_abo-weg` | Agenten (Yǔ): Aufgaben mit Zeitplan. Der Alarm des Durable Objects startet sie, OpenRouter sucht und liest dabei selbst im Netz. Höchstens 30 Aufgaben, 3 gleichzeitig, 8 Minuten je Lauf, 2 Versuche, Monatslimit (Vorgabe 3 $). Je Lauf bis zu 8 Runden mit eigenen Werkzeugen: Zwischenstand, Entwurf vorlegen, Rückfrage und `seite_oeffnen` (echter Browser über Browser Run, für Seiten, die sich sonst nicht lesen lassen; der Worker hört nach 9 Minuten am Tag auf, gratis sind 10). Gesendet wird nichts, Entwürfe warten auf dich. Mitteilungen per Web-Push, die Schlüssel dafür entstehen von selbst. |

Jede Anfrage braucht `Authorization: Bearer <YUN_TOKEN>`. CORS erlaubt nur die Herkunft aus `ALLOWED_ORIGINS` (`wrangler.jsonc`).

## Einrichten (geht komplett im Browser)

1. Cloudflare-Dashboard → Workers & Pages → Create → **Import a repository** → `katebiehsan/yun`. Root directory: `worker`. Deploy command: `npx wrangler deploy`.
2. Danach beim Worker → Settings → Variables and Secrets → **Secret** anlegen:
   - `OPENROUTER_KEY`: dein OpenRouter-Schlüssel (am besten ein eigener mit Limit).
   - `YUN_TOKEN`: ein langer Zufallscode, den du dir ausdenkst (mind. 32 Zeichen). Er kommt später in die App-Einstellungen.
3. `https://yun-worker.<dein-name>.workers.dev/health` mit dem Token aufrufen: `{"ok":true,"v":3}` (`v` = Fassung der Schnittstelle; ohne `v` läuft noch ein älterer Stand, die App nutzt dann den alten Weg).

Am Rechner geht es auch mit `npm i && npx wrangler login && npx wrangler secret put OPENROUTER_KEY && npx wrangler deploy`.

## Test

```bash
npm i && npm test
```

Prüft zuerst Zeitplan (Sommerzeit) und Push-Verschlüsselung (`test/teile.mjs`). Startet dann `wrangler dev` mit einer Attrappe für OpenRouter und prüft Auth, CORS, Proxy, Sync und den Hintergrund-Auftrag (der Client fragt zwischendurch lange nichts ab).

## In der App

Einstellungen → Eigener Worker: Adresse (`https://yun-worker.<name>.workers.dev`) und Token eintragen, „Prüfen und verbinden“. Danach braucht die App keinen OpenRouter-Schlüssel mehr. Zwei Schalter: „Chats abgleichen“ und „Im Hintergrund weiterantworten“.

Grenzen: Anhänge über 28 MB bleiben auf dem Gerät. Chats über 4 MB werden nicht abgeglichen. Ruft das Modell im Hintergrund ein Werkzeug auf (PDF, Gedächtnis, Websuche über Firecrawl), kann das erst laufen, wenn die App wieder offen ist.

## Was nicht geprüft ist

Die Tests laufen lokal. Ob Cloudflare ein Durable Object im echten Betrieb weiterlaufen lässt, während kein Client verbunden ist, zeigt erst ein Test im Betrieb: Frage stellen, App schließen, nach einer Minute öffnen. Laut Cloudflare bleibt ein Objekt aktiv, solange eine Anfrage nach außen läuft; zusätzlich weckt es ein Alarm alle 20 Sekunden. Auch Browser Run gibt es nur im Betrieb: Die Tests prüfen den Weg dorthin mit einer Attrappe.
