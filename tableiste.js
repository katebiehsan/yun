/* Tableiste wie in Claude (Aufnahmen vom 14./15.12.2026):
   Drücken lässt die Pille wachsen. Wischen zieht sie mit, sie streckt sich, die Symbole füllen sich darunter, darüber steht der Name.
   Halten öffnet über der Leiste ein Menü mit dem zuletzt Benutzten; hochziehen und loslassen wählt, das Menü wird zur Seite. */
import { el, icon } from "./ui.js";

const HOLD = 400, SLACK = 8, SETTLE = 380;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* items(name) → [{ icon, title, run(), add? }], von oben nach unten */
export function createTableiste(bar, items) {
  const host = bar.parentElement;
  let tabs = [];
  const lies = () => { tabs = [...bar.querySelectorAll("[data-tab]")].filter((b) => !b.hidden); };   /* „Tag“ lässt sich ein- und ausblenden */
  lies();
  let g = null, live = null, menu = null, eat = false;

  const currentIndex = () => tabs.findIndex((b) => b.hasAttribute("aria-current"));
  const under = (x, y) => document.elementFromPoint(x, y)?.closest(".tmenu button") || null;
  const local = (x) => x - bar.getBoundingClientRect().left;
  const tabAt = (x) => live.cx.reduce((best, c, i) => (Math.abs(c - x) < Math.abs(live.cx[best] - x) ? i : best), 0);

  /* Die bewegliche Pille samt gefüllter Kopie jedes Symbols; die ruhende Pille (CSS) ist solange aus */
  function lift(at, x) {
    drop();
    const cur = currentIndex(), w0 = parseFloat(getComputedStyle(tabs[at], "::before").width) || 68;
    const cx = tabs.map((b) => b.offsetLeft + b.offsetWidth / 2);
    const pill = el("i.tpill", { "aria-hidden": "true" });
    const copies = tabs.map((b) => {
      const base = b.querySelector(".ti"), copy = base.cloneNode(true), wrap = el("span.tcopy", { "aria-current": "true", "aria-hidden": "true" }, copy);
      b.append(wrap);
      return { base, copy, wrap };
    });
    const start = x ?? cx[at];
    live = { pill, copies, cx, w0, cur, held: at, scrub: false, label: null, x: start, lx: start, f: start, stretch: 0, t: 0, raf: 0, fill: tabs.map((_, i) => (i === cur ? 1 : 0)) };
    bar.prepend(pill);
    bar.classList.add("live");
    paint();
    if (!calm() && at !== cur) pill.animate([{ scale: .8, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 240, easing: "cubic-bezier(.3,1.35,.5,1)" });
    kick();
  }
  function paint() {
    const L = live, w = L.w0 * 1.18 + L.stretch;
    L.pill.style.width = `${w}px`;
    L.pill.style.transform = `translateX(${L.x - w / 2}px)`;
    if (L.label) L.label.style.transform = `translateX(${clamp(L.lx - L.label.offsetWidth / 2, 0, bar.clientWidth - L.label.offsetWidth)}px)`;
    L.copies.forEach(({ base, copy }, i) => {
      const p = L.fill[i], t = `translateY(${-p}px) scale(${1 + .12 * p})`;
      copy.style.opacity = p.toFixed(3);
      base.style.transform = copy.style.transform = L.scrub || i === L.held ? t : "";
    });
  }
  function kick() {
    if (live && !live.raf) { live.t = 0; live.raf = requestAnimationFrame(frame); }
  }
  function frame(now) {
    const L = live; if (!L) return;
    const dt = clamp(now - (L.t || now - 16), 1, 48), k = (tau) => (calm() ? 1 : 1 - Math.exp(-dt / tau));
    L.t = now;
    const before = L.x;
    L.x += (L.f - L.x) * k(45);
    L.lx += (L.x - L.lx) * k(50);
    L.stretch += (Math.min((Math.abs(L.x - before) / dt) * 26, 24) - L.stretch) * k(70);
    const step = L.cx[1] - L.cx[0];
    let moving = Math.abs(L.f - L.x) > .3 || L.stretch > .3;
    L.fill = L.fill.map((v, i) => {
      /* im Wischen zählt die Nähe zum Finger, beim Halten sind der gehaltene und der offene Bereich voll */
      const want = L.scrub ? clamp(1 - Math.abs(L.f - L.cx[i]) / step, 0, 1) : i === L.held || i === L.cur ? 1 : 0;
      const next = v + (want - v) * k(want > v ? 40 : 130);   /* hinter dem Finger klingt die Füllung nach */
      if (Math.abs(want - next) > .01) moving = true;
      return Math.abs(want - next) > .01 ? next : want;
    });
    paint();
    L.raf = moving || g ? requestAnimationFrame(frame) : 0;
  }

  /* Gleiten wie eine Linse: die vordere Kante eilt voraus, die hintere zieht nach, am Ziel federt sie kurz.
     Nur transform, damit es auch dann flüssig bleibt, wenn der neue Bereich gerade gezeichnet wird. */
  function glide(to) {
    const von = currentIndex(); if (calm() || von < 0) return false;
    lift(von);
    const L = live, a = L.cx[von], dx = L.cx[to] - a, w = L.w0;
    settle(to, true);
    if (live !== L) return true;
    const bild = (vorn, hinten, hoch, offset) => { const breit = w + Math.abs(dx) * (vorn - hinten), mitte = a + dx * (vorn + hinten) / 2; return { transform: `translateX(${mitte - w / 2}px) scale(${breit / w},${hoch})`, offset, easing: "cubic-bezier(.3,.1,.4,1)" }; };
    L.pill.animate([bild(0, 0, 1, 0), bild(.86, .42, .96, .26), bild(1.05, .95, 1.03, .56), bild(.99, 1.005, .99, .8), bild(1, 1, 1, 1)], { duration: SETTLE, fill: "backwards" });
    return true;
  }

  /* Pille rastet auf dem Ziel ein, danach übernimmt wieder die ruhende Pille an derselben Stelle */
  function settle(to, tipp) {
    const L = live; if (!L) return;
    cancelAnimationFrame(L.raf); L.raf = 0;
    const target = tabs[to], change = to !== L.cur;
    bar.classList.add("settle");
    L.pill.classList.add("settle");
    L.pill.style.width = `${L.w0}px`;
    L.pill.style.transform = `translateX(${L.cx[to] - L.w0 / 2}px)`;
    L.copies.forEach(({ base, copy }, i) => { copy.style.opacity = i === to ? "1" : "0"; base.style.transform = copy.style.transform = ""; });
    const label = L.label;
    if (label) { label.classList.remove("on"); setTimeout(() => label.remove(), 200); L.label = null; }
    tabs.forEach((b) => b.removeAttribute("aria-current"));
    /* Nach dem Wischen vorher markieren, damit sich das schon gefüllte Symbol nicht noch einmal neu aufbaut.
       Beim Tipp nicht: dann markiert views.js selbst und spielt dabei die Bewegung des Symbols */
    if (!tipp) target.setAttribute("aria-current", "page");
    if (change) { eat = false; target.click(); eat = true; }
    L.done = setTimeout(drop, calm() ? 0 : SETTLE);
  }
  function drop() {
    const L = live; if (!L) return;
    live = null;
    cancelAnimationFrame(L.raf); clearTimeout(L.done);
    if (!tabs.some((b) => b.hasAttribute("aria-current"))) tabs[L.cur]?.setAttribute("aria-current", "page");
    bar.classList.remove("live", "settle");
    L.copies.forEach(({ base, wrap }) => { base.style.transform = ""; wrap.remove(); });
    L.label?.remove();
    document.body.classList.remove("scrub");
    if (calm()) L.pill.remove(); else setTimeout(() => L.pill.remove(), 100);   /* die ruhende Pille blendet darüber ein */
  }

  function startScrub(e) {
    const x = local(e.clientX);
    if (!live) lift(g.at, g.at === currentIndex() ? undefined : x);
    const L = live;
    L.scrub = true;
    tabs.forEach((b) => b.removeAttribute("aria-current"));
    tabs[g.at].classList.remove("press");
    L.label = el("b.tlabel", { "aria-hidden": "true", text: tabs[tabAt(x)].getAttribute("aria-label") });
    bar.append(L.label);
    L.lx = L.x;
    paint();
    void L.label.offsetWidth; L.label.classList.add("on");
    document.body.classList.add("scrub");
  }
  function moveScrub(e) {
    const L = live, x = local(e.clientX), lo = L.cx[0], hi = L.cx[L.cx.length - 1];
    L.f = x < lo ? lo - (lo - x) * .25 : x > hi ? hi + (x - hi) * .25 : x;   /* über den Rand hinaus nur mit Widerstand */
    const name = tabs[tabAt(L.f)].getAttribute("aria-label");
    if (L.label && L.label.textContent !== name) L.label.textContent = name;
    kick();
  }

  function openMenu(at) {
    const list = items(tabs[at].dataset.tab);
    if (!list?.length) return false;
    if (!live || live.held !== at) lift(at);
    tabs[at].classList.remove("press");
    const scrim = el("div.tscrim"), box = el(`div.tmenu.${at < tabs.length / 2 ? "left" : "right"}`, { role: "menu", "aria-label": tabs[at].getAttribute("aria-label") });
    const rows = list.map((it) => {
      const b = el("button", { type: "button", role: "menuitem" },
        el(`i.tm-ic${it.add ? ".tm-add" : ""}`, { html: it.add ? `<i>${icon("plus")}</i>` : icon(it.icon) }), el("span", { text: it.title }));
      b.addEventListener("click", () => choose(it));
      return b;
    });
    box.append(...rows);
    host.append(scrim, box);
    bar.classList.add("up");
    box.style.bottom = `${host.clientHeight - bar.offsetTop + 10}px`;
    const r = box.getBoundingClientRect(), t = tabs[at].getBoundingClientRect();
    box.style.transformOrigin = `${t.left + t.width / 2 - r.left}px 100%`;   /* wächst aus dem gehaltenen Symbol */
    const key = (e) => { if (e.key === "Escape") closeMenu(); };
    scrim.addEventListener("pointerdown", (e) => { e.preventDefault(); closeMenu(); });
    scrim.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("keydown", key);
    menu = { scrim, box, rows, list, key };
    void box.offsetWidth;
    scrim.classList.add("on"); box.classList.add("on");
    return true;
  }
  function takeMenu() {
    const m = menu; menu = null;
    document.removeEventListener("keydown", m.key);
    return m;
  }
  function closeMenu() {
    if (!menu) return;
    const m = takeMenu();
    m.box.classList.remove("on"); m.box.classList.add("off"); m.scrim.classList.remove("on");
    m.box.inert = true; m.scrim.style.pointerEvents = "none";
    setTimeout(() => { m.box.remove(); m.scrim.remove(); if (!menu) bar.classList.remove("up"); }, calm() ? 0 : 200);
    if (live) settle(live.cur);
  }

  /* Gewählt: Inhalt des Menüs verblasst, die Fläche wächst zur ganzen Seite, dann erscheint das Ziel */
  function choose(it) {
    if (!menu) return;
    const m = takeMenu(), r = m.box.getBoundingClientRect();
    m.scrim.remove(); m.box.remove(); bar.classList.remove("up");
    drop();
    if (calm()) { it.run(); return; }
    const from = `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px round 28px)`;
    const sheet = el("div.tmorph", { "aria-hidden": "true" }), copy = m.box.cloneNode(true);
    copy.className = "tmenu on ghost";
    copy.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;bottom:auto;right:auto;width:${r.width}px`;
    sheet.style.clipPath = from;
    sheet.append(copy);
    document.body.append(sheet);
    document.body.classList.add("morph");
    copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 70, fill: "forwards" });
    const done = () => { sheet.remove(); document.body.classList.remove("morph"); };
    try { it.run(); } finally {   /* sofort im selben Tipp, damit ein Namensfeld die Tastatur öffnen darf */
      sheet.animate([{ clipPath: from, backgroundColor: "#3b3b3b" }, { clipPath: "inset(0px 0px 0px 0px round 0px)", backgroundColor: "#191919" }], { duration: 220, easing: "cubic-bezier(.23,1,.32,1)", fill: "forwards" })
        .finished.then(() => sheet.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished).then(done, done);
    }
  }

  function end() {
    clearTimeout(g.hold);
    tabs[g.at].classList.remove("press");
    removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", cancel);
    g = null;
  }
  function move(e) {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (menu) {
      if (Math.hypot(dx, dy) > SLACK) g.moved = true;
      const hit = under(e.clientX, e.clientY);
      menu.rows.forEach((b) => b.classList.toggle("hi", b === hit));
      return;
    }
    if (!g.scrub) {
      if (Math.abs(dx) < SLACK || Math.abs(dx) < Math.abs(dy)) return;
      g.scrub = true; eat = true;
      clearTimeout(g.hold);
      startScrub(e);
    }
    moveScrub(e);
  }
  function up(e) {
    if (!g || e.pointerId !== g.id) return;
    const s = g;
    end();
    if (menu) {
      const hit = under(e.clientX, e.clientY);
      if (hit) choose(menu.list[menu.rows.indexOf(hit)]);
      /* Losgelassen ohne Ziel: bleibt offen wie in iOS; nur wer hochgezogen und daneben losgelassen hat, schließt */
      else if (s.moved && e.clientY < bar.getBoundingClientRect().top) closeMenu();
    } else if (s.scrub) settle(tabAt(live.f));
    /* Tipp auf einen anderen Bereich: die Pille gleitet hinüber, der Klick danach ist damit schon erledigt */
    else if (s.at !== currentIndex() && document.elementFromPoint(e.clientX, e.clientY)?.closest("button[data-tab]") === tabs[s.at]) { if (glide(s.at)) eat = true; }
  }
  function cancel(e) {
    if (!g || e.pointerId !== g.id) return;
    end();
    if (menu) closeMenu(); else if (live) settle(live.cur);
  }

  bar.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button[data-tab]");   /* auch <body> trägt data-tab */
    if (g || e.button > 0) return;
    eat = false;
    if (menu) { closeMenu(); eat = true; return; }
    if (!b) return;
    drop(); lies();
    const at = tabs.indexOf(b);
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, at, scrub: false, moved: false };
    b.classList.add("press");
    g.hold = setTimeout(() => { if (openMenu(at)) eat = true; }, HOLD);
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", cancel);
  });
  /* Nach Wischen oder Halten darf der Klick danach nichts mehr auslösen */
  bar.addEventListener("click", (e) => { if (eat) { e.preventDefault(); e.stopImmediatePropagation(); eat = false; } }, true);
  bar.addEventListener("contextmenu", (e) => e.preventDefault());
  /* Nach dem Loslassen kommt der Klick sofort oder gar nicht: danach nichts mehr schlucken (Tastatur, Aufrufe aus dem Code) */
  for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => setTimeout(() => { if (!g) eat = false; }, 400));
  addEventListener("resize", () => { if (menu) closeMenu(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) return; if (g) end(); closeMenu(); drop(); });

  return { close: () => { closeMenu(); drop(); } };
}
