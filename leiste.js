/* Schreibleiste im Tag-Bereich (Entwurf „Tag C“): tippen, Yún erkennt Termin, Frist oder Notiz und zeigt es vor dem
   Absenden an. Liegt außerhalb der Ansicht, damit Neuzeichnen das Getippte nicht verwirft. */
import { $ } from "./ui.js";
import { store } from "./state.js";
import { erkennen } from "./erkennen.js";
import { parse, todayKey, WD, MONTHS, key } from "./kalender.js";

/* Entwurf der Tag-Leiste: bleibt stehen, auch wenn die App ganz geschlossen wird */
/* Tag: Beim Schreiben rückt „Notizen“ ganz über die Leiste (die neueste steht oben). Ist die Tastatur zu, steht die Seite
   wieder wie vorher, außer man hat inzwischen selbst gewischt. */
let vorher = null;
document.addEventListener("touchmove", (e) => { if (e.target.closest?.(".view")) vorher = null; }, { passive: true });
export function zeigeNotizen(offen, weich = true) {
  const view = document.querySelector(".view:not([hidden])");
  if (!view || document.body.dataset.tab !== "tag") { vorher = null; return; }
  const behavior = weich && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant";
  if (!offen) { if (vorher !== null) view.scrollTo({ top: vorher, behavior }); vorher = null; return; }
  const box = view.querySelector(".tg-notes"); if (!box) return;
  const head = box.previousElementSibling || box;
  const under = box.getBoundingClientRect().bottom + 16 - $("tgDock").getBoundingClientRect().top;
  const room = head.getBoundingClientRect().top - view.getBoundingClientRect().top - parseFloat(getComputedStyle(view).paddingTop);
  const dy = Math.min(under, room);
  if (dy <= 0) return;
  vorher ??= view.scrollTop;
  view.scrollTo({ top: view.scrollTop + dy, behavior });
}

const DRAFT = "aql.draft.tag";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function wann(r) {
  const d = parse(r.datum), morgen = new Date(); morgen.setDate(morgen.getDate() + 1);
  const tag = r.datum === todayKey() ? "Heute" : r.datum === key(morgen) ? "Morgen" : `${WD[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()].slice(0, 3)}`;
  const zeit = r.start ? `${r.start}${r.ende ? `–${r.ende}` : ""}` : "";
  return [tag, zeit].filter(Boolean).join(", ");
}

/* onSubmit(ergebnis, feldRechteck) → false lässt den Text stehen; onEdit(id, text) speichert eine geänderte Notiz */
export function createLeiste({ onSubmit, onEdit }) {
  const form = $("tgDock"), input = $("tgInput"), kind = $("tgKind"), label = $("tgKindTxt"), swap = $("tgSwap"), send = $("tgSend");
  let editing = null, asNote = false, chain = Promise.resolve();
  const read = () => erkennen(input.value);
  function paint() {
    const v = input.value.trim(), r = v ? read() : null, found = r && r.art !== "notiz";
    form.classList.toggle("has", !!v);
    const show = !!editing || !!found;
    kind.classList.toggle("on", show);
    kind.inert = !show;
    if (editing) { label.textContent = "Notiz ändern"; swap.textContent = "Abbrechen"; form.dataset.art = "notiz"; return; }
    if (!found) { if (!v) asNote = false; form.dataset.art = "notiz"; return; }
    form.dataset.art = asNote ? "notiz" : r.art;
    label.textContent = asNote ? "Notiz" : `${r.art === "frist" ? "Frist" : "Termin"} · ${wann(r)}`;
    swap.textContent = asNote ? `Als ${r.art === "frist" ? "Frist" : "Termin"}` : "Als Notiz";
  }
  function reset() { editing = null; asNote = false; input.value = store.get(DRAFT) || ""; input.placeholder = "Notiz, Termin oder Frist"; paint(); }
  async function submit() {
    const v = input.value.trim();
    if (editing) { const id = editing; reset(); if (v) await onEdit(id, v); return; }
    if (!v) return;
    const r = asNote ? { art: "notiz", titel: v } : read();
    store.set(DRAFT, "");
    reset();   /* leert sofort, ein zweites Enter findet nichts mehr */
    /* Nacheinander speichern: so geht nichts verloren und zwei Einträge überschreiben sich nicht */
    return (chain = chain.then(() => onSubmit(r.art === "notiz" ? { art: "notiz", titel: v } : r)).catch((e) => {
      if (!input.value) { input.value = v; store.set(DRAFT, v); paint(); }
      label.textContent = `Nicht gespeichert: ${e?.message || "Speicher voll?"}`; kind.classList.add("on");
    }));
  }
  input.addEventListener("input", () => { if (!editing) store.set(DRAFT, input.value); paint(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (!editing) store.set(DRAFT, ""); reset(); input.blur(); } });
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
  /* Knöpfe dürfen dem Feld den Fokus nicht nehmen, sonst klappt die Tastatur zu und der Tipp geht daneben */
  /* iOS nimmt den Fokus trotz preventDefault auf pointerdown: dann fuhr die Leiste unter dem Finger weg und erst der zweite Tipp traf.
     Darum löst schon das Loslassen aus, bevor iOS daraus einen Klick mit Fokuswechsel macht. */
  for (const b of [send, swap]) {
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("touchend", (e) => {
      if (document.activeElement !== input || !e.cancelable) return;
      const t = e.changedTouches[0], r = b.getBoundingClientRect();
      e.preventDefault();
      if (t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) b.click();
    });
  }
  swap.addEventListener("click", () => { if (editing) return reset(); asNote = !asNote; paint(); });
  reset();
  return {
    edit(id, text) { editing = id; input.value = text; input.placeholder = "Ändern, mit Enter speichern"; paint(); input.focus(); },
  };
}

/* Der neue Eintrag erscheint an seinem Platz, die Zeilen darunter rücken nach. Kein Flug: bei offener iOS-Tastatur
   stimmen die Bildschirm-Koordinaten nicht, die Pille flog oben aus dem Bild. */
export function ankommen(row) {
  if (!row || calm()) return;
  const ease = "cubic-bezier(.23,1,.32,1)", h = row.offsetHeight;
  for (let n = row.nextElementSibling; n; n = n.nextElementSibling) n.animate({ transform: [`translateY(${-h}px)`, "none"] }, { duration: 220, easing: ease });
  row.animate({ opacity: [0, 1] }, { duration: 200, delay: 80, easing: "ease-out", fill: "backwards" });
}
