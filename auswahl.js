/* Seitenleiste wie in der Claude-App (Aufnahmen vom 25.12.2026): Filter (Angepinnt, Archiviert, Auswählen), Auswahlmodus mit Kreisen,
   „…“-Menü, Zu Projekt, Löschen mit Rückfrage. Halten auf einem Chat startet die Auswahl mit diesem Chat. */
import { el, icon, row, group, field, openPage, closePage, anchorMenu, closePop, askConfirm, toast } from "./ui.js";
import { $, S } from "./state.js";
import { jobs } from "./stream.js";
import { persist, renderList, removeChat, archiveChat, setDrawer } from "./seitenleiste.js";
import { projects, cmenu } from "./dienste.js";
import { chatProject } from "./anhaenge.js";

export const leiste = { view: null, sel: null };   /* view: null | "pins" | "arch"; sel: null | Set der Chat-IDs */
const chosen = () => S.chats.filter((c) => leiste.sel?.has(c.id));
const drawer = () => $("drawer");
let head, count, more, label;

export function paintSel() {
  const on = !!leiste.sel;
  drawer().classList.toggle("sel", on);
  drawer().classList.toggle("filtered", !!leiste.view);
  label.textContent = leiste.view === "pins" ? "Angepinnt" : leiste.view === "arch" ? "Archiviert" : "";
  const n = on ? chosen().length : 0;
  count.textContent = `${n} ausgewählt`;
  for (const b of $("dList").querySelectorAll(".d-row[data-id]")) {
    if (on) b.setAttribute("aria-pressed", String(leiste.sel.has(b.dataset.id))); else b.removeAttribute("aria-pressed");
  }
  drawer().querySelector(".d-sproj").disabled = drawer().querySelector(".d-strash").disabled = !n;
  drawer().querySelector(".d-vf use").setAttribute("href", leiste.view === "arch" ? "#sf-archivebox" : "#sf-pin");
}
export function startSelect(id) {
  leiste.sel = new Set(id ? [id] : []); document.activeElement?.blur?.(); paintSel();
}
export function toggleSel(id) {
  if (!leiste.sel.delete(id)) leiste.sel.add(id);
  paintSel();
}
export function endSelect() { if (!leiste.sel) return; leiste.sel = null; closePop(true); paintSel(); }
function setView(view) { leiste.view = view; leiste.sel = null; $("dQuery").value = ""; paintSel(); renderList(); }
export function resetLeiste() { if (!leiste.sel && !leiste.view) return; leiste.sel = leiste.view = null; closePop(true); if (head) { paintSel(); renderList(); } }

export function filterMenu(anchor) {
  anchorMenu(anchor, [
    { lead: "pin", title: "Angepinnt", onClick: () => setView("pins") },
    { lead: "archivebox", title: "Archiviert", onClick: () => setView("arch") },
    "-",
    { lead: "checkmark-circle", title: "Auswählen", onClick: () => startSelect() },
  ], { below: true });
}
/* Löschen oder Archivieren des offenen Chats beginnt einen neuen; Seitenleiste und Ansicht bleiben dabei stehen */
function keep(fn) {
  const open = document.body.classList.contains("drawer-open"), view = leiste.view;
  fn();
  if (view) { leiste.view = view; paintSel(); }
  if (open) setDrawer(true);
  renderList();
}
/* Jede Aktion beendet die Auswahl, nur ein abgebrochenes Löschen nicht */
const run = (fn) => () => { const list = chosen(); endSelect(); fn(list); renderList(); S.tabs.refresh(); };
function moreMenu() {
  const list = chosen(), n = list.length;
  const all = (k) => n > 0 && list.every((c) => c[k]), arch = leiste.view === "arch", busy = list.some((c) => jobs.has(c));
  anchorMenu(more, [
    { title: "Alle auswählen", onClick: () => { for (const b of $("dList").querySelectorAll(".d-row[data-id]")) leiste.sel.add(b.dataset.id); paintSel(); } },
    { title: "Auswahl aufheben", onClick: () => { leiste.sel.clear(); paintSel(); } },
    ...(!n ? [] : ["-",
      arch ? null : { lead: all("pinned") ? "pin-slash" : "pin", title: all("pinned") ? "Nicht mehr anpinnen" : "Anpinnen", onClick: run((l) => { const off = all("pinned"); for (const c of l) if (off) delete c.pinned; else c.pinned = true; persist(...l); }) },
      arch || busy ? null : { lead: all("unread") ? "bubble-check" : "bubble-dot", title: all("unread") ? "Als gelesen markieren" : "Als ungelesen markieren", onClick: run((l) => { const off = all("unread"); for (const c of l) if (off) delete c.unread; else c.unread = true; persist(...l); }) },
      n === 1 ? { lead: "pencil", title: "Umbenennen", onClick: run(([c]) => cmenu.rename(c)) } : null,
      { lead: "square-stack", title: "Zu Projekt hinzufügen", disabled: busy, onClick: () => projectSheet(chosen(), endSelect) },
      { lead: "archivebox", title: arch ? "Zurückholen" : "Archivieren", disabled: busy, onClick: run((l) => {
        keep(() => { for (const c of l) archiveChat(c, !arch); });
        const what = l.length === 1 ? "Chat" : `${l.length} Chats`;
        toast(arch ? `${what} zurückgeholt` : `${what} archiviert`, { action: "Rückgängig", onAction: () => { for (const c of l) archiveChat(c, arch); } });
      }) },
      { lead: "trash", title: "Löschen", cls: "danger", onClick: () => askDelete(chosen(), endSelect) },
    ].filter(Boolean)),
  ], { below: true });
}
/* Löschen mit Rückfrage wie in Claude. Chats, die gerade antworten, bleiben. */
export async function askDelete(list, done) {
  const gone = list.filter((c) => !jobs.has(c));
  if (!gone.length) { toast("Erst wenn die Antwort fertig ist"); return false; }
  const ok = await askConfirm({ title: `${gone.length} ${gone.length === 1 ? "Chat" : "Chats"} löschen?`, text: "30 Tage im Papierkorb, dann endgültig weg.", ok: "Löschen" });
  if (!ok) return false;
  done?.();
  keep(() => { for (const c of gone) removeChat(c); });
  return true;
}
/* „jetzt“ / „6 T.“ wie in Claude */
function since(ts) {
  const d = Math.floor((Date.now() - ts) / 864e5);
  return d < 1 ? "jetzt" : d < 7 ? `${d} T.` : d < 60 ? `${Math.floor(d / 7)} Wo.` : `${Math.floor(d / 30)} Mon.`;
}
/* Blatt „Zu Projekt hinzufügen“: X, Titel, Plus; Projekte mit letzter Nutzung; unten die Suche */
export function projectSheet(list, done, back) {
  if (!list.length) return;
  const all = projects.recent(99);
  const move = (id) => {
    const had = list.some((c) => c.project);
    done?.();
    for (const c of list) { chatProject(c, id); if (!c.temp) persist(c); }
    closePage(); back?.();
    if (id) toast(`In ${projects.get(id)?.name || "Projekt"} verschoben`); else if (had) toast("Aus Projekt entfernt");
    renderList();
  };
  const rows = all.map((p) => {
    const ts = Math.max(p.ts || 0, ...S.chats.filter((c) => c.project === p.id).map((c) => c.ts || 0));
    const b = row({ lead: "square-stack", title: p.name, pressed: list.every((c) => c.project === p.id), onClick: () => move(p.id) });
    b.append(el("em.when", { text: since(ts) }));
    return b;
  });
  const find = field({ placeholder: "Suchen", label: "Projekte durchsuchen", onInput: (v) => { const q = v.trim().toLowerCase(); rows.forEach((b, i) => { b.hidden = !all[i].name.toLowerCase().includes(q); }); } });
  find.classList.add("psearch"); find.insertAdjacentHTML("afterbegin", icon("magnifyingglass"));
  const add = el("button.circle", { type: "button", "aria-label": "Neues Projekt", html: icon("plus"), onclick: () => projects.createFor((p) => move(p.id), () => projectSheet(list, done, back)) });
  openPage("Zu Projekt hinzufügen", [
    rows.length ? group(...rows) : el("p.foot", { text: "Noch kein Projekt." }),
    list.some((c) => c.project) ? group(row({ lead: "xmark", title: "Aus Projekt entfernen", onClick: () => move(null) })) : null,
    all.length ? group(find) : null,
  ], { compact: true, actions: [add] });
}

export function startAuswahl() {
  const d = drawer(), btn = (cls, name, lab, onclick) => el(`button.${cls.split(" ").join(".")}`, { type: "button", "aria-label": lab, html: icon(name), onclick });
  label = el("p.d-vtitle");
  count = el("p.d-count", { "aria-live": "polite" });
  more = btn("d-round d-more", "ellipsis", "Mehr zur Auswahl", () => moreMenu());
  head = el("div.d-selhead", {}, count, more, btn("d-round d-done", "done", "Auswahl beenden", endSelect));
  d.querySelector(".d-top").append(label, head);
  d.querySelector(".d-bottom").prepend(btn("d-round d-vf", "pin", "Filter", (e) => filterMenu(e.currentTarget)));
  d.querySelector(".d-bottom").append(
    btn("d-round d-vx", "xmark", "Filter schließen", () => setView(null)),
    btn("d-round d-sproj", "square-stack", "Zu Projekt hinzufügen", () => projectSheet(chosen(), endSelect)),
    btn("d-round d-strash", "trash", "Auswahl löschen", () => askDelete(chosen(), endSelect)),
  );
  paintSel();
}
