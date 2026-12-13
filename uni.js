/* Uni-Tab: der Lernort (aus der Startseite von Second Brain). Keine eigenen Daten: er zeigt die Projekte, die als
   Uni-Modul markiert sind, mit Kalender, Fristen und Kartei. Von oben nach unten: was gerade läuft, jetzt lernen
   (Fach wählen, 50/10-Timer), die nächste Frist, fällige Karten, diese Woche, Module. */
import { el, row, group, heading, foot, emptyState, icon } from "./ui.js";
import { store } from "./state.js";
import { key, parse, todayKey, relShort, minutesText, WD } from "./kalender.js";

const FZ = "yun.fokus", WORK = 50, PAUSE = 10;
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/* Timer: gespeichert wird nur der Start; die Restzeit ergibt sich daraus, auch wenn Yún zu war (je Gerät) */
function fokus() {
  let f; try { f = JSON.parse(store.get(FZ) || "null"); } catch { f = null; }
  if (!f?.start) return null;
  const min = (Date.now() - f.start) / 60000;
  if (min > 180 || min < 0) { store.del(FZ); return null; }
  const phase = min < WORK ? "work" : min < WORK + PAUSE ? "pause" : "done";
  const left = phase === "work" ? WORK - min : phase === "pause" ? WORK + PAUSE - min : 0;
  const part = phase === "work" ? min / WORK : phase === "pause" ? (min - WORK) / PAUSE : 1;
  return { mod: f.mod, round: f.round || 1, phase, left: Math.max(1, Math.ceil(left)), part: Math.min(1, Math.max(0, part)) };
}
const setFokus = (o) => { if (o) store.set(FZ, JSON.stringify(o)); else store.del(FZ); };

/* app: { mods() → [{ id, kz, name, sem, aktiv }], kal, kartei, project(id) → Projekt, openProject(id), newProject(), refresh() } */
export function createUni(app) {
  const { kal, kartei } = app;
  const kzOf = (id) => app.mods().find((m) => m.id === id)?.kz || "";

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

  function startSec(mods) {
    const f = fokus();
    const chips = el("div.u-chips", { role: "group", "aria-label": "Fach wählen" }, ...mods.map((m) => {
      const due = kartei.stats(m.id).due, on = f && f.phase !== "done" && f.mod === m.id;
      return el(`button.u-chip${on ? ".on" : ""}`, { type: "button", "aria-pressed": String(!!on), onclick: () => {
        const cur = fokus();
        setFokus({ mod: m.id, start: Date.now(), round: cur && cur.mod === m.id && cur.phase === "done" ? cur.round + 1 : 1 });
        app.refresh();
      } }, m.kz, due ? el("small", { text: String(due), "aria-label": `${due} Karten fällig` }) : null);
    }));
    let info = null;
    if (f) {
      const n = Math.round((f.phase === "pause" ? PAUSE : WORK) / 5), x = f.part * n;
      const segs = el("div.u-segs", { role: "progressbar", "aria-valuenow": String(Math.round(f.part * 100)) },
        ...Array.from({ length: n }, (_, i) => el("span", {}, el("i", { style: `transform:scaleX(${Math.min(1, Math.max(0, x - i)).toFixed(3)})` }))));
      const head = f.phase === "work" ? `${kzOf(f.mod) || "Lernen"} · Runde ${f.round}` : f.phase === "pause" ? "Pause · aufstehen, nicht aufs Handy" : `Runde ${f.round} geschafft`;
      const due = kartei.stats(f.mod).due;
      info = el(`div.u-fz${f.phase === "pause" ? ".pause" : ""}`, {},
        el("div.u-fzt", {}, el("span", { text: head }), f.phase === "done" ? null : el("b", { text: `${f.left} Min.` })),
        f.phase === "done" ? null : segs,
        el("div.u-fza", {},
          f.phase === "done" ? el("button.u-btn.p", { type: "button", text: "Nächste Runde", onclick: () => { setFokus({ mod: f.mod, start: Date.now(), round: f.round + 1 }); app.refresh(); } }) : null,
          due && f.phase !== "pause" ? el("button.u-btn", { type: "button", text: `Karten · ${due}`, onclick: () => kartei.practice([f.mod], "due") }) : null,
          el("button.u-stop", { type: "button", text: "Beenden", onclick: () => { setFokus(null); app.refresh(); } })));
    }
    return el("section.u-sec", {}, el("p.u-label", { text: "Jetzt lernen" }), chips, info);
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
      act.length ? startSec(act) : null,
      fristSec(),
      act.length ? el("section.u-sec", {}, el("button.u-big", { type: "button", disabled: !due, onclick: () => kartei.practice(act.map((m) => m.id), "due") }, due ? `Fällige Karten üben · ${due}` : "Keine Karten fällig")) : null,
      weekSec(),
      act.length ? el("section.u-sec", {}, el("p.u-label", { text: sems.length === 1 ? `Module · ${sems[0]}` : "Module" }), group(...act.map(modRow))) : null,
      done.length ? el("details.u-fold", {}, el("summary", { text: `Abgeschlossen · ${done.length}` }), group(...done.map(modRow))) : null,
      all.length ? null : emptyState("graduationcap", "Noch kein Uni-Modul", "Lege je Vorlesung ein Projekt an und schalte darin „Uni-Modul“ ein. Termine und Fristen gehen auch ohne."),
      all.length ? null : group(row({ lead: "plus", title: "Projekt anlegen", cls: "act", onClick: app.newProject })),
      foot(`${kal.fristen().length || kal.termine().length ? "" : "Termine und Fristen aus Second Brain holst du über Einstellungen › Backup laden. "}`.trim() || null),
    ].filter((n) => n && !(n.tagName === "P" && !n.textContent));
  }

  /* Solange der Tab offen ist, läuft die Anzeige mit (Timer, Statuszeile) */
  setInterval(() => { if (document.visibilityState === "visible" && document.body.dataset.tab === "uni") app.refresh(); }, 20_000);
  return { nodes };
}
