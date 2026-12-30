/* Tag-Tab: der persönliche Bereich. Woche als Tagesschalter mit den Einträgen des Tags, die nächsten Fristen, Notizen und To-dos, Fitness mit 60-Sekunden-Timer.
   Termine und Fristen kommen aus dem Kalender, fällige Karten aus der Kartei. Notizen und Fitness liegen nur auf diesem Gerät (kv „tag“),
   ohne Abgleich: Quicknote und Second Brain werden nicht mehr gebraucht, Yún ist der eine Ort. */
import { getKv, setKv } from "./db.js";
import { el, row, heading, icon, toast, closePage } from "./ui.js";
import { swipeRows, closeSwipe } from "./wischen.js";
import { key, parse, todayKey, toMin, relShort, minutesText, dayLong, WD } from "./kalender.js";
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
let timer = null, uhr = 0;   /* die Uhr tickt nur, solange eine Pause läuft */
function beep() {
  try {
    const C = window.AudioContext || window.webkitAudioContext, ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = .12; o.connect(g); g.connect(ctx.destination);
    o.start(); g.gain.setTargetAtTime(0, ctx.currentTime + .25, .05); o.stop(ctx.currentTime + .5);
  } catch {}
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
}
export function startTimer() { timer = { end: Date.now() + TIMER_S * 1000 }; uhr ||= setInterval(tick, 250); tick(); }
export function stopTimer() { timer = null; tick(); }
function tick() {
  const left = timer ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : 0;
  if (timer && left === 0) { timer = null; beep(); }
  if (!timer) { clearInterval(uhr); uhr = 0; }
  for (const b of document.querySelectorAll(".tg-timer")) paintTimer(b);
  for (const b of document.querySelectorAll(".tg-card")) paintFit(b);
}
/* Fitness-Karte: in der Pause füllt sich der Knopf wieder auf; daneben steht die Restzeit, sonst die nächste Übung */
function paintFit(b) {
  const ms = timer ? Math.max(0, timer.end - Date.now()) : 0, go = b.querySelector(".tg-go");
  go.classList.toggle("pause", !!timer);
  go.lastElementChild.style.transform = `scaleX(${timer ? 1 - ms / 1000 / TIMER_S : 0})`;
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

/* app: { kal, kartei, mods() → [id], refresh() } */
export function createTag(app) {
  const { kal, kartei } = app;
  let data = null, loading = null, busy = 0, alle = false;
  const load = () => (loading ||= getKv("tag").catch(() => null).then((v) => (data = { todos: [], fit: {}, ...(v || {}) })));
  const save = () => setKv("tag", data);
  const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  let drawn = "", jetztNeu = null;
  const stand = () => { const up = kal.upcoming(), f = up[0]; return [todayKey(), up.length, f?.id, f && relShort(f.datum, f.zeit), kartei.dueAll(app.mods()), kal.status()?.cur?.id, kal.status()?.next?.id].join("|"); };

  /* ---------- Woche und Tagesplan: die Woche ist der Schalter, darunter stehen immer die Einträge des gewählten Tags (erst einmal heute) ---------- */
  let wahl = null;   /* null = heute */
  const runder = (name, label, onclick) => el("button.tg-kn", { type: "button", "aria-label": label, html: icon(name), onclick });
  function zeile({ cls = "", von, bis, titel, sub, part, onclick }) {
    return el(`button.tg-ev${cls}`, { type: "button", onclick },
      el("span.tg-zt", {}, el("b", { text: von }), bis ? el("small", { text: bis }) : ""), el("i.tg-st"),
      el("span.tg-tx", {}, el("strong", { text: titel }), sub ? el("small", { text: sub }) : "", part === undefined ? "" : el("span.tg-lauf", { role: "progressbar", "aria-valuenow": String(Math.round(part * 100)), "aria-label": titel }, el("i", { style: `transform:scaleX(${part.toFixed(3)})` }))));
  }
  const back = () => closePage();
  function planZeilen(k) {
    const heute = k === todayKey(), st = heute ? kal.status() : null, jetzt = new Date().toTimeString().slice(0, 5);
    const ev = kal.day(k).map((e) => {
      const cur = st?.cur?.id === e.id, next = st?.next?.id === e.id, vorbei = heute && !e.allDay && !cur && (e.end || e.start) <= jetzt;
      const wann = cur ? `noch ${minutesText(st.left)}` : next ? `in ${minutesText(toMin(e.start) - toMin(jetzt))}` : "";
      return zeile({ cls: `${e.cal === "privat" ? ".p" : ""}${cur ? ".jetzt" : ""}${vorbei ? ".vorbei" : ""}`, von: e.allDay ? "Tag" : e.start, bis: e.allDay ? "" : e.end, titel: e.title, sub: [wann, e.loc].filter(Boolean).join(" · "), part: cur ? st.part : undefined, onclick: () => kal.openEvent(e.id, e.date, back) });
    });
    const fr = kal.fristen().filter((f) => f.datum === k).map((f) => zeile({ cls: ".f", von: f.zeit || "Tag", titel: kal.fristTitle(f), sub: "Frist", onclick: () => kal.openFrist(f.id, back) }));
    return ev.length + fr.length ? [...ev, ...fr] : [el("p.tg-empty", { text: "Nichts geplant." })];
  }
  function wocheSec() {
    const now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const t = todayKey(), days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return d; }), keys = days.map(key);
    if (wahl && !keys.includes(wahl)) wahl = null;
    const titel = el("h2.tg-dat"), liste = el("div.tg-plan"), pille = el("i.tg-wahl", { "aria-hidden": "true" }), buttons = [];
    const gewaehlt = () => wahl || t;
    const malen = () => {
      const k = gewaehlt(), i = keys.indexOf(k);
      for (const n of buttons) n.setAttribute("aria-pressed", String(n.dataset.k === k));
      pille.style.setProperty("--i", String(i));
      titel.textContent = k === t ? `Heute, ${dayLong(k).split(", ")[1]}` : dayLong(k);
      liste.replaceChildren(...planZeilen(k));
    };
    const pick = (k) => {
      const vor = keys.indexOf(gewaehlt()); wahl = k === t || k === wahl ? null : k; malen(); tick8();
      const dir = Math.sign(keys.indexOf(gewaehlt()) - vor);   /* die Einträge kommen aus der Richtung, in die du gehst */
      if (dir && !calm()) for (const n of [titel, liste]) n.animate({ opacity: [0, 1], transform: [`translateX(${dir * 14}px)`, "none"] }, ENTER);
    };
    const woche = el("div.u-week", {}, pille, ...days.map((d) => {
      const k = key(d), ev = kal.day(k), fr = kal.fristen().filter((f) => f.datum === k).length, n = ev.length + fr, st = k === t ? "now" : k < t ? "past" : "next";
      /* Punkt wächst mit den Terminen (höchstens 3 Stufen), weißer Punkt = Frist; Privates hat daneben einen eigenen */
      const pv = ev.filter((e) => e.cal === "privat").length, uni = ev.length - pv, max = pv && uni ? 2 : 3;
      const mark = el("i", {}, uni ? el(`u.n${Math.min(uni, max)}`) : "", pv ? el(`u.n${Math.min(pv, max)}.p`) : "", fr ? el("u.f") : "");
      const b = el(`button.u-day.${st}`, { type: "button", "data-k": k, "aria-label": `${WD[d.getDay()]} ${d.getDate()}., ${plural(n, "Eintrag", "Einträge")}`, onclick: () => pick(k) },
        el("small", { text: WD[d.getDay()] }), el("b", { text: String(d.getDate()) }), mark);
      buttons.push(b);
      return b;
    }));
    malen();
    jetztNeu = () => { if (gewaehlt() === t) liste.replaceChildren(...planZeilen(t)); };
    return el("section.u-sec.tg-woche", {}, woche,
      el("div.tg-kopf", {}, titel, runder("calendar", "Monat öffnen", () => kal.openMonth(parse(gewaehlt()))), runder("add", "Neuer Termin", () => kal.openEvent(null, gewaehlt(), back))), liste);
  }

  /* Die zwei nächsten Fristen, was heute fällig ist zuerst; alle hinter dem Kopf */
  function fristSec() {
    const up = kal.upcoming(), kopf = el("button.tg-kopf.tg-link", { type: "button", onclick: () => kal.openFristen() }, el("h2", { text: "Fristen" }), up.length > 2 ? el("small", { text: `${up.length} offen` }) : "", el("span", { html: icon("chevron-right") }));
    if (!up.length) return el("section.u-sec", {}, kopf, el("p.tg-empty", { text: "Keine offenen Fristen." }));
    return el("section.u-sec", {}, kopf, ...up.slice(0, 2).map((f) => {
      const bald = parse(f.datum) - parse(todayKey()) <= 2 * 864e5;
      return el(`button.tg-fr${bald ? ".bald" : ""}`, { type: "button", onclick: () => kal.openFrist(f.id) }, el("span", { html: icon("flag") }), el("strong", { text: kal.fristTitle(f) }), el("small", { text: relShort(f.datum, f.zeit) }));
    }));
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
    const zahl = list.parentElement.previousElementSibling?.querySelector("small"); if (zahl) zahl.textContent = rows.length || "";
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
    const kopf = heading("Notizen"), offen = data.todos.filter((x) => !x.done).length;
    if (offen) kopf.append(el("small", { text: String(offen) }));
    return [kopf, box];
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
    const dots = el("button.tg-dots", { type: "button", "aria-label": "Letzten Satz zurücknehmen", onclick: () => zurueck() });
    for (let n = 0; n < SAETZE; n++) dots.append(el("i"));
    const goTxt = el("span"), go = el("button.tg-go", { type: "button", onclick: () => satz() }, goTxt, el("i"));
    const rest = el("button.tg-rest", { type: "button", onclick: () => stopTimer() });
    const act = el("div.tg-act", {}, dots, rest);
    const weit = el("div.tg-weit", { "aria-hidden": "true" }, el("i"));   /* wie weit die ganze Einheit ist */
    const card = el("div.tg-card", {}, weit, head, act, go);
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
    const zurueck = () => {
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
      dots.hidden = i >= 0 && plan.ex[i][2] === 1;   /* eine einzelne Runde braucht keine Punkte */
      weit.firstElementChild.style.transform = `scaleX(${done / plan.ex.length})`;
      goTxt.textContent = i >= 0 && plan.ex[i][2] === 1 ? "Erledigt" : `Satz ${n + 1} erledigt`;
      const next = plan.ex.find((_, x) => x > i && !data.fit[k].d.includes(x));
      rest.dataset.next = i >= 0 && next ? `Danach: ${next[0]}` : "";
      act.hidden = go.hidden = i < 0;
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
    return [
      wocheSec(),
      fristSec(),
      due ? el("section.u-sec.tg-ueben", {}, el("button.u-big", { type: "button", onclick: () => kartei.practice(ids, "due") }, `Fällige Karten üben · ${due}`)) : null,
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
    jetztNeu?.();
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
