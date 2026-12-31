/* Einstellungen → Erledigtes und Papierkorb: Abgehaktes zum Nachsehen und Zurückholen, Gelöschtes bleibt 30 Tage */
import { row, group, foot, field, openPage, confirmRow, anchorMenu } from "./ui.js";
import { inhalt, entfernen, loeschen, leeren, TAGE } from "./papierkorb.js";
import { dayLong, key } from "./kalender.js";
import { restoreChats } from "./seitenleiste.js";

const tagText = (ts) => dayLong(key(new Date(ts)));

export async function showArchiv(app, still) {
  const { tag, back } = app;
  const [done, bin] = await Promise.all([tag.done(), inhalt()]);
  const again = () => showArchiv(app, true);
  const rows = done.map((t) => {
    const b = row({ lead: "checkmark-circle", title: t.t, sub: `Erledigt ${t.doneAt ? `am ${tagText(t.doneAt)}` : ""}`.trim(), cls: "ar-row", onClick: () => anchorMenu(b, [
      { title: "Zurück zu den Notizen", lead: "arrow-uturn-backward", onClick: async () => { await tag.restore(t.id); again(); } },
      { title: "Löschen", lead: "trash", cls: "danger", onClick: async () => { await tag.trash(t.id); again(); } },
    ]) });
    return b;
  });
  const list = group(...rows), none = foot("Nichts gefunden.");
  none.hidden = true;
  const search = field({ placeholder: "Erledigtes suchen", label: "Erledigtes suchen", max: 80, onInput: (v) => {
    const q = v.trim().toLowerCase();
    let n = 0;
    done.forEach((t, i) => { const hit = !q || t.t.toLowerCase().includes(q); rows[i].hidden = !hit; if (hit) n++; });
    list.hidden = !n; none.hidden = !!n;
  } });
  openPage("Erledigtes", [
    ...(done.length ? [group(search), list, none] : [foot("Noch nichts erledigt. Abgehakte Notizen landen hier.")]),
    group(row({ lead: "trash", title: "Papierkorb", sub: bin.length ? `${bin.length} ${bin.length === 1 ? "Eintrag" : "Einträge"}` : "Leer", chevron: true, onClick: () => showKorb(app) })),
  ], { back, still });
}

async function showKorb(app, still) {
  const { tag, kal, yu } = app;
  const bin = await inhalt(), again = () => showKorb(app, true);
  const NAME = { chat: "Chat", notiz: "Notiz", termin: "Termin", frist: "Frist", agent: "Aufgabe" }, ICON = { chat: "bubble", notiz: "text-document", termin: "calendar", frist: "flag", agent: "arrow-clockwise" };
  const rows = bin.map((x) => {
    const f = x.items[0] || {}, n = x.items.length;
    const b = row({ lead: ICON[x.art] || "trash", title: f.t || f.title || f.titel || "Ohne Titel", sub: `${n > 1 ? `${n} Termine` : NAME[x.art]} · gelöscht am ${tagText(x.weg)}`, onClick: () => anchorMenu(b, [
      { title: "Wiederherstellen", lead: "arrow-uturn-backward", onClick: async () => {
        const hit = await entfernen(x.id);
        if (hit) await (hit.art === "chat" ? restoreChats(hit.items) : hit.art === "notiz" ? tag.insert(hit.items) : hit.art === "agent" ? yu.zurueck(hit.items) : kal.insert(hit.art, hit.items));
        again();
      } },
      { title: "Endgültig löschen", lead: "trash", cls: "danger", onClick: async () => { await loeschen(x.id); again(); } },
    ]) });
    return b;
  });
  openPage("Papierkorb", [
    rows.length ? group(...rows) : foot("Der Papierkorb ist leer."),
    foot(`Gelöschtes bleibt ${TAGE} Tage auf diesem Gerät, dann verschwindet es.`),
    rows.length ? group(confirmRow({ title: "Papierkorb leeren", again: "Nochmal tippen: endgültig löschen", onConfirm: async () => { await leeren(); again(); } })) : null,
  ], { back: () => showArchiv(app), still });
}
