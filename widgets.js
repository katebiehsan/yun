/* Widgets: Das Modell schreibt einen Block ```widget mit eigenständigem HTML, CSS und JS.
   Yún zeigt ihn in einem abgeschotteten iframe: eigene Herkunft, kein Netz, kein Zugriff auf Yún.
   Einfache Zeichnungen kommen als Block ```svg: ohne Skript, als Bild gezeigt, und schon während das Modell schreibt. */
import { getKv, setKv } from "./db.js";
const KEY = "aql.widgets";
export const widgetsOn = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export const toggleWidgets = () => { try { localStorage.setItem(KEY, widgetsOn() ? "0" : "1"); } catch {} return widgetsOn(); };

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* Kopf jedes Widgets: kein Netz (CSP), Grundfarben wie Yún, Höhe und Fehler an Yún melden */
const HEAD = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:">
<style>:root{color-scheme:dark;--ink:#efefef;--text-2:#9c9c9c;--line:#ffffff0a;--card:#1f1f1f;--raised:#3b3b3b;--mark:#efefef;--ease:cubic-bezier(.23,1,.32,1)}
*{box-sizing:border-box}html,body{margin:0;background:transparent;color:var(--ink);font:400 1rem/1.5 -apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%}
body{position:relative;padding:12px}button{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:8px;min-height:44px;padding:0 14px}
button:active{transform:scale(.97)}input,select{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:8px;min-height:44px;padding:0 10px}
input[type=range]{padding:0;accent-color:var(--mark)}svg{max-width:100%;height:auto}</style>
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
const DIA_STYLE = "<style>:root{--ink:#efefef;--text-2:#9c9c9c;--line:#ffffff0a;--card:#1f1f1f;--raised:#3b3b3b;--mark:#efefef;color:#efefef}text{font-family:-apple-system,system-ui,sans-serif;fill:#efefef}</style>";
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

/* Steht in jeder Frage mit drin (rund 450 Tokens). Früher holte das Modell die Regeln erst über ein Werkzeug: das kostete vor jeder
   Zeichnung eine ganze zusätzliche Runde samt neuem Nachdenken. */
export const WIDGET_PROMPT = `Veranschaulichen: Hilft ein Bild der Erklärung klar, zeichne es direkt in die Antwort. Text bleibt der Normalfall. Plane die Gestaltung nicht lange, schreib sofort los. Nimm immer die einfachste Form:
1. Ablauf, Aufbau, Vergleich, Zusammenhang, Kurve: Codeblock mit der Sprache svg. Er erscheint schon beim Schreiben. Ein vollständiges <svg viewBox="0 0 360 H"> ohne width und height, höchstens etwa 30 Elemente, nur Formen und <text> (ab 12 px, Zeilen von Hand umbrechen, nichts überlappt), kein <script>, kein <foreignObject>, keine Bilder. Reihenfolge von oben nach unten.
2. Nur wenn man etwas bedienen soll (Rechner, Regler, Schritte zum Durchklicken, Animation): Codeblock mit der Sprache widget. Eigenständiges HTML für den <body> mit <style> und <script>, ohne Netz, ohne externe Dateien. Kurz halten, möglichst unter 80 Zeilen. Erste Zeile <!-- Titel: kurzer Name -->. Breite 100 %, keine vh-Einheiten, Touch-Ziele ab 44 px, kein alert, kein localStorage. Merken: yun.save(objekt), beim Öffnen yun.onLoad((objekt oder null) => …).
Farben in beiden nur über var(--ink) Text, var(--text-2) Nebentext, var(--line) Linien, var(--card) und var(--raised) Flächen, var(--mark) Akzent (Text darauf in var(--card)); Hintergrund durchsichtig, keine Verläufe, keine Schatten. Beschriftung deutsch. Danach höchstens ein Satz dazu.`;
