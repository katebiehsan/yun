/* Kartei (aus Second Brain übernommen): Karten im Chat und je Projekt, Lernkasten mit 6 Fächern.
   Karte: { id, pid (Projekt, leer = ohne), deck, f (Frage), a (Antwort), t (Tipp), o (Optionen), r (richtige Indizes),
   q (Quelle), ts, box (0 = neu, 1–6), due "JJJJ-MM-TT", ok, no, hint (mit Tipp gewusst), flag, last, del,
   rv (Protokoll: [[Sekunden, Note 1–4, Fach davor], …], die letzten 200), leech (Hänger) }.
   Vier Noten: Nochmal (Fach 1, kommt in der Runde noch einmal), Schwer (bleibt im Fach), Gut (ein Fach weiter),
   Leicht (zwei Fächer weiter). Mit Tipp rückt eine Karte höchstens bis Fach 3 vor.
   Wiedervorlage nach Fach 1: 1 Tag, 2: 2, 3: 4, 4: 8, 5: 16, 6: 32 Tage. Neue Karten: höchstens 20 je Projekt und Tag.
   Das Protokoll rv ist die Grundlage, um später auf FSRS umzustellen.
   Das Modell schreibt einen Block ```karten mit JSON; Yún speichert ihn von selbst im Projekt des Chats. */
import { getKv, setKv, watchKv } from "./db.js";
import { el, row, group, heading, foot, openPage, confirmRow, icon, emptyState, toast } from "./ui.js";
import { render } from "./markdown.js";
import { hashOf } from "./abgleich.js";

const INTERVAL = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16, 6: 32 };
const pad = (n) => String(n).padStart(2, "0");
const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dkey(new Date());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dkey(d); };
export const isNew = (c) => !c.box;
export const isDue = (c) => !c.del && (isNew(c) || !c.due || c.due <= today());
const isWeak = (c) => !!c.box && c.box <= 2 && (c.no || 0) > 0;
const GRADES = [["Nochmal", 1], ["Schwer", 2], ["Gut", 3], ["Leicht", 4]];
const DAY_NEW = 20, LEECH = 8, KEEP = 200;
const dayLabel = (n) => (n === 1 ? "1 Tag" : n < 30 ? `${n} Tage` : `${Math.round(n / 30)} Mon.`);
/* Fach nach einer Note: Nochmal 1, Schwer bleibt, Gut +1, Leicht +2 (mit Tipp wie Gut, höchstens bis Fach 3).
   Neue Karte: Schwer 1, Gut 2, Leicht 4 Tage, damit jede Note etwas anderes bewirkt. */
export function nextBox(c, grade, hint) {
  const box = isNew(c) ? 0 : Math.min(Math.max(c.box | 0, 1), 6);
  if (grade === 1) return 1;
  if (!box) return grade === 2 || hint ? 1 : grade === 3 ? 2 : 3;
  if (grade === 2) return Math.max(box, 1);
  const up = grade === 4 && !hint ? 2 : 1;
  return hint ? Math.max(box, Math.min(box + up, 3)) : Math.min(box + up, 6);
}
const startedToday = (c) => !!c.rv?.length && dkey(new Date(c.rv[0][0] * 1000)) === today();
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const KARTEN_PROMPT = "Karteikarten: Bittet der Nutzer um Karteikarten (oder bietet sich das nach einer Nachbereitung an und er stimmt zu), schreib einen Codeblock mit der Sprache karten. Darin JSON: {\"stapel\": \"kurzer Name, z. B. VL 6 Rekursion\", \"karten\": [{\"frage\": \"…\", \"antwort\": \"…\", \"tipp\": \"Denkanstoß ohne Lösung, optional\"}]}. Multiple Choice zusätzlich mit \"optionen\": [2 bis 4 Texte] und \"richtig\": [Indizes ab 0]. Eine Sache je Karte, Frage eindeutig, Antwort knapp; Code und Formeln als Markdown im Text (\\n für Zeilenumbrüche, Anführungszeichen im Code als \\\" und Backslashes verdoppelt). Bei Programmieren auch Code-Karten: der Code als ```java-Block in der Frage (so kurz, dass er auf ein Telefon passt), dazu \"Was gibt das aus?\", \"Was macht dieser Code?\", \"Welchen Wert hat x danach?\" oder \"Finde den Fehler\"; die Antwort nennt das Ergebnis und in einem Satz den Grund. Yún speichert die Karten von selbst in der Kartei des Projekts und fragt sie in wachsenden Abständen ab. Nach dem Block ein Satz, wie viele Karten es sind.";

/* Liest den Inhalt eines ```karten-Blocks. Fehlertolerant: Liste oder Objekt, deutsche oder kurze Feldnamen. */
export function parseDeck(text) {
  let d; try { d = JSON.parse(text); } catch { return null; }
  const list = Array.isArray(d) ? d : Array.isArray(d?.karten) ? d.karten : Array.isArray(d?.cards) ? d.cards : null;
  if (!list) return null;
  const cards = list.map((c) => {
    const f = String(c?.frage ?? c?.f ?? c?.q ?? "").trim(), a = String(c?.antwort ?? c?.a ?? "").trim();
    const o = Array.isArray(c?.optionen) ? c.optionen.map(String).slice(0, 4) : [];
    const r = (Array.isArray(c?.richtig) ? c.richtig : c?.richtig !== undefined ? [c.richtig] : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < o.length);
    return f && (a || (o.length >= 2 && r.length)) ? { f, a, t: String(c?.tipp ?? c?.hint ?? "").trim(), o: o.length >= 2 ? o : [], r: o.length >= 2 ? r : [], q: String(c?.quelle ?? "").trim() } : null;
  }).filter(Boolean);
  return cards.length ? { deck: String(d?.stapel ?? d?.deck ?? "").trim().slice(0, 60), cards } : null;
}
export const cardId = (c) => `k${hashOf([c.f, c.a, c.o])}`;

/* app: { projects() → [{ id, name, kz }], projectOf() → { id, name, chatTitle }, check(card, typed) → Text, changed() } */
export function createKartei(app) {
  let all = [], loaded = false;
  const ready = getKv("karten").then((v) => { all = Array.isArray(v) ? v : []; loaded = true; app.changed(); }).catch(() => {});
  watchKv("karten", (v) => { all = Array.isArray(v) ? v : []; app.changed(); });
  async function commit(next = all) { await ready; if (!loaded) throw new Error("Speicher nicht erreichbar. Öffne Yún neu."); all = next; await setKv("karten", all); app.changed(); }
  const live = () => all.filter((c) => !c.del);
  const of = (pid) => live().filter((c) => (pid === undefined ? true : (c.pid || "") === (pid || "")));
  const label = (pid) => { const p = app.projects().find((x) => x.id === pid); return p ? (p.kz || p.name) : "Ohne Projekt"; };

  /* Heute dran: alle fälligen Wiederholungen, dazu neue Karten bis zum Tageslimit je Projekt (älteste zuerst) */
  function dueList(pids) {
    const by = new Map();
    for (const c of live()) { if (pids && !pids.includes(c.pid || "")) continue; const k = c.pid || ""; if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
    const out = [];
    for (const list of by.values()) {
      const left = Math.max(0, DAY_NEW - list.filter(startedToday).length);
      out.push(...list.filter((c) => !isNew(c) && isDue(c)), ...list.filter(isNew).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(0, left));
    }
    return out;
  }
  function stats(pid) {
    const list = of(pid), boxes = [0, 0, 0, 0, 0, 0, 0];
    for (const c of list) boxes[isNew(c) ? 0 : Math.min(Math.max(c.box | 0, 1), 6)]++;
    const offer = dueList(pid === undefined ? undefined : [pid || ""]).length, reviews = list.filter((c) => !isNew(c) && isDue(c)).length;
    return { total: list.length, due: offer, later: Math.max(0, list.filter(isNew).length - (offer - reviews)), weak: list.filter(isWeak).length, flagged: list.filter((c) => c.flag).length, boxes };
  }
  /* Neue Karten aus dem Chat: schon vorhandene (auch gelöschte) bleiben, wie sie sind */
  async function upsert(deck, pid) {
    await ready;
    const have = new Map(all.map((c) => [c.id, c])), add = [];
    for (const c of deck.cards) {
      const id = cardId(c);
      if (have.has(id)) continue;
      add.push({ id, pid: pid || "", deck: deck.deck, ...c, ts: Date.now(), box: 0 });
      have.set(id, true);
    }
    if (add.length) await commit([...all, ...add]);
    return add.length;
  }
  /* Eine Note geben. Liefert den alten Stand (für Zurück) und ob die Karte gerade zum Hänger wurde. */
  async function rate(id, grade, withHint) {
    const c = all.find((x) => x.id === id); if (!c) return null;
    const snap = { ...c, rv: c.rv ? c.rv.slice() : undefined }, before = isNew(c) ? 0 : Math.min(Math.max(c.box | 0, 1), 6);
    const box = nextBox(c, grade, withHint);
    if (grade > 1) { c.ok = (c.ok || 0) + 1; if (withHint) c.hint = (c.hint || 0) + 1; } else c.no = (c.no || 0) + 1;
    let leech = false;
    if (grade === 1 && (c.no || 0) >= LEECH && !c.leech) { c.leech = true; c.flag = true; leech = true; }
    c.rv = [...(c.rv || []), [Math.floor(Date.now() / 1000), grade, before]].slice(-KEEP);
    Object.assign(c, { box, due: addDays(INTERVAL[box]), last: new Date().toISOString() });
    await commit();
    return { snap, leech };
  }
  async function restore(snap) { await commit(all.map((x) => (x.id === snap.id ? snap : x))); }
  async function toggleFlag(id) { const c = all.find((x) => x.id === id); if (!c) return false; c.flag = !c.flag; await commit(); return c.flag; }
  async function remove(id) { const c = all.find((x) => x.id === id); if (!c) return; Object.assign(c, { del: true, ts: Date.now() }); await commit(); }
  async function edit(id, patch) { const c = all.find((x) => x.id === id); if (!c) return; Object.assign(c, patch); await commit(); }

  /* ---------- Eine Lernrunde (im Chat oder als Seite) ---------- */
  function round(host, ids, { onDone, compact } = {}) {
    const s = { last: null, items: ids.slice(), idx: 0, flipped: false, right: 0, wrong: 0, again: new Map(), hint: false, sel: new Set(), typing: false, typed: "", verdict: "" };
    const card = () => all.find((c) => c.id === s.items[s.idx]);
    const draw = (enter) => {
      host.replaceChildren();
      if (s.idx >= s.items.length) {
        host.append(el("div.kt-done", {},
          el("b", { text: "Runde fertig" }),
          el("p", { text: `${s.right} gewusst · ${s.wrong ? `${s.wrong} ${s.wrong === 1 ? "kommt" : "kommen"} morgen wieder` : "nichts offen"}` }),
          el("button.kt-btn", { type: "button", text: "Nochmal üben", onclick: () => { Object.assign(s, { items: ids.slice(), idx: 0, right: 0, wrong: 0, again: new Map(), last: null }); next(); } }),
          s.last ? el("button.kt-link", { type: "button", text: "Letzte Antwort zurücknehmen", onclick: undo }) : null));
        onDone?.(s);
        return;
      }
      const c = card();
      if (!c) { s.idx++; draw(); return; }
      const mc = c.o?.length >= 2;
      const top = el("div.kt-top", {}, el("span", { text: `${label(c.pid)} · ${isNew(c) ? "Neu" : `Fach ${c.box}`}${c.deck ? ` · ${c.deck}` : ""}` }), el("span.kt-n", { text: `${Math.min(s.idx + 1, s.items.length)} von ${s.items.length}` }));
      const bar = el("div.kt-bar", {}, el("i", { style: `transform:scaleX(${s.idx / s.items.length})` }));
      const face = el("button.kt-face", { type: "button", "aria-label": s.flipped ? "Antwort" : "Karte aufdecken", onclick: () => { if (!s.flipped && !mc) flip(); } });
      face.append(el("div.kt-q.msg", { html: render(c.f) }));
      if (mc) {
        const r = new Set(c.r || []);
        const opts = el("div.kt-opts");
        c.o.forEach((o, i) => {
          const on = s.sel.has(i), mark = s.flipped ? (r.has(i) ? " ok" : on ? " no" : "") : "";
          opts.append(el(`button.kt-opt${on ? ".on" : ""}${mark ? `.${mark.trim()}` : ""}`, { type: "button", disabled: s.flipped, "aria-pressed": String(on), onclick: (e) => { e.stopPropagation(); if (s.sel.has(i)) s.sel.delete(i); else s.sel.add(i); draw(); } }, el("span.kt-k", { text: "ABCD"[i] }), el("span.msg", { html: render(o) })));
        });
        face.append(opts);
      }
      if (s.hint && c.t && !s.flipped) face.append(el("div.kt-tipp", { text: c.t }));
      if (s.typing && !s.flipped) {
        const ta = el("textarea.kt-type", { rows: 3, placeholder: "Deine Antwort …", "aria-label": "Deine Antwort", value: s.typed, onclick: (e) => e.stopPropagation(), oninput: (e) => { s.typed = e.target.value; } });
        face.append(ta);
        if (!compact) setTimeout(() => ta.focus(), 50);
      }
      if (s.flipped) {
        if (c.a) face.append(el("div.kt-a.msg", { html: render(c.a) }));
        if (s.typed.trim()) face.append(el("div.kt-mine", {}, el("small", { text: "Deine Antwort" }), el("p", { text: s.typed })));
        if (s.verdict) face.append(el("div.kt-verdict", { text: s.verdict }));
      } else if (!mc) face.append(el("span.kt-hintline", { text: "Tippen zum Aufdecken" }));
      const tools = el("div.kt-tools", {},
        c.t ? el("button.kt-ic", { type: "button", "aria-label": "Tipp zeigen", "aria-pressed": String(s.hint), disabled: s.flipped || s.hint, html: `${icon("lightbulb")}<span>Tipp</span>`, onclick: () => { s.hint = true; draw(); } }) : null,
        el("button.kt-ic", { type: "button", "aria-label": c.flag ? "Markierung entfernen" : "Markieren", "aria-pressed": String(!!c.flag), html: `${icon(c.flag ? "flag-fill" : "flag")}<span>${c.flag ? "Markiert" : "Merken"}</span>`, onclick: () => toggleFlag(c.id).then(() => draw()) }),
        !mc ? el("button.kt-ic", { type: "button", "aria-label": "Antwort tippen", "aria-pressed": String(s.typing), disabled: s.flipped, html: `${icon("pencil")}<span>Antwort</span>`, onclick: () => { s.typing = !s.typing; draw(); } }) : null,
        s.last && !s.flipped ? el("button.kt-ic", { type: "button", "aria-label": "Letzte Antwort zurücknehmen", html: `${icon("arrow-uturn-backward")}<span>Zurück</span>`, onclick: undo }) : null,
        el("span.kt-sp"),
        s.flipped && s.typed.trim() && !s.verdict && app.check ? el("button.kt-link", { type: "button", text: "Prüfen lassen", onclick: async (e) => { e.target.disabled = true; e.target.textContent = "Prüft …"; try { s.verdict = await app.check(c, s.typed); } catch (err) { s.verdict = `Prüfen ging nicht: ${err.message}`; } draw(); } }) : null,
        mc && !s.flipped ? el("button.kt-link", { type: "button", text: "Prüfen", disabled: !s.sel.size, onclick: flip }) : null);
      const wrongMc = mc && !mcRight(c);
      const acts = s.flipped ? el("div.kt-acts", {}, ...GRADES.map(([name, g]) => el(`button.kt-btn${g === 3 ? ".p" : ""}`, { type: "button", disabled: wrongMc && g > 1, onclick: () => judge(g) },
        el("span", { text: name }), el("small", { text: g === 1 ? "gleich" : dayLabel(INTERVAL[nextBox(c, g, s.hint)]) })))) : null;
      host.append(...[top, bar, face, tools, acts].filter(Boolean));
      if (enter && !calm()) face.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(.23,1,.32,1)" });
    };
    const mcRight = (c) => { const r = new Set(c.r || []); return s.sel.size === r.size && [...s.sel].every((i) => r.has(i)); };
    const flip = () => { s.flipped = true; draw(); if (!calm()) host.querySelector(".kt-face")?.animate([{ filter: "blur(2px)", opacity: .7 }, { filter: "none", opacity: 1 }], { duration: 200, easing: "ease-out" }); };
    const next = () => { Object.assign(s, { flipped: false, hint: false, sel: new Set(), typed: "", verdict: "" }); draw(true); };
    async function judge(grade) {
      const c = card(); if (!c) return;
      const n = s.again.get(c.id) || 0, idx = s.idx;
      const res = await rate(c.id, grade, s.hint).catch(() => null);
      let at = -1;
      if (grade > 1) s.right++; else {
        s.wrong++;
        if (n < 2) { s.again.set(c.id, n + 1); at = Math.min(s.idx + 4, s.items.length); s.items.splice(at, 0, c.id); }
      }
      s.last = res ? { snap: res.snap, grade, idx, at, n } : null;
      if (res?.leech) toast(`Hänger: ${LEECH}× nochmal. Karte markiert.`);
      s.idx++; next();
    }
    async function undo() {
      const l = s.last; if (!l) return;
      s.last = null;
      await restore(l.snap).catch(() => {});
      if (l.grade > 1) s.right--; else { s.wrong--; if (l.at >= 0) { s.items.splice(l.at, 1); s.again.set(l.snap.id, l.n); } }
      s.idx = l.idx; next();
    }
    draw();
    return { redraw: () => draw() };
  }

  /* ---------- Karten im Chat ---------- */
  function hydrate(node, chat) {
    if (node.dataset.on) return;
    node.dataset.on = "1";
    const deck = parseDeck(node.dataset.src || "");
    if (!deck) { node.replaceChildren(el("p.kt-err", { text: "Die Karten ließen sich nicht lesen." })); return; }
    const pid = chat?.project && app.projects().some((p) => p.id === chat.project) ? chat.project : "";
    const ids = deck.cards.map(cardId);
    const head = el("div.kt-head", {}, el("b", { text: deck.deck || "Karteikarten" }), el("span", { text: plural(deck.cards.length, "Karte", "Karten") }));
    const body = el("div.kt-body"), state = el("p.kt-state");
    node.replaceChildren(head, body, state);
    if (chat?.temp) { state.textContent = "Inkognito: nicht gespeichert."; }
    const go = () => round(body, ids.filter((id) => all.some((c) => c.id === id && !c.del)), { compact: true });
    upsert(deck, pid).then(() => {
      if (!chat?.temp) {
        state.replaceChildren(el("span", { html: icon("checkmark") }), document.createTextNode(` In der Kartei · ${label(pid)}`));
        state.classList.add("ok");
      }
      go();
    }).catch((e) => { state.textContent = `Nicht gespeichert: ${e.message}`; });
  }

  /* ---------- Seiten ---------- */
  function practice(pids, mode = "due", back) {
    const pick = (c) => mode === "due" ? isDue(c) : mode === "weak" ? isWeak(c) : mode === "flag" ? c.flag : true;
    const list = (mode === "due" ? dueList(pids) : live().filter((c) => (!pids || pids.includes(c.pid || "")) && pick(c)))
      .sort((a, b) => (isNew(a) - isNew(b)) || String(a.due || "").localeCompare(String(b.due || "")));
    const ids = list.slice(0, 40).map((c) => c.id), host = el("div.kt-round.kt-page");
    const title = pids?.length === 1 ? `Üben · ${label(pids[0])}` : "Üben";
    openPage(title, [ids.length ? host : emptyState("rectangle-stack", "Nichts fällig", "Alle Karten sitzen für heute. Neue Karten entstehen im Chat, zum Beispiel nach einer Nachbereitung."),
      ids.length && list.length > 40 ? foot(`Erst die ${ids.length} dringendsten, danach die nächsten.`) : null], { back });
    if (ids.length) round(host, ids);
  }
  function overview(pid, back) {
    const st = stats(pid), max = Math.max(1, ...st.boxes), again = () => overview(pid, back);
    const bars = el("div.kt-fach", { "aria-hidden": "true" }, ...st.boxes.map((n) => el("span", {}, el("i", { style: `transform:scaleY(${n ? Math.max(0.12, n / max) : 0})` }))));
    const labels = el("div.kt-fachl", { "aria-hidden": "true" }, ...["Neu", "1", "2", "3", "4", "5", "6"].map((t) => el("span", { text: t })));
    const cards = of(pid).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    openPage(`Kartei · ${label(pid)}`, [
      el("p.kt-sum", { text: st.due ? `${plural(st.due, "Karte", "Karten")} fällig` : "Nichts fällig" }),
      foot(`${plural(st.total, "Karte", "Karten")}${st.weak ? ` · ${st.weak} schwach` : ""}${st.flagged ? ` · ${st.flagged} markiert` : ""}${st.later ? ` · ${st.later} neue ab morgen` : ""}`),
      st.total ? bars : null, st.total ? labels : null,
      group(row({ lead: "play", title: st.due ? `Fällige üben · ${st.due}` : "Fällige üben", cls: st.due ? "act" : "act dim", onClick: () => (st.due ? practice([pid || ""], "due", again) : toast("Nichts fällig. Alle üben geht trotzdem.")) }),
        row({ lead: "shuffle", title: "Alle üben", cls: st.total ? "" : "dim", onClick: () => (st.total ? practice([pid || ""], "all", again) : toast("Noch keine Karten. Sie entstehen im Chat.")) }),
        st.weak ? row({ title: `Schwache üben · ${st.weak}`, onClick: () => practice([pid || ""], "weak", again) }) : null,
        st.flagged ? row({ lead: "flag", title: `Markierte üben · ${st.flagged}`, onClick: () => practice([pid || ""], "flag", again) }) : null),
      cards.length ? heading("Karten") : null,
      cards.length ? group(...cards.slice(0, 200).map((c) => row({ title: c.f.replace(/```[\s\S]*?```/g, "[Code]").replace(/[*_`#]/g, "").slice(0, 90), sub: `${isNew(c) ? "Neu" : `Fach ${c.box}`}${c.deck ? ` · ${c.deck}` : ""}${c.flag ? " · markiert" : ""}`, chevron: true, onClick: () => showCard(c.id, again) }))) : emptyState("rectangle-stack", "Noch keine Karten", "Bitte im Chat um Karteikarten, zum Beispiel am Ende einer Nachbereitung. Sie landen von selbst hier."),
      foot("Nochmal: zurück in Fach 1. Schwer: bleibt im Fach. Gut: ein Fach weiter. Leicht: zwei Fächer. Mit Tipp rückt eine Karte höchstens bis Fach 3 vor. Neue Karten: bis zu 20 pro Tag."),
    ], { back });
  }
  function showCard(id, back) {
    const c = all.find((x) => x.id === id); if (!c) return back?.();
    const fld = (label, value, key) => { const t = el("textarea", { rows: 3, "aria-label": label, value }); t.addEventListener("change", () => edit(id, { [key]: t.value.trim() })); return el("label.opt.field.area.k-f", {}, el("span.k-fl", { text: label }), t); };
    openPage("Karte", [
      group(fld("Frage", c.f, "f"), fld("Antwort", c.a, "a"), fld("Tipp", c.t || "", "t")),
      foot(`${isNew(c) ? "Neu" : `Fach ${c.box}, fällig ${c.due}`} · ${c.ok || 0}× gewusst, ${c.no || 0}× nochmal${c.leech ? " · Hänger" : ""}`),
      group(confirmRow({ title: "Karte löschen", again: "Nochmal tippen zum Löschen", onConfirm: () => remove(id).then(() => back?.()) })),
    ], { back });
  }

  /* Übernahme aus Second Brain: Karten und Lernstand je Modul */
  async function importSB(daten, modMap) {
    await ready;
    const have = new Set(all.map((c) => c.id)), add = [];
    for (const [mod, pid] of Object.entries(modMap)) {
      const cards = daten?.[`modules/${mod}/cards`] || {}, prog = daten?.[`modules/${mod}/progress`] || {};
      for (const [cid, c] of Object.entries(cards)) {
        const o = Array.isArray(c?.optionen) ? c.optionen.map(String) : [];
        const base = { f: String(c?.frage || "").trim(), a: String(c?.antwort || "").trim(), t: String(c?.tipp || "").trim(), o: o.length >= 2 ? o : [], r: o.length >= 2 ? (Array.isArray(c.richtig) ? c.richtig : [c.richtig]).map(Number).filter(Number.isInteger) : [], q: String(c?.quelle || "") };
        if (!base.f) continue;
        const id = `sb${String(mod + cid).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 70)}`;
        if (have.has(id)) continue;
        const p = prog[cid] || {};
        add.push({ id, pid, deck: base.q, ...base, ts: Date.now(), box: p.box | 0, due: p.faellig || "", ok: p.gewusst || 0, no: p.nichtGewusst || 0, hint: p.mitTipp || 0, flag: !!p.markiert, last: p.zuletzt || "" });
        have.add(id);
      }
    }
    if (add.length) await commit([...all, ...add]);
    return add.length;
  }

  return { ready, stats, hydrate, practice, overview, importSB, total: () => live().length, dueAll: (pids) => dueList(pids).length };
}
