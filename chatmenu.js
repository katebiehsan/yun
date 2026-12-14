/* Chat in der Seitenleiste gedrückt halten: Vorschau mit Menü wie in der Claude-App.
   Mit Maus oder Trackpad geht auch der Rechtsklick. */
import { el, icon, row, group, pickList, foot, field, openPage, closePage } from "./ui.js";

const HOLD = 450, SLACK = 10, SHOWN = 6;

/* app: { list, get(id), render(text) → HTML, busy(chat), pin(chat), unread(chat), archive(chat), rename(chat, titel), remove(chat),
          projects() → Liste, setProject(chat, id | null), newProject() } */
export function createChatMenu(app) {
  const { list } = app;
  let timer = 0, from = null, held = false, layer = null, opened = 0;

  const stop = () => { clearTimeout(timer); from = null; };
  list.addEventListener("pointerdown", (e) => {
    held = false;
    const b = e.target.closest(".d-row");
    if (!b || e.button > 0) return;
    stop(); from = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => { held = true; from = null; open(b.dataset.id); }, HOLD);
  });
  list.addEventListener("pointermove", (e) => { if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLACK) stop(); });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) list.addEventListener(type, stop);
  list.addEventListener("scroll", stop, { passive: true });
  /* Das Loslassen nach dem Halten darf den Chat nicht öffnen */
  list.addEventListener("click", (e) => { if (held) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
  list.addEventListener("contextmenu", (e) => {
    const b = e.target.closest(".d-row");
    if (!b) return;
    e.preventDefault(); stop(); held = e.pointerType === "touch";
    open(b.dataset.id);
  });

  function close() { layer?.remove(); layer = null; }
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  function item(name, title, onClick, cls = "") {
    const b = el(`button${cls ? `.${cls}` : ""}`, { type: "button", role: "menuitem", html: `${icon(name)}<span></span>`, onclick: onClick });
    b.lastChild.textContent = title;
    return b;
  }
  function open(id) {
    const c = app.get(id);
    if (!c || layer?.dataset.id === id) return;
    close(); opened = performance.now();
    const talk = el("div.cm-talk", {}, ...c.messages.slice(-SHOWN).map((m) =>
      el(`div.cm-msg.${m.role === "user" ? "user" : "bot"}`, { html: app.render(m.content) })));
    let armed = false;
    const del = item("trash", "Löschen", () => {
      if (!armed) { armed = true; del.lastChild.textContent = "Nochmal tippen zum Löschen"; return; }
      close(); app.remove(c);
    }, "danger");
    const busy = app.busy(c);
    del.disabled = busy;
    const arch = app.busy(c);
    const now = c.project && app.projects().find((p) => p.id === c.project);
    const proj = item("square-stack", now ? (now.uni ? "Modul ändern" : "Projekt ändern") : "Zu Projekt hinzufügen", () => { close(); assign(c); });
    proj.disabled = busy;
    const menu = el("div.cm-menu", { role: "menu" },
      item(c.pinned ? "pin-slash" : "pin", c.pinned ? "Nicht mehr anpinnen" : "Anpinnen", () => { close(); app.pin(c); }),
      el("hr"),
      item(c.unread ? "checkmark" : "circlebadge-fill", c.unread ? "Als gelesen markieren" : "Als ungelesen markieren", () => { close(); app.unread(c); }),
      item("pencil", "Umbenennen", () => { close(); rename(c); }),
      proj,
      (() => { const b = item("archivebox", "Archivieren", () => { close(); app.archive(c); }); b.disabled = arch; return b; })(),
      el("hr"),
      del,
    );
    layer = el("div.cm", { "data-id": id }, el("div.cm-card", { "aria-hidden": "true" }, el("strong", { text: c.title }), talk), menu);
    /* Tipp daneben schließt; direkt nach dem Öffnen noch nicht, sonst trifft das Loslassen */
    layer.addEventListener("click", (e) => { if (!e.target.closest(".cm-menu") && performance.now() - opened > 350) close(); });
    document.body.append(layer);
    /* Nur ausblenden, wenn oben wirklich etwas abgeschnitten ist */
    const first = talk.firstElementChild;
    talk.classList.toggle("clipped", !!first && first.getBoundingClientRect().top < talk.getBoundingClientRect().top - 1);
  }

  function rename(c) {
    const box = field({ value: c.title, placeholder: "Name des Chats", label: "Name des Chats", max: 80 });
    const save = () => {
      const title = box.input.value.trim();
      if (title) app.rename(c, title);
      closePage();
    };
    box.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
    openPage("Umbenennen", [group(box), group(row({ lead: "checkmark", title: "Sichern", cls: "act", onClick: save }))]);
    box.input.focus();
  }
  function assign(c) {
    const all = app.projects(), now = all.find((p) => p.id === c.project);
    const pick = (id) => { app.setProject(c, id); closePage(); };
    openPage("Projekt", [
      ...pickList(all, (p) => row({ lead: p.uni ? "graduationcap" : "folder", title: p.name, check: p === now, pressed: p === now, onClick: () => (p === now ? closePage() : pick(p.id)) })),
      all.length ? foot("Der Chat bekommt ab der nächsten Frage Anweisung und Zusammenfassungen des Projekts mit.") : foot("Noch kein Projekt."),
      group(
        now ? row({ lead: "xmark", title: "Aus dem Projekt nehmen", onClick: () => pick(null) }) : null,
        row({ lead: "plus", title: "Neues Projekt", cls: "act", onClick: () => app.newProject((p) => pick(p.id), () => assign(c)) }),
      ),
    ]);
  }
  return { close, open, rename, assign };
}
