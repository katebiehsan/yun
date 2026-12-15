/* Wischen an Zeilen wie in der Claude-App (Aufnahme vom 15.12.2026): Die Zeile gleitet mit dem Finger nach links, rechts dahinter
   wachsen runde Knöpfe nacheinander ein, der rechte zuerst, jeder aus kleiner, blasser Gestalt. Loslassen rastet offen oder zu ein
   (Schwelle oder Tempo über 0,11 px/ms, Emil-Weg: Transition 250 ms ease-out, hinter dem Anschlag nur Widerstand).
   Ganz durchziehen: der rechte Knopf wird mit dem Finger zur breiten Pille, die anderen weichen; Loslassen führt ihn aus.
   Ein Tipp auf die offene Zeile schließt sie, ein Tipp daneben auch; es ist immer nur eine Zeile offen.
   swipeRows(host, { rowSel, actions(row) → [{ icon, title, run(), danger? }] | null }), von rechts nach links gezählt: der erste Knopf sitzt ganz rechts. */
import { el, icon } from "./ui.js";

const SIZE = 48, GAP = 8, PAD = 12, SLACK = 8, FLICK = .11;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const EASE = "cubic-bezier(.23,1,.32,1)";
let openRow = null;

export function closeSwipe() { openRow?.close(); }

export function swipeRows(host, { rowSel, actions }) {
  let g = null;
  host.style.touchAction = "pan-y";   /* sonst nimmt iOS das seitliche Wischen für sich */

  /* Ab hier löst Loslassen den rechten Knopf aus */
  const armedAt = (S) => Math.max(S.w + 64, S.row.offsetWidth * .6);
  /* Zeile und Knöpfe für den Stand p (0 zu, 1 offen): Knopf i erscheint ab 15 % mal i, voll bei 70 % später */
  function paint(S, x, animate) {
    const p = clamp(-x / S.w, 0, 1.15);
    const over = Math.max(0, -x - S.w), away = clamp(over / 56, 0, 1);   /* over: Strecke hinter dem Anschlag */
    S.row.style.transition = animate ? `transform ${calm() ? 0 : 250}ms ${EASE}` : "none";
    S.row.style.transform = `translateX(${x}px)`;
    S.btns.forEach((b, i) => {
      const t = clamp((p - .15 * i) / .7, 0, 1);
      b.style.transition = animate ? `opacity 200ms ease-out ${i * 30}ms, transform 250ms ${EASE} ${i * 30}ms, width 250ms ${EASE}, background-color 160ms ease` : "background-color 160ms ease";
      b.style.opacity = String(i ? t * (1 - away) : t);
      b.style.transform = calm() ? "none" : `scale(${(.5 + .5 * t) * (i ? 1 - .4 * away : 1)})`;
      b.style.width = i ? "" : `${SIZE + over}px`;
    });
  }
  function build(row) {
    const list = actions(row);
    if (!list?.length) return null;
    const parent = row.parentElement;
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    const bar = el("div.swa", { role: "group", "aria-label": "Aktionen" });
    const btns = list.map((a) => {
      const b = el(`button.swb${a.danger ? ".danger" : ""}`, { type: "button", "aria-label": a.title, html: icon(a.icon) });
      b.addEventListener("click", (e) => { e.stopPropagation(); S.close(); setTimeout(() => a.run(), 0); });
      return b;
    });
    bar.append(...btns.slice().reverse());   /* der erste Eintrag sitzt ganz rechts */
    const place = () => { bar.style.top = `${row.offsetTop}px`; bar.style.height = `${row.offsetHeight}px`; };
    place();
    parent.append(bar);
    parent.classList.add("swp");
    row.classList.add("swr");
    const S = { row, bar, btns, first: list[0], w: list.length * SIZE + (list.length - 1) * GAP + PAD * 2, x: 0,
      close() { if (openRow === S) openRow = null; S.open = false; bar.style.pointerEvents = "none"; paint(S, 0, true); S.done = setTimeout(() => S.drop(), calm() ? 0 : 320); },
      drop() { clearTimeout(S.done); bar.remove(); row.classList.remove("swr"); row.style.transform = row.style.transition = ""; } };
    btns.forEach((b) => { b.style.opacity = "0"; });
    row._S = S;
    return S;
  }

  host.addEventListener("pointerdown", (e) => {
    const row = e.target.closest(rowSel);
    if (g || e.button > 0 || e.pointerType === "mouse" || !row || e.target.closest(".swb, input, textarea")) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), row, S: null, drag: false, from: 0 };
    if (openRow && openRow.row !== row) openRow.close();
    if (row._S?.bar.isConnected) {   /* mitten in der Bewegung greifen: ab dem echten Stand weiterziehen */
      const S = row._S; clearTimeout(S.done);
      g.S = S; g.from = new DOMMatrix(getComputedStyle(row).transform).m41;
      S.row.style.transition = "none"; S.row.style.transform = `translateX(${g.from}px)`;
    }
  });
  host.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.drag) {
      if (Math.abs(dx) < SLACK && Math.abs(dy) < SLACK) return;
      if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }   /* senkrecht: gehört dem Scrollen */
      if (!g.S) { g.S = build(g.row); if (!g.S) { g = null; return; } }
      g.drag = true;
      try { host.setPointerCapture(e.pointerId); } catch {}
      g.x = e.clientX; g.t = performance.now();   /* ab hier zählt die Strecke ab Start der Geste */
      return;
    }
    const S = g.S, raw = g.from + (e.clientX - g.x);
    /* Nach links folgt die Zeile 1:1 (ganz durchziehen), nach rechts über Zu hinaus nur mit Widerstand */
    const x = raw > 0 ? raw * .25 : Math.max(raw, -S.row.offsetWidth);
    S.x = x; paint(S, x, false);
    const full = -x > armedAt(S);
    if (full !== !!S.full) { S.full = full; S.btns[0].classList.toggle("armed", full); if (full) try { navigator.vibrate?.(8); } catch {} }
  });
  const end = (e, cancel) => {
    if (!g || e.pointerId !== g.id) return;
    const { S, drag, t, from } = g; g = null;
    if (!drag) return;
    try { host.releasePointerCapture(e.pointerId); } catch {}
    host.dataset.swiped = "1"; setTimeout(() => delete host.dataset.swiped, 350);
    const full = !cancel && S.full; S.full = false;
    if (full) {   /* Zeile ganz hinaus, die Pille füllt sie, dann läuft die Aktion */
      S.open = false; openRow = null; S.bar.style.pointerEvents = "none"; paint(S, -S.row.offsetWidth, true);
      setTimeout(() => { S.first.run(); S.done = setTimeout(() => S.drop(), 450); }, calm() ? 0 : 200);
      return;
    }
    S.btns[0].classList.remove("armed");
    const moved = S.x, v = (S.x - from) / Math.max(1, performance.now() - t);
    const open = cancel ? S.open : (v < -FLICK ? true : v > FLICK ? false : moved < -S.w * .4);
    if (open) { S.open = true; openRow = S; S.bar.style.pointerEvents = "auto"; paint(S, -S.w, true); } else S.close();
  };
  host.addEventListener("pointerup", (e) => end(e, false));
  host.addEventListener("pointercancel", (e) => end(e, true));
  /* Nach dem Wischen oder bei offener Zeile löst ein Tipp auf die Zeile nichts aus, sondern schließt */
  host.addEventListener("click", (e) => {
    const row = e.target.closest(rowSel);
    if (host.dataset.swiped) { e.preventDefault(); e.stopPropagation(); return; }
    if (openRow && !e.target.closest(".swb")) { const was = openRow.row === row; openRow.close(); if (was) { e.preventDefault(); e.stopPropagation(); } }
  }, true);
  globals();
}

/* Nur einmal, egal wie oft swipeRows aufgerufen wird: Tipp daneben und Wegwechseln schließen die offene Zeile */
let armed = false;
function globals() {
  if (armed) return; armed = true;
  addEventListener("pointerdown", (e) => { if (openRow && !openRow.row.contains(e.target) && !e.target.closest(".swb")) openRow.close(); }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) closeSwipe(); });
}
