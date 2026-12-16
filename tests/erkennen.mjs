/* Erkennung der Schreibleiste: node tests/erkennen.mjs (heute = Mittwoch, 16.12.2026, 13:00) */
import { erkennen } from "../erkennen.js";
const now = new Date(2026, 11, 16, 13, 0);
const F = [
  ["Schicht von 22 bis 1 Uhr", "termin", "2026-12-16", "22:00", "23:59", "Schicht"],
  ["Friseur Fr 16 Uhr", "termin", "2026-12-18", "16:00", "17:00", "Friseur"],
  ["Abgabe Mathe bis Montag", "frist", "2026-12-21", "", "", "Abgabe Mathe"],
  ["Milch kaufen", "notiz"],
  ["Tutor fragen morgen", "termin", "2026-12-17", "", "", "Tutor fragen"],
  ["Zahnarzt am 7.1. um 9:30", "termin", "2027-01-07", "09:30", "10:30", "Zahnarzt"],
  ["Lernen von 10 bis 12 Uhr", "termin", "2026-12-17", "10:00", "12:00", "Lernen"],
  ["Lerngruppe heute 16-18 Uhr", "termin", "2026-12-16", "16:00", "18:00", "Lerngruppe"],
  ["Übungsblatt 8 bis 23. Dezember 23:59", "frist", "2026-12-23", "23:59", "", "Übungsblatt 8"],
  ["Mama anrufen 18 Uhr", "termin", "2026-12-16", "18:00", "19:00", "Mama anrufen"],
  ["Sport übermorgen", "termin", "2026-12-18", "", "", "Sport"],
  ["Paket holen in 3 Tagen", "termin", "2026-12-19", "", "", "Paket holen"],
  ["Mach das so wie gestern", "notiz"],
  ["So geht das nicht", "notiz"],
  ["Kapitel 4.2 lesen", "notiz"],
  ["Seite 12-14 wiederholen", "notiz"],
  ["Bis zum Kern denken", "notiz"],
  ["Abgabe Teamprojekt Mittwoch", "frist", "2026-12-16", "", "", "Abgabe Teamprojekt"],
  ["Treffen Di.", "termin", "2026-12-22", "", "", "Treffen"],
  ["Klausur anmelden bis 8.1.2027", "frist", "2027-01-08", "", "", "Klausur anmelden"],
  ["Kino am 20.", "termin", "2026-12-20", "", "", "Kino"],
  ["Guten Morgen sagen", "notiz"],
  ["Nächste Woche Steuer machen", "termin", "2026-12-21", "", "", "Steuer machen"],
  ["Arzt um 8", "termin", "2026-12-17", "08:00", "09:00", "Arzt"],
  ["morgen um 14.30 Uhr Prof", "termin", "2026-12-17", "14:30", "15:30", "Prof"],
];
let bad = 0;
for (const [text, art, datum, start, ende, titel] of F) {
  const r = erkennen(text, now);
  const got = art === "notiz" ? [r.art] : [r.art, r.datum, r.start, r.ende, r.titel];
  const want = art === "notiz" ? ["notiz"] : [art, datum, start, ende, titel];
  if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log("FEHL", text, "\n   ", JSON.stringify(got), "\n statt", JSON.stringify(want)); }
}
console.log(`${F.length - bad} von ${F.length} richtig`);
process.exit(bad ? 1 : 0);
