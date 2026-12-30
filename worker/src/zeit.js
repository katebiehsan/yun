/* Wann ist ein Agent wieder dran? Rechnet in der Zeitzone des Nutzers, Sommerzeit eingeschlossen.
   plan: { art: "jetzt" } | { art: "einmal", datum, zeit } | { art: "tage", tage: [1..7, 1 = Montag], zeit } | { art: "stunden", alle } */
const teile = (ts, tz) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(ts).map((p) => [p.type, +p.value]));
const versatz = (ts, tz) => { const p = teile(ts, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000; };
export function zuUtc(y, m, d, h, mi, tz) {
  const roh = Date.UTC(y, m - 1, d, h, mi); let ts = roh - versatz(roh, tz);
  return roh - versatz(ts, tz);
}
export const okZone = (tz) => { try { new Intl.DateTimeFormat("de", { timeZone: tz }); return typeof tz === "string" && tz.length > 0; } catch { return false; } };
export function naechster(plan, tz, jetzt) {
  const [h, mi] = String(plan?.zeit || "08:00").split(":").map(Number);
  if (plan?.art === "stunden") return jetzt + Math.max(1, Math.min(168, +plan.alle || 1)) * 3600e3;
  if (plan?.art === "einmal") { const [y, m, d] = String(plan.datum || "").split("-").map(Number); const ts = y ? zuUtc(y, m, d, h, mi, tz) : 0; return ts > jetzt ? ts : null; }
  if (plan?.art === "tage") {
    const p = teile(jetzt, tz), tage = plan.tage?.length ? plan.tage : [1, 2, 3, 4, 5, 6, 7];
    for (let i = 0; i < 8; i++) {
      const d = new Date(Date.UTC(p.year, p.month - 1, p.day + i)), wt = d.getUTCDay() || 7;
      if (!tage.includes(wt)) continue;
      const ts = zuUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, mi, tz);
      if (ts > jetzt + 1000) return ts;
    }
  }
  return null;
}
