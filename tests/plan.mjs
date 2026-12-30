/* node tests/plan.mjs: Zeitplan aus dem Text */
import { planLesen as p, planText as t, nameAus } from "../plan.js";
let f = 0; const J = new Date(2026, 11, 30, 11, 0);
const ok = (s, soll) => { const ist = t(p(s, J)), g = ist === soll; if (!g) f++; console.log(`${g ? "  ok   " : "  FEHL "}${s} → ${ist}${g ? "" : `, erwartet ${soll}`}`); };
ok("Jeden Morgen um 7 die wichtigsten KI-Nachrichten", "Täglich um 07:00");
ok("Schick mir täglich eine Vokabel", "Täglich um 08:00");
ok("Schau werktags um 6:30 Uhr nach Störungen", "Werktags um 06:30");
ok("Jeden Freitag neue Fördermittel für Gastronomie in Berlin", "Freitags um 08:00");
ok("montags und donnerstags um 18 Uhr Angebote prüfen", "Mo, Do um 18:00");
ok("Jeden Montag und Mittwoch um 9", "Mo, Mi um 09:00");
ok("abends um 8 den Tag zusammenfassen", "Täglich um 20:00");
ok("Jeden Abend Wetter für morgen", "Täglich um 19:00");
ok("Prüfe stündlich den Preis", "Jede Stunde");
ok("Prüfe alle 6 Stunden den Preis", "Alle 6 Stunden");
ok("Alle 2 Tage nachsehen", "Alle 2 Tage");
ok("Einmal pro Woche Mietspiegel", "Montags um 08:00");
ok("Morgen um 9 erinnere mich an die Gewerbeanmeldung", "Am 31.12. um 09:00");
ok("Morgen früh das Wetter in Bremen", "Am 31.12. um 08:00");
ok("Such mir einen Zug morgen um 9 nach Berlin", "Einmal, sofort");
ok("Was kostet ein Dönergrill?", "Einmal, sofort");
ok("Vergleiche 3 Kassensysteme bis 100 €", "Einmal, sofort");
ok("Fasse den Freitag im Bundestag zusammen", "Einmal, sofort");
ok("Welche Filme laufen heute?", "Einmal, sofort");
ok("Recherchiere 2027 geltende Mindestlöhne", "Einmal, sofort");
for (const [a, b] of [["Such jeden Freitag um 8 neue Fördermittel für Gastronomie in Berlin", "Neue Fördermittel für Gastronomie in Berlin"], ["Schick mir täglich um 7 Uhr die KI-Nachrichten.", "Die KI-Nachrichten"], ["Vergleiche Kassensysteme", "Kassensysteme"], ["Jeden Montag und Donnerstag um 9 neue Stellenanzeigen prüfen", "Neue Stellenanzeigen prüfen"], ["montags und freitags das Wetter", "Das Wetter"]]) { const g = nameAus(a) === b; if (!g) f++; console.log(`${g ? "  ok   " : "  FEHL "}Name: ${nameAus(a)}`); }
console.log(f ? `${f} Fehler` : "Ergebnis: alles in Ordnung"); process.exit(f ? 1 : 0);
