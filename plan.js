/* Zeitplan einer Aufgabe: liest ihn aus dem Text („jeden Morgen um 7“), sagt ihn in Worten.
   plan: { art: "jetzt" } | { art: "einmal", datum, zeit } | { art: "tage", tage: [1 = Mo … 7 = So], zeit } | { art: "stunden", alle }
   Lieber zu vorsichtig: ohne klares Wort für Wiederholung läuft eine Aufgabe einmal und sofort. */
import { erkennen } from "./erkennen.js";

const TAGE = ["montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag"], KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
export const ALLE = [1, 2, 3, 4, 5, 6, 7], WERK = [1, 2, 3, 4, 5];
const pad = (n) => String(n).padStart(2, "0"), W = "(?<![\\p{L}\\d])", E = "(?![\\p{L}\\d])";
const hat = (t, s) => new RegExp(`${W}(?:${s})${E}`, "iu").test(t);

function zeitAus(t) {
  const m = /(?<![\d.])(?:um|gegen|ab)\s+(\d{1,2})(?:[:.](\d\d))?(?:\s*uhr)?(?![\d.]*\p{L})/iu.exec(t) || /(?<![\d.:])(\d{1,2})(?:[:.](\d\d))?\s*uhr/iu.exec(t);
  if (m && +m[1] < 24 && +(m[2] || 0) < 60) {
    const spaet = +m[1] >= 1 && +m[1] < 12 && hat(t, "abends?|nachmittags?");   /* „abends um 8“ ist 20 Uhr */
    return `${pad(+m[1] + (spaet ? 12 : 0))}:${m[2] || "00"}`;
  }
  return hat(t, "mittags?") ? "12:00" : hat(t, "nachmittags?") ? "16:00" : hat(t, "abends?") ? "19:00" : null;
}
export function planLesen(text, jetzt = new Date()) {
  const t = ` ${text} `, zeit = zeitAus(t);
  const n = /(?<!\p{L})alle\s+(\d{1,3})\s+(stunden|tage)/iu.exec(t);
  if (n && n[2].toLowerCase() === "stunden") return { art: "stunden", alle: Math.min(168, Math.max(1, +n[1])) };
  if (hat(t, "stündlich|jede stunde")) return { art: "stunden", alle: 1 };
  if (n) return { art: "stunden", alle: Math.min(168, +n[1] * 24) };
  const tage = (l) => ({ art: "tage", tage: l, zeit: zeit || "08:00" });
  const einzeln = TAGE.map((d, i) => (hat(t, `jede[nr]?\\s+(?:\\p{L}+\\s*(?:,|und)\\s*)*${d}|${d}s`) ? i + 1 : 0)).filter(Boolean);
  if (einzeln.length) return tage(einzeln);
  if (hat(t, "werktags|werktäglich|jeden werktag|unter der woche")) return tage(WERK);
  if (hat(t, "(?:jedes|am) wochenende")) return tage([6, 7]);
  if (hat(t, "täglich|jeden (?:tag|morgen|mittag|nachmittag|abend)|morgens|abends|mittags")) return tage(ALLE);
  if (hat(t, "wöchentlich|jede woche|einmal (?:pro|die|in der) woche")) return tage([1]);
  /* Einmal später: nur, wenn der Satz mit dem Zeitpunkt beginnt. „Such einen Zug morgen um 9“ meint den Zug, nicht dich. */
  const kopf = text.trim().split(/\s+/).slice(0, 5).join(" ");
  if (/^(?:am|um|heute|morgen|übermorgen|nächsten|in \d|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)/i.test(kopf)) {
    const r = erkennen(kopf.replace(/^morgen früh/i, "morgen um 8 Uhr").replace(/^heute abend(?!\s+um)/i, "heute um 19 Uhr"), jetzt);
    if (r.datum && r.start) return { art: "einmal", datum: r.datum, zeit: r.start };
  }
  return { art: "jetzt" };
}
const gleich = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export function planText(p) {
  if (p?.art === "stunden") return p.alle === 1 ? "Jede Stunde" : p.alle % 24 === 0 ? (p.alle === 24 ? "Alle 24 Stunden" : `Alle ${p.alle / 24} Tage`) : `Alle ${p.alle} Stunden`;
  if (p?.art === "tage") {
    const l = p.tage?.length ? [...p.tage].sort((a, b) => a - b) : ALLE;
    const wann = gleich(l, ALLE) ? "Täglich" : gleich(l, WERK) ? "Werktags" : gleich(l, [6, 7]) ? "Am Wochenende" : l.length === 1 ? `${TAGE[l[0] - 1][0].toUpperCase()}${TAGE[l[0] - 1].slice(1)}s` : l.map((d) => KURZ[d - 1]).join(", ");
    return `${wann} um ${p.zeit}`;
  }
  if (p?.art === "einmal") { const [, m, d] = p.datum.split("-"); return `Am ${+d}.${+m}. um ${p.zeit}`; }
  return "Einmal, sofort";
}
/* Zeitpunkt in Alltagssprache: „heute 08:00“, „morgen 08:00“, „Mo 08:00“, „12.1. 08:00“ */
export function wannText(ts, jetzt = Date.now()) {
  const d = new Date(ts), n = new Date(jetzt), tag = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), k = Math.round((tag(d) - tag(n)) / 864e5), z = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${k === 0 ? "heute" : k === 1 ? "morgen" : k === -1 ? "gestern" : Math.abs(k) < 7 ? KURZ[(d.getDay() + 6) % 7] : `${d.getDate()}.${d.getMonth() + 1}.`} ${z}`;
}
/* Name der Aufgabe: der Text ohne Zeitangabe und Höflichkeit, höchstens sechs Wörter */
export function nameAus(text) {
  let t = text.split(/[.!?\n]/)[0].replace(new RegExp(`${W}(?:bitte|täglich|werktags|wöchentlich|stündlich|morgens|abends|mittags|jede[nrs]?\\s+(?:tag|morgen|abend|mittag|nachmittag|woche|stunde|werktag|${TAGE.join("|")})(?:\\s*(?:,|und)\\s*(?:${TAGE.join("|")}))*|(?:${TAGE.join("|")})s(?:\\s*(?:,|und)\\s*(?:${TAGE.join("|")})s)*|alle\\s+\\d+\\s+\\p{L}+|(?:um|gegen|ab)\\s+\\d{1,2}(?:[:.]\\d\\d)?(?:\\s*uhr)?|\\d{1,2}(?:[:.]\\d\\d)?\\s*uhr)${E}`, "giu"), " ")
    .replace(/^\s*(?:und\s+)?(?:such(?:e|st)?|schau(?:e)?|prüf(?:e)?|schick(?:e)?|sag(?:e)?|gib|zeig(?:e)?|fass(?:e)?|melde|beobachte|recherchier(?:e)?|vergleich(?:e)?)\s+(?:(?:mir|dich|nach|ob|für mich)\s+)*/i, "").replace(/\s+/g, " ").trim();
  const w = (t || text.trim()).split(" ").slice(0, 6).join(" ").replace(/[,;:]$/, "");
  return (w[0] || "").toUpperCase() + w.slice(1, 48);
}
