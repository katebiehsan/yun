/* Widgets: Das Modell schreibt einen Block ```widget mit eigenständigem HTML, CSS und JS.
   Yún zeigt ihn in einem abgeschotteten iframe: eigene Herkunft, kein Netz, kein Zugriff auf Yún.
   Die Gestaltungsregeln gehen nicht mit jeder Frage mit; das Modell lädt sie bei Bedarf (widget_regeln). */
const KEY = "aql.widgets";
export const widgetsOn = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export const toggleWidgets = () => { try { localStorage.setItem(KEY, widgetsOn() ? "0" : "1"); } catch {} return widgetsOn(); };

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* Kopf jedes Widgets: kein Netz (CSP), Grundfarben wie Yún, Höhe und Fehler an Yún melden */
const HEAD = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:">
<style>:root{color-scheme:dark;--ink:#f9f9f7;--text-2:#969591;--line:#363635;--card:#20201f;--raised:#2c2c2e;--mark:#e8e3d8;--ease:cubic-bezier(.23,1,.32,1)}
*{box-sizing:border-box}html,body{margin:0;background:transparent;color:var(--ink);font:400 1rem/1.5 -apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%}
body{padding:12px}button{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:8px;min-height:44px;padding:0 14px}
button:active{transform:scale(.97)}input,select{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:8px;min-height:44px;padding:0 10px}
input[type=range]{padding:0;accent-color:var(--mark)}svg{max-width:100%;height:auto}</style>
<script>(()=>{const up=()=>parent.postMessage({aqlw:"h",h:document.documentElement.scrollHeight},"*");
addEventListener("load",up);new ResizeObserver(up).observe(document.documentElement);
addEventListener("error",(e)=>parent.postMessage({aqlw:"err",m:String(e.message||e)},"*"));})()</script>`;
const HEAD_ATTR = attr(HEAD);

/* code kommt bereits HTML-maskiert aus render() (&, <, >); für das Attribut fehlen nur noch die Anführungszeichen */
export function widgetFrame(escapedCode, live) {
  if (live) return `<div class="wdg-wait">Baut ein Widget …</div>`;
  return `<iframe class="wdg" sandbox="allow-scripts" title="Widget" loading="lazy" srcdoc="${HEAD_ATTR}${escapedCode.replace(/"/g, "&quot;")}"></iframe>`;
}

/* Höhe und Fehler aus den Widgets; nur von eigenen iframes angenommen */
addEventListener("message", (e) => {
  const d = e.data; if (!d || !d.aqlw) return;
  const f = [...document.querySelectorAll("iframe.wdg")].find((x) => x.contentWindow === e.source);
  if (!f) return;
  if (d.aqlw === "h") f.style.height = `${Math.min(Math.max(Number(d.h) || 0, 48), 1600)}px`;
  if (d.aqlw === "err" && !f.nextElementSibling?.classList.contains("wdg-err")) {
    const n = document.createElement("p"); n.className = "wdg-err"; n.textContent = `Das Widget hat einen Fehler: ${String(d.m).slice(0, 160)}`;
    f.after(n);
  }
});

export const WIDGET_PROMPT = "Widgets: Wenn ein Diagramm, eine Animation oder etwas zum Ausprobieren (Rechner, Regler, Ablauf zum Durchklicken) die Erklärung klar verbessert, kannst du in der Antwort einen Codeblock mit der Sprache widget schreiben. Er enthält eigenständiges HTML mit <style> und <script>, ohne Netz und ohne externe Dateien. Lade vorher einmal die Regeln mit widget_regeln. Nur, wenn es wirklich hilft; Text bleibt der Normalfall.";

const RULES = `Regeln für Widgets in Yún:
- Ein Block: \`\`\`widget … \`\`\`. Darin nur der Inhalt von <body> plus <style> und <script>. Kein <html>, <head>, kein Doctype.
- Kein Netz: keine CDNs, keine Bilder von außen, kein fetch. Alles inline. Diagramme als <svg> oder <canvas>.
- Hintergrund transparent. Farben über die CSS-Variablen: --ink (Text), --text-2 (Nebentext), --line (Linien, Rahmen), --card und --raised (Flächen), --mark (einzige Akzentfarbe, sparsam). Keine anderen Farben, keine Verläufe, keine Schatten.
- Schrift: erbt die Systemschrift. Überschriften 600, Text 400. Keine Großbuchstaben-Beschriftungen.
- Breite 100 %, Höhe ergibt sich aus dem Inhalt (keine festen Höhen über 600px). Touch-Ziele mindestens 44px. Abstände aus 4, 8, 12, 16, 24, 32 px.
- Bewegung: transform und opacity, 150–250 ms, cubic-bezier(.23,1,.32,1). Bei prefers-reduced-motion nur Opazität.
- Kein alert, prompt, confirm, keine Formulare, die etwas absenden. Kein localStorage.
- Beschriftungen auf Deutsch. Kurz halten: lieber ein klares Element als viele.
- Für Java-Themen: Code im Widget nur als Text anzeigen; ausführen kann das Widget nur JavaScript.
- Nach dem Block kurz in Worten sagen, was man im Widget sieht oder tun kann.`;

export function widgetTool() {
  if (!widgetsOn()) return [];
  return [{
    quiet: false,
    def: { type: "function", function: { name: "widget_regeln", description: "Lädt die Gestaltungsregeln für Widgets. Einmal aufrufen, bevor du einen widget-Block schreibst.", parameters: { type: "object", properties: {} } } },
    run: async () => RULES,
  }];
}
