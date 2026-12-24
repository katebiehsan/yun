/* Gespräch mit Werkzeugen: ruft das Modell, führt dessen Werkzeug-Aufrufe in der App aus und fragt erneut.
   Ohne passende Werkzeuge ist es ein ganz normaler Aufruf. */

/* Gestreamte Denk-Bausteine wieder zusammensetzen; Modelle mit Denken brauchen sie in der Folgerunde zurück */
function addDetail(list, d) {
  const last = list[list.length - 1];
  if (last && last.type === d.type && last.index === d.index) {
    for (const k of ["text", "summary", "data"]) if (typeof d[k] === "string") last[k] = (last[k] || "") + d[k];
    for (const k of ["signature", "format", "id"]) if (d[k]) last[k] = d[k];
  } else list.push({ ...d });
}

/* totals wird laufend gefüllt (cost in Dollar, completion_tokens, searches), auch wenn abgebrochen wird.
   tools: [{ def, run(args) → Text, quiet, last }]. Ruft das Modell nur "quiet"-Werkzeuge auf und hat schon
   geantwortet, entfällt die Folgerunde: sie würde nur alles noch einmal senden und kosten. "last" (PDF, Formular) beendet
   den Zug auch ohne Text. Scheitert ein Werkzeug, gibt es die Folgerunde immer, damit das Modell es richten kann.
   onWrite(name, zeichen): das Modell schreibt gerade am Aufruf (bei einem PDF der ganze Inhalt, das dauert). */
export async function converse({ ask, body, tools = [], totals, onChunk, onRound, onTool, onWrite, signal, maxRounds = 4 }) {
  const messages = [...body.messages];
  const server = body.tools || [];
  let own = tools;
  for (let round = 0; round < maxRounds; round++) {
    const calls = [], details = [];
    let text = "", usage = null;
    const all = [...server, ...own.map((t) => t.def)];
    const request = { ...body, messages, ...(all.length ? { tools: all } : {}) };
    if (own.length && round === maxRounds - 1) request.tool_choice = "none";
    const count = () => {
      if (!usage) return;
      if (typeof usage.cost === "number") totals.cost = (totals.cost || 0) + usage.cost;
      totals.completion_tokens = (totals.completion_tokens || 0) + (usage.completion_tokens || 0);
      totals.reasoning_tokens = (totals.reasoning_tokens || 0) + (usage.completion_tokens_details?.reasoning_tokens || 0);
      totals.searches = (totals.searches || 0) + (usage.server_tool_use_details?.web_search_requests ?? usage.server_tool_use?.web_search_requests ?? 0);
      usage = null;
    };
    try {
      await ask(request, (j) => {
        if (j.usage) usage = j.usage;
        const d = j.choices?.[0]?.delta || {};
        if (d.content) text += d.content;
        for (const x of d.reasoning_details || []) addDetail(details, x);
        for (const c of d.tool_calls || []) {
          const i = c.index ?? calls.length;
          const call = (calls[i] ||= { id: "", type: "function", function: { name: "", arguments: "" } });
          if (c.id) call.id = c.id;
          if (c.function?.name) call.function.name = c.function.name;
          if (c.function?.arguments) call.function.arguments += c.function.arguments;
          if (call.function.name) onWrite?.(call.function.name, call.function.arguments.length);
        }
        onChunk(j);
      }, signal);
    } catch (e) {
      /* Lehnt ein Anbieter die Werkzeuge ab, geht die Frage ohne sie raus */
      if (e?.status === 400 && own.length && round === 0 && !text) { own = []; round--; continue; }
      throw e;
    } finally { count(); }
    const mine = calls.filter((c) => c && own.some((t) => t.def.function.name === c.function.name));
    if (!mine.length || signal?.aborted) return;
    const toolOf = (c) => own.find((t) => t.def.function.name === c.function.name);
    let done = mine.every((c) => toolOf(c).quiet) && (!!text.trim() || mine.every((c) => toolOf(c).last));
    messages.push({ role: "assistant", content: text || null, tool_calls: mine, ...(details.length ? { reasoning_details: details } : {}) });
    /* Mehrere Aufrufe (Seiten lesen, Bilder, PDFs) laufen gleichzeitig; die Ergebnisse gehen in der Reihenfolge der Aufrufe zurück */
    const results = await Promise.all(mine.map(async (c) => {
      try { onTool?.(c.function.name, JSON.parse(c.function.arguments || "{}")); } catch {}
      try { return await toolOf(c).run(JSON.parse(c.function.arguments || "{}")); }
      catch (e) { done = false; return `Fehler: ${e?.message || e}`; }
    }));
    mine.forEach((c, i) => messages.push({ role: "tool", tool_call_id: c.id, content: String(results[i]) }));
    if (done) return;
    onRound?.();
  }
}
