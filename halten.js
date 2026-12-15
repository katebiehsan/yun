/* Yún: Halten im Eingabefeld wie in Claude.
   Plus gedrückt halten: Fotoauswahl (eine Web-App kann die letzten Fotos nicht selbst auflisten, auch unter iOS 27.3 nicht).
   Sprechkreis gedrückt halten: aufnehmen, solange der Finger bleibt; Loslassen schreibt ab. */
import { $, S } from "./state.js";
import { dictation } from "./dienste.js";
import { pending } from "./anhaenge.js";

const HOLD = 380, SLACK = 10;

/* Ein Halten-Erkenner: onHold feuert nach HOLD ms ohne Wegziehen, onEnd beim Loslassen (nur wenn gehalten wurde).
   Der Tipp danach (click) wird verschluckt, sonst öffnet sich zusätzlich das Menü bzw. geht die Nachricht ab. */
function holdable(btn, { ok = () => true, onHold, onEnd }) {
  let g = null, eat = false;
  const stop = (e) => {
    if (!g || (e && e.pointerId !== g.id)) return;
    const s = g; g = null; clearTimeout(s.timer);
    if (s.held) { try { btn.releasePointerCapture(s.id); } catch {} onEnd?.(); setTimeout(() => { eat = false; }, 450); }
  };
  btn.addEventListener("pointerdown", (e) => {
    if (g || e.button > 0 || !ok()) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false,
      timer: setTimeout(() => { if (!g) return; g.held = true; eat = true; onHold(); }, HOLD) };
    try { btn.setPointerCapture(e.pointerId); } catch {}
  });
  btn.addEventListener("pointermove", (e) => {
    if (g && !g.held && e.pointerId === g.id && Math.hypot(e.clientX - g.x, e.clientY - g.y) > SLACK) { clearTimeout(g.timer); g = null; }
  });
  btn.addEventListener("pointerup", stop); btn.addEventListener("pointercancel", stop);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.addEventListener("click", (e) => { if (eat) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}

export function startHalten() {
  const add = $("addBtn"), send = $("send"), box = send.closest(".box");
  /* Plus halten: Fotoauswahl. Das Tippen aufs Plus öffnet weiter das Menü. */
  holdable(add, {
    ok: () => !dictation.recording() && !dictation.busy(),
    onHold: () => { add.classList.add("held"); $("imgIn").click(); },
    onEnd: () => add.classList.remove("held"),
  });
  addEventListener("pagehide", () => add.classList.remove("held"));
  document.addEventListener("visibilitychange", () => { if (document.hidden) add.classList.remove("held"); });
  /* Sprechkreis halten (nur wenn er das Wellen-Symbol zeigt): Aufnahme läuft, solange du hältst */
  holdable(send, {
    ok: () => !S.busy && !$("input").value.trim() && !pending().length && !dictation.recording() && !dictation.busy(),
    onHold: () => { box.classList.add("hold"); dictation.start(); },
    onEnd: () => { dictation.releaseHold(); box.classList.remove("hold"); },
  });
}
