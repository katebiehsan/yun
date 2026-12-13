/* Yún: Dienste verdrahten (Skills, Projekte, Artefakte, Coach, Chat-Menü, Diktat, Tabs) */
import { importFile, openPages, tokens } from "./files.js";
import { MODELS, params, HELPER, MAX_CONTEXT } from "./models.js";
import { createSkills } from "./skills.js";
import { render } from "./markdown.js";
import { ask } from "./api.js";
import { createCoach } from "./coach.js";
import { createProjects } from "./projects.js";
import { createTabs } from "./views.js";
import { createArtifacts } from "./artifacts.js";
import { createDictation } from "./voice.js";
import { createChatMenu } from "./chatmenu.js";
import { $, input, send, memory, S } from "./state.js";
import { ready, warn, persist, renderList, openChat, newChat, archiveChat, archivePage, removeChat, dropUnused, setDrawer } from "./seitenleiste.js";
import { getKey, setSheet, needWorker, toSettings, setModel, markThink } from "./einstellungen.js";
import { box, setInput, markHas } from "./eingabe.js";
import { jobs } from "./stream.js";
import { ctx, recs, ocr, load, cents, num, sizeOf, syncSend, chatProject, showFile } from "./anhaenge.js";

/* Wird einmal von app.js aufgerufen, wenn alle Module geladen sind (vorher wäre vieles noch nicht da) */
export let skills, projects, artifacts, dictation, cmenu;
export function startDienste() {
  /* ---------- Skills ---------- */
  skills = createSkills({
    ask, cents, warn,
    showTab: () => S.tabs.show("skills"),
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
    changed: () => { S.coach?.render(); S.tabs?.refresh(); },
    showTab: () => S.tabs.show("projects"),
    chats: (id) => S.chats.filter((c) => c.project === id),
    openChat,
    start: (id, skill) => {
      newChat(); S.draft.project = id; S.draft.include = { sums: null, files: [] }; if (skill) S.draft.skill = skill;
      setSheet(false); setDrawer(false); S.coach.render(); markThink();
    },
    importFile: async (file, step) => {
      const rec = await importFile(file, new AbortController().signal, step);
      if (!ocr.has(rec.id)) recs.set(rec.id, rec);
      if (tokens(rec) > MAX_CONTEXT) { dropUnused([rec.id]); throw new Error(`Zu groß: über ${num(MAX_CONTEXT)} Tokens. Bitte aufteilen.`); }
      return rec;
    },
    showFile, dropUnused,
  });
  artifacts = createArtifacts({
    chats: () => S.chats, openChat, render, persist,
    changed: () => S.tabs?.refresh(),
  });
  S.coach = createCoach($("above"), {
    project: () => projects.label(ctx()),
    rec: () => projects.get(ctx().project)?.rec,
    openProject: () => projects.showSelect(ctx(), () => { S.coach.render(); if (S.cur) persist(S.cur); }),
    dropProject: () => {
      if (S.busy) return;
      const c = ctx(); delete c.project; delete c.include;
      if (S.cur === c) persist(S.cur);
    },
    chat: ctx,
    skill: (id) => skills.get(id),
    model: () => S.choice, setModel,
    /* Für die Modell-Weiche: getippter Text und ungefähre Menge, die mitgeschickt würde */
    draft: () => {
      const c = ctx(), p = projects.context(c), ids = [...new Set([...(c.files || []), ...(p?.files || [])])];
      const material = ids.reduce((n, id) => n + (recs.has(id) ? tokens(recs.get(id)) : 0), p?.tokens || 0);
      const history = (c.messages || []).reduce((n, m) => n + String(m.content || "").length, 0);
      return { text: input.value, chars: input.value.length + history + material * 3.5, hasFiles: ids.length > 0 };
    },
    names: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, m.short])),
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
  cmenu = createChatMenu({
    list: $("dList"), render, busy: (c) => jobs.has(c),
    get: (id) => S.chats.find((c) => c.id === id),
    pin: (c) => { if (c.pinned) delete c.pinned; else c.pinned = true; persist(c); renderList(); },
    unread: (c) => { if (c.unread) delete c.unread; else c.unread = true; persist(c); renderList(); },
    archive: (c) => archiveChat(c, true),
    rename: (c, title) => { c.title = title; persist(c); renderList(); S.tabs.refresh(); },
    /* Im Chat, aus dem gelöscht wird, bleibt die Liste offen */
    remove: (c) => { removeChat(c); setDrawer(true); },
    projects: () => projects.list(),
    setProject: chatProject,
    newProject: (done, back) => projects.createFor(done, back),
  });
  dictation = createDictation({
    button: $("micBtn"), host: $("dict"), canvas: $("wave"), key: getKey, cents,
    submit: () => { if (!S.busy) $("form").requestSubmit(); },
    onRec: (on, sending) => {
      box.classList.toggle("rec", on);
      box.classList.toggle("sending", !!sending);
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
  S.tabs = createTabs({
    projects: { title: "Projekte", nodes: projects.listNodes, add: projects.create, addLabel: "Neues Projekt" },
    skills: { title: "Skills", nodes: skills.listNodes, add: skills.create, addLabel: "Neuer Skill" },
    artifacts: { title: "Artefakte", nodes: async () => { await ready; return artifacts.nodes(); }, add: () => { S.tabs.show("chat"); setInput("Erstelle ein Artefakt: "); input.focus(); }, addLabel: "Artefakt erstellen" },
  });
}
