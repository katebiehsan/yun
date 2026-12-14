/* Artefakte: gesicherte Antworten und längerer Code aus den Chats. */
import { el, row, group, heading, foot, emptyState, openPage, closePage, confirmRow } from "./ui.js";
import { getKv, setKv, watchKv } from "./db.js";
import { widgetDoc, widgetId, widgetTitle } from "./widgets.js";

const MAX_ROWS = 100;
const EXT = { java: "java", python: "py", py: "py", javascript: "js", js: "js", typescript: "ts", html: "html", css: "css", json: "json", sql: "sql", c: "c", cpp: "cpp", kotlin: "kt", haskell: "hs", bash: "sh", sh: "sh", xml: "xml", markdown: "md", md: "md" };
const strip = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();

function codeBlocks(text) {
  const out = [];
  for (const m of strip(text).matchAll(/```([\w+#.-]*)[^\n]*\n([\s\S]*?)```/g)) {
    const code = m[2].replace(/\n$/, ""), lang = m[1].toLowerCase();
    const html = lang === "html" || /^\s*(<!doctype html|<html)/i.test(code);
    if (lang === "karten") continue;                       /* Karteikarten stehen in der Kartei, nicht hier */
    if (lang === "widget" || html || code.split("\n").length >= 8) out.push({ lang: lang === "widget" ? "widget" : html ? "html" : lang, code });
  }
  return out;
}
function titleOf(text, lang) {
  if (lang === "widget") return widgetTitle(text);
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
  let saved = [], loaded = false;
  const ready = getKv("saved").then((v) => { saved = Array.isArray(v) ? v : []; loaded = true; app.changed(); }).catch(() => {});
  watchKv("saved", (v) => { saved = Array.isArray(v) ? v : []; loaded = true; app.changed(); });
  async function commit(next) {
    await ready;
    if (!loaded) throw new Error("Speicher nicht erreichbar.");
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
        item.lang === "html" || item.lang === "widget" ? row({ lead: "eye", title: item.lang === "widget" ? "Öffnen" : "Vorschau", cls: "act", onClick: () => preview(item) }) : null,
        stored ? null : row({ lead: "bookmark", title: "Dauerhaft sichern", cls: "act", onClick: () => keep(item).then((s) => show(s), (e) => say(e.message)) }),
        chat ? row({ lead: "message", title: "Zum Chat", chevron: true, onClick: () => { closePage(); app.openChat(chat.id); } }) : null,
      ),
      state,
      item.kind === "code" ? el("pre.art-code", { text: item.text }) : el("div.msg.bot.art-text", { html: app.render(item.text) }),
      stored ? group(confirmRow({ title: "Aus Artefakten löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => commit(saved.filter((s) => s.id !== stored.id)).then(closePage, (e) => say(e.message)) })) : null,
    ]);
  }
  function preview(item) {
    const w = item.lang === "widget";
    const frame = el(w ? "iframe.art-frame.wdg.full" : "iframe.art-frame", { sandbox: "allow-scripts", title: item.title, "data-wid": w ? widgetId(item.text) : undefined });
    frame.srcdoc = w ? widgetDoc(item.text) : previewDoc(item.text);
    openPage(w ? item.title : "Vorschau", [frame, foot(w ? "Läuft abgeschottet wie im Chat. Was das Widget speichert, bleibt auf diesem Gerät." : "Läuft abgeschottet: kein Zugriff auf Yún, deine Daten oder deinen Schlüssel.")], { back: () => show(item) });
  }

  /* Artefakte für alle Bereiche: oben nach Art filtern (Karten, Widgets, Texte, Code), je Zeile das Projekt */
  let filter = "alle";
  const KINDS = [["alle", "Alle"], ["karten", "Karten"], ["widgets", "Widgets"], ["texte", "Texte"], ["code", "Code"]];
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
    const pname = (id) => app.projectName?.(id) || "";
    const found = fromChats();
    const lines = (t) => { const n = t.split("\n").length; return `${n} ${n === 1 ? "Zeile" : "Zeilen"}`; };
    const tag = (pid) => (pname(pid) ? ` · ${pname(pid)}` : "");
    const decks = app.decks?.() || [], sums = app.summaries?.() || [];
    const widgets = [...saved.filter((s) => s.lang === "widget"), ...found.filter((f) => f.lang === "widget")];
    const code = [...saved.filter((s) => s.kind === "code" && s.lang !== "widget"), ...found.filter((f) => f.lang !== "widget")];
    const texts = saved.filter((s) => s.kind !== "code");
    const want = (k) => filter === "alle" || filter === k;
    const chips = el("div.a-chips", { role: "group", "aria-label": "Art" }, ...KINDS.map(([k, t]) => el(`button.u-chip${filter === k ? ".on" : ""}`, { type: "button", "aria-pressed": String(filter === k), text: t, onclick: () => { filter = k; app.changed(); } })));
    const out = [chips];
    if (want("karten") && decks.length) out.push(heading("Kartei", out.length === 1), group(...decks.map((d) => row({ lead: "rectangle-stack", title: d.name, sub: `${d.total} Karten · ${d.due ? `${d.due} fällig` : "nichts fällig"}`, chevron: true, onClick: d.open }))));
    if (want("widgets") && widgets.length) out.push(heading("Widgets", out.length === 1), group(...widgets.slice(0, MAX_ROWS).map((w) => row({ lead: "play", title: w.title, sub: `Widget${w.id ? " · gesichert" : ""}${tag(w.pid)}${w.from ? ` · ${w.from}` : ""}`, chevron: true, onClick: () => (w.id ? show(w) : preview(w)) }))));
    if (want("texte") && (texts.length || sums.length)) out.push(heading("Texte", out.length === 1), group(
      ...sums.map((z) => row({ lead: "text-bubble", title: z.title, sub: `Zusammenfassung · ${z.pname} · ${new Date(z.ts).toLocaleDateString("de-DE")}`, chevron: true, onClick: z.open })),
      ...texts.map((t) => row({ lead: "bookmark", title: t.title, sub: `Antwort · ${new Date(t.ts).toLocaleDateString("de-DE")}`, chevron: true, onClick: () => show(t) }))));
    if (want("code") && code.length) out.push(heading("Code", out.length === 1), group(...code.slice(0, MAX_ROWS).map((f) => row({ lead: f.id ? "bookmark" : "text-document", title: f.title, sub: `${f.lang || "Code"} · ${lines(f.text)}${tag(f.pid)}${f.from ? ` · ${f.from}` : ""}`, chevron: true, onClick: () => show(f) }))));
    if (out.length === 1) out.push(emptyState("text-document", filter === "alle" ? "Noch keine Artefakte" : "Hier ist noch nichts", "Hier landen Karteikarten, Widgets, Zusammenfassungen und längerer Code aus deinen Chats, für alle Bereiche."));
    return out;
  }

  return {
    ready, nodes, show, keep, recent,
    get: (id) => saved.find((s) => s.id === id) || null,
    exportList: () => saved,
    async importList(list) {
      await ready;
      const add = (list || []).filter((s) => s?.id && typeof s.text === "string" && !saved.some((o) => o.id === s.id));
      if (add.length) await commit([...saved, ...add].sort((a, b) => b.ts - a.ts));
      return add.length;
    },
  };
}
