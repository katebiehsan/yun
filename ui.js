/* Kleine Bausteine für Oberflächen, die zur Laufzeit entstehen. Aufbau wie die Einstellungen. */
export const $ = (id) => document.getElementById(id);
export function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
export const icon = (name, cls = "") => `<svg class="ic${cls ? ` ${cls}` : ""}" aria-hidden="true"><use href="#sf-${name}"/></svg>`;

/* el("div.klasse", {attribute}, kinder…) */
export function el(spec, props = {}, ...kids) {
  const [tag, ...cls] = spec.split(".");
  const n = document.createElement(tag || "div");
  if (cls.length) n.className = cls.join(" ");
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "html") n.innerHTML = v;
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter(Boolean));
  return n;
}

/* Zeile wie in den Einstellungen: Symbol, Titel, Unterzeile, rechts ein Haken oder Pfeil */
export function row({ lead, title, sub, onClick, cls = "", pressed, check, chevron, disabled }) {
  const b = el(`button.opt${cls ? `.${cls}` : ""}`, { type: "button", onclick: onClick, disabled });
  b.innerHTML = `${lead ? icon(lead === "plus" ? "add" : lead, "lead") : ""}<span><strong></strong>${sub ? "<small></small>" : ""}</span>${check ? icon("checkmark") : ""}${chevron ? icon("chevron-right", "go") : ""}`;
  b.querySelector("strong").textContent = title;
  if (sub) b.querySelector("small").textContent = sub;
  if (pressed !== undefined) b.setAttribute("aria-pressed", String(!!pressed));
  return b;
}
export const group = (...rows) => el("div.seg", {}, ...rows);
/* Auswahl eines Projekts: gibt es Module, stehen sie getrennt darüber */
export function pickList(all, toRow) {
  const mods = all.filter((p) => p.uni), rest = all.filter((p) => !p.uni);
  if (!mods.length) return rest.length ? [group(...rest.map(toRow))] : [];
  return [heading("Module", true), group(...mods.map(toRow)), rest.length ? heading("Projekte") : null, rest.length ? group(...rest.map(toRow)) : null];
}
export const heading = (text, first) => el(first ? "h2" : "h2.h2k", { text });
export const emptyState = (name, title, text) => { const n = el("div.nil"); n.innerHTML = `${icon(name)}<b></b><p></p>`; n.querySelector("b").textContent = title; n.querySelector("p").textContent = text; return n; };
export const foot = (text) => el("p.foot", { text });
export function field({ value = "", placeholder = "", label, max, rows, onInput }) {
  const input = el(rows ? "textarea" : "input", { placeholder, "aria-label": label || placeholder, maxlength: max, rows: rows || undefined, type: rows ? undefined : "text", value });
  if (onInput) input.addEventListener("input", () => onInput(input.value));
  const box = el(`label.opt.field${rows ? ".area" : ""}`, {}, input);
  box.input = input;
  return box;
}

/* Seiten-Sheet: eine Ebene, deren Inhalt zur Laufzeit gesetzt wird */
let onShut = null, onBack = null, backing = null;
export const hasBack = () => !!onBack;
const PUSH = { duration: 350, easing: "cubic-bezier(0.32,0.72,0,1)" };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Abbild der alten Seite, das beim Wechsel zur Seite gleitet */
function ghostOf() {
  const s = $("psheet"), b = $("pBody"), g = b.cloneNode(true);
  g.removeAttribute("id"); g.className = "pghost"; g.inert = true; g.setAttribute("aria-hidden", "true");
  for (const x of g.querySelectorAll("[id]")) x.removeAttribute("id");
  Object.assign(g.style, { top: `${b.offsetTop - s.scrollTop}px`, left: `${b.offsetLeft}px`, width: `${b.offsetWidth}px` });
  return g;
}
export const pageOpen = () => document.body.classList.contains("psheet-open");
export function openPage(title, nodes, { close, back, compact, actions, fab, still, inline } = {}) {
  /* inline: im Breiten neben der Seitenleiste statt als Sheet; Unterseiten erben das */
  const beside = !compact && (inline ?? (!!back && (pageOpen() || !!backing) && $("psheet").classList.contains("inline")));
  const dir = backing ? -1 : pageOpen() && back && !still ? 1 : 0;   /* still: dieselbe Seite neu zeichnen */
  const ghost = dir === 1 && !calm() ? ghostOf() : backing?.ghost || null;
  const prev = onShut; onShut = null; prev?.();
  onShut = close || null;
  onBack = back || null;
  $("psheet").classList.toggle("compact", !!compact);   /* Halbhohes Sheet wie in Claude: so hoch wie der Inhalt */
  $("psheet").classList.toggle("inline", !!beside);
  $("pX").setAttribute("aria-label", back ? "Zurück" : "Schließen");
  $("pX").querySelector("use").setAttribute("href", back ? "#sf-chevron-left" : "#sf-xmark");
  $("pTitle").textContent = title;
  $("pActs").replaceChildren(...(actions || []));
  $("psheet").classList.toggle("acts", !!actions);
  const plus = $("pFab");
  plus.hidden = !fab; plus.onclick = fab?.onClick || null;
  if (fab) plus.setAttribute("aria-label", fab.label);
  $("pBody").replaceChildren(...nodes.filter(Boolean));
  if (!pageOpen() || dir) $("psheet").scrollTop = 0;
  document.body.classList.add("psheet-open");
  const b = $("pBody");
  b.getAnimations().forEach((a) => a.cancel());
  if (!dir || calm()) return;
  /* Weiter: neue Seite kommt von rechts, alte weicht nach links. Zurück: umgekehrt. */
  if (ghost) {
    ghost.style.zIndex = dir === 1 ? "0" : "2";
    $("psheet").append(ghost);
    b.style.minHeight = `${ghost.offsetHeight}px`;   /* neue Seite deckt die alte ganz ab */
    ghost.animate(dir === 1 ? [{ transform: "none", opacity: 1 }, { transform: "translateX(-30%)", opacity: 0.4 }]
      : [{ transform: "none" }, { transform: "translateX(100%)" }], { ...PUSH, fill: "forwards" }).finished.then(() => ghost.remove(), () => ghost.remove());
  }
  b.animate(dir === 1 ? [{ transform: "translateX(100%)" }, { transform: "none" }]
    : [{ transform: "translateX(-30%)", opacity: 0.4 }, { transform: "none", opacity: 1 }], PUSH)
    .finished.then(() => { b.style.minHeight = ""; }, () => { b.style.minHeight = ""; });
}
export function closePage() {
  if (!pageOpen()) return;
  document.activeElement?.blur?.();
  document.body.classList.remove("psheet-open");
  const fn = onShut; onShut = null; fn?.();
}

/* Kopfknopf: eine Ebene zurück, ohne Ziel schließen. Wischen und Abdunklung schließen ganz. */
export function backPage(swiped = false) {
  const b = onBack;
  backing = b && pageOpen() ? { ghost: swiped || calm() ? null : ghostOf() } : null;
  closePage();
  try { b?.(); } finally { backing = null; }
}

/* Löschen in zwei Tipps, damit nichts versehentlich verschwindet */
export function confirmRow({ lead = "trash", title, again, onConfirm }) {
  let armed = false, t = 0;
  const b = row({ lead, title, cls: "danger", onClick: () => {
    if (!armed) { armed = true; b.querySelector("strong").textContent = again; t = setTimeout(() => { armed = false; b.querySelector("strong").textContent = title; }, 3500); return; }
    clearTimeout(t); onConfirm();
  } });
  return b;
}

/* Popover am Plus: Glas, wächst aus dem Auslöser nach oben (below: darunter). items: { lead | svg, title, onClick, disabled, cls } oder "-" für die Trennlinie. */
let pop = null;

export function closePop(now = false) {
  const p = pop; if (!p) return;
  pop = null; document.removeEventListener("keydown", p.key);
  if (now || calm()) { p.layer.remove(); return; }
  p.layer.classList.remove("on");
  setTimeout(() => p.layer.remove(), 200);
}
export function anchorMenu(anchor, items, { below } = {}) {
  closePop(true);
  const menu = el("div.pop-menu", { role: "menu" });
  for (const it of items) {
    if (it === "-") { menu.append(el("hr")); continue; }
    const b = el(`button${it.cls ? `.${it.cls}` : ""}`, { type: "button", role: "menuitem", disabled: it.disabled, html: `${icon(it.lead === "plus" ? "add" : it.lead)}<span></span>` });
    b.lastChild.textContent = it.title;
    b.addEventListener("click", () => { closePop(); it.onClick?.(); });
    menu.append(b);
  }
  const layer = el("div.pop", {}, menu);
  layer.addEventListener("pointerdown", (e) => { if (!menu.contains(e.target)) { e.preventDefault(); closePop(); } });
  const key = (e) => { if (e.key === "Escape") closePop(); };
  document.addEventListener("keydown", key);
  document.body.append(layer);
  /* Unterkante und linke Kante wie das Eingabefeld, damit das Menü genau über dem Plus sitzt */
  const box = (anchor.closest(".box") || anchor).getBoundingClientRect(), vv = window.visualViewport;
  const top = Math.max(box.bottom - menu.offsetHeight, (vv?.offsetTop || 0) + 12);
  menu.style.left = `${Math.max(box.left, 8)}px`; menu.style.top = `${top}px`;
  if (below) {   /* Kopfknopf: Menü klappt darunter auf, rechtsbündig */
    const a = anchor.getBoundingClientRect();
    layer.classList.add("below");
    menu.style.left = `${Math.max(a.right - menu.offsetWidth, 8)}px`; menu.style.top = `${a.top}px`;
  }
  pop = { layer, key };
  requestAnimationFrame(() => layer.classList.add("on"));
}
