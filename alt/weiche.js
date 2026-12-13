/* Modell-Weiche: prüft nur auf dem Gerät (keine Anfrage, keine Kosten), ob das gewählte Modell zur Frage passt.
   Sie rät bloß über Stichwörter und kann danebenliegen. Umgestellt wird nie von selbst. */

/* Wortanfang, auch bei Umlauten */
const words = (list) => new RegExp(`(?<!\\p{L})(?:${list})`, "iu");
/* Mathe und schwere Fragen: dafür steht Qwen */
const HARD = words("beweis|beweise|widerleg|herleit|leite\\s.{0,60}\\sher(?!\\p{L})|zeige,? dass|induktion|altklausur|klausuraufgabe|übungsaufgabe|übungsblatt|integral|integrier|ableitung|differential|differenzial|matrix|matrizen|eigenwert|determinante|vektorraum|gleichungssystem|grenzwert|konvergen|stochastik|wahrscheinlichkeit|aussagenlogik|prädikatenlogik|komplexität|laufzeitanalyse|o-notation");
const MATH = /[∫∑∏√∀∃≤≥≠∈∪∩]|\\(?:frac|sum|int|lim)|[a-z]\^\{?\d|(?<![a-z])f\(x\)/i;
/* Kein Fall für die Weiche nach unten: längere Arbeit, auch wenn die Frage kurz ist */
const HEAVY = words("analys|vertrag|prüf|programm|code|java(?!\\p{L})|python|sql|zusammenf|ausführlich|vergleich|entw[uü]rf|entwirf|schreib|formulier|rechne|berechn|aufgabe|lös|fehler|bug|gutachten|klausur|plane|konzept");

const SHORT = 160, BASE = 600, OUT = 800;
const hard = (t) => HARD.test(t) || MATH.test(t);

/* Geschätzte Kosten einer Antwort in Cent */
export const estimate = (m, chars) => ((chars / 3.5 + BASE) * m.est[0] + OUT * m.est[1]) / 1e4;

/* → null oder { to, text }. sent: schon gestellte Fragen in diesem Chat, earlier: ihre Texte */
export function weigh({ text, model, sent = 0, earlier = [], hasFiles = false }) {
  const t = String(text || "").trim();
  if (t.length < 8) return null;
  if (model === "ds") return sent === 0 && hard(t) ? { to: "max", text: "Qwen passt hier besser" } : null;
  const simple = t.length <= SHORT && !t.includes("```") && !hasFiles && !hard(t) && !HEAVY.test(t)
    && !earlier.some((x) => hard(x) || HEAVY.test(x) || x.includes("```"));
  return simple ? { to: "ds", text: "Dafür reicht DeepSeek" } : null;
}
