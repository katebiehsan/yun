/* Tag-Tab: der persönliche Bereich. Heute (laufender Termin, Zitat, nächste Frist, Woche), Notizen und To-dos, Fitness mit 60-Sekunden-Timer.
   Termine und Fristen kommen aus dem Kalender, fällige Karten aus der Kartei. Notizen und Fitness liegen nur auf diesem Gerät (kv „tag“),
   ohne Abgleich: Quicknote und Second Brain werden nicht mehr gebraucht, Yún ist der eine Ort. */
import { getKv, setKv } from "./db.js";
import { el, row, group, heading, field, icon, toast } from "./ui.js";
import { stoaOf, stoaRandom } from "./stoa.js";
import { swipeRows, closeSwipe } from "./wischen.js";
import { key, parse, todayKey, relShort, minutesText, WD } from "./kalender.js";

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export { STOA, stoaOf as quoteOf } from "./stoa.js";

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
  for (const b of document.querySelectorAll(".tg-fit")) paintFit(b);
}
let fitSub = "";
function paintFit(b) {
  const left = timer ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : 0;
  b.querySelector("small").textContent = timer ? `${fitSub} · Pause ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : fitSub;
  b.classList.toggle("on", !!timer);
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
    let q = stoaOf();
    const t = el("p.tg-q"), who = el("p.u-sub"), box = el("button.tg-quote", { type: "button", "aria-label": "Anderer Spruch" }, t, who);
    const set = () => { t.textContent = `„${q[1]}“`; who.textContent = `frei nach ${q[0]}`; };
    set();
    box.addEventListener("click", () => {
      q = stoaRandom(q);
      if (calm()) return set();
      box.animate({ opacity: [1, 0] }, { duration: 120, easing: "ease-out", fill: "forwards" }).finished.then(() => {
        set(); box.animate({ opacity: [0, 1], transform: ["translateY(4px)", "none"] }, { duration: 200, easing: "cubic-bezier(.23,1,.32,1)", fill: "forwards" });
      });
    });
    return el("section.u-sec.tg-end", {}, box);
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
  const tick8 = () => { try { navigator.vibrate?.(8); } catch {} };
  const ENTER = { duration: 250, easing: "cubic-bezier(.23,1,.32,1)" };

  function notesSec() {
    let editing = null, sortT = 0;
    const add = field({ placeholder: "Notiz schreiben", label: "Neue Notiz", max: 200 });
    const inp = add.input, list = el("div.tg-list");
    const plus = el("span.tg-plus", { "aria-hidden": "true", html: icon("add") }), send = el("button.tg-send", { type: "button", "aria-label": "Hinzufügen", html: icon("arrow-up") });
    add.prepend(plus); add.append(send);
    const sync = () => add.classList.toggle("has", !!inp.value.trim());
    inp.addEventListener("input", sync); send.addEventListener("click", () => { put(); inp.focus(); });
    /* Tastatur kommt: die Notizen rücken unter den Kopf, damit Feld und Liste darüber Platz haben */
    inp.addEventListener("focus", () => setTimeout(() => {
      if (document.activeElement !== inp || !document.documentElement.classList.contains("kb")) return;
      const view = inp.closest(".view"), head = view?.querySelector(".tg-notes")?.previousElementSibling;
      if (head) view.scrollBy({ top: head.getBoundingClientRect().top - view.getBoundingClientRect().top - 64, behavior: calm() ? "auto" : "smooth" });
    }, 400));
    inp.setAttribute("enterkeyhint", "done"); inp.setAttribute("autocapitalize", "sentences");
    const idle = () => { editing = null; inp.value = ""; sync(); inp.placeholder = "Notiz schreiben"; add.classList.remove("edit"); };
    const put = async () => {
      const v = inp.value.trim();
      if (!v) { if (editing) { idle(); paint(); } return; }
      if (editing) {
        const t = data.todos.find((x) => x.id === editing); if (t) t.t = v;
        const id = editing; idle(); await save(); paint(id, false); return;
      }
      const t = { id: newId(), t: v, done: false, ts: Date.now() };
      data.todos.unshift(t); inp.value = ""; sync(); await save(); paint(t.id, true);
    };
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); put(); }
      if (e.key === "Escape" && editing) { idle(); }
    });
    const order = () => [...data.todos.filter((t) => !t.done), ...data.todos.filter((t) => t.done)];
    function paint(fresh, grow) {
      const rows = order().map((t) => {
        const b = row({ title: t.t, check: true, pressed: !!t.done, cls: "tg-todo", onClick: () => {
          t.done = !t.done; toggle(b, t.done); save(); tick8();
          clearTimeout(sortT); sortT = setTimeout(() => { if (!list.querySelector(".swr")) paint(); }, 650);
        } });
        b.dataset.id = t.id;
        if (t.id === fresh && !calm()) b.animate(grow ? { opacity: [0, 1], transform: ["translateY(-8px)", "none"] } : { opacity: [.4, 1] }, ENTER);
        return b;
      });
      const doneN = data.todos.length - data.todos.filter((t) => !t.done).length;
      list.replaceChildren(...rows);
      if (!rows.length) list.append(el("p.tg-empty", { text: "Noch keine Notiz. Schreib oben eine, ein Tipp auf den Ring hakt sie ab." }));
      if (doneN) list.append(row({ lead: "trash", title: `Erledigte löschen · ${doneN}`, cls: "act", onClick: async () => { const old = data.todos; data.todos = old.filter((t) => !t.done); await save(); paint(); toast(`${doneN === 1 ? "Eine Notiz" : `${doneN} Notizen`} gelöscht`, { action: "Rückgängig", onAction: async () => { data.todos = old; await save(); paint(); } }); } }));
    }
    paint();
    swipeRows(list, { rowSel: ".tg-todo", actions: (r) => {
      const id = r.dataset.id;
      return [
        { icon: "trash", title: "Löschen", danger: true, run: async () => {
          const el0 = list.querySelector(`[data-id="${id}"]`), at = data.todos.findIndex((t) => t.id === id), gone = data.todos[at];
          data.todos = data.todos.filter((t) => t.id !== id); await save();
          toast(`Gelöscht: ${gone.t.length > 28 ? `${gone.t.slice(0, 28)}…` : gone.t}`, { action: "Rückgängig", onAction: async () => { data.todos.splice(Math.min(at, data.todos.length), 0, gone); await save(); paint(gone.id, true); } });
          if (el0 && !calm()) await el0.animate({ opacity: [1, 0] }, { duration: 160, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
          paint();
        } },
        { icon: "pencil", title: "Bearbeiten", run: () => {
          const t = data.todos.find((x) => x.id === id); if (!t) return;
          editing = id; inp.value = t.t; sync(); inp.placeholder = "Ändern, mit Enter speichern"; add.classList.add("edit"); inp.focus();
        } },
      ];
    } });
    return [heading("Notizen"), el("div.seg.tg-notes", {}, add, list)];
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
    const head = row({ lead: "timer", title: "Einheit A", sub: " ", cls: "tg-fit", chevron: true, onClick: () => {
      data.fitOpen = !data.fitOpen; save(); setOpen();
    } });
    const inner = el("div.tg-fold-in"), fold = el("div.tg-fold", {}, inner);
    const setOpen = () => {
      const on = !!data.fitOpen;
      head.setAttribute("aria-expanded", String(on)); fold.classList.toggle("open", on); fold.inert = !on; fold.setAttribute("aria-hidden", String(!on));
    };
    const paint = () => {
      const plan = PLAN[s], day = (data.fit[k] ||= { s, d: [] });
      if (day.s !== s) { day.s = s; day.d = []; }
      const rows = plan.ex.map(([n, sub], i) => {
        const b = row({ title: n, sub, check: true, pressed: day.d.includes(i), cls: "tg-ex", onClick: () => {
          const on = !day.d.includes(i);
          day.d = on ? [...day.d, i] : day.d.filter((x) => x !== i);
          toggle(b, on); save(); tick8(); sum();
          if (on && day.d.length < plan.ex.length) startTimer();
        } });
        return b;
      });
      const tm = row({ lead: "timer", title: "Pause", sub: " ", cls: "tg-timer", onClick: () => (timer ? stopTimer() : startTimer()) });
      paintTimer(tm);
      const other = s === "A" ? "B" : "A";
      inner.replaceChildren(
        row({ title: `${plan.name} · heute`, sub: "Tippen für die andere Einheit", cls: "tg-sw", onClick: () => { s = other; if (data.fit[k] && !data.fit[k].d?.length) delete data.fit[k]; paint(); } }),
        ...rows, tm,
        el("p.foot", { text: "Der Timer meldet sich nur, solange Yún geöffnet ist." }));
      sum();
    };
    /* Kopfzeile: Einheit und Fortschritt, damit man zugeklappt sieht, wo man steht */
    const sum = () => {
      const plan = PLAN[s], n = data.fit[k]?.d?.length || 0;
      head.querySelector("strong").textContent = plan.name;
      fitSub = n === plan.ex.length ? "geschafft" : `${n} von ${plan.ex.length}`;
      paintFit(head);
    };
    paint(); setOpen();
    return [heading("Fitness"), el("div.seg.tg-fitbox", {}, head, fold)];
  }

  async function nodes() {
    await Promise.all([kal.ready, kartei.ready, load()]);
    const ids = app.mods(), due = kartei.dueAll(ids);
    return [
      statusSec(),
      fristSec(),
      due ? el("section.u-sec", {}, el("button.u-big", { type: "button", onclick: () => kartei.practice(ids, "due") }, `Fällige Karten üben · ${due}`)) : null,
      weekSec(),
      ...notesSec(),
      ...fitSec(),
      quoteSec(),
    ].filter((n) => n && !(n.tagName === "P" && !n.textContent));
  }

  /* Solange der Tab offen ist, läuft die Statuszeile mit (nicht beim Tippen in der Notiz) */
  setInterval(() => { if (document.visibilityState === "visible" && document.body.dataset.tab === "tag" && !document.activeElement?.closest?.("#vBody")) app.refresh(); }, 20_000);
  return { nodes, startTimer, stopTimer };
}
