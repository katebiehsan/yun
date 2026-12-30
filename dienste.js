/* Yún: Dienste verdrahten (Skills, Projekte, Artefakte, Coach, Chat-Menü, Diktat, Tabs) */
import { notiere } from "./lernen.js";
import { importFile, openPages, tokens } from "./files.js";
import { MODELS, params, HELPER, MAX_CONTEXT } from "./models.js";
import { createSkills } from "./skills.js";
import { render } from "./markdown.js";
import { ask } from "./api.js";
import { createCoach } from "./coach.js";
import { createProjects } from "./projects.js";
import { createTabs } from "./views.js";
import { createTableiste } from "./tableiste.js";
import { createBereiche } from "./bereiche.js";
import { createArtifacts } from "./artifacts.js";
import { createDictation } from "./voice.js";
import { createChatMenu, bindHold } from "./chatmenu.js";
import { projectSheet, askDelete } from "./auswahl.js";
import { createKalender } from "./kalender.js";
import { createKartei } from "./kartei.js";
import { createTag, startTimer } from "./tag.js";
import { createYu, NAME as YU } from "./yu.js";
import { openPage, row, group, foot, heading, emptyState, toast } from "./ui.js";
import { $, input, send, memory, store, S } from "./state.js";
import { ready, warn, persist, renderList, openChat, newChat, archiveChat, archivePage, dropUnused, setDrawer, markSeen } from "./seitenleiste.js";
import { startBreit, redirect, refreshSide } from "./breit.js";
import { getKey, setSheet, needWorker, toSettings, markThink } from "./einstellungen.js";
import { box, fit, setInput, markHas } from "./eingabe.js";
import { jobs } from "./stream.js";
import { ctx, recs, ocr, load, cents, num, sizeOf, syncSend, chatProject, showFile, readInBackground } from "./anhaenge.js";

/* Wird einmal von app.js aufgerufen, wenn alle Module geladen sind (vorher wäre vieles noch nicht da) */
export let skills, projects, artifacts, dictation, cmenu, kal, kartei, tag, yu;
/* „Tag“: gesichert, nur auf Wunsch sichtbar (Einstellungen), dann als Kachel unter „Bereiche“ */
export function zeigeTag() {
  const an = store.get("yun.tag") === "1";
  document.querySelector('[data-nav="tag"]').hidden = !an;
  if (S.tabs?.current() === "bereiche") S.tabs.refresh();
  if (!an && S.tabs?.current() === "tag") S.tabs.show("bereiche");
}
export function startDienste() {
  /* ---------- Skills ---------- */
  skills = createSkills({
    ask, cents, warn,
    /* Skills haben keinen eigenen Tab mehr (dort ist jetzt Uni): Liste als Seite, aufrufbar über „/“ und die Einstellungen */
    showTab: async () => openPage("Skills", [group(row({ lead: "plus", title: "Neuer Skill", cls: "act", onClick: () => skills.create() })), ...await skills.listNodes()]),
    helper: () => params(HELPER, false),
    changed: () => { S.coach?.render(); S.tabs?.refresh(); },
    start: (id) => {
      newChat(); S.draft.skill = id; setSheet(false); setDrawer(false); S.coach.render(); markThink();
    },
  });
  projects = createProjects({
    skills: () => skills.all(), num, tokens, load, cents,
    price: (t) => `mit ${MODELS[S.choice].short} ca. ${cents(t * MODELS[S.choice].inUsd / 1e4)}`,
    info: (r) => { const open = openPages(r).length; return `${sizeOf(r)} · ${num(tokens(r))} Tokens${open ? ` · ${open} nicht gelesen` : ""}`; },
    changed: () => { S.coach?.render(); S.tabs?.refresh(); renderList(); },
    showTab: () => S.tabs.show("projects"),
    showUni: () => S.tabs.show("projects"),
    chats: (id) => S.chats.filter((c) => c.project === id),
    openChat,
    start: (id, skill) => {
      newChat(); S.draft.project = id; S.draft.fromProject = true; if (skill) S.draft.skill = skill;
      setSheet(false); setDrawer(false); S.coach.render(); markThink();
    },
    importFile: async (file, step) => {
      const rec = await importFile(file, new AbortController().signal, step);
      if (!ocr.has(rec.id)) recs.set(rec.id, rec);
      if (tokens(rec) > MAX_CONTEXT) { dropUnused([rec.id]); throw new Error(`Zu groß: über ${num(MAX_CONTEXT)} Tokens. Bitte aufteilen.`); }
      readInBackground(rec);
      return rec;
    },
    showFile, dropUnused,
    /* Uni-Modul im Projekt: Kartei und Fristen des Moduls */
    extra: (p, again) => {
      const st = kartei.stats(p.id), fr = kal.upcoming().filter((f) => f.modul === p.id);
      return [group(
        row({ lead: "rectangle-stack", title: "Kartei", sub: st.total ? `${st.total} Karten · ${st.due ? `${st.due} fällig` : "nichts fällig"}` : "Noch keine Karten", chevron: true, onClick: () => kartei.overview(p.id, again) }),
        row({ lead: "flag", title: "Fristen", sub: fr.length ? `${kal.fristTitle(fr[0])} · ${fr.length > 1 ? `+${fr.length - 1}` : "nächste"}` : "Keine offenen", chevron: true, onClick: () => kal.openFristen(again) }),
      )];
    },
  });
  const uniMods = () => projects.uniMods();
  kal = createKalender({ mods: () => uniMods().map((m) => ({ id: m.id, kz: m.kz, name: m.name })), changed: () => S.tabs?.refresh() });
  kartei = createKartei({
    projects: () => projects.list().map((p) => ({ id: p.id, name: p.name, kz: p.uni?.kz || "" })),
    changed: () => S.tabs?.refresh(),
    /* Getippte Antwort prüfen lassen (Stift): das günstige Hilfsmodell vergleicht mit der Musterantwort */
    check: async (c, typed) => {
      let t = "";
      await ask({ ...params(HELPER, false), max_tokens: 220, messages: [
        { role: "system", content: "Du prüfst eine Karteikarten-Antwort. Vergleiche die Antwort des Lernenden mit der Musterantwort. Antworte auf Deutsch in höchstens zwei kurzen Sätzen: zuerst „Stimmt.“, „Teilweise.“ oder „Stimmt nicht.“, dann was fehlt oder falsch ist. Keine Lösung verraten, die nicht in der Musterantwort steht." },
        { role: "user", content: `Frage: ${c.f}\n\nMusterantwort: ${c.a}\n\nAntwort des Lernenden: ${typed}` }] },
      (j) => { t += j.choices?.[0]?.delta?.content || ""; });
      return t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim() || "Keine Rückmeldung.";
    },
  });
  tag = createTag({
    kal, kartei, mods: () => projects.list().map((p) => p.id),
    refresh: () => S.tabs?.refresh(),
  });
  yu = createYu({
    show: () => S.tabs.show("yu"), key: getKey, cents, needKey: () => needWorker(),
    /* Ergebnis als neuen Chat weiterführen, mit Auftrag und Antwort als Verlauf */
    toChat: (a, r) => {
      const c = { id: Date.now().toString(36), title: a.name.slice(0, 48), ts: Date.now(), files: [], att: 1, messages: [{ role: "user", content: a.auftrag, ts: r.ts }, { role: "assistant", content: r.text, ts: r.ts, ...(r.meta?.quellen?.length ? { sources: r.meta.quellen } : {}) }] };
      S.chats.unshift(c); persist(c); renderList(); S.tabs.show("chat"); openChat(c.id); input.focus();
    },
  });
  /* Karteikarten im Chat: jeder fertige ```karten-Block wird zu Karten und landet in der Kartei des Projekts */
  const decks = $("chat").getElementsByClassName("kdeck");   /* lebende Liste: leer kostet nichts, auch wenn sich beim Schreiben ständig etwas ändert */
  const hydrate = () => { if (decks.length) for (const n of [...decks]) if (n.dataset.src !== undefined && !n.dataset.on) kartei.hydrate(n, S.cur); };
  new MutationObserver(hydrate).observe($("chat"), { childList: true, subtree: true });
  artifacts = createArtifacts({
    chats: () => S.chats, openChat, render, persist,
    changed: () => S.tabs?.refresh(),
    projectName: (id) => { const p = id && projects.get(id); return p ? (p.uni?.kz || p.name) : ""; },
    /* Karten je Projekt (und ohne Projekt) und die Zusammenfassungen aller Projekte */
    decks: () => [...projects.list().map((p) => p.id), ""].map((id) => ({ id, st: kartei.stats(id) })).filter((x) => x.st.total)
      .map(({ id, st }) => ({ name: id ? (projects.get(id)?.uni?.kz ? `${projects.get(id).uni.kz} – ${projects.get(id).name}` : projects.get(id)?.name) : "Ohne Projekt", total: st.total, due: st.due, open: () => kartei.overview(id) })),
    summaries: () => projects.list().flatMap((p) => p.sums.filter((z) => z.kind !== "pdf").map((z) => ({ title: z.title, ts: z.ts, pname: p.uni?.kz || p.name, open: () => projects.showSummary(p.id, z.id) })))
      .sort((a, b) => b.ts - a.ts).slice(0, 100),
  });
  /* „Reparieren lassen“ unter einem kaputten Widget: Bitte steht fertig im Eingabefeld */
  addEventListener("yun:repair", (e) => { if (!S.cur?.temp) notiere({ art: "widget", text: e.detail }); S.tabs.show("chat"); setInput(e.detail); input.focus(); });
  S.coach = createCoach($("above"), $("phead"), {
    project: () => { const l = projects.label(ctx()); return l && { name: l.name, uni: l.uni, back: !S.cur && !!S.draft.fromProject }; },
    openProject: () => projects.showProject(ctx().project, { from: "chat" }),
    backToProject: () => projects.showProject(S.draft.project),
    chat: ctx,
    skill: (id) => skills.get(id),
    dropSkill: () => {
      if (S.busy) return;
      const c = ctx(); c.skill = c.loaded?.shift();
      if (!c.skill) delete c.skill;
      if (S.cur === c) persist(S.cur);
      markThink();
    },
  });
  $("skillsBtn").addEventListener("click", () => { setSheet(false); setDrawer(false); skills.showList(); });
  $("projectsBtn").addEventListener("click", () => { setSheet(false); setDrawer(false); projects.showList(); });
  $("memoryBtn").addEventListener("click", () => { setSheet(false); memory.showPage(toSettings); });
  $("archiveBtn").addEventListener("click", () => { setSheet(false); archivePage(); });
  /* Nach einer Aktion die offene Projektseite neu zeichnen */
  const again = () => { if (document.body.classList.contains("psheet-open") && document.body.dataset.pid) projects.showProject(document.body.dataset.pid, { still: true }); };
  cmenu = createChatMenu({
    render, busy: (c) => jobs.has(c),
    get: (id) => S.chats.find((c) => c.id === id),
    pin: (c) => { if (c.pinned) delete c.pinned; else c.pinned = true; persist(c); renderList(); },
    unread: (c) => { if (c.unread) delete c.unread; else c.unread = true; persist(c); renderList(); },
    archive: (c) => { archiveChat(c, true); again(); },
    rename: (c, title) => { c.title = title; persist(c); renderList(); S.tabs.refresh(); again(); },
    assign: (c) => { const pid = $("psheet").classList.contains("inline") && document.body.classList.contains("psheet-open") && document.body.dataset.pid; projectSheet([c], null, pid ? () => projects.showProject(pid) : null); },
    unassign: (c) => { chatProject(c, null); persist(c); again(); toast("Aus Projekt entfernt"); },
    remove: async (c) => { if (await askDelete([c])) again(); },
  });
  bindHold($("pBody"), ".opt[data-chat]", (b) => { cmenu.open(b.dataset.chat); return true; });
  dictation = createDictation({
    button: $("micBtn"), host: $("dict"), canvas: $("wave"), key: getKey, cents,
    submit: () => $("form").requestSubmit(),   /* läuft noch eine Antwort, reiht onSubmit ein */
    onRec: (on, sending) => {
      box.classList.toggle("rec", on);
      box.classList.toggle("sending", !!sending); box.parentElement.classList.toggle("sendet", !!sending);
      if (!on) { box.parentElement.classList.remove("halt", "weg"); setTimeout(fit, 80); }
      $("addBtn").classList.toggle("is-x", on);
      $("addBtn").setAttribute("aria-label", on ? "Aufnahme verwerfen" : "Hinzufügen");
      if (on) send.disabled = !!sending; else syncSend();
      markHas();
    },
    needKey: () => needWorker(),
    insert: (t) => {
      input.value = input.value.trim() ? `${input.value.replace(/\s+$/, "")} ${t}` : t;
      input.dispatchEvent(new Event("input"));
    },
  });
  /* Wer während der Aufnahme den Bereich wechselt, sieht sie nicht mehr: dann gleich abschreiben */
  $("tabs").addEventListener("click", (e) => { const t = e.target.closest("[data-tab]")?.dataset.tab; if (t && t !== "chat") dictation.finish(); });
  /* Menü beim Halten der Tableiste: oben das Ältere, unten am Finger das Neueste und „Neu“ */
  const newest = (list, n) => list.slice(0, n).reverse();
  const go = (tab, then) => () => { if (tab !== "chat") dictation.finish(); S.tabs.show(tab); then(); };
  const tabMenu = (tab) => {
    if (tab === "chat") {
      const chats = S.chats.filter((c) => !c.archived && c !== S.cur && c.messages.length).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      return [...newest(chats, 4).map((c) => {
        const p = c.project && projects.get(c.project);
        return { icon: p ? "square-stack" : "message", title: c.title, run: () => openChat(c.id) };
      }), { add: true, title: "Neuer Chat", run: newChat }];
    }
    if (tab === "yu") return [...newest([...yu.liste()].sort((a, b) => (b.neu > 0) - (a.neu > 0) || (b.last?.ts || 0) - (a.last?.ts || 0)), 4).map((a) => ({ icon: a.neu ? "text-bubble" : "arrow-clockwise", title: a.name, run: go(tab, () => yu.zeige(a.id)) })),
      { add: true, title: "Aufgabe abgeben", run: go(tab, () => yu.neu()) }];
    /* Bereiche: gehalten geht es ohne Umweg zum zuletzt benutzten Projekt oder Artefakt */
    return [...newest(artifacts.recent(2), 2).map((a) => ({ icon: "square-on-square", title: a.title, run: go("artifacts", () => artifacts.show(a)) })),
      ...newest(projects.recent(), 3).map((p) => ({ icon: "square-stack", title: p.name, run: go("projects", () => projects.showProject(p.id)) })),
      { add: true, title: "Neues Projekt", run: go("projects", projects.create) }];
  };
  /* Alle Karteien auf einer Seite: Fälliges über alle Projekte, darunter jede einzeln */
  const pids = () => [...projects.list().map((p) => p.id), ""];
  function karteiSeite() {
    const l = pids().map((id) => ({ id, st: kartei.stats(id) })).filter((x) => x.st.total), due = kartei.dueAll(pids());
    openPage("Kartei", l.length ? [
      group(row({ lead: "play", title: due ? `Fällige üben · ${due}` : "Heute ist nichts fällig", cls: due ? "act" : "act dim", onClick: () => (due ? kartei.practice(pids(), "due", karteiSeite) : toast("Nichts fällig. In einer Kartei kannst du trotzdem alle üben.")) })),
      heading("Nach Projekt"),
      group(...l.map(({ id, st }) => row({ lead: "rectangle-stack", title: projects.get(id)?.name || "Ohne Projekt", sub: `${st.total} Karten · ${st.due ? `${st.due} fällig` : "nichts fällig"}`, chevron: true, onClick: () => kartei.overview(id, karteiSeite) }))),
    ] : [emptyState("rectangle-stack", "Noch keine Karten", "Karten entstehen im Chat, zum Beispiel nach einer Nachbereitung.")]);
  }
  const bereiche = createBereiche(async () => {
    await Promise.all([projects.ready, artifacts.ready, kartei.ready, kal.ready, skills.ready]);
    const p = projects.recent()[0], a = artifacts.recent(1)[0], due = kartei.dueAll(pids()), fr = kal.upcoming()[0], jetzt = kal.status()?.cur || kal.status()?.next, n = skills.all().length;
    return [
      { k: "projekte", name: "Projekte", stand: p?.name || "Noch keins", run: () => S.tabs.show("projects") },
      { k: "artefakte", name: "Artefakte", stand: a?.title || "Noch keins", run: () => S.tabs.show("artifacts") },
      { k: "kartei", name: "Kartei", stand: due ? `${due} fällig` : "Nichts fällig", run: karteiSeite },
      { k: "kalender", name: "Kalender", stand: jetzt?.title || (fr ? kal.fristTitle(fr) : "Nichts geplant"), run: () => kal.openMonth() },
      { k: "skills", name: "Skills", stand: `${n} ${n === 1 ? "Skill" : "Skills"}`, run: () => skills.showList() },
      { k: "gedaechtnis", name: "Gedächtnis", stand: "Über dich", run: () => memory.showPage() },
      ...(store.get("yun.tag") === "1" ? [{ k: "tag", name: "Tag", stand: "Woche und Notizen", run: () => S.tabs.show("tag") }] : []),
    ];
  });
  S.tabs = createTabs({
    bereiche: { title: "Bereiche", nodes: () => bereiche.nodes() },
    projects: { title: "Projekte", nodes: projects.listNodes, add: projects.create, addLabel: "Neues Projekt" },
    yu: { title: YU, more: true, onMore: () => yu.mehr(), nodes: () => yu.nodes() },
    tag: { title: "Tag", nodes: () => tag.nodes() },
    artifacts: { title: "Artefakte", more: true, nodes: async () => { await ready; return artifacts.nodes(); }, add: () => { S.tabs.show("chat"); setInput("Erstelle ein Artefakt: "); input.focus(); }, addLabel: "Artefakt erstellen" },
  }, { redirect, refreshed: refreshSide, shown: () => {
    /* Zurück im Chat: die wartende Antwort ist damit gelesen */
    if (S.cur?.unread) { delete S.cur.unread; persist(S.cur); renderList(); }
    markSeen();
  } });
  zeigeTag();
  createTableiste($("tabs"), tabMenu);
  /* Aus einer Mitteilung: genau diese Aufgabe öffnen */
  const ausMitteilung = (id) => { if (typeof id !== "string") return; setDrawer(false); setSheet(false); S.tabs.show("yu"); if (id) yu.zeige(id); };
  navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data && typeof e.data === "object" && "yu" in e.data) ausMitteilung(e.data.yu); });
  const von = /^#yu-([A-Za-z0-9-]{0,40})$/.exec(location.hash); if (von) { history.replaceState(null, "", location.pathname + location.search); ausMitteilung(von[1]); }
  startBreit({ show: (name) => S.tabs.show(name), zu: () => setDrawer(false), projects: { nodes: projects.listNodes, add: projects.create }, list: renderList });
}
