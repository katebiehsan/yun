/* Im Chat suchen wie in Claude: Leiste unten, beim Tippen eine Trefferliste mit Ausschnitt und Zeit,
   Tippen auf einen Treffer springt in den Chat (gelb markiert), Pfeile gehen von Treffer zu Treffer. */
const HL = "CSS" in window && CSS.highlights && typeof Highlight === "function";
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function createChatFind({ bar, list, chat, messages }) {
  const input = bar.querySelector("input"), count = bar.querySelector(".cnt"), up = bar.querySelector(".up"), down = bar.querySelector(".down"), done = bar.querySelector(".done");
  let hits = [], at = -1, mode = "list";

  const clearMarks = () => { if (HL) { CSS.highlights.delete("find"); CSS.highlights.delete("find-cur"); } };
  const when = (ts) => {
    if (!ts) return "";
    const d = new Date(ts), t = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
    return `${days === 0 ? "Heute" : days === 1 ? "Gestern" : d.toLocaleDateString("de-DE")}, ${t}`;
  };
  function snippet(text, i, len) {
    const from = Math.max(0, i - 40), to = Math.min(text.length, i + len + 80);
    const flat = (x) => x.replace(/\s+/g, " ");
    return `${from ? "…" : ""}${esc(flat(text.slice(from, i)))}<b>${esc(flat(text.slice(i, i + len)))}</b>${esc(flat(text.slice(i + len, to)))}${to < text.length ? "…" : ""}`;
  }
  function scan(q) {
    hits = []; at = -1; clearMarks();
    list.innerHTML = ""; count.textContent = "";
    if (!q) { list.hidden = true; return; }
    const needle = q.toLocaleLowerCase("de"), els = [...chat.querySelectorAll(".msg.user,.msg.bot:not(.info)")];
    const all = messages();
    let k = 0;
    for (const el of els) {
      const text = el.textContent || "", hay = text.toLocaleLowerCase("de");
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) hits.push({ el, i, text, ts: all[k]?.ts });
      k++;
    }
    hits.reverse();   /* neueste zuerst */
    mode = "list"; list.hidden = false;
    if (!hits.length) list.innerHTML = '<p class="none">Kein Treffer</p>';
    hits.forEach((h, n) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "hit";
      b.innerHTML = `<time>${esc(when(h.ts))}</time><span class="snip">${snippet(h.text, h.i, q.length)}</span>`;
      b.addEventListener("click", () => show(n));
      list.append(b);
    });
    count.textContent = hits.length ? String(hits.length) : "";
  }
  function ranges(q) {
    const out = [], needle = q.toLocaleLowerCase("de");
    const w = document.createTreeWalker(chat, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement?.closest(".msg.user,.msg.bot:not(.info)") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    for (let n; (n = w.nextNode());) {
      const hay = n.nodeValue.toLocaleLowerCase("de");
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + needle.length); out.push(r); }
    }
    return out.reverse();
  }
  let marks = [];
  function show(n) {
    if (!hits.length) return;
    mode = "chat"; list.hidden = true; input.blur();
    marks = ranges(input.value.trim());
    if (HL && marks.length) CSS.highlights.set("find", new Highlight(...marks));
    at = (n + hits.length) % hits.length; go(at);
  }
  function go(n) {
    at = (n + hits.length) % hits.length;
    const r = marks[at];
    if (r && HL) CSS.highlights.set("find-cur", new Highlight(r));
    (r?.startContainer.parentElement || hits[at]?.el)?.scrollIntoView({ block: "center" });
    count.textContent = `${at + 1} von ${hits.length}`;
  }
  const open = () => { bar.hidden = false; document.body.classList.add("finding"); input.value = ""; hits = []; list.hidden = true; count.textContent = ""; mode = "list"; input.focus(); };
  const close = () => { bar.hidden = true; list.hidden = true; document.body.classList.remove("finding"); input.blur(); hits = []; clearMarks(); };

  input.addEventListener("input", () => scan(input.value.trim()));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (hits.length) show(0); } if (e.key === "Escape") close(); });
  up.addEventListener("click", () => { if (hits.length) mode === "list" ? show(0) : go(at - 1); });
  down.addEventListener("click", () => { if (hits.length) mode === "list" ? show(0) : go(at + 1); });
  done.addEventListener("click", close);
  return { open, close, isOpen: () => !bar.hidden };
}
