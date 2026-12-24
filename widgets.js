/* Widgets: Das Modell schreibt einen Block ```widget mit eigenständigem HTML, CSS und JS.
   Yún zeigt ihn in einem abgeschotteten iframe: eigene Herkunft, kein Netz, kein Zugriff auf Yún.
   Einfache Zeichnungen kommen als Block ```svg: ohne Skript, als Bild gezeigt, und schon während das Modell schreibt. */
import { getKv, setKv } from "./db.js";
const KEY = "aql.widgets";
export const widgetsOn = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export const toggleWidgets = () => { try { localStorage.setItem(KEY, widgetsOn() ? "0" : "1"); } catch {} return widgetsOn(); };

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* Farben in Zeichnungen und Widgets: Graus, Blau, Orange und Rosa aus dem Stylesheet (app.css), Violett und Grün nach Ehsans Wahl (Entwurf A, Violett etwas heller, damit dunkle Schrift darauf lesbar ist). c1 bis c5 trennen Bedeutungen, "auf" ist Schrift auf diesen Farben.
   Linien sind hier kräftiger als in der Oberfläche (dort 4 % Weiß): in einer Zeichnung tragen sie Inhalt. */
const VARS = "--ink:#efefef;--text-2:#9c9c9c;--line:#ffffff24;--card:#1f1f1f;--raised:#3b3b3b;--mark:#efefef;--c1:#8b7ce0;--c2:#5ad19a;--c3:#84b9f3;--c4:#f39e77;--c5:#f297bb;--auf:#191919;";
/* Kopf jedes Widgets: kein Netz (CSP), Grundfarben wie Yún, fertige Bausteine (reg, leg, hin, wert, btns), Höhe und Fehler an Yún melden */
const HEAD = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:">
<style>:root{color-scheme:dark;${VARS}--ease:cubic-bezier(.23,1,.32,1)}
*{box-sizing:border-box}html,body{margin:0;background:transparent;color:var(--ink);font:400 1rem/1.5 -apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%}
body{position:relative;padding:12px 2px}button{font:inherit;font-size:.9375rem;color:var(--ink);background:none;border:1px solid var(--line);border-radius:10px;min-height:44px;padding:0 16px}button[aria-pressed=true]{background:var(--raised)}button:disabled{opacity:.4}
button:active{transform:scale(.97)}input,select{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:8px;min-height:44px;padding:0 10px}
input[type=range]{-webkit-appearance:none;appearance:none;flex:1;min-width:0;width:100%;height:44px;margin:0;padding:0;border:0;background:linear-gradient(var(--raised),var(--raised)) center/100% 4px no-repeat}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;border-radius:50%;background:#191919;border:1.5px solid var(--text-2)}
.reg{display:flex;align-items:center;gap:14px;color:var(--text-2);font-size:.9375rem}.reg output{color:var(--ink);min-width:2.5ch;text-align:right;font-variant-numeric:tabular-nums}
.leg{display:flex;flex-wrap:wrap;gap:6px 18px;margin:14px 0;color:var(--text-2);font-size:.875rem}.leg span{display:inline-flex;align-items:center;gap:8px}.leg i{width:12px;height:12px;border-radius:3px;background:var(--c1)}
.hin{margin:10px 0 0;color:var(--text-2);font-size:.9375rem}.wert{margin:4px 0 14px;font-size:1.375rem;line-height:1.3;font-variant-numeric:tabular-nums}.btns{display:flex;flex-wrap:wrap;gap:8px}
svg{display:block;max-width:100%;height:auto;margin:0 auto}svg text:not([fill],[style*=fill],[fill] *){fill:var(--ink)}</style>
<script>(()=>{const up=()=>{const b=document.body;if(b)parent.postMessage({aqlw:"h",h:b.scrollHeight},"*")};
addEventListener("DOMContentLoaded",()=>new ResizeObserver(up).observe(document.body));
addEventListener("load",()=>{up();parent.postMessage({aqlw:"ready"},"*");});
addEventListener("error",(e)=>parent.postMessage({aqlw:"err",m:String(e.message||e)},"*"));
const fns=[];let got=false,val=null;
addEventListener("message",(e)=>{if(e.source!==parent||!e.data||e.data.aqlw!=="load")return;got=true;try{val=e.data.v?JSON.parse(e.data.v):null}catch{val=null}fns.forEach((f)=>f(val));});
window.yun={save:(v)=>parent.postMessage({aqlw:"save",v:JSON.stringify(v)},"*"),onLoad:(f)=>{fns.push(f);if(got)f(val);}};})()</script>`;
const HEAD_ATTR = attr(HEAD);

/* code kommt bereits HTML-maskiert aus render() (&, <, >); für das Attribut fehlen nur noch die Anführungszeichen */
/* Kennung je Widget (aus dem Code): darunter merkt sich Yún, was das Widget mit yun.save() speichert */
const unesc = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export function widgetId(code) { let h = 0x811c9dc5; for (let i = 0; i < code.length; i++) { h ^= code.charCodeAt(i); h = Math.imul(h, 0x01000193); } return `w${(h >>> 0).toString(36)}`; }
export function widgetFrame(escapedCode, live) {
  if (live) return `<div class="wdg-wait">Baut ein Widget …</div>`;
  return `<iframe class="wdg" sandbox="allow-scripts" title="Widget" data-wid="${widgetId(unesc(escapedCode))}" srcdoc="${HEAD_ATTR}${escapedCode.replace(/"/g, "&quot;")}"></iframe>`;
}
/* ---------- Zeichnungen (```svg) ----------
   Gezeigt als <img>: darin laufen keine Skripte und nichts wird nachgeladen, egal was das Modell schreibt. */
/* Schriftfarbe nur vorgeben, wo die Zeichnung keine nennt: eine feste Regel würde jedes fill="…" an Texten überschreiben */
const DIA_STYLE = `<style>:root{${VARS}color:#efefef}text{font-family:-apple-system,system-ui,sans-serif}text:not([fill],[style*=fill],[fill] *){fill:#efefef}</style>`;
/* Unfertiges SVG zeigbar machen: bis zum letzten ganzen Tag nehmen und schließen, was noch offen ist */
export function healSvg(code) {
  const from = code.search(/<svg[\s>]/i); if (from < 0) return "";
  let s = code.slice(from).replace(/<!--[\s\S]*?(-->|$)/g, "");
  s = s.slice(0, s.lastIndexOf(">") + 1);
  const styleAt = s.lastIndexOf("<style"); if (styleAt > s.lastIndexOf("</style")) s = s.slice(0, styleAt);
  const open = [];
  for (const m of s.matchAll(/<(\/?)([a-zA-Z][\w:-]*)(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g)) {
    if (m[1]) { const i = open.lastIndexOf(m[2]); if (i >= 0) open.length = i; } else if (!m[3]) open.push(m[2]);
  }
  if (!/<svg/i.test(s)) return "";
  s += open.reverse().map((t) => `</${t}>`).join("");
  s = s.replace(/&(?!#?\w+;)/g, "&amp;").replace(/&nbsp;/g, "\u00a0");   /* sonst ist es kein gültiges XML */
  if (!/\sxmlns=/.test(s)) s = s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return s.replace(/^<svg(?:"[^"]*"|'[^']*'|[^'">])*>/i, (tag) => tag + DIA_STYLE);
}
export const diaSrc = (code) => { const s = healSvg(code); return s ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}` : ""; };
/* Seitenverhältnis aus der viewBox: der Platz steht sofort fest, nichts springt */
export function diaRatio(code) { const m = code.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i); return m && +m[1] && +m[2] ? `${m[1]} / ${m[2]}` : ""; }
export const diaTitle = (code) => (code.match(/<title>([^<]{1,80})<\/title>/i)?.[1] || code.match(/<text[^>]*>([^<]{2,60})/i)?.[1] || "Zeichnung").trim();
export function diaFrame(escapedCode) {
  const code = unesc(escapedCode), src = diaSrc(code), ratio = diaRatio(code);
  return src ? `<img class="dia" alt="${attr(diaTitle(code))}" decoding="sync"${ratio ? ` style="aspect-ratio:${ratio}"` : ""} src="${attr(src)}">` : "";
}

/* Ganzes Dokument für die Vorschau in den Artefakten (Code ist hier nicht maskiert) */
export const widgetDoc = (code) => `${HEAD}${code}`;
export const widgetTitle = (code) => (code.match(/<!--\s*Titel:\s*([^>]{1,80}?)\s*-->/i)?.[1] || code.match(/<h[1-3][^>]*>([^<]{1,80})<\/h[1-3]>/i)?.[1] || "Widget").trim();

/* Gespeicherter Stand je Widget (nur auf diesem Gerät, höchstens 100 KB je Widget) */
let wstore = null;
const loadStore = () => (wstore ||= getKv("wstore").then((v) => (v && typeof v === "object" ? v : {})).catch(() => ({})));

const VH = /[\d.](?:d|s|l)?vh\b/;
/* Höhe und Fehler aus den Widgets; nur von eigenen iframes angenommen */
addEventListener("message", (e) => {
  const d = e.data; if (!d || !d.aqlw) return;
  const f = [...document.querySelectorAll("iframe.wdg")].find((x) => x.contentWindow === e.source);
  if (!f) return;
  /* Rechnet ein Widget in vh, hängt seine Höhe am Rahmen: nachführen ließe ihn endlos wachsen, darum feste Höhe */
  if (d.aqlw === "h") f.style.height = VH.test(f.srcdoc) ? "28rem" : `${Math.min(Math.max(Number(d.h) || 0, 48), 1600)}px`;
  const wid = f.dataset.wid;
  if (d.aqlw === "ready" && wid) loadStore().then((st) => e.source.postMessage({ aqlw: "load", v: st[wid] || null }, "*"));
  if (d.aqlw === "save" && wid && typeof d.v === "string" && d.v.length < 100_000) loadStore().then((st) => { st[wid] = d.v; setKv("wstore", st).catch(() => {}); });
  if (d.aqlw === "err" && !f.nextElementSibling?.classList.contains("wdg-err")) {
    const m = String(d.m).slice(0, 160), n = document.createElement("div"); n.className = "wdg-err";
    const t = document.createElement("span"); t.textContent = `Das Widget hat einen Fehler: ${m}`;
    const b = document.createElement("button"); b.type = "button"; b.textContent = "Reparieren lassen";
    b.addEventListener("click", () => dispatchEvent(new CustomEvent("yun:repair", { detail: `Das Widget hat einen Fehler: „${m}“. Bitte korrigiere es und schick es ganz neu.` })));
    n.append(t, b); f.after(n);
  }
});

/* Steht in jeder Frage mit drin (rund 1600 Tokens, bei DeepSeek unter 0,01 ct). Früher holte das Modell die Regeln erst über ein Werkzeug:
   das kostete vor jeder Zeichnung eine ganze zusätzliche Runde samt neuem Nachdenken. */
export const WIDGET_PROMPT = `Veranschaulichen: Zeichne, wenn man etwas sehen muss, um es zu verstehen (Menge, Verlauf, Aufbau, Ablauf, Vergleich, Beweis). Fakten, Meinungen und kurze Antworten bleiben Text.

Erst die Idee, in einem Gedanken: Welcher eine Satz soll beim Hinsehen klar werden? Zeig das Warum, nicht den Text noch einmal in Kästen. Übersetze die Sache in etwas, das man sieht:
- Anzahl, Summe, Anteil: gefüllte Kacheln oder Flächen, die man zählen und vergleichen kann, statt Zahlen in Rahmen.
- Formel, Beweis: dieselbe Menge ergänzen, umlegen oder teilen, bis das Ergebnis dasteht.
- Etwas hängt von einem Wert ab: Kurve oder Form, die sich mit einem Regler ändert, das Ergebnis live darunter.
- Algorithmus, Datenstruktur, Code: der Zustand je Schritt mit Zurück und Weiter, das gerade Betrachtete farbig, Erledigtes blass.
- Aufbau, Hierarchie: ineinander oder übereinander liegende Flächen. Ablauf: ein Weg von oben nach unten, Abzweigungen beschriftet.
- Vergleich: gleiche Skala, direkt nebeneinander. Zeit: eine Achse.
Passt ein greifbares Bild aus dem Alltag oder der Sache selbst besser, nimm das. Wähl für jede Frage neu.

Form: Reicht ein festes Bild, nimm einen Codeblock mit der Sprache svg (erscheint schon beim Schreiben). Versteht man es erst durch Ändern oder Schritt für Schritt, nimm einen Codeblock mit der Sprache widget. Höchstens eine Zeichnung je Gedanke, sofort losschreiben.

Bedienen (nur widget): Jede Bedienung beantwortet eine Frage, die er sich beim Hinsehen stellt. Eine Hauptbedienung, höchstens eine zweite.
- Frage und Trick trennen: Hilfsteile (Ergänzung, Hilfslinie, Gegenstück, Lösung) lassen sich aus- und wieder einblenden. Ohne sie sieht man die Aufgabe, mit ihnen, warum die Lösung stimmt. Knopf sagt, was passiert („Zweite Hälfte ausblenden“).
- „Gilt das immer?“: Regler von einem ganz kleinen bis zu einem großen Fall. „Was wäre wenn?“: eine Annahme umschalten. „Wie kam es dazu?“: Schritte vor und zurück.
- Rechenweg und Ergebnis passen immer zu dem, was gerade zu sehen ist: ausgeblendet 1 + 2 + 3 + 4 = 10, eingeblendet 4 · 5 / 2 = 10.
- Was sich nicht ändert, bleibt an seinem Platz, damit der Unterschied auffällt.

Gestaltung:
- Ein Hauptmotiv, groß und mittig, viel Luft. Weglassen, was nichts erklärt: keine Rahmen um alles, keine sichtbare Überschrift im Bild, keine Deko, keine Verläufe, keine Schatten.
- Farbe trägt Bedeutung: var(--c1) violett, var(--c2) grün, var(--c3) blau, var(--c4) orange, var(--c5) rosa. Meist zwei, höchstens drei; gleiche Sache, gleiche Farbe. Üblich ist Violett mit Grün; variiere, wenn das Thema andere nahelegt (Wasser blau, Wärme orange), Violett und Blau nicht direkt nebeneinander. Schrift auf diesen Farben: var(--auf). Alles Übrige: var(--ink) Text, var(--text-2) Nebentext, var(--raised) neutrale Fläche, var(--line) Linien und Achsen. Hintergrund bleibt frei. Zusammengehörige Flächen auch blass mit fill-opacity 0.2.
- Flächen füllen statt umranden, kleine Lücken (3 px) zwischen Kacheln, Ecken rx 4, gleiche Abstände, alles an einem Raster.
- Wenig Text, deutsch, kurz, direkt an der Stelle, die er meint. Nichts überlappt oder wird abgeschnitten.

svg: vollständiges <svg viewBox="0 0 360 H"> ohne width und height, zuerst <title>kurzer Name</title>, Schrift 13 bis 16 px, Zeilen von Hand umbrechen, Reihenfolge von oben nach unten, höchstens etwa 60 Elemente, kein <script>, kein <foreignObject>, keine Bilder.
widget: eigenständiges HTML für den <body> mit <script>, ohne Netz und externe Dateien, möglichst unter 70 Zeilen. Erste Zeile <!-- Titel: kurzer Name -->. Breite 100 %, keine vh, kein alert, kein localStorage. Beim Öffnen steht schon ein gutes Beispiel da, nicht leer. Der Platz bleibt beim Bedienen möglichst gleich groß. Merken: yun.save(objekt), beim Öffnen yun.onLoad((objekt oder null) => …). Fertig gestaltet sind Knöpfe, Regler und diese Klassen, also kein eigenes CSS dafür:
<label class="reg">n <input type="range" id="n" min="1" max="10" value="4"><output id="o">4</output></label>
<svg viewBox="0 0 340 200" id="b"></svg>
<div class="leg"><span><i style="background:var(--c1)"></i>Bedeutung</span></div>
<p class="hin">Rechenweg oder was gerade passiert</p><p class="wert" id="w">Ergebnis</p>
<div class="btns"><button>Weiter</button></div>

Nach der Zeichnung ein bis zwei Sätze, was er ausprobieren und dabei bemerken soll. Nicht beschreiben, was man ohnehin sieht.`;
