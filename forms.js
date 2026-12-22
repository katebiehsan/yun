/* Ausfüllbare Formulare als PDF. Das Modell liefert nur die Felder, Yún legt sie im festen Design aus (A4, 20 mm Rand, Inter).
   Die Bibliotheken (pdf-lib, fontkit) laden erst beim ersten Formular. Text in den Feldern ist Helvetica, weil Inter dort nicht zuverlässig ist. */
const dir = (f) => new URL(`vendor/${f}`, document.baseURI).href;
const INK = [0.09, 0.09, 0.09], GREY = [0.435, 0.435, 0.435], HINT = [0.56, 0.56, 0.56], LINE = [0.886, 0.886, 0.886], FIELD = [0.78, 0.78, 0.78], SURFACE = [0.973, 0.973, 0.973];
const W = 595.28, H = 841.89, M = 57, CW = W - 2 * M, BOTTOM = 64, GAP = 16;

const scripts = {};
const script = (src) => (scripts[src] ||= new Promise((ok, fail) => {
  const s = document.createElement("script");
  s.src = src; s.onload = ok;
  s.onerror = () => { delete scripts[src]; s.remove(); fail(new Error("Der Formular-Baustein ließ sich nicht laden. Netz prüfen und nochmal tippen.")); };
  document.head.append(s);
}));
async function libs() {
  if (!window.PDFLib) await script("vendor/pdflib/pdf-lib.min.js");
  if (!window.fontkit) await script("vendor/pdflib/fontkit.umd.min.js");
  return window.PDFLib;
}
const bytes = async (f) => { const r = await fetch(dir(`pdfmake/${f}`)); if (!r.ok) throw new Error("Schrift ließ sich nicht laden."); return r.arrayBuffer(); };
const today = () => new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

const TYPES = ["text", "zahl", "datum", "mehrzeilig", "ankreuzen", "auswahl", "unterschrift"];
/* Modell-Eingabe prüfen und glätten: nichts davon darf das PDF zum Absturz bringen */
function cleanSpec(spec) {
  const str = (v, n) => String(v ?? "").replace(/\p{Extended_Pictographic}️?/gu, "").replace(/\s+/g, " ").trim().slice(0, n);
  const sections = (Array.isArray(spec?.abschnitte) ? spec.abschnitte : []).slice(0, 12).map((s) => ({
    title: str(s?.titel, 80),
    fields: (Array.isArray(s?.felder) ? s.felder : []).slice(0, 40).map((f) => {
      const typ = TYPES.includes(f?.typ) ? f.typ : "text";
      return { typ, label: str(f?.label, 90) || (typ === "unterschrift" ? "Unterschrift" : "Feld"), half: !!f?.halbe_breite && !["mehrzeilig", "unterschrift"].includes(typ), options: (Array.isArray(f?.optionen) ? f.optionen : []).map((o) => str(o, 60)).filter(Boolean).slice(0, 20) };
    }),
  })).filter((s) => s.fields.length);
  if (!sections.length) throw new Error("Das Formular hat keine Felder.");
  return { title: str(spec?.titel, 90) || "Formular", intro: str(spec?.einleitung, 600), sections };
}

export async function buildForm(rawSpec) {
  const spec = cleanSpec(rawSpec), L = await libs();
  const { PDFDocument, rgb, StandardFonts } = L, col = (c) => rgb(c[0], c[1], c[2]);
  const doc = await PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  doc.setTitle(spec.title); doc.setCreator("Yún");
  const [reg, bold] = await Promise.all([doc.embedFont(await bytes("Inter-Regular.ttf"), { subset: false }), doc.embedFont(await bytes("Inter-SemiBold.ttf"), { subset: false })]);
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();
  /* Zeichen, die die Schrift nicht kennt, ersetzen statt abzustürzen */
  const fit = (font) => { const ok = new Set(font.getCharacterSet()); return (t) => Array.from(String(t)).map((c) => (ok.has(c.codePointAt(0)) ? c : c === " " ? " " : "?")).join(""); };
  const fr = fit(reg), fb = fit(bold), fh = fit(helv);
  const cut = (font, size, t, w) => { let s = t; while (s.length > 1 && font.widthOfTextAtSize(s, size) > w) s = s.slice(0, -1); return s === t ? t : `${s.trimEnd()}…`; };
  const wrap = (font, size, text, w) => {
    const out = []; let line = "";
    for (const word of text.split(" ")) { const t = line ? `${line} ${word}` : word; if (font.widthOfTextAtSize(t, size) > w && line) { out.push(line); line = word; } else line = t; }
    if (line) out.push(line); return out;
  };

  let page, y, n = 0, id = 0;
  const newPage = () => {
    page = doc.addPage([W, H]); y = H - M;
    if (doc.getPageCount() > 1) { page.drawText(fr(cut(reg, 8, spec.title, CW)), { x: M, y: H - 34, size: 8, font: reg, color: col(GREY) }); }
  };
  const room = (h) => { if (y - h < BOTTOM) newPage(); };
  const name = (label) => `${++id}_${label.replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g, "_").slice(0, 30)}`;

  newPage();
  page.drawText(fb(spec.title), { x: M, y: y - 20, size: 20, font: bold, color: col(INK) }); y -= 36;
  if (spec.intro) { for (const l of wrap(reg, 10, fr(spec.intro), CW)) { page.drawText(l, { x: M, y: y - 10, size: 10, font: reg, color: col(GREY) }); y -= 14; } y -= 4; }
  y -= 8;

  const label = (x, w, text) => page.drawText(fr(cut(reg, 8.5, text, w)), { x, y: y - 9, size: 8.5, font: reg, color: col(GREY) });
  const box = { borderColor: col(FIELD), borderWidth: 0.75, backgroundColor: rgb(1, 1, 1) };

  /* Ein Feld an Position (x, w), die Oberkante steht bei y. Gibt die belegte Höhe zurück. */
  function put(f, x, w) {
    if (f.typ === "ankreuzen") {
      const c = form.createCheckBox(name(f.label));
      c.addToPage(page, { x, y: y - 14, width: 12, height: 12, ...box }); c.uncheck();
      const lines = wrap(reg, 10, fr(f.label), w - 20);
      lines.forEach((l, i) => page.drawText(l, { x: x + 20, y: y - 11 - i * 13, size: 10, font: reg, color: col(INK) }));
      return Math.max(18, lines.length * 13 + 5);
    }
    if (f.typ === "unterschrift") {
      page.drawLine({ start: { x, y: y - 38 }, end: { x: x + w, y: y - 38 }, thickness: 0.75, color: col(FIELD) });
      page.drawText(fr(cut(reg, 8.5, f.label, w)), { x, y: y - 50, size: 8.5, font: reg, color: col(GREY) });
      return 56;
    }
    label(x, w, f.label);
    const top = y - 14, h = f.typ === "mehrzeilig" ? 64 : 22;
    if (f.typ === "auswahl" && f.options.length) {
      const d = form.createDropdown(name(f.label)); d.addOptions(f.options.map(fh));
      d.addToPage(page, { x, y: top - h, width: w, height: h, font: helv, textColor: col(INK), ...box }); d.setFontSize(10);
    } else {
      const t = form.createTextField(name(f.label));
      if (f.typ === "mehrzeilig") t.enableMultiline();
      t.addToPage(page, { x, y: top - h, width: w, height: h, font: helv, textColor: col(INK), ...box }); t.setFontSize(10);
    }
    return 14 + h + 6;
  }

  for (const s of spec.sections) {
    room(60);
    y -= 6;
    page.drawText(fb(s.title || " "), { x: M, y: y - 12, size: 12, font: bold, color: col(INK) }); y -= 18;
    page.drawLine({ start: { x: M, y }, end: { x: M + CW, y }, thickness: 0.75, color: col(LINE) }); y -= 10;
    for (let i = 0; i < s.fields.length; i++) {
      const f = s.fields[i], next = s.fields[i + 1];
      if (f.half && next?.half) {
        const w = (CW - GAP) / 2; room(46);
        const a = put(f, M, w), b = put(next, M + w + GAP, w);
        y -= Math.max(a, b); i++;
      } else { room(f.typ === "mehrzeilig" ? 90 : f.typ === "unterschrift" ? 60 : 46); y -= put(f, M, f.half ? (CW - GAP) / 2 : CW); }
    }
    y -= 8;
  }

  form.updateFieldAppearances(helv);
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(`Stand: ${today()}`, { x: M, y: 30, size: 8, font: reg, color: col(HINT) });
    const t = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(t, { x: W - M - reg.widthOfTextAtSize(t, 8), y: 30, size: 8, font: reg, color: col(HINT) });
  });
  const out = await doc.save();
  return new Blob([out], { type: "application/pdf" });
}

/* Werkzeug für das Modell */
export function formTool(onMade) {
  return {
    quiet: true, last: true,
    def: { type: "function", function: {
      name: "formular_erstellen",
      description: "Erstellt ein AUSFÜLLBARES Formular als PDF (Textfelder, Ankreuzfelder, Auswahllisten, Unterschriftszeile), zum Beispiel für Betriebsvorlagen, Protokolle, Anträge oder Checklisten. Nur aufrufen, wenn der Nutzer ein Formular oder eine Vorlage zum Ausfüllen will. Für normale Texte stattdessen pdf_erstellen nehmen. Schreib VOR dem Aufruf, was du dem Nutzer sagen willst; danach kommst du nicht mehr zu Wort. Das PDF erscheint unter deiner Antwort.",
      parameters: { type: "object", properties: {
        titel: { type: "string", description: "Titel des Formulars, kurz" },
        einleitung: { type: "string", description: "Optional: ein bis zwei Sätze, wofür das Formular ist" },
        abschnitte: { type: "array", description: "Abschnitte in der Reihenfolge des Formulars", items: { type: "object", properties: {
          titel: { type: "string" },
          felder: { type: "array", items: { type: "object", properties: {
            label: { type: "string", description: "Beschriftung des Felds" },
            typ: { type: "string", enum: TYPES, description: "text, zahl, datum, mehrzeilig, ankreuzen, auswahl (mit optionen) oder unterschrift" },
            optionen: { type: "array", items: { type: "string" }, description: "Nur für auswahl" },
            halbe_breite: { type: "boolean", description: "true: zwei aufeinanderfolgende Felder stehen nebeneinander (kurze Felder wie Datum, PLZ, Betrag)" },
          }, required: ["label", "typ"] } },
        }, required: ["titel", "felder"] } },
      }, required: ["titel", "abschnitte"] },
    } },
    run: (args) => {
      const spec = cleanSpec(args);   /* wirft, wenn nichts Brauchbares drin ist */
      onMade({ title: spec.title, form: args });
      return `Formular „${spec.title}“ ist erstellt und liegt unter der Antwort bereit.`;
    },
  };
}
