/* Widgets: Das Modell schreibt einen Block ```widget mit eigenständigem HTML, CSS und JS.
   Yún zeigt ihn in einem abgeschotteten iframe: eigene Herkunft, kein Netz, kein Zugriff auf Yún.
   Einfache Zeichnungen kommen als Block ```svg: ohne Skript, als Bild gezeigt, und schon während das Modell schreibt. */
import { getKv, setKv } from "./db.js";
const KEY = "aql.widgets";
export const widgetsOn = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export const toggleWidgets = () => { try { localStorage.setItem(KEY, widgetsOn() ? "0" : "1"); } catch {} return widgetsOn(); };

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* Farben in Zeichnungen und Widgets: Graus, Blau, Orange und Rosa aus dem Stylesheet (app.css), Violett und Grün nach Ehsans Wahl (Entwurf A, Violett etwas heller, damit dunkle Schrift darauf lesbar ist). c1 bis c5 trennen Bedeutungen, "auf" ist Schrift auf diesen Farben, t1 bis t5 sind dieselben Töne als ruhige dunkle Fläche.
   Linien sind hier kräftiger als in der Oberfläche (dort 4 % Weiß): in einer Zeichnung tragen sie Inhalt. */
const VARS = "--ink:#efefef;--text-2:#9c9c9c;--line:#ffffff24;--card:#1f1f1f;--raised:#3b3b3b;--mark:#efefef;--c1:#8b7ce0;--c2:#5ad19a;--c3:#84b9f3;--c4:#f39e77;--c5:#f297bb;--t1:#302d41;--t2:#263e33;--t3:#2e3945;--t4:#45342c;--t5:#443239;--auf:#191919;";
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
.hin{margin:10px 0 0;color:var(--text-2);font-size:.9375rem}.wert{margin:4px 0 14px;font-size:1.125rem;font-weight:500;line-height:1.35;font-variant-numeric:tabular-nums}svg+.wert,svg+.hin{margin-top:14px}.btns{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px}.btns .schritt{margin-left:auto;color:var(--text-2);font-size:.875rem;font-variant-numeric:tabular-nums}
.wahl{margin:0 0 16px;color:var(--text-2);font-size:.9375rem}.wahl div{display:flex;gap:8px;margin-top:8px}.wahl button{flex:1;min-width:0;padding:0 4px}.wahl button[aria-pressed=true]{background:var(--t3);color:var(--c3)}
pre{margin:0 0 14px;padding:12px 14px;border-radius:10px;background:var(--card);font:400 .8125rem/1.55 ui-monospace,Menlo,monospace;overflow-x:auto}
svg{display:block;max-width:100%;height:auto;margin:0 auto}svg text:not([fill],[style*=fill],[fill] *){fill:var(--ink)}svg .frei{paint-order:stroke;stroke:#191919;stroke-width:5px;stroke-linejoin:round}</style>
<script>(()=>{const up=()=>{const b=document.body;if(b)parent.postMessage({aqlw:"h",h:b.scrollHeight},"*")};
addEventListener("DOMContentLoaded",()=>new ResizeObserver(up).observe(document.body));
addEventListener("load",()=>{up();parent.postMessage({aqlw:"ready"},"*");});
addEventListener("error",(e)=>parent.postMessage({aqlw:"err",m:String(e.message||e)},"*"));
const fns=[];let got=false,val=null;
addEventListener("message",(e)=>{if(e.source!==parent||!e.data||e.data.aqlw!=="load")return;got=true;try{val=e.data.v?JSON.parse(e.data.v):null}catch{val=null}fns.forEach((f)=>f(val));});
window.yun={save:(v)=>parent.postMessage({aqlw:"save",v:JSON.stringify(v)},"*"),onLoad:(f)=>{fns.push(f);if(got)f(val);},
schritte:(n,f,s=0)=>{const d=document,b=d.createElement("div"),z=d.createElement("button"),w=d.createElement("button"),t=d.createElement("span");let i=s;b.className="btns";t.className="schritt";z.textContent="Zurück";
const go=()=>{z.disabled=!i;w.textContent=i===n-1?"Von vorn":"Weiter";t.textContent="Schritt "+(i+1)+" von "+n;f(i);};z.onclick=()=>{i=Math.max(0,i-1);go();};w.onclick=()=>{i=i===n-1?0:i+1;go();};b.append(z,w,t);d.body.append(b);go();},
wahl:(l,a,f,s=0)=>{const d=document,b=d.createElement("div"),r=d.createElement("div");b.className="wahl";b.textContent=l;const go=(i)=>{[...r.children].forEach((x,k)=>x.setAttribute("aria-pressed",k===i));f(i);};
a.forEach((x,i)=>{const k=d.createElement("button");k.textContent=x;k.onclick=()=>go(i);r.append(k);});b.append(r);d.body.prepend(b);go(s);}};})()</script>`;
const HEAD_ATTR = attr(HEAD);

/* code kommt bereits HTML-maskiert aus render() (&, <, >); für das Attribut fehlen nur noch die Anführungszeichen */
/* Kennung je Widget (aus dem Code): darunter merkt sich Yún, was das Widget mit yun.save() speichert */
const unesc = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export function widgetId(code) { let h = 0x811c9dc5; for (let i = 0; i < code.length; i++) { h ^= code.charCodeAt(i); h = Math.imul(h, 0x01000193); } return `w${(h >>> 0).toString(36)}`; }
/* Höhe je Widget merken: beim nächsten Öffnen steht der Platz sofort fest, nichts springt. Geladen wird ein Widget erst, wenn es in die Nähe kommt. */
const HK = "yun.wh"; let hoehen = null;
const hoehe = () => { if (!hoehen) { try { hoehen = JSON.parse(localStorage.getItem(HK)) || {}; } catch { hoehen = {}; } } return hoehen; };
function merkeHoehe(wid, h) {
  const m = hoehe(); if (m[wid] === h) return;
  delete m[wid]; m[wid] = h; for (const k of Object.keys(m).slice(0, -150)) delete m[k];
  clearTimeout(merkeHoehe.t); merkeHoehe.t = setTimeout(() => { try { localStorage.setItem(HK, JSON.stringify(m)); } catch {} }, 600);
}
export function widgetFrame(escapedCode, live) {
  if (live) return `<div class="wdg-wait">Baut ein Widget …</div>`;
  const wid = widgetId(unesc(escapedCode)), h = +hoehe()[wid];
  return `<iframe class="wdg" loading="lazy" sandbox="allow-scripts" title="Widget" data-wid="${wid}"${h ? ` style="height:${h}px"` : ""} srcdoc="${HEAD_ATTR}${escapedCode.replace(/"/g, "&quot;")}"></iframe>`;
}
/* Die Antwort endete mitten im Widget: das halbe läuft nicht, neu bauen geht mit einem Tipp */
export const widgetHalb = () => `<div class="wdg-err"><span>Das Widget ist unvollständig.</span><button type="button" data-wneu>Neu bauen lassen</button></div>`;
addEventListener("click", (e) => { if (e.target.closest?.("[data-wneu]")) dispatchEvent(new CustomEvent("yun:repair", { detail: "Das Widget ist unvollständig angekommen. Bitte schick es ganz neu." })); });
/* ---------- Zeichnungen (```svg) ----------
   Gezeigt als <img>: darin laufen keine Skripte und nichts wird nachgeladen, egal was das Modell schreibt. */
/* Schriftfarbe nur vorgeben, wo die Zeichnung keine nennt: eine feste Regel würde jedes fill="…" an Texten überschreiben */
const DIA_STYLE = `<style>:root{${VARS}color:#efefef}text{font-family:-apple-system,system-ui,sans-serif}text:not([fill],[style*=fill],[fill] *){fill:#efefef}.frei{paint-order:stroke;stroke:#191919;stroke-width:5px;stroke-linejoin:round}</style>`;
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
  const wid = f.dataset.wid;
  if (d.aqlw === "h") {
    const vh = VH.test(f.srcdoc), h = Math.min(Math.max(Number(d.h) || 0, 48), 1600); f.style.height = vh ? "28rem" : `${h}px`;
    if (wid && !vh && !f.classList.contains("full")) merkeHoehe(wid, Math.round(h));
  }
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

/* Anleitung fürs Zeichnen. Die volle Fassung geht nur mit, wenn es im Chat ums Erklären oder Zeigen geht, sonst die kurze (spart rund 900 Tokens
   je Frage). Einmal voll, bleibt sie für den Chat: ein Hin und Her würde den Zwischenspeicher des Anbieters jedes Mal verwerfen. */
const SEHEN = /visuali|veranschaul|zeichn|diagramm|grafi|skizz|schaubild|zeig|darstell|animati|interaktiv|widget|simul|erkl[äa]r|funktionier|unterschied|vergleich|ablauf|aufbau|struktur|beweis|formel|kurve|algorithm|rekursi|verst(eh|änd)|wie (geht|l[äa]uft|entsteht)/i;
export const wantsViz = (text) => SEHEN.test(text || "");
export const VIZ_SHORT = `Veranschaulichen: Nur wenn ein Bild klar mehr hilft als Text, zeichne es als Codeblock mit der Sprache svg: <svg viewBox="0 0 360 H"> ohne width und height, zuerst <title>, ruhig, gefüllte Flächen, Farben var(--c1) violett, var(--c2) grün, var(--c3) blau, Schrift var(--ink), auf Farbe var(--auf), Linien var(--line), kein Skript.`;
export const WIDGET_PROMPT = `Veranschaulichen: Zeichne, wenn man etwas sehen muss, um es zu verstehen (Menge, Verlauf, Aufbau, Ablauf, Vergleich, Beweis). Fakten, Meinungen und kurze Antworten bleiben Text.
Beim Nachdenken nur in wenigen Sätzen festlegen: Was soll man sehen, welche Form, welche Bedienung. Kein Code, keine Koordinaten im Nachdenken, dann sofort schreiben. Mehrere Bilder nacheinander, jedes für sich.

Idee: Zeig das Warum, nicht den Text noch einmal in Kästen.
- Anzahl, Summe, Anteil: gefüllte Kacheln oder Flächen zum Zählen. Formel, Beweis: dieselbe Menge ergänzen, umlegen oder teilen, bis das Ergebnis dasteht.
- Hängt von einem Wert ab: Kurve oder Form mit Regler. Der Unterschied, um den es geht, ist selbst zu sehen (dicker Balken zwischen zwei Punkten).
- Algorithmus, Rekursion, Datenstruktur: der Zustand je Schritt, kurzer Code darüber, wenn es um Code geht. Darstellung wie im Rechner (Stapel wächst nach oben, Fertiges verschwindet).
- Vergleich: dieselbe Aufgabe an beiden Seiten, eine Bedienung steuert beide, der Aufwand wird mitgezählt („1 Zugriff“ gegen „4 Knoten besucht“).
- Aufbau: ineinander liegende Flächen. Ablauf: ein Weg von oben nach unten. Zeit: eine Achse.
Passt ein greifbares Bild besser, nimm das.

Form: Festes Bild: Codeblock mit der Sprache svg. Versteht man es erst durch Ändern oder Schritte: Codeblock mit der Sprache widget.
Bedienen: Eine Bedienung beantwortet eine Frage („Gilt das immer?“ Regler, „Wie kam es dazu?“ Schritte, „Was wäre bei …?“ Auswahl). Hilfsteile wie Ergänzung oder Lösung lassen sich ausblenden: ohne sie sieht man die Aufgabe, mit ihnen das Warum. Rechenweg und Ergebnis passen immer zum Bild. Was gleich bleibt, bleibt an seinem Platz.

Gestaltung:
- Ruhig: ein Hauptmotiv, viel Luft, keine Deko, keine Überschrift im Bild, keine Verläufe, keine Schatten.
- Farbe trägt Bedeutung: var(--c1) violett, var(--c2) grün, var(--c3) blau, var(--c4) orange, var(--c5) rosa. Meist zwei, höchstens drei. Üblich ist Violett mit Grün; variiere nach Thema.
- Volle Farbe für Kurven, Punkte und Zähl-Kacheln (Schrift darauf var(--auf)). Kästen mit Text ruhig: Fläche var(--t1) bis var(--t5) mit Schrift in der passenden Farbe var(--c1) bis var(--c5), nur für das gerade Aktive, Besuchte oder Fertige; der Rest var(--raised) oder nur Rand var(--line) mit Schrift var(--ink).
- Achsen haben Namen, Einheit und zwei, drei Werte; die zweite Kurve gestrichelt. Beschriftung ans freie Ende der Linie, nie auf eine Kreuzung; Texte nahe an Linien bekommen class="frei".
- Rechnung mit Schaubild: in der Antwort zuerst das Ergebnis in einem Satz, dann die Rechnung als Formel, dann das Bild. Der gesuchte Wert steht darin direkt an seinem Punkt (Schnittpunkt, Höchstwert) und als Wert an der Achse.
- Kacheln mit 3 px Lücke, rx 4, alles im Raster. Text kurz, deutsch, nichts überlappt.

svg: <svg viewBox="0 0 360 H"> ohne width und height, zuerst <title>kurzer Name</title>, Schrift 12 bis 16 px, von oben nach unten, höchstens etwa 60 Elemente, kein <script>, kein <foreignObject>, keine Bilder.
widget: HTML für den <body> mit <script>, ohne Netz, möglichst unter 60 Zeilen. Erste Zeile <!-- Titel: kurzer Name -->. Breite 100 %, keine vh, kein alert, kein localStorage. Es startet mit einem guten Beispiel. Fertig vorhanden, also kein eigenes CSS und keine eigenen Knöpfe dafür:
<label class="reg">Preis <input type="range" id="n" min="1" max="10" value="4"><output id="o">4 €</output></label>
<div class="leg"><span><i style="background:var(--c1)"></i>Bedeutung</span></div>
<p class="hin">Rechenweg</p><p class="wert">Ergebnis oder Folge in einem Satz</p><pre>kurzer Code</pre>
yun.schritte(8, (i) => { … }) setzt Zurück, Weiter und „Schritt 1 von 8“ unter das Widget und ruft die Funktion mit i ab 0 auf, auch gleich am Anfang.
yun.wahl("Zugriff auf Index", ["0", "1", "2"], (i) => { … }) setzt eine Auswahl nach oben.
yun.save(objekt) merkt, yun.onLoad((objekt oder null) => …) lädt.

Nach der Zeichnung ein bis zwei Sätze: was er ausprobieren und dabei bemerken soll.`;
