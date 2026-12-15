/* Tag-Tab: der persönliche Bereich. Heute (laufender Termin, Zitat, nächste Frist, Woche), Notizen und To-dos, Fitness mit 60-Sekunden-Timer.
   Termine und Fristen kommen aus dem Kalender, fällige Karten aus der Kartei. Notizen und Fitness liegen nur auf diesem Gerät (kv „tag“),
   ohne Abgleich: Quicknote und Second Brain werden nicht mehr gebraucht, Yún ist der eine Ort. */
import { getKv, setKv } from "./db.js";
import { el, row, group, heading, field, icon } from "./ui.js";
import { key, parse, todayKey, relShort, minutesText, WD } from "./kalender.js";

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Stoa, kurz und in eigenen Worten (Mark Aurel, Seneca, Epiktet; gemeinfrei), je Tag eines */
export const STOA = [
  ["Mark Aurel", "Du hast Macht über deinen Geist, nicht über die Ereignisse. Erkenne das, und du findest Kraft."],
  ["Seneca", "Wir leiden öfter in der Vorstellung als in der Wirklichkeit."],
  ["Epiktet", "Nicht die Dinge beunruhigen die Menschen, sondern ihre Urteile über die Dinge."],
  ["Mark Aurel", "Was den Weg hemmt, wird zum Weg."],
  ["Seneca", "Nicht weil es schwierig ist, wagen wir es nicht, sondern weil wir es nicht wagen, ist es schwierig."],
  ["Epiktet", "Verlange nicht, dass es geschieht, wie du willst. Wolle, dass es geschieht, wie es geschieht."],
  ["Mark Aurel", "Beginne den Tag mit dem Gedanken: Heute begegne ich Neugierigen, Undankbaren und Launischen. Es ist ihre Art, nicht deine."],
  ["Seneca", "Es ist nicht wenig Zeit, die wir haben, sondern viel, die wir nicht nutzen."],
  ["Epiktet", "Zuerst sag dir, wer du sein willst. Dann tu, was dazu nötig ist."],
  ["Mark Aurel", "Der beste Weg, sich zu rächen, ist, nicht zu werden wie der andere."],
  ["Seneca", "Jeder Tag ist ein kleines Leben. Beende ihn, als wäre er dein letzter, und beginne ihn, als wäre er dein erster."],
  ["Epiktet", "Wer sich selbst genügt, dem fehlt nichts."],
  ["Mark Aurel", "Tu jetzt, was vor dir liegt, mit voller Aufmerksamkeit, schlicht und gerecht."],
  ["Seneca", "Wer sich Mühe macht, zeigt sich im Handeln und nicht im Reden."],
];
export const quoteOf = (d = new Date()) => STOA[Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5) % STOA.length];

/* Zwei Ganzkörper-Einheiten pro Woche, nur Körpergewicht und Bänder. Beginn mit Einheit A. */
export const PLAN = {
  A: { name: "Einheit A", ex: [
    ["Kniebeugen", "3 × 12"], ["Liegestütze (Knie oder normal)", "3 × 8–12"], ["Rudern mit Band", "3 × 12"], ["Glute Bridge", "3 × 15"], ["Unterarmstütz", "3 × 30 s"]] },
  B: { name: "Einheit B", ex: [
    ["Ausfallschritte", "3 × 10 je Seite"], ["Face Pull mit Band", "3 × 15"], ["Pike-Liegestütze", "3 × 8"], ["Einbeiniges Kreuzheben", "3 × 10 je Seite"], ["Dead Bug", "3 × 10"]] },
};
const TIMER_S = 60;

/* Timer: läuft über eine Endzeit, damit er nach dem Wegwischen und Zurückkommen richtig weiterzählt */
let timer = null;
function beep() {
  try {
    const C = window.AudioContext || window.webkitAudioContext, ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = .12; o.connect(g); g.connect(ctx.destination);
    o.start(); g.gain.setTargetAtTime(0, ctx.currentTime + .25, .05); o.stop(ctx.currentTime + .5);
  } catch {}
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
}
export function startTimer() { timer = { end: Date.now() + TIMER_S * 1000 }; tick(); }
export function stopTimer() { timer = null; tick(); }
function tick() {
  const left = timer ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : 0;
  if (timer && left === 0) { timer = null; beep(); }
  for (const b of document.querySelectorAll(".tg-timer")) paintTimer(b);
}
function paintTimer(b) {
  const left = timer ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : 0;
  b.querySelector("strong").textContent = timer ? `Pause · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : `Pause · ${TIMER_S} s`;
  b.querySelector("small").textContent = timer ? "Tippen zum Abbrechen" : "Tippen zum Starten";
  b.style.setProperty("--p", timer ? String(1 - left / TIMER_S) : "0");
  b.classList.toggle("on", !!timer);
}
setInterval(() => { if (timer || document.querySelector(".tg-timer.on")) tick(); }, 250);

/* app: { kal, kartei, mods() → [id], refresh() } */
export function createTag(app) {
  const { kal, kartei } = app;
  let data = null;
  const load = async () => (data ||= { todos: [], fit: {}, ...(await getKv("tag").catch(() => null) || {}) });
  const save = () => setKv("tag", data);
  const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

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

  function quoteSec() {
    const [who, text] = quoteOf();
    return el("section.u-sec", {}, el("p.tg-q", { text: `„${text}“` }), el("p.u-sub", { text: who }));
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

  /* Haken setzen: nur die Zeile ändert sich, die Ansicht wird nicht neu gezeichnet */
  const toggle = (b, on) => b.setAttribute("aria-pressed", String(on));

  function todoRows() {
    const rows = data.todos.map((t) => {
      const b = row({ title: t.t, check: true, pressed: !!t.done, cls: "tg-todo", onClick: () => { t.done = !t.done; toggle(b, t.done); save(); } });
      return b;
    });
    return rows;
  }
  function notesSec() {
    const add = field({ placeholder: "Neue Notiz oder To-do", label: "Neue Notiz oder To-do", max: 200, onInput: () => {} });
    const put = async () => {
      const v = add.input.value.trim();
      if (!v) return;
      data.todos.unshift({ id: newId(), t: v, done: false, ts: Date.now() });
      await save(); app.refresh();
    };
    add.input.setAttribute("enterkeyhint", "done");
    add.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); put(); } });
    const open = data.todos.filter((t) => !t.done).length, doneN = data.todos.length - open;
    return [
      heading("Notizen und To-dos"),
      group(add, ...todoRows()),
      doneN ? group(row({ lead: "trash", title: `Erledigte entfernen · ${doneN}`, cls: "act", onClick: async () => { data.todos = data.todos.filter((t) => !t.done); await save(); app.refresh(); } })) : null,
    ];
  }

  /* Welche Einheit heute dran ist: eine heute begonnene bleibt, sonst die andere als die zuletzt trainierte */
  function sessionToday() {
    const k = todayKey(), day = data.fit[k];
    if (day?.s) return day.s;
    const last = Object.keys(data.fit).filter((d) => data.fit[d]?.s && data.fit[d].d?.length).sort().pop();
    return last && data.fit[last].s === "A" ? "B" : "A";
  }
  function fitSec() {
    const k = todayKey();
    let s = sessionToday();
    const week = Object.keys(data.fit).filter((d) => { const dt = parse(d), now = new Date(); const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0); return dt >= mon && data.fit[d].d?.length === PLAN[data.fit[d].s]?.ex.length; }).length;
    const body = el("div");
    const paint = () => {
      const plan = PLAN[s], day = (data.fit[k] ||= { s, d: [] });
      if (day.s !== s) { day.s = s; day.d = []; }
      const rows = plan.ex.map(([n, sub], i) => {
        const b = row({ title: n, sub, check: true, pressed: day.d.includes(i), cls: "tg-ex", onClick: () => {
          const on = !day.d.includes(i);
          day.d = on ? [...day.d, i] : day.d.filter((x) => x !== i);
          toggle(b, on); save();
          if (on) startTimer();
        } });
        return b;
      });
      const tm = row({ lead: "timer", title: "Pause", sub: " ", cls: "tg-timer", onClick: () => (timer ? stopTimer() : startTimer()) });
      paintTimer(tm);
      const other = s === "A" ? "B" : "A";
      body.replaceChildren(
        group(row({ title: `${plan.name} · heute`, sub: `Ganzkörper mit Körpergewicht und Bändern${week ? ` · ${plural(week, "Einheit", "Einheiten")} diese Woche` : ""}`, onClick: () => { s = other; if (data.fit[k] && !data.fit[k].d?.length) delete data.fit[k]; paint(); } })),
        group(...rows),
        group(tm));
    };
    paint();
    return [heading("Fitness"), body, el("p.foot", { text: "Zwei Einheiten pro Woche. Tippe oben auf die Einheit, um zur anderen zu wechseln. Ein Haken startet die Pause; der Timer meldet sich nur, solange Yún geöffnet ist." })];
  }

  async function nodes() {
    await Promise.all([kal.ready, kartei.ready, load()]);
    const ids = app.mods(), due = kartei.dueAll(ids);
    return [
      statusSec(),
      quoteSec(),
      fristSec(),
      due ? el("section.u-sec", {}, el("button.u-big", { type: "button", onclick: () => kartei.practice(ids, "due") }, `Fällige Karten üben · ${due}`)) : null,
      weekSec(),
      ...notesSec(),
      ...fitSec(),
    ].filter((n) => n && !(n.tagName === "P" && !n.textContent));
  }

  /* Solange der Tab offen ist, läuft die Statuszeile mit (nicht beim Tippen in der Notiz) */
  setInterval(() => { if (document.visibilityState === "visible" && document.body.dataset.tab === "tag" && !document.activeElement?.closest?.("#vBody")) app.refresh(); }, 20_000);
  return { nodes, startTimer, stopTimer };
}
