/* Uni-Tab: der Lernort (aus der Startseite von Second Brain). Keine eigenen Daten: er zeigt die Module (technisch
   Projekte mit p.uni, deshalb gleicher Abgleich und gleiches Backup), mit Kalender, Fristen und Kartei. Von oben nach unten: was gerade läuft,
   die nächste Frist, fällige Karten, diese Woche, Module. */
import { el, row, group, heading, foot, emptyState, icon } from "./ui.js";
import { key, parse, todayKey, relShort, minutesText, WD } from "./kalender.js";

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/* app: { mods() → [{ id, kz, name, sem, aktiv }], kal, kartei, project(id) → Projekt, openProject(id), newModule(), refresh() } */
export function createUni(app) {
  const { kal, kartei } = app;
  function statusSec() {
    const st = kal.status();
    if (!st) return null;
    if (st.cur) {
      const t = st.cur.title, after = st.next ? `danach ${st.next.title} um ${st.next.start}` : "danach frei";
      const title = el("div.u-st", { role: "progressbar", "aria-valuenow": String(Math.round(st.part * 100)), "aria-label": t },
        el("span", { text: t }), el("span.u-fill", { "aria-hidden": "true", text: t, style: `clip-path:inset(0 ${(100 - st.part * 100).toFixed(1)}% 0 0)` }));
      return el("section.u-sec", {}, title, el("p.u-sub", { text: `noch ${minutesText(st.left)} · ${after}` }));
    }
    return el("section.u-sec", {}, el("div.u-st.dim", {}, el("span", { text: st.next.title })), el("p.u-sub", { text: `um ${st.next.start} · in ${minutesText(st.wait)}` }));
  }

  function fristSec() {
    const up = kal.upcoming();
    if (!up.length) return el("section.u-sec", {}, el("button.u-label.u-tt", { type: "button", text: "Fristen", onclick: () => kal.openFristen() }), el("p.u-sub", { text: "Keine offenen Fristen." }));
    const f = up[0], same = up.filter((x) => x.datum === f.datum).length - 1, soon = parse(f.datum) - parse(todayKey()) <= 2 * 864e5;
    return el("section.u-sec", {},
      el("button.u-label.u-tt", { type: "button", text: "Fristen", onclick: () => kal.openFristen() }),
      el("button.u-fr", { type: "button", onclick: () => kal.openFrist(f.id) },
        el("b", { text: kal.fristTitle(f) }), el("small", {}, el(`span${soon ? ".soon" : ""}`, { text: relShort(f.datum, f.zeit) }), same > 0 ? ` · +${same}` : "")));
  }

  function weekSec() {
    const now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const t = todayKey();
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return d; });
    return el("section.u-sec", {},
      el("button.u-label.u-weeklink", { type: "button", onclick: () => kal.openMonth() }, el("span", { text: "Diese Woche" }), el("span", { html: icon("chevron-right") })),
      el("div.u-week", {}, ...days.map((d) => {
        const k = key(d), n = kal.day(k).length + kal.fristen().filter((f) => f.datum === k).length, st = k === t ? "now" : k < t ? "past" : "next";
        return el(`button.u-day.${st}`, { type: "button", "aria-label": `${WD[d.getDay()]} ${d.getDate()}., ${plural(n, "Eintrag", "Einträge")}`, onclick: () => kal.openDay(k) },
          el("small", { text: k === t ? "Heute" : WD[d.getDay()] }), el("b", { text: String(d.getDate()) }), el("i", { text: n ? String(n) : "" }));
      })));
  }

  function modRow(m) {
    const p = app.project(m.id), st = kartei.stats(m.id), sums = p?.sums?.length || 0;
    const sub = [sums ? plural(sums, "Zusammenfassung", "Zusammenfassungen") : "", st.total ? (st.due ? `${st.due} fällig` : `${st.total} Karten`) : ""].filter(Boolean).join(" · ") || m.sem || " ";
    const b = el("button.opt.u-mod", { type: "button", onclick: () => app.openProject(m.id) },
      el("span.u-kz", { text: m.kz }), el("span", {}, el("strong", { text: m.name }), el("small", { text: sub })), el("span", { html: icon("chevron-right", "go") }));
    return b;
  }

  async function nodes() {
    await Promise.all([kal.ready, kartei.ready]);
    const all = app.mods(), act = all.filter((m) => m.aktiv), done = all.filter((m) => !m.aktiv);
    const due = kartei.dueAll(act.map((m) => m.id));
    const sems = [...new Set(act.map((m) => m.sem).filter(Boolean))];
    return [
      statusSec(),
      fristSec(),
      act.length ? el("section.u-sec", {}, el("button.u-big", { type: "button", disabled: !due, onclick: () => kartei.practice(act.map((m) => m.id), "due") }, due ? `Fällige Karten üben · ${due}` : "Keine Karten fällig")) : null,
      weekSec(),
      all.length ? el("section.u-sec", {},
        el("p.u-label", { text: sems.length === 1 ? `Module · ${sems[0]}` : "Module" }),
        group(...act.map(modRow), row({ lead: "plus", title: "Modul anlegen", cls: "act", onClick: app.newModule }))) : null,
      done.length ? el("details.u-fold", {}, el("summary", { text: `Abgeschlossen · ${done.length}` }), group(...done.map(modRow))) : null,
      all.length ? null : emptyState("graduationcap", "Noch kein Modul", "Lege je Vorlesung eins an. Darin liegen Nachbereitung, Zusammenfassungen, Karten und Fristen."),
      all.length ? null : group(row({ lead: "plus", title: "Modul anlegen", cls: "act", onClick: app.newModule })),
      foot(`${kal.fristen().length || kal.termine().length ? "" : "Termine und Fristen aus Second Brain holst du über Einstellungen › Backup laden. "}`.trim() || null),
    ].filter((n) => n && !(n.tagName === "P" && !n.textContent));
  }

  /* Solange der Tab offen ist, läuft die Statuszeile mit */
  setInterval(() => { if (document.visibilityState === "visible" && document.body.dataset.tab === "uni") app.refresh(); }, 20_000);
  return { nodes };
}
