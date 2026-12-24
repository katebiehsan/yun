/* Tag-Tab: der persönliche Bereich. Heute (laufender Termin, nächste Frist, Woche), Notizen und To-dos, Fitness mit 60-Sekunden-Timer.
   Termine und Fristen kommen aus dem Kalender, fällige Karten aus der Kartei. Notizen und Fitness liegen nur auf diesem Gerät (kv „tag“),
   ohne Abgleich: Quicknote und Second Brain werden nicht mehr gebraucht, Yún ist der eine Ort. */
import { getKv, setKv } from "./db.js";
import { el, row, heading, icon, toast } from "./ui.js";
import { swipeRows, closeSwipe } from "./wischen.js";
import { key, parse, todayKey, relShort, minutesText, dayLong, WD } from "./kalender.js";
import { createLeiste, ankommen, wann, zeigeNotizen } from "./leiste.js";
import { wegwerfen, entfernen } from "./papierkorb.js";

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* „Mein Plan“ (Ganzkörper, 3× pro Woche) wie im Artefakt „Workout“, Stand 24.12.2026. Je Übung: Name, Ziel, Sätze. */
export const PLAN = {
  M: { name: "Mein Plan", ex: [
    ["Aufwärmen", "1 Min. springen, Arme und Hüfte kreisen", 1], ["Glute Bridges", "12–20 Wdh.", 3], ["Liegestütze", "bis 2 Wdh. vor Ausfall", 3],
    ["Kniebeugen", "12–15 Wdh. langsam", 3], ["Rudern", "Band · 12–15 Wdh.", 3], ["Step-Ups", "12–15 Wdh. pro Bein", 2], ["Latziehen über Kopf", "Band · 12–15 Wdh.", 3],
    ["Schulterdrücken", "Band · 12–15 Wdh. pro Seite", 3], ["Sit-Ups", "12–15 Wdh.", 2], ["Seitheben", "Band · 12–15 Wdh. pro Seite", 2], ["Wadenheben", "15–20 Wdh.", 2],
    ["Trizeps hinter dem Kopf", "Band · 15–20 Wdh.", 2], ["Hammer Curls", "Band · 15–20 Wdh.", 2], ["Beinheben liegend", "10–15 Wdh.", 2], ["Plank", "45–60 s", 2],
    ["Wall Sit", "30–45 s", 2], ["Dehnen", "3–5 Min., ganzer Körper", 1]] },
};
const TIMER_S = 60;
const SAETZE = 3; // höchste Satzzahl im PLAN; wie viele gelten, steht je Übung dort
const OBEN = 7; // so viele Notizen stehen offen, der Rest klappt auf

/* Timer: läuft über eine Endzeit, damit er nach dem Wegwischen und Zurückkommen richtig weiterzählt */
let timer = null;
/* Antippbare Abschnittsüberschrift, gleich groß wie Notizen und Fitness */
const weekHead = (text, onclick) => el("button.u-label.u-weeklink", { type: "button", onclick }, el("span", { text }), el("span", { html: icon("chevron-right") }));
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
  for (const b of document.querySelectorAll(".tg-card")) paintFit(b);
}
/* Fitness-Karte: die Pause läuft als feine Linie ab, darunter steht sonst die nächste Übung */
function paintFit(b) {
  const ms = timer ? Math.max(0, timer.end - Date.now()) : 0;
  b.querySelector(".tg-line i").style.transform = `scaleX(${ms / 1000 / TIMER_S})`;
  const p = b.querySelector(".tg-rest");
  p.textContent = timer ? `Kurz atmen · ${Math.ceil(ms / 1000)} s` : p.dataset.next;
  p.disabled = !timer;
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
  let data = null, loading = null, busy = 0, peek = null, alle = false;
  const load = () => (loading ||= getKv("tag").catch(() => null).then((v) => (data = { todos: [], fit: {}, ...(v || {}) })));
  const save = () => setKv("tag", data);
  const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  let statusNode = null, drawn = "";
  const stand = () => { const up = kal.upcoming(), f = up[0]; return [todayKey(), up.length, f?.id, f && relShort(f.datum, f.zeit), kartei.dueAll(app.mods()), !!kal.status()].join("|"); };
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
    if (!up.length) return el("section.u-sec", {}, weekHead("Fristen", () => kal.openFristen()), el("p.u-sub", { text: "Keine offenen Fristen." }));
    const f = up[0], same = up.filter((x) => x.datum === f.datum).length - 1, soon = parse(f.datum) - parse(todayKey()) <= 2 * 864e5;
    return el("section.u-sec", {},
      weekHead("Fristen", () => kal.openFristen()),
      el("button.u-fr", { type: "button", onclick: () => kal.openFrist(f.id) },
        el("b", { text: kal.fristTitle(f) }), el("small", {}, el(`span${soon ? ".soon" : ""}`, { text: relShort(f.datum, f.zeit) }), same > 0 ? ` · +${same}` : "")));
  }

  function weekSec() {
    const now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const t = todayKey();
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return d; });
    /* Antippen zeigt darunter, was an dem Tag steht; nochmal antippen schließt */
    const box = el("div.tg-peek"), buttons = [];
    const paint = () => {
      for (const n of buttons) n.setAttribute("aria-expanded", String(n.dataset.k === peek));
      box.replaceChildren(...(peek ? [el("p.u-label", { text: dayLong(peek) }), ...kal.peek(peek)] : []));
    };
    const pick = (k) => {
      peek = peek === k ? null : k; paint(); tick8();
      if (peek && !calm()) box.animate({ opacity: [0, 1], transform: ["translateY(-4px)", "none"] }, ENTER);
    };
    const sec = el("section.u-sec", {},
      weekHead("Diese Woche", () => kal.openMonth()),
      el("div.u-week", {}, ...days.map((d) => {
        const k = key(d), ev = kal.day(k), fr = kal.fristen().filter((f) => f.datum === k).length, n = ev.length + fr, st = k === t ? "now" : k < t ? "past" : "next";
        /* Punkt wächst mit den Terminen (höchstens 3 Stufen), weißer Punkt = Frist; Privates hat daneben einen eigenen */
        const pv = ev.filter((e) => e.cal === "privat").length, uni = ev.length - pv, max = pv && uni ? 2 : 3;
        const mark = el("i", {}, uni ? el(`u.n${Math.min(uni, max)}`) : "", pv ? el(`u.n${Math.min(pv, max)}.p`) : "", fr ? el("u.f") : "");
        const b = el(`button.u-day.${st}`, { type: "button", "data-k": k, "aria-label": `${WD[d.getDay()]} ${d.getDate()}., ${plural(n, "Eintrag", "Einträge")}`, onclick: () => pick(k) },
          el("small", { text: k === t ? "Heute" : WD[d.getDay()] }), el("b", { text: String(d.getDate()) }), mark);
        buttons.push(b);
        return b;
      })), box);
    paint();
    return sec;
  }

  /* Haken setzen: nur die Zeile ändert sich, die Ansicht wird nicht neu gezeichnet */
  const toggle = (b, on) => b.setAttribute("aria-pressed", String(on));
  const tick8 = () => { try { navigator.vibrate?.(8); } catch {} };
  const ENTER = { duration: 250, easing: "cubic-bezier(.23,1,.32,1)" };

  /* ---------- Notizen: abgehakt verschwinden sie ins Archiv (Einstellungen), gelöscht in den Papierkorb ---------- */
  const short = (t) => (t.length > 28 ? `${t.slice(0, 28)}…` : t);
  const redraw = async () => { await save(); await app.refresh(); };
  async function trash(id) {
    await load();
    const at = data.todos.findIndex((t) => t.id === id), gone = data.todos[at];
    if (!gone) return null;
    data.todos.splice(at, 1);
    const bin = await wegwerfen("notiz", [gone]); await save();
    return { gone, at, bin };
  }
  async function insert(items) {
    await load();
    const have = new Set(data.todos.map((t) => t.id));
    data.todos = [...data.todos, ...items.filter((t) => !have.has(t.id))].sort((a, b) => b.ts - a.ts);
    await redraw();
  }

  /* Todoist-Haken: Kästchen füllt sich, Haken wischt ein, Zeile geht, Rest rückt nach */
  function check(t, b, list) {
    if (b.dataset.going) return;
    b.dataset.going = "1"; busy++;
    t.done = true; t.doneAt = Date.now(); save(); tick8();
    b.setAttribute("aria-pressed", "true");
    const timers = [], anims = [];
    let open = true;
    const free = () => { if (open) { open = false; busy--; } };
    toast("Erledigt", { action: "Rückgängig", onAction: async () => {
      timers.forEach(clearTimeout); anims.forEach((a) => a.cancel()); free();
      t.done = false; delete t.doneAt; await redraw();
    } });
    if (!calm()) anims.push(b.querySelector(".tg-box").animate({ transform: ["scale(.8)", "scale(1.12)", "scale(1)"] }, { duration: 220, easing: "cubic-bezier(.23,1,.32,1)" }));
    timers.push(setTimeout(async () => {
      if (!calm()) { const a = b.animate({ opacity: [1, 0] }, { duration: 180, easing: "ease-out", fill: "forwards" }); anims.push(a); await a.finished.catch(() => {}); }
      if (!open || !b.isConnected) return free();
      const sec = list.parentElement, after = [];
      for (let n = b.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
      for (let n = list.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
      for (let n = sec.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
      const was = after.map((n) => n.getBoundingClientRect().top);
      b.remove();
      if (!list.querySelector(".tg-todo")) list.append(emptyNote());
      cut(list);
      if (!calm()) after.forEach((n, i) => { const dy = was[i] - n.getBoundingClientRect().top; if (dy && was[i]) n.animate({ transform: [`translateY(${dy}px)`, "none"] }, { duration: 240, easing: "cubic-bezier(.77,0,.175,1)" }); });
      free();
    }, 280));
  }
  const emptyNote = () => el("p.tg-empty", { text: data.todos.length ? "Alles erledigt." : "Noch keine Notiz." });

  function cut(list) {
    const rows = [...list.querySelectorAll(".tg-todo")], more = list.parentElement.querySelector(".tg-mehr");
    rows.forEach((r, i) => { r.hidden = !alle && i >= OBEN; });
    more.hidden = rows.length <= OBEN;
    more.querySelector("strong").textContent = alle ? "Weniger" : `${rows.length - OBEN} weitere`;
    more.setAttribute("aria-expanded", String(alle));
  }

  function notesSec() {
    const list = el("div.tg-list");
    for (const t of data.todos.filter((x) => !x.done)) {
      const box = el("span.tg-box", { "aria-hidden": "true", html: icon("checkmark") });
      const b = el("button.opt.tg-todo", { type: "button", "aria-pressed": "false", onclick: () => check(t, b, list) }, box, el("span", {}, el("strong", { text: t.t })));
      b.dataset.id = t.id;
      list.append(b);
    }
    if (!list.children.length) list.append(emptyNote());
    swipeRows(list, { rowSel: ".tg-todo", actions: (r) => {
      const id = r.dataset.id;
      return [
        { icon: "trash", title: "Löschen", danger: true, run: async () => {
          if (!calm()) await r.animate({ opacity: [1, 0] }, { duration: 160, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
          const x = await trash(id); if (!x) return;
          await app.refresh();
          toast(`Gelöscht: ${short(x.gone.t)}`, { action: "Rückgängig", onAction: async () => { await entfernen(x.bin); await insert([x.gone]); } });
        } },
        { icon: "pencil", title: "Bearbeiten", run: () => { const t = data.todos.find((x) => x.id === id); if (t) leiste.edit(id, t.t); } },
      ];
    } });
    const more = row({ title: " ", cls: "tg-mehr", chevron: true, onClick: () => {
      closeSwipe(); alle = !alle; cut(list);
      if (alle && !calm()) [...list.querySelectorAll(".tg-todo")].slice(OBEN).forEach((r) => r.animate({ opacity: [0, 1] }, { duration: 160, easing: "ease-out" }));
    } });
    const box = el("div.seg.tg-notes", {}, list, more);
    cut(list);
    return [heading("Notizen"), box];
  }

  /* ---------- Schreibleiste ---------- */
  const leiste = createLeiste({
    onEdit: async (id, text) => { await load(); const t = data.todos.find((x) => x.id === id); if (t) { t.t = text; await redraw(); } },
    onSubmit: async (r) => {
      closeSwipe();
      await load();
      if (r.art === "notiz") {
        const t = { id: newId(), t: r.titel, done: false, ts: Date.now() };
        data.todos.unshift(t); await redraw();
        zeigeNotizen(document.documentElement.classList.contains("kb"), false);
        ankommen(document.querySelector(`#vBody .tg-todo[data-id="${t.id}"]`));
        return;
      }
      const frist = r.art === "frist";
      const id = await kal.add(r);
      await app.refresh();
      toast(`${frist ? "Frist" : "Termin"} · ${wann(r)}`, { action: "Rückgängig", onAction: async () => { await kal.undoAdd(r.art, id); await app.refresh(); } });
      const cell = document.querySelector(`#vBody .u-day[data-k="${r.datum}"]`);
      if (cell && !calm()) cell.animate({ transform: ["scale(1)", "scale(1.14)", "scale(1)"] }, { duration: 320, easing: "ease-out" });
    },
  });

  /* Welche Einheit heute dran ist: eine heute begonnene bleibt, sonst die andere als die zuletzt trainierte */
  function sessionToday() {
    return "M";   /* ein Plan für jede Einheit */
  }
  function fitSec() {
    const k = todayKey();
    let s = sessionToday();
    const head = el("button.tg-fit", { type: "button", onclick: () => { data.fitOpen = !data.fitOpen; save(); setOpen(); } });
    head.innerHTML = `<span><strong></strong><small></small></span><span class="tg-n"></span>${icon("chevron-right", "go")}`;
    const dots = el("button.tg-dots", { type: "button", "aria-label": "Letzten Satz zurücknehmen", onclick: () => back() });
    for (let n = 0; n < SAETZE; n++) dots.append(el("i"));
    const go = el("button.tg-go", { type: "button", onclick: () => satz() });
    const act = el("div.tg-act", {}, dots, go);
    const rest = el("button.tg-rest", { type: "button", onclick: () => stopTimer() });
    const card = el("div.tg-card", {}, head, act, el("div.tg-line", {}, el("i")), rest);
    let hold = 0;
    /* die erste offene Übung ist dran; ihre Sätze liegen in data.fit[heute].c */
    const dran = () => PLAN[s].ex.findIndex((_, i) => !data.fit[k].d.includes(i));
    const saetze = (i) => (data.fit[k].c?.i === i ? data.fit[k].c.n : 0);
    const satz = () => {
      const i = dran(), n = saetze(i) + 1;
      if (hold || i < 0) return;
      tick8();
      if (n < PLAN[s].ex[i][2]) { data.fit[k].c = { i, n }; save(); startTimer(); return zeigen(); }
      data.fit[k].d = [...data.fit[k].d, i]; delete data.fit[k].c; save();
      [...dots.children].forEach((e) => e.classList.add("on"));
      if (data.fit[k].d.length < PLAN[s].ex.length) startTimer(); else stopTimer();
      hold = setTimeout(() => {
        hold = 0; paint();
        if (!calm()) head.firstElementChild.animate({ opacity: [0, 1], transform: ["translateY(.5rem)", "none"] }, { duration: 220, easing: "cubic-bezier(.23,1,.32,1)" });
      }, 400);
    };
    const back = () => {
      const i = dran(), n = saetze(i);
      if (hold || i < 0 || !n) return;
      data.fit[k].c = { i, n: n - 1 }; save(); stopTimer(); zeigen();
    };
    const zeigen = () => {
      const plan = PLAN[s], i = dran(), done = data.fit[k].d.length, n = saetze(i);
      head.querySelector("strong").textContent = i < 0 ? "Geschafft" : plan.ex[i][0];
      head.querySelector("small").textContent = i < 0 ? `${plan.name} ist fertig` : plan.ex[i][1];
      head.querySelector(".tg-n").textContent = `${i < 0 ? done : done + 1} von ${plan.ex.length}`;
      [...dots.children].forEach((e, x) => { e.classList.toggle("on", x < n); e.hidden = i >= 0 && x >= plan.ex[i][2]; });
      go.textContent = i >= 0 && plan.ex[i][2] === 1 ? "Erledigt" : `Satz ${n + 1} erledigt`;
      const next = plan.ex.find((_, x) => x > i && !data.fit[k].d.includes(x));
      rest.dataset.next = i >= 0 && next ? `Danach: ${next[0]}` : "";
      act.hidden = i < 0;
      paintFit(card);
    };
    const inner = el("div.tg-fold-in"), fold = el("div.tg-fold", {}, inner);
    const setOpen = () => {
      const on = !!data.fitOpen;
      head.setAttribute("aria-expanded", String(on)); fold.classList.toggle("open", on); fold.inert = !on; fold.setAttribute("aria-hidden", String(!on));
    };
    const paint = () => {
      const plan = PLAN[s], day = (data.fit[k] ||= { s, d: [] });
      if (day.s !== s) { day.s = s; day.d = []; delete day.c; }
      const rows = plan.ex.map(([n, sub], i) => {
        const b = row({ title: n, sub: plan.ex[i][2] > 1 ? `${plan.ex[i][2]} × ${sub}` : sub, check: true, pressed: day.d.includes(i), cls: "tg-ex", onClick: () => {
          const on = !day.d.includes(i);
          day.d = on ? [...day.d, i] : day.d.filter((x) => x !== i);
          toggle(b, on); save(); tick8(); sum();
          if (on && day.d.length < plan.ex.length) startTimer();
        } });
        return b;
      });
      const tm = row({ lead: "timer", title: "Pause", sub: " ", cls: "tg-timer", onClick: () => (timer ? stopTimer() : startTimer()) });
      paintTimer(tm);
      inner.replaceChildren(
        ...rows, tm,
        el("p.foot", { text: "Der Timer meldet sich nur, solange Yún geöffnet ist." }));
      sum();
    };
    /* die Karte folgt auch den Haken in der Liste darunter */
    const sum = () => zeigen();
    paint(); setOpen();
    return [heading("Fitness"), el("div.seg.tg-fitbox", {}, card, fold)];
  }

  async function nodes() {
    await Promise.all([kal.ready, kartei.ready, load()]);
    const ids = app.mods(), due = kartei.dueAll(ids);
    drawn = stand();
    statusNode = statusSec();
    return [
      statusNode,
      fristSec(),
      due ? el("section.u-sec", {}, el("button.u-big", { type: "button", onclick: () => kartei.practice(ids, "due") }, `Fällige Karten üben · ${due}`)) : null,
      weekSec(),
      ...notesSec(),
      ...fitSec(),
    ].filter((n) => n && !(n.tagName === "P" && !n.textContent));
  }

  /* Solange der Tab offen ist, läuft die Statuszeile mit (nicht beim Tippen in der Notiz) */
  setInterval(() => { if (document.visibilityState === "visible" && document.body.dataset.tab === "tag" && !busy && !document.activeElement?.closest?.("#vBody") && !document.activeElement?.matches?.("input, textarea")) tickView(); }, 20_000);
  /* Ein offenes Wischen bleibt stehen; sonst wird nur die laufende Zeile erneuert */
  function tickView() {
    if (document.querySelector("#vBody .swa")) return;
    if (stand() !== drawn) return app.refresh();
    const next = statusNode && statusSec();
    if (next) { statusNode.replaceWith(next); statusNode = next; }
  }
  /* Für Archiv, Papierkorb und Backup (Einstellungen) */
  return {
    nodes, startTimer, stopTimer, insert,
    done: async () => (await load(), data.todos.filter((t) => t.done).sort((a, b) => (b.doneAt || b.ts) - (a.doneAt || a.ts))),
    restore: async (id) => { await load(); const t = data.todos.find((x) => x.id === id); if (t) { t.done = false; delete t.doneAt; await redraw(); } },
    trash: async (id) => { await trash(id); await app.refresh(); },
    exportData: async () => (await load(), { todos: data.todos, fit: data.fit }),
    merge: async (d) => {
      if (!d) return;
      await load();
      data.fit = { ...(d.fit || {}), ...data.fit };
      await insert((Array.isArray(d.todos) ? d.todos : []).filter((t) => t?.id && typeof t.t === "string"));
    },
  };
}
