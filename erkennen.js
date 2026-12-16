/* Liest aus einer getippten Zeile, was gemeint ist: Termin, Frist oder Notiz (Entwurf „Tag C“).
   erkennen(text, jetzt) → { art: "notiz"|"termin"|"frist", datum "JJJJ-MM-TT", start "HH:MM", ende, titel }.
   Lieber zu vorsichtig: ohne klaren Tag oder eine Uhrzeit bleibt es eine Notiz. */
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const WT = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const KURZ = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MON = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const A = "(?<![\\p{L}\\d.:])", E = "(?![\\p{L}\\d])";                          /* Wortanfang und -ende, auch mit Umlauten */
const VOR = "(?:\\b(?:bis zum|bis|am|um|ab|den|für)\\s+)?";                      /* Bindewörter fallen mit weg */
const re = (s, flags = "iu") => new RegExp(s, flags);
const std = (h, m) => +h <= 23 && +(m || 0) <= 59 ? `${pad(+h)}:${pad(+(m || 0))}` : "";

export function erkennen(text, jetzt = new Date()) {
  let rest = ` ${text.trim()} `, datum = null, start = "", ende = "";
  const heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  const nimm = (rx, fn) => {
    const m = rest.match(rx);
    if (!m || fn(m) === false) return false;
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
    return true;
  };
  const tagImMonat = (d, m, y) => {
    let x = new Date(y ?? heute.getFullYear(), m - 1, d);
    if (x.getMonth() !== m - 1 || x.getDate() !== d) return false;
    if (y === undefined && x < heute) x = new Date(heute.getFullYear() + 1, m - 1, d);
    datum = x;
  };

  /* Zeitspanne: „16-18 Uhr“, „von 10 bis 12“ (mit „Uhr“ oder „von“, sonst wären es Seitenzahlen) */
  const spanne = (m) => { const a = std(m[2], m[3]), b = std(m[4], m[5]); if (!a || !b || !(m[1] || m[6])) return false; start = a; ende = b > a ? b : "23:59"; };   /* über Mitternacht: endet am selben Tag um 23:59 */
  nimm(re(`${A}(von\\s+)?(\\d{1,2})(?:[:.](\\d\\d))?\\s*(?:-|–|bis)\\s*(\\d{1,2})(?:[:.](\\d\\d))?(\\s*uhr)?${E}`), spanne);

  /* Datum */
  nimm(re(`${A}${VOR}(\\d{1,2})\\.\\s*(${MON.join("|")})(?:\\s+(\\d{4}))?${E}`), (m) => tagImMonat(+m[1], MON.indexOf(m[2].toLowerCase()) + 1, m[3] ? +m[3] : undefined))
  || nimm(re(`${A}${VOR}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d\\d)?${E}`), (m) => tagImMonat(+m[1], +m[2], m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined))
  || nimm(re(`\\b(?:am|bis|bis zum)\\s+(\\d{1,2})\\.(?![\\p{L}\\d])`), (m) => {
    const d = +m[1]; if (d < 1 || d > 31) return false;
    let x = new Date(heute.getFullYear(), heute.getMonth(), d);
    if (x < heute) x = new Date(heute.getFullYear(), heute.getMonth() + 1, d);
    datum = x;
  })
  || nimm(re(`${A}${VOR}übermorgen${E}`), () => { datum = plus(heute, 2); })
  || nimm(re(`(?<!guten )${A}${VOR}(heute|morgen)${E}`), (m) => { datum = plus(heute, m[1].toLowerCase() === "heute" ? 0 : 1); })
  || nimm(re(`${A}in\\s+(\\d{1,3})\\s+(tag|tagen|woche|wochen)${E}`), (m) => { datum = plus(heute, +m[1] * (m[2].toLowerCase().startsWith("w") ? 7 : 1)); })
  || nimm(re(`${A}nächste\\s+woche${E}`), () => { datum = plus(heute, 7 - ((heute.getDay() + 6) % 7)); })
  || nimm(re(`${A}${VOR}(?:nächsten\\s+)?(${WT.join("|")})${E}`), (m) => { datum = naechster(WT.indexOf(m[1].toLowerCase())); });

  /* Kurzform nur in klarer Stellung: mit Punkt, vor einer Uhrzeit, nach „bis/am“ oder am Ende (sonst träfe „So geht das“) */
  if (!datum) {
    const k = `(${KURZ.join("|")})`;
    const setze = (m) => { datum = naechster(KURZ.indexOf(m[1])); };
    nimm(re(`(?:\\b(?:bis|am)\\s+)${k}\\.?${E}`, "u"), setze)
    || nimm(re(`${A}${k}\\.(?!\\p{L})`, "u"), setze)
    || nimm(re(`${A}${k}${E}(?=\\s+(?:um\\s+)?\\d{1,2}(?:[:.]\\d\\d)?(?:\\s*uhr|\\s*$|\\s))`, "u"), setze)
    || nimm(re(`(?<=\\p{L}\\s)${k}(?=\\s*$)`, "u"), setze);
  }
  function naechster(wt) { return plus(heute, (wt - heute.getDay() + 7) % 7); }

  /* Uhrzeit */
  if (!start) {
    const zeit = (m) => { const a = std(m[1], m[2]); if (!a) return false; start = a; };
    nimm(re(`${A}(?:(?:um|ab|bis)\\s+)?(\\d{1,2})(?:[:.](\\d\\d))?\\s*uhr${E}`), zeit)
    || nimm(re(`${A}(?:(?:um|ab|bis)\\s+)?(\\d{1,2}):(\\d\\d)${E}`), zeit)
    || nimm(re(`\\bum\\s+(\\d{1,2})(?![\\p{L}\\d.,:])`), (m) => { const a = std(m[1]); if (!a) return false; start = a; });
  }

  const wann = datum || start;
  const frist = /(?<![\p{L}])(abgabe|abgeben|frist|deadline|fällig)(?![\p{L}])/iu.test(text) || /(?<![\p{L}])bis(?![\p{L}])/iu.test(text) && !ende;
  if (!wann) return { art: "notiz", datum: "", start: "", ende: "", titel: text.trim() };

  /* Nur eine Uhrzeit: heute, wenn sie noch kommt, sonst morgen */
  if (!datum) datum = start > `${pad(jetzt.getHours())}:${pad(jetzt.getMinutes())}` ? heute : plus(heute, 1);
  const art = frist ? "frist" : "termin";
  if (art === "termin" && start && !ende) ende = +start.slice(0, 2) >= 23 ? "23:59" : `${pad(+start.slice(0, 2) + 1)}${start.slice(2)}`;
  const titel = rest.replace(/(?<![\p{L}])(bis|um|am)(?=\s*$)/iu, "").replace(/\s+/g, " ").replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, "").trim() || text.trim();
  return { art, datum: iso(datum), start, ende: art === "frist" ? "" : ende, titel };
}
