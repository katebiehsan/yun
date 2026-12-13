/* Artefakte: gesicherte Antworten und längerer Code aus den Chats. */
import { el, row, group, heading, foot, emptyState, openPage, closePage, confirmRow } from "./ui.js";
import { getKv, setKv } from "./db.js";

const MAX_ROWS = 100;
const EXT = { java: "java", python: "py", py: "py", javascript: "js", js: "js", typescript: "ts", html: "html", css: "css", json: "json", sql: "sql", c: "c", cpp: "cpp", kotlin: "kt", haskell: "hs", bash: "sh", sh: "sh", xml: "xml", markdown: "md", md: "md" };
const strip = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();

function codeBlocks(text) {
  const out = [];
  for (const m of strip(text).matchAll(/```([\w+#.-]*)[^\n]*\n([\s\S]*?)```/g)) {
    const code = m[2].replace(/\n$/, ""), lang = m[1].toLowerCase();
    const html = lang === "html" || /^\s*(<!doctype html|<html)/i.test(code);
    if (html || code.split("\n").length >= 8) out.push({ lang: html ? "html" : lang, code });
  }
  return out;
}
function titleOf(text, lang) {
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
        item.lang === "html" ? row({ lead: "eye", title: "Vorschau", cls: "act", onClick: () => preview(item) }) : null,
        stored ? null : row({ lead: "bookmark", title: "Dauerhaft sichern", cls: "act", onClick: () => keep(item).then((s) => show(s), (e) => say(e.message)) }),
        chat ? row({ lead: "message", title: "Zum Chat", chevron: true, onClick: () => { closePage(); app.openChat(chat.id); } }) : null,
      ),
      state,
      item.kind === "code" ? el("pre.art-code", { text: item.text }) : el("div.msg.bot.art-text", { html: app.render(item.text) }),
      stored ? group(confirmRow({ title: "Aus Artefakten löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => commit(saved.filter((s) => s.id !== stored.id)).then(closePage, (e) => say(e.message)) })) : null,
    ]);
  }
  function preview(item) {
    const frame = el("iframe.art-frame", { sandbox: "allow-scripts", title: item.title });
    frame.srcdoc = previewDoc(item.text);
    openPage("Vorschau", [frame, foot("Läuft abgeschottet: kein Zugriff auf Yún, deine Daten oder deinen Schlüssel.")], { back: () => show(item) });
  }

  async function nodes() {
    await ready;
    const have = new Set(saved.map((s) => s.text)), found = [];
    for (const c of [...app.chats()].sort((a, b) => (b.ts || 0) - (a.ts || 0))) {
      for (let i = c.messages.length - 1; i >= 0 && found.length <= MAX_ROWS; i--) {
        if (c.messages[i].role !== "assistant") continue;
        for (const b of codeBlocks(c.messages[i].content)) {
          if (have.has(b.code)) continue;
          have.add(b.code);
          found.push({ id: "", title: titleOf(b.code, b.lang), kind: "code", lang: b.lang, text: b.code, chatId: c.id, from: c.title });
        }
      }
      if (found.length > MAX_ROWS) break;
    }
    const lines = (t) => { const n = t.split("\n").length; return `${n} ${n === 1 ? "Zeile" : "Zeilen"}`; };
    if (!saved.length && !found.length) return [emptyState("text-document", "Noch keine Artefakte", "Hier landet längerer Code aus deinen Chats und jede Antwort, die du mit dem Lesezeichen sicherst.")];
    return [
      saved.length ? heading("Gesichert", true) : null,
      saved.length ? group(...saved.map((s) => row({ lead: "bookmark", title: s.title, sub: `${s.kind === "code" ? s.lang || "Code" : "Antwort"} · ${new Date(s.ts).toLocaleDateString("de-DE")}`, chevron: true, onClick: () => show(s) }))) : null,
      found.length ? heading("Code aus Chats", !saved.length) : null,
      found.length ? group(...found.slice(0, MAX_ROWS).map((f) => row({ lead: "text-document", title: f.title, sub: `${f.lang || "Code"} · ${lines(f.text)} · ${f.from}`, chevron: true, onClick: () => show(f) }))) : null,
      found.length > MAX_ROWS ? foot(`Gezeigt werden die neuesten ${MAX_ROWS}.`) : null,
    ];
  }

  return {
    ready, nodes, show, keep,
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
