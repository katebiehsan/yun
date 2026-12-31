/* Am Ende des Chats weiter hochziehen und loslassen öffnet einen neuen Chat, ebenso von der Eingabezeile aus hochwischen (dort an jeder
   Stelle im Verlauf). Es kommt nichts dazu: Das Plus der Eingabezeile wandert neben
   „Neuer Chat“ und dreht sich dabei, die Zeile behält ihre Größe. Nur mit dem Finger, im Verlauf nur wenn die Geste schon ganz unten beginnt, die Eingabe
   leer ist und keine Antwort läuft; nicht im Inkognito-Chat, der wäre danach weg.
   Alle Lauscher sind passiv: das Scrollen bleibt ganz bei iOS, der Chat federt dort von selbst. */
import { $, chat, input, calm, S } from "./state.js";
import { newChat } from "./seitenleiste.js";
import { el } from "./ui.js";

const TOT = 24, WEG = 120;   /* px Finger: ab hier regt sich etwas, danach bis „loslassen“ */
const klemm = (v) => Math.max(0, Math.min(1, v));
const weich = (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function startHochziehen() {
  const box = document.querySelector("#form .box"), plus = document.querySelector("#addBtn .ic-plus"), ph = $("ph"), rechts = $("send");
  const neu = el("span.ph.ph-neu", { text: "Neuer Chat", "aria-hidden": "true" });
  ph.after(neu);
  let g = null, p = 0, raf = 0, weite = 0, kurz = false;

  const geht = () => document.body.dataset.tab === "chat" && !!S.cur && !S.cur.temp && !S.busy && !!chat.querySelector(".msg")
    && !input.value && document.activeElement !== input && !box.matches(".has, .rec, .tall")
    && !/(^| )(sheet-open|fsheet-open|psheet-open|finding|cam-on|drawer-open|scrub)( |$)/.test(document.body.className);

  function zeichne(q) {
    p = q; const k = weich(klemm(q)), an = q > 0;
    box.classList.toggle("zieht", an); box.classList.toggle("bereit", q >= 1);
    plus.style.transform = an && !calm() ? `translateX(${weite * k}px) rotate(${180 * k}deg)` : "";
    ph.style.opacity = an ? String(1 - klemm(k * 2.4)) : "";
    neu.style.opacity = an ? String(klemm((k - .45) / .55)) : "";
    neu.style.marginLeft = an ? `${13 + 10 * (1 - k)}px` : "";
    rechts.style.opacity = an ? String(1 - klemm(k * 2)) : "";
    chat.style.opacity = an ? String(1 - .55 * k) : "";
    if (kurz) chat.style.translate = an ? `0 ${-70 * k}px` : "";   /* kurzer Chat scrollt nicht und federt darum nicht von selbst, von der Zeile aus auch der lange nicht */
  }
  /* Zurück in die Ruhelage, in einem Zug */
  function zurueck(ms) {
    cancelAnimationFrame(raf);
    const von = p, t0 = performance.now();
    if (!von || calm()) { zeichne(0); return; }
    const bild = (t) => { const q = klemm((t - t0) / ms); zeichne(von * (1 - q) ** 3); if (q < 1) raf = requestAnimationFrame(bild); else zeichne(0); };
    raf = requestAnimationFrame(bild);
  }

  const start = (e) => {
    const zeile = e.currentTarget === box;
    if (e.touches.length > 1) { if (g) { g = null; zurueck(200); } return; }
    g = null;
    if (!geht() || (zeile ? e.target.closest("#micBtn, #send, .files") : !S.stick || chat.scrollHeight - chat.scrollTop - chat.clientHeight > 4)) return;
    cancelAnimationFrame(raf); if (p) zeichne(0);
    const t = e.touches[0];
    g = { x: t.clientX, y: t.clientY, an: false, zeile };
  };

  const zug = (e) => {
    if (!g) return;
    const t = e.touches[0], dy = g.y - t.clientY, dx = Math.abs(t.clientX - g.x);
    if (!g.an) {
      if (dy < TOT) { if (dy < -8 || dx > 16) g = null; return; }   /* nach unten oder seitlich: eine andere Geste */
      if (dx > dy || String(getSelection()) || !geht()) { g = null; return; }
      g.an = true;
      kurz = g.zeile || chat.scrollHeight <= chat.clientHeight + 1;
      const a = plus.getBoundingClientRect(), n = neu.getBoundingClientRect(), z = box.getBoundingClientRect();
      weite = z.left + z.width / 2 - n.width / 2 + 13 - 9 - a.width / 2 - (a.left + a.width / 2);
    }
    zeichne(Math.max(0, Math.min(1.2, (dy - TOT) / WEG)));
  };

  const los = () => {
    if (!g) return;
    const neuer = g.an && p >= 1 && geht(); g = null;
    if (!neuer) { zurueck(260); return; }
    chat.style.opacity = chat.style.translate = "";
    newChat();
    dispatchEvent(new Event("yun:schreib"));   /* noch im Loslassen: nur dann öffnet iOS die Tastatur */
    kurz = false; zurueck(260); chat.style.opacity = "";
  };
  const ab = () => { if (g) { g = null; zurueck(260); } };
  for (const n of [chat, box]) for (const [art, fn] of [["touchstart", start], ["touchmove", zug], ["touchend", los], ["touchcancel", ab]]) n.addEventListener(art, fn, { passive: true });
}
