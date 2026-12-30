/* Yún: Halten im Eingabefeld wie in Claude.
   Plus gedrückt halten: Fotoauswahl (eine Web-App kann die letzten Fotos nicht selbst auflisten, auch unter iOS 27.3 nicht).
   Mikrofon: antippen nimmt freihändig auf, gedrückt halten nimmt auf, solange du hältst, und sendet beim Loslassen (haltMikro). */
import { $ } from "./state.js";
import { dictation } from "./dienste.js";
import { moveFile } from "./anhaenge.js";
import { diktierbar } from "./eingabe.js";

const HOLD = 380, SLACK = 10;

/* Ein Halten-Erkenner: onHold feuert nach HOLD ms ohne Wegziehen, onEnd beim Loslassen (nur wenn gehalten wurde).
   Der Tipp danach (click) wird verschluckt, sonst öffnet sich zusätzlich das Menü bzw. geht die Nachricht ab. */
function holdable(btn, { ok = () => true, onHold, onEnd, onMove }) {
  let g = null, eat = false;
  const stop = (e) => {
    if (!g || (e && e.pointerId !== g.id)) return;
    const s = g; g = null; clearTimeout(s.timer);
    if (s.held) { try { btn.releasePointerCapture(s.id); } catch {} onEnd?.(e); setTimeout(() => { eat = false; }, 450); }
  };
  btn.addEventListener("pointerdown", (e) => {
    if (g || e.button > 0 || !ok()) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false,
      timer: setTimeout(() => { if (!g) return; g.held = true; eat = true; onHold(); }, HOLD) };
    try { btn.setPointerCapture(e.pointerId); } catch {}
  });
  btn.addEventListener("pointermove", (e) => {
    if (g?.held && e.pointerId === g.id) { onMove?.(e); return; }
    if (g && !g.held && e.pointerId === g.id && Math.hypot(e.clientX - g.x, e.clientY - g.y) > SLACK) { clearTimeout(g.timer); g = null; }
  });
  btn.addEventListener("pointerup", stop); btn.addEventListener("pointercancel", stop);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.addEventListener("click", (e) => { if (eat) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}

/* Die Aufnahme beginnt schon beim Aufsetzen des Fingers, so fehlt nie das erste Wort. Danach entscheidet das Loslassen:
   kurz angetippt → freihändig weiter (Stopp oder Pfeil beendet), gehalten → sofort senden, nach links gezogen → verwerfen.
   Kommt beim ersten Mal die Mikrofon-Frage von iOS dazwischen, läuft es freihändig weiter.
   d(): Diktat · ok(): darf dieser Knopf gerade diktieren? · zeig(an, weg): Anzeige „Zum Senden loslassen“ */
const LANG = 300, WEG = 96;
export function haltMikro(btn, { d, ok, zeig }) {
  let g = null, schluck = false;
  const ende = () => { clearTimeout(g.uhr); for (const [t, f] of [["pointermove", zieh], ["pointerup", auf], ["pointercancel", ab]]) removeEventListener(t, f, true); g = null; };
  function zieh(e) {
    if (e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    if (!g.lang) return;
    const weg = dx < -WEG; if (weg !== g.weg) { g.weg = weg; zeig(true, weg); }
  }
  function auf(e) {
    if (e.pointerId !== g.id) return;
    const { lang, weg } = g; ende(); d().wecken();
    if (!lang) return;
    if (weg) { zeig(false); d().cancel(); return; }
    if (d().recording() && d().dauer() > 450) d().finish(true);   /* die Anzeige endet mit der Aufnahme (onRec) */
    else zeig(false);
  }
  function ab(e) { if (e.pointerId !== g.id) return; const { lang } = g; ende(); if (lang) zeig(false); }
  btn.style.touchAction = "none";
  btn.addEventListener("pointerdown", (e) => {
    schluck = false;
    if (g || e.button > 0 || !ok() || !d().ruht()) return;
    schluck = true;
    g = { id: e.pointerId, x: e.clientX, lang: false, weg: false, uhr: setTimeout(() => { if (g && !d().ruht()) { g.lang = true; zeig(true, false); } }, LANG) };
    for (const [t, f] of [["pointermove", zieh], ["pointerup", auf], ["pointercancel", ab]]) addEventListener(t, f, true);
    d().start();
  });
  /* Der Klick nach dem Aufsetzen ist mit der Aufnahme schon erledigt; Tastatur und Bedienungshilfen klicken ohne Aufsetzen und gehen normal weiter */
  btn.addEventListener("click", (e) => { if (schluck) { schluck = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}

export function startHalten() {
  { const feld = document.querySelector("#form .cwrap"), txt = $("haltTxt");
    const zeig = (an, weg) => { feld.classList.toggle("halt", an); feld.classList.toggle("weg", !!weg); if (an) txt.textContent = weg ? "Zum Verwerfen loslassen" : "Zum Senden loslassen"; };
    for (const b of [$("send"), $("micBtn")]) haltMikro(b, { d: () => dictation, ok: () => diktierbar(b), zeig });
  }
  const add = $("addBtn");
  /* Plus halten: Fotoauswahl. Das Tippen aufs Plus öffnet weiter das Menü. */
  holdable(add, {
    ok: () => !dictation.recording() && !dictation.busy(),
    onHold: () => { add.classList.add("held"); $("imgIn").click(); },
    onEnd: () => add.classList.remove("held"),
  });
  addEventListener("pagehide", () => add.classList.remove("held"));
  document.addEventListener("visibilitychange", () => { if (document.hidden) add.classList.remove("held"); });
  startSort();
}

/* Anhänge verschieben: Kachel halten, dann seitlich ziehen. Die anderen rücken nach und werden blasser. */
function startSort() {
  const host = $("files"), HOLDMS = 320;
  let g = null, eat = false;
  const tiles = () => [...host.querySelectorAll(".att[data-fid]")];
  host.addEventListener("touchmove", (e) => { if (g?.on) e.preventDefault(); }, { passive: false });
  host.addEventListener("pointerdown", (e) => {
    const t = e.target.closest?.(".att[data-fid]");
    if (g || !t || e.button > 0 || e.target.closest(".att-x") || tiles().length < 2) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t, on: false, dx: 0,
      timer: setTimeout(() => {
        if (!g) return;
        const all = tiles(), r0 = all[0].getBoundingClientRect(), r1 = all[1].getBoundingClientRect();
        g.on = true; g.all = all; g.from = all.indexOf(t); g.to = g.from; g.pitch = r1.left - r0.left;
        eat = true; host.classList.add("sorting"); t.classList.add("drag");
        try { host.setPointerCapture(g.id); } catch {}
      }, HOLDMS) };
  });
  host.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    if (!g.on) { if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) { clearTimeout(g.timer); g = null; } return; }
    const n = g.all.length;
    g.dx = e.clientX - g.x;
    const to = Math.max(0, Math.min(n - 1, Math.round(g.from + g.dx / g.pitch)));
    g.t.style.transform = `translateX(${g.dx}px) scale(1.06)`;
    if (to !== g.to) {
      g.to = to;
      g.all.forEach((el, i) => {
        if (el === g.t) return;
        const shift = g.from < to && i > g.from && i <= to ? -g.pitch : g.from > to && i >= to && i < g.from ? g.pitch : 0;
        el.style.transform = shift ? `translateX(${shift}px)` : "";
      });
    }
  });
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const s = g; g = null; clearTimeout(s.timer);
    if (!s.on) return;
    try { host.releasePointerCapture(s.id); } catch {}
    s.t.style.transition = "transform 200ms var(--ease-out)";
    s.t.style.transform = `translateX(${(s.to - s.from) * s.pitch}px)`;
    setTimeout(() => {
      for (const el of s.all) { el.style.transition = "none"; el.style.transform = ""; }
      host.classList.remove("sorting"); s.t.classList.remove("drag");
      if (e.type === "pointerup") moveFile(s.from, s.to); 
      requestAnimationFrame(() => { for (const el of s.all) el.style.transition = ""; });
      setTimeout(() => { eat = false; }, 300);
    }, 200);
  };
  host.addEventListener("pointerup", end); host.addEventListener("pointercancel", end);
  host.addEventListener("contextmenu", (e) => e.preventDefault());
  host.addEventListener("click", (e) => { if (eat) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
