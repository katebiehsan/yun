/* Halten auf einer Zeile (Maus: Rechtsklick), Vorschau mit Menü für Chats auf der Projektseite, Umbenennen */
import { el, icon, askText } from "./ui.js";

const HOLD = 450, SLACK = 10, SHOWN = 6;

export function bindHold(host, sel, onHold) {
  let timer = 0, from = null, held = false;
  const stop = () => { clearTimeout(timer); from = null; };
  host.addEventListener("pointerdown", (e) => {
    held = false;
    const b = e.target.closest(sel);
    if (!b || e.button > 0) return;
    stop(); from = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => { from = null; held = onHold(b) !== false; }, HOLD);
  });
  host.addEventListener("pointermove", (e) => { if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLACK) stop(); });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) host.addEventListener(type, stop);
  addEventListener("scroll", stop, { passive: true, capture: true });
  /* Das Loslassen nach dem Halten darf nichts auslösen */
  host.addEventListener("click", (e) => { if (held) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
  host.addEventListener("contextmenu", (e) => {
    const b = e.target.closest(sel);
    if (!b) return;
    e.preventDefault(); stop();
    const done = onHold(b) !== false; if (done) held = e.pointerType === "touch";
  });
}

/* app: { get(id), render(text) → HTML, busy(chat), pin(chat), unread(chat), archive(chat), rename(chat, titel), assign(chat),
          unassign(chat), remove(chat) }. Vorschau mit Menü auf der Projektseite wie in der Claude-App. */
export function createChatMenu(app) {
  let layer = null;

  function close() {
    const l = layer; layer = null; if (!l) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { l.remove(); return; }
    l.inert = true; l.style.pointerEvents = "none"; l.classList.add("zu"); setTimeout(() => l.remove(), 170);
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  function item(name, title, onClick, cls = "") {
    const b = el(`button${cls ? `.${cls}` : ""}`, { type: "button", role: "menuitem", html: `${icon(name)}<span></span>`, onclick: onClick });
    b.lastChild.textContent = title;
    return b;
  }
  /* von: die gehaltene Zeile, aus ihr wächst die Vorschau · waehlen: Eintrag „Auswählen“ (Seitenleiste) */
  function open(id, { von, waehlen } = {}) {
    const c = app.get(id);
    if (!c || layer?.dataset.id === id) return;
    close();
    const talk = el("div.cm-talk", {}, ...c.messages.slice(-SHOWN).map((m) =>
      el(`div.cm-msg.${m.role === "user" ? "user" : "bot"}`, { html: app.render(m.content) })));
    const busy = app.busy(c);
    const del = item("trash", "Löschen", () => { close(); app.remove(c); }, "danger");
    del.disabled = busy;
    const off = (n) => { n.disabled = busy; return n; };
    const menu = el("div.cm-menu", { role: "menu" },
      item(c.pinned ? "pin-slash" : "pin", c.pinned ? "Nicht mehr anpinnen" : "Anpinnen", () => { close(); app.pin(c); }),
      el("hr"),
      item(c.unread ? "bubble-check" : "bubble-dot", c.unread ? "Als gelesen markieren" : "Als ungelesen markieren", () => { close(); app.unread(c); }),
      item("pencil", "Umbenennen", () => { close(); rename(c); }),
      off(item("square-stack", c.project ? "Projekt ändern" : "Zu Projekt hinzufügen", () => { close(); app.assign(c); })),
      ...(c.project ? [off(item("xmark", "Aus Projekt entfernen", () => { close(); app.unassign(c); }))] : []),
      ...(c.archived ? [] : [off(item("archivebox", "Archivieren", () => { close(); app.archive(c); }))]),
      ...(waehlen ? [item("checkmark-circle", "Auswählen", () => { close(); waehlen(); })] : []),
      el("hr"),
      del,
    );
    layer = el("div.cm", { "data-id": id }, el("div.cm-card", { "aria-hidden": "true" }, el("strong", { text: c.title }), talk), menu);
    /* Tipp daneben schließt. Das Loslassen nach dem Halten zählt nicht: es träfe sonst, was gerade unter dem Finger aufgegangen ist */
    let frei = false;
    layer.addEventListener("pointerdown", () => { frei = true; });
    layer.addEventListener("click", (e) => { if (!frei && e.detail) { e.preventDefault(); e.stopPropagation(); } }, true);
    layer.addEventListener("click", (e) => { if (!e.target.closest(".cm-menu")) close(); });
    document.body.append(layer);
    if (von && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const r = von.getBoundingClientRect(), y = r.top + r.height / 2;
      for (const n of layer.children) { const b = n.getBoundingClientRect(); n.style.transition = "none"; n.style.transformOrigin = `${r.left + 40 - b.left}px ${y - b.top}px`; n.animate([{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, offset: .5 }, { opacity: 1, transform: "none" }], { duration: 340, easing: "cubic-bezier(.3,1.16,.4,1)" }); }
    }
    /* Nur ausblenden, wenn oben wirklich etwas abgeschnitten ist */
    const first = talk.firstElementChild;
    talk.classList.toggle("clipped", !!first && first.getBoundingClientRect().top < talk.getBoundingClientRect().top - 1);
  }

  async function rename(c) {
    const title = await askText({ title: "Umbenennen", text: "Gib einen neuen Namen ein", value: c.title, max: 80 });
    if (title) app.rename(c, title);
  }
  return { close, open, rename, assign: app.assign };
}
