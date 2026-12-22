/* Artefakte: gesicherte Antworten und längerer Code aus den Chats. */
import { el, row, group, foot, emptyState, openPage, closePage, confirmRow, anchorMenu, askText, toast, icon } from "./ui.js";
import { getKv, setKv, watchKv } from "./db.js";
import { widgetDoc, widgetId, widgetTitle, diaTitle, diaSrc } from "./widgets.js";

const MAX_ROWS = 100;
const EXT = { java: "java", python: "py", py: "py", javascript: "js", js: "js", typescript: "ts", html: "html", css: "css", json: "json", sql: "sql", svg: "svg", c: "c", cpp: "cpp", kotlin: "kt", haskell: "hs", bash: "sh", sh: "sh", xml: "xml", markdown: "md", md: "md" };
const strip = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();

function codeBlocks(text) {
  const out = [];
  for (const m of strip(text).matchAll(/```([\w+#.-]*)[^\n]*\n([\s\S]*?)```/g)) {
    const code = m[2].replace(/\n$/, ""), lang = m[1].toLowerCase();
    const html = lang === "html" || /^\s*(<!doctype html|<html)/i.test(code);
    if (lang === "karten") continue;                       /* Karteikarten stehen in der Kartei, nicht hier */
    const svg = /^\s*(<\?xml[^\n]*\n)?\s*<svg[\s>]/i.test(code);
    if (lang === "widget" || svg || html || code.split("\n").length >= 8) out.push({ lang: lang === "widget" ? "widget" : svg ? "svg" : html ? "html" : lang, code });
  }
  return out;
}
function titleOf(text, lang) {
  if (lang === "widget") return widgetTitle(text);
  if (lang === "svg") return diaTitle(text);
  if (lang === "html") return text.match(/<title>([^<]{1,80})<\/title>/i)?.[1].trim() || "HTML-Seite";
  const line = text.split("\n").map((l) => l.trim()).find((l) => l && !/^(\/\/|\/\*|#!|import |package |```)/.test(l)) || "";
  return line.replace(/^#+\s*/, "").replace(/\*\*|`/g, "").replace(/\s*\{$/, "").slice(0, 60) || (lang === undefined ? "Antwort" : "Code");
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = el("textarea", { value: text, readonly: true, style: "position:fixed;opacity:0" });
  document.body.append(t); t.select();
  const ok = document.execCommand("copy"); t.remove();
  return ok;
}

/* Vorschau in einem abgeschotteten Rahmen: kein Zugriff auf Yún, keine Abrufe und nachgeladenen Dateien.
   Die Regel steht ganz vorn, damit kein Skript vor ihr läuft. */
function previewDoc(code) {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'">`;
  return `<!doctype html>${csp}${code}`;
}

/* app: { chats(), openChat(id), render(text) → HTML, changed(), persist(chat) } */
export function createArtifacts(app) {
  let saved = [], loaded = false, folders = [];
  getKv("artFolders").then((v) => { folders = Array.isArray(v) ? v : []; app.changed(); }).catch(() => {});
  watchKv("artFolders", (v) => { folders = Array.isArray(v) ? v : []; app.changed(); });
  const ready = getKv("saved").then((v) => { saved = Array.isArray(v) ? v : []; loaded = true; app.changed(); }).catch(() => {});
  watchKv("saved", (v) => { saved = Array.isArray(v) ? v : []; loaded = true; app.changed(); });
  async function commit(next) {
    await ready;
    if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu.");
    await setKv("saved", next);
    saved = next; app.changed();
  }
  async function keep({ text, lang, chatId }) {
    await ready;
    const kind = lang === undefined ? "text" : "code";
    const old = saved.find((s) => s.text === text && s.kind === kind);
    if (old) return old;
    const item = { id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, title: titleOf(text, lang), kind, lang: lang || "", text, chatId: chatId || "", ts: Date.now() };
    await commit([item, ...saved]);
    return item;
  }

  function share(item) {
    const code = item.kind === "code";
    const file = code ? new File([item.text], `artefakt.${EXT[item.lang] || "txt"}`, { type: "text/plain" }) : null;
    const data = file && navigator.canShare?.({ files: [file] }) ? { files: [file] } : { title: item.title, text: item.text };
    return navigator.share ? navigator.share(data).then(() => "", (e) => (e?.name === "AbortError" ? "" : copyText(item.text).then(() => "Teilen ging nicht, ist jetzt kopiert.")))
      : copyText(item.text).then(() => "Teilen gibt es hier nicht, ist jetzt kopiert.");
  }

  function show(item) {
    const stored = saved.find((s) => s.id === item.id || (s.text === item.text && s.kind === item.kind));
    const state = foot("");
    const say = (t) => { state.textContent = t; };
    const chat = app.chats().find((c) => c.id === item.chatId);
    openPage(item.title, [
      group(
        row({ lead: "document-on-document", title: "Kopieren", cls: "act", onClick: () => copyText(item.text).then((ok) => say(ok ? "Kopiert." : "Kopieren ging nicht.")) }),
        row({ lead: "square-and-arrow-up", title: "Teilen", cls: "act", onClick: () => share(item).then(say) }),
        ["html", "widget", "svg"].includes(item.lang) ? row({ lead: "eye", title: item.lang === "html" ? "Vorschau" : "Öffnen", cls: "act", onClick: () => preview(item) }) : null,
        stored ? null : row({ lead: "bookmark", title: "Dauerhaft sichern", cls: "act", onClick: () => keep(item).then((s) => show(s), (e) => say(e.message)) }),
        chat ? row({ lead: "message", title: "Zum Chat", chevron: true, onClick: () => { closePage(); app.openChat(chat.id); } }) : null,
      ),
      state,
      item.kind === "code" ? el("pre.art-code", { text: item.text }) : el("div.msg.bot.art-text", { html: app.render(item.text) }),
      stored ? group(confirmRow({ title: "Aus Artefakten löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => commit(saved.filter((s) => s.id !== stored.id)).then(closePage, (e) => say(e.message)) })) : null,
    ]);
  }
  function preview(item) {
    if (item.lang === "svg") { openPage(item.title, [el("img.dia", { src: diaSrc(item.text), alt: item.title })], { back: () => show(item) }); return; }
    const w = item.lang === "widget";
    const frame = el(w ? "iframe.art-frame.wdg.full" : "iframe.art-frame", { sandbox: "allow-scripts", title: item.title, "data-wid": w ? widgetId(item.text) : undefined });
    frame.srcdoc = w ? widgetDoc(item.text) : previewDoc(item.text);
    openPage(w ? item.title : "Vorschau", [frame, foot(w ? "Läuft abgeschottet wie im Chat. Was das Widget speichert, bleibt auf diesem Gerät." : "Läuft abgeschottet: kein Zugriff auf Yún, deine Daten oder deinen Schlüssel.")], { back: () => show(item) });
  }

  /* ---------- Artefakte für alle Bereiche (wie in Claude: Raster oder Liste, Menü oben, Halten für Aktionen) ---------- */
  const mem = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  const memSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let layout = mem("aql.artLayout", innerWidth >= 700 ? "raster" : "liste"), sortBy = mem("aql.artSort", "neu"), filter = "alle", openFolder = "", selecting = false;
  const chosen = new Set();
  const KINDS = [["alle", "Alle"], ["karten", "Karten"], ["widgets", "Widgets"], ["texte", "Texte"], ["code", "Code"]];
  const SORTS = [["neu", "Neueste zuerst"], ["name", "Name"]];
  const LEAD = { karten: "rectangle-stack", widgets: "play", texte: "bookmark", code: "text-document", summ: "text-bubble" };
  const catOf = (x) => (x.lang === "widget" || x.lang === "svg" ? "widgets" : x.kind === "text" ? "texte" : "code");
  const typeOf = (x) => (x.lang === "widget" ? "Widget" : x.lang === "svg" ? "Zeichnung" : x.kind === "text" ? "Antwort" : x.lang || "Code");
  function age(ts) {
    const m = Math.max(0, (Date.now() - ts) / 6e4);
    if (m < 1) return "jetzt";
    if (m < 60) return `${Math.round(m)} Min.`;
    const h = m / 60; if (h < 24) return `${Math.round(h)} Std.`;
    const d = h / 24; if (d < 14) return `${Math.round(d)} T.`;
    return d < 60 ? `${Math.round(d / 7)} Wo.` : `${Math.round(d / 30)} Mon.`;
  }
  const newId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const failed = (e) => toast(e?.message || "Das ging nicht.");
  async function saveFolders(next) {
    await ready; if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu.");
    await setKv("artFolders", next); folders = next; app.changed();
  }
  /* Nicht gesicherte Funde (aus Chats) werden gesichert, sobald man etwas mit ihnen macht */
  const ensure = async (e) => e.saved || (e.item ? keep(e.item) : null);
  const mutate = (id, fn) => commit(saved.map((x) => (x.id === id ? fn(x) : x)));

  async function pin(e) { const s = await ensure(e); if (s) await mutate(s.id, (x) => ({ ...x, pin: !x.pin })); }
  async function rename(e) {
    const s = await ensure(e); if (!s) return;
    const name = await askText({ title: "Umbenennen", text: "Gib einen neuen Namen ein", value: s.title, ok: "Speichern" });
    if (name) await mutate(s.id, (x) => ({ ...x, title: name.slice(0, 120) }));
  }
  async function duplicate(e) {
    const s = await ensure(e); if (!s) return;
    await commit([{ ...s, id: newId(), title: `${s.title} (Kopie)`.slice(0, 120), ts: Date.now(), pin: false }, ...saved]);
    toast("Dupliziert");
  }
  async function remove(list) {
    const ids = new Set(list.map((e) => e.saved?.id).filter(Boolean)); if (!ids.size) return;
    const before = saved;
    await commit(saved.filter((x) => !ids.has(x.id)));
    toast(ids.size === 1 ? "Gelöscht" : `${ids.size} gelöscht`, { action: "Rückgängig", onAction: () => commit(before).catch(failed) });
  }
  async function newFolder() {
    const name = await askText({ title: "Neuer Ordner", text: "Gib einen Namen ein", value: "", ok: "Erstellen" });
    if (!name) return null;
    const f = { id: `f${Date.now().toString(36)}`, name: name.slice(0, 60) };
    await saveFolders([...folders, f]); return f;
  }
  async function moveTo(list, folder) {
    const ss = [];
    for (const e of list) { const s = await ensure(e); if (s) ss.push(s.id); }
    await commit(saved.map((x) => (ss.includes(x.id) ? { ...x, folder: folder || "" } : x)));
  }
  function moveSheet(list) {
    const cur = list.length === 1 ? list[0].saved?.folder || "" : null;
    const done = () => closePage();
    const rows = [row({ title: "Kein Ordner", check: cur === "", pressed: cur === "", onClick: () => moveTo(list, "").then(done, failed) }),
      ...folders.map((f) => row({ lead: "folder", title: f.name, check: cur === f.id, pressed: cur === f.id, onClick: () => moveTo(list, f.id).then(done, failed) }))];
    openPage("In Ordner verschieben", [
      group(...rows), folders.length ? null : foot("Noch keine Ordner."),
      group(row({ lead: "plus", title: "Neuer Ordner", cls: "act", onClick: async () => { const f = await newFolder().catch(failed); if (f) moveTo(list, f.id).then(done, failed); } })),
    ], { compact: true });
  }

  /* Halten auf einer Zeile: sie hebt sich als Vorschau ab, darunter die Aktionen */
  function contextMenu(e, from) {
    const r = from.getBoundingClientRect(), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const layer = el("div.cx", { role: "presentation" });
    const card = el("div.cxcard", {}, el("p.cxt", { text: e.title }), el("div.cxp", { html: icon(e.fixed === "folder" ? "folder" : LEAD[e.cat] || "text-document") }));
    const pinned = !!e.saved?.pin, menu = el("div.pop-menu.cxmenu", { role: "menu" });
    const item = (lead, title, fn, cls) => { const b = el(`button${cls ? "." + cls : ""}`, { type: "button", role: "menuitem", html: `${icon(lead)}<span></span>` }); b.lastChild.textContent = title; b.addEventListener("click", () => { shut(); fn(); }); menu.append(b); };
    const sep = () => menu.append(el("hr"));
    if (e.fixed === "folder") {
      item("pencil", "Umbenennen", async () => { const n = await askText({ title: "Umbenennen", text: "Gib einen neuen Namen ein", value: e.title, ok: "Speichern" }); if (n) saveFolders(folders.map((f) => (f.id === e.id ? { ...f, name: n.slice(0, 60) } : f))).catch(failed); });
      sep();
      item("trash", "Löschen", () => { const was = folders, wasSaved = saved; commit(saved.map((x) => (x.folder === e.id ? { ...x, folder: "" } : x))).then(() => saveFolders(folders.filter((f) => f.id !== e.id))).then(() => toast("Ordner gelöscht", { action: "Rückgängig", onAction: () => commit(wasSaved).then(() => saveFolders(was)).catch(failed) })).catch(failed); }, "danger");
    } else {
      item(pinned ? "pin-slash" : "pin", pinned ? "Nicht mehr anpinnen" : "Anpinnen", () => pin(e).catch(failed));
      sep();
      item("pencil", "Umbenennen", () => rename(e).catch(failed));
      item("square-on-square", "Duplizieren", () => duplicate(e).catch(failed));
      item("square-and-arrow-up", "Teilen", async () => { const s = await ensure(e).catch(() => null); if (s) share(s).then((m) => m && toast(m)); });
      item("folder", "In Ordner verschieben", () => ensure(e).then((s) => s && moveSheet([{ ...e, saved: s }]), failed));
      if (e.saved) { sep(); item("trash", "Löschen", () => remove([e]).catch(failed), "danger"); }
    }
    layer.append(card, menu); document.body.append(layer);
    /* Lage: Karte an der Stelle der Zeile, Menü darunter; passt es nicht, rückt alles nach oben */
    const vh = innerHeight, gap = 12, total = card.offsetHeight + gap + menu.offsetHeight;
    const top = Math.max(56, Math.min(r.top, vh - total - 24));
    card.style.top = `${top}px`; menu.style.top = `${top + card.offsetHeight + gap}px`;
    const side = Math.max(16, (innerWidth - Math.min(innerWidth - 32, 22 * 16)) / 2);
    card.style.left = card.style.right = `${side}px`;
    menu.style.left = `${Math.max(8, (innerWidth - menu.offsetWidth) / 2)}px`;
    if (!calm) card.style.transform = `translateY(${r.top + r.height / 2 - (top + card.offsetHeight / 2)}px) scale(.9)`;
    const opened = performance.now();
    let shutting = false;
    function shut() {
      if (shutting) return; shutting = true; document.removeEventListener("keydown", key);
      layer.classList.remove("on"); setTimeout(() => layer.remove(), calm ? 0 : 200);
    }
    const key = (ev) => { if (ev.key === "Escape") shut(); };
    document.addEventListener("keydown", key);
    layer.addEventListener("pointerdown", (ev) => { if (!menu.contains(ev.target) && performance.now() - opened > 250) { ev.preventDefault(); shut(); } });
    requestAnimationFrame(() => { layer.classList.add("on"); card.style.transform = ""; });
  }
  /* Halten-Erkenner für Zeilen; der Tipp danach wird verschluckt */
  function holdRow(b, e) {
    let g = null, eat = false;
    const end = () => { if (g) { clearTimeout(g.t); const held = g.held; g = null; if (held) setTimeout(() => { eat = false; }, 450); } };
    b.addEventListener("pointerdown", (ev) => {
      if (g || ev.button > 0) return;
      g = { x: ev.clientX, y: ev.clientY, held: false, t: setTimeout(() => { if (g) { g.held = true; eat = true; b.classList.add("lift"); contextMenu(e, b); setTimeout(() => b.classList.remove("lift"), 300); } }, 420) };
    });
    b.addEventListener("pointermove", (ev) => { if (g && !g.held && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) > 10) { clearTimeout(g.t); g = null; } });
    b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
    b.addEventListener("contextmenu", (ev) => ev.preventDefault());
    b.addEventListener("click", (ev) => { if (eat) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  }

  /* Menü oben rechts */
  function moreMenu(btn) {
    const kind = KINDS.find((k) => k[0] === filter)[1], sort = SORTS.find((k) => k[0] === sortBy)[1];
    const redo = () => setTimeout(() => moreMenu(btn), 140);
    anchorMenu(btn, [
      { lead: "square-grid-2x2", title: "Raster", check: layout === "raster", onClick: () => { layout = "raster"; memSet("aql.artLayout", layout); app.changed(); } },
      { lead: "menu", title: "Liste", check: layout === "liste", onClick: () => { layout = "liste"; memSet("aql.artLayout", layout); app.changed(); } },
      "-",
      { lead: "folder", title: "Neuer Ordner", onClick: () => newFolder().catch(failed) },
      { lead: "slider-horizontal-3", title: "Filtern", sub: filter === "alle" ? "" : kind, go: true, onClick: () => setTimeout(() => anchorMenu(btn, KINDS.map(([k, t]) => ({ title: t, check: k === filter, onClick: () => { filter = k; app.changed(); } })), { below: true, drop: true }), 140) },
      { lead: "arrow-left-arrow-right", cls: "rot", title: "Sortieren nach", sub: sort, go: true, onClick: () => setTimeout(() => anchorMenu(btn, SORTS.map(([k, t]) => ({ title: t, check: k === sortBy, onClick: () => { sortBy = k; memSet("aql.artSort", k); app.changed(); } })), { below: true, drop: true }), 140) },
      { lead: "checkmark-circle", title: "Auswählen", onClick: () => { selecting = true; chosen.clear(); app.changed(); } },
    ], { below: true, drop: true });
  }
  document.getElementById("vMore")?.addEventListener("click", (ev) => { ev.stopPropagation(); moreMenu(ev.currentTarget); });

  /* Widgets und längerer Code aus den Chats, neueste zuerst, ohne schon Gesichertes */
  function fromChats() {
    const have = new Set(saved.map((s) => s.text)), found = [];
    for (const c of [...app.chats()].sort((a, b) => (b.ts || 0) - (a.ts || 0))) {
      for (let i = c.messages.length - 1; i >= 0 && found.length <= MAX_ROWS; i--) {
        if (c.messages[i].role !== "assistant") continue;
        for (const b of codeBlocks(c.messages[i].content)) {
          if (have.has(b.code)) continue;
          have.add(b.code);
          found.push({ id: "", title: titleOf(b.code, b.lang), kind: "code", lang: b.lang, text: b.code, chatId: c.id, from: c.title, pid: c.project || "", ts: c.ts || 0 });
        }
      }
      if (found.length > MAX_ROWS) break;
    }
    return found;
  }
  /* Für das Menü der Tableiste: die zuletzt entstandenen Artefakte, neueste zuerst */
  const recent = (n) => [...saved, ...fromChats()].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, n);

  async function nodes() {
    await ready;
    document.body.dataset.alay = layout;
    const pname = (id) => app.projectName?.(id) || "";
    const lines = (t) => { const n = t.split("\n").length; return `${n} ${n === 1 ? "Zeile" : "Zeilen"}`; };
    const open = (x) => () => ((x.lang === "widget" || x.lang === "svg") && !x.id ? preview(x) : show(x));
    const all = [
      ...saved.map((s) => ({ key: s.id, title: s.title, cat: catOf(s), type: typeOf(s), ts: s.ts, pin: !!s.pin, folder: s.folder || "", saved: s, open: open(s), sub: s.kind === "code" && s.lang !== "widget" && s.lang !== "svg" ? `${typeOf(s)} · ${lines(s.text)}` : "" })),
      ...fromChats().map((f, i) => ({ key: `c${i}`, title: f.title, cat: catOf(f), type: typeOf(f), ts: f.ts, folder: "", saved: null, item: f, open: open(f), sub: [f.lang === "widget" || f.lang === "svg" ? typeOf(f) : `${typeOf(f)} · ${lines(f.text)}`, pname(f.pid)].filter(Boolean).join(" · ") })),
    ];
    if (!openFolder) {
      for (const d of app.decks?.() || []) all.push({ key: `d${d.name}`, title: d.name, cat: "karten", type: "Karten", ts: 0, folder: "", fixed: "deck", open: d.open, sub: `${d.total} Karten · ${d.due ? `${d.due} fällig` : "nichts fällig"}` });
      for (const z of app.summaries?.() || []) all.push({ key: `z${z.ts}${z.title}`, title: z.title, cat: "texte", type: "Zusammenfassung", ts: z.ts, folder: "", fixed: "sum", open: z.open, sub: `Zusammenfassung · ${z.pname}` });
    }
    const list = all.filter((e) => (filter === "alle" || filter === e.cat) && (e.folder || "") === openFolder)
      .sort((a, b) => (Number(!!b.pin) - Number(!!a.pin)) || (sortBy === "name" ? a.title.localeCompare(b.title, "de") : (b.ts || 0) - (a.ts || 0)));
    const mk = (e) => {
      const b = row({ lead: e.fixed === "folder" ? "folder" : e.fixed === "sum" ? LEAD.summ : LEAD[e.cat], title: e.title, sub: e.sub || e.type, onClick: () => { if (!selecting) e.open(); else if (!e.fixed) { chosen.has(e.key) ? chosen.delete(e.key) : chosen.add(e.key); app.changed(); } } });
      b.dataset.key = e.key;
      b.querySelector(".lead")?.replaceWith(el(`i.lead.tn.tn-${e.fixed === "sum" ? "texte" : e.fixed === "folder" ? "folder" : e.cat}`, { html: "<s></s><s></s><s></s><s></s>" }));
      if (selecting && !e.fixed) b.insertAdjacentHTML("beforeend", `<i class="sel${chosen.has(e.key) ? " on" : ""}">${chosen.has(e.key) ? icon("checkmark") : ""}</i>`);
      else if (e.pin) b.insertAdjacentHTML("beforeend", icon("pin", "pinned"));
      if (!selecting && e.fixed !== "deck" && e.fixed !== "sum") holdRow(b, e);
      return b;
    };
    const out = [];
    if (selecting) {
      const picked = list.filter((e) => chosen.has(e.key));
      const n = picked.length, savedN = picked.filter((e) => e.saved).length;
      out.push(group(
        row({ lead: "checkmark", title: "Fertig", sub: n ? `${n} ausgewählt` : "Nichts ausgewählt", cls: "act", onClick: () => { selecting = false; chosen.clear(); app.changed(); } }),
        n ? row({ lead: "folder", title: "In Ordner verschieben", onClick: () => moveSheet(picked) }) : null,
        savedN ? row({ lead: "trash", title: `Löschen (${savedN})`, cls: "danger", onClick: () => remove(picked).then(() => { chosen.clear(); app.changed(); }, failed) }) : null,
      ));
    }
    if (openFolder) {
      const f = folders.find((x) => x.id === openFolder);
      out.push(group(row({ lead: "chevron-left", title: f?.name || "Ordner", sub: "Zurück zu allen Artefakten", onClick: () => { openFolder = ""; app.changed(); } })));
    } else if (filter === "alle" && folders.length) {
      out.push(group(...folders.map((f) => {
        const n = saved.filter((x) => x.folder === f.id).length;
        const e = { key: f.id, id: f.id, title: f.name, fixed: "folder" };
        const b = row({ lead: "folder", title: f.name, sub: n === 1 ? "1 Artefakt" : `${n} Artefakte`, chevron: true, onClick: () => { if (!selecting) { openFolder = f.id; app.changed(); } } });
        if (!selecting) holdRow(b, e);
        return b;
      })));
    }
    if (list.length) { const g = group(...list.map(mk)); g.classList.add("art-items"); out.push(g); }
    else if (!out.length || openFolder) out.push(emptyState(openFolder ? "folder" : "text-document", openFolder ? "Der Ordner ist leer" : filter === "alle" ? "Noch keine Artefakte" : "Hier ist noch nichts", openFolder ? "Halte ein Artefakt gedrückt und wähle „In Ordner verschieben“." : "Hier landen Karteikarten, Widgets, Zusammenfassungen und längerer Code aus deinen Chats, für alle Bereiche."));
    return out;
  }

  return {
    ready, nodes, show, keep, recent,
    get: (id) => saved.find((s) => s.id === id) || null,
    exportList: () => saved,
    exportFolders: () => folders,
    async importList(list) {
      await ready;
      const add = (list || []).filter((s) => s?.id && typeof s.text === "string" && !saved.some((o) => o.id === s.id));
      if (add.length) await commit([...saved, ...add].sort((a, b) => b.ts - a.ts));
      return add.length;
    },
  };
}
