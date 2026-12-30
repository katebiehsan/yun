/* Keine eigenen Kopfzeilen außer Content-Type: der Worker erlaubt im Browser nur authorization, content-type und x-yun-job (startJob in worker.js).
   OpenRouter: eine Anfrage mit Streaming (SSE), direkt oder über den eigenen Worker (worker.js).
   askBg: dieselbe Anfrage als Hintergrund-Auftrag beim Worker; läuft weiter, wenn die App schläft. */
import { orFetch, wFetch, startJob } from "./worker.js";

/* Gemeinsam für Streaming und Einzelantwort: Anfrage, Netzfehler und Fehlertexte stehen nur hier */
const WHY = { 401: "Schlüssel ungültig oder gelöscht.", 402: "Guthaben reicht nicht. Bei OpenRouter aufladen.", 429: "Zu viele Anfragen. Kurz warten.", 400: "Anfrage abgelehnt." };
const netError = () => Object.assign(new Error("Keine Verbindung zu OpenRouter. Netz prüfen."), { net: true });
const post = async (body, stream, signal) => {
  try {
    return await orFetch("chat/completions", {
      method: "POST", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, stream, usage: { include: true } }),
    });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw netError();
  }
};
const apiError = (status, m) => {
  const why = WHY[status] || `Fehler ${status || ""}.`;
  return Object.assign(new Error(m ? `${why} (${m})` : why), { status });
};
/* Fehler des Workers selbst (error als Text) und Fehler von OpenRouter (error.message) */
const failed = async (r) => {
  let j = null; try { j = await r.json(); } catch {}
  if (typeof j?.error === "string") return Object.assign(new Error(r.status === 401 ? "Der Worker lehnt den Token ab. In den Einstellungen neu eintragen." : `Worker: ${j.error}`), { status: r.status });
  return apiError(r.status, j?.error?.message || "");
};

const RETRY = new Set([408, 429, 500, 502, 503, 504]);
const pause = (ms, signal) => new Promise((ok, fail) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); fail(new DOMException("Abgebrochen", "AbortError")); }, { once: true });
});
/* Netzfehler, Überlastung oder Serverfehler vor dem ersten Zeichen: einmal leise mit demselben Modell neu versuchen */
const retrying = (once) => async function go(body, onChunk, signal, again = true, ...more) {
  try { return await once(body, onChunk, signal, ...more); }
  catch (e) {
    if (!again || e?.name === "AbortError" || signal?.aborted || e?.got || !(e?.net || RETRY.has(e?.status))) throw e;
    await pause(e?.status === 429 ? 2500 : 1200, signal);
    return go(body, onChunk, signal, false, ...more);
  }
};

/* Lesen mit Wecker: Beim Wechsel zwischen WLAN und Mobilfunk bleibt eine Verbindung manchmal offen, ohne dass je wieder etwas kommt.
   Nach "ms" ohne ein Byte gilt sie als tot ({ dead: true }), statt ewig „Denkt nach“ zu zeigen. */
const STILL = 30000;
const readOr = (reader, ms = STILL) => new Promise((ok, fail) => {
  const t = setTimeout(() => { reader.cancel().catch(() => {}); ok({ dead: true }); }, ms);
  reader.read().then((x) => { clearTimeout(t); ok(x); }, (e) => { clearTimeout(t); fail(e); });
});

/* Ein Stück vom Anbieter verarbeiten; Fehler im Stream abbrechen lassen */
function chunk(j, st, onChunk) {
  if (j.error) throw Object.assign(new Error(j.error.message || "Fehler vom Anbieter."), { status: Number(j.error.code) || 0, got: st.got });
  st.got = true;
  onChunk(j);
}

export const ask = retrying(async (body, onChunk, signal) => {
  const r = await post(body, true, signal);
  if (!r.ok) throw await failed(r);
  const reader = r.body.getReader(), dec = new TextDecoder(), st = { got: false };
  let buf = "", ended = false;
  for (;;) {
    let done, value, dead;
    try { ({ done, value, dead } = await readOr(reader)); }
    catch (e) { if (e?.name === "AbortError") throw e; throw Object.assign(new Error("Verbindung abgerissen."), { net: true, got: st.got }); }
    if (dead) throw Object.assign(new Error("Verbindung abgerissen."), { net: true, got: st.got });
    /* Sauber geschlossen, aber weder [DONE] noch finish_reason: die Antwort ist unvollständig und darf nicht als fertig gelten */
    if (done) { if (!ended) throw Object.assign(new Error("Verbindung abgerissen."), { net: true, got: st.got }); break; }
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const d = line.slice(5).trim();
      if (d === "[DONE]") return;
      let j; try { j = JSON.parse(d); } catch { continue; }
      if (j.choices?.[0]?.finish_reason) ended = true;
      chunk(j, st, onChunk);
    }
  }
});

/* Hintergrund-Auftrag beim Worker. Reißt die Verbindung ab (App im Hintergrund, Netz weg), verbindet askBg
   neu und holt ab der letzten Zeile weiter: es fehlt nichts und nichts kommt doppelt.
   onJob(id) meldet die Auftragsnummer, damit die App ihn nach einem Neustart wiederfindet (resumeJob). */
const visible = () => new Promise((ok) => {
  if (document.visibilityState === "visible") return ok();
  const f = () => { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange", f); ok(); } };
  document.addEventListener("visibilitychange", f);
});
export const askBg = retrying(async (body, onChunk, signal, onJob) => {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  onJob?.(id);
  return followJob(id, onChunk, signal, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, usage: { include: true } }) });
});
/* Einen laufenden oder fertigen Auftrag (wieder) lesen, ab Zeile "from" */
export function resumeJob(id, onChunk, signal, from = 0) { return followJob(id, onChunk, signal, null, from); }

async function followJob(id, onChunk, signal, start, from = 0) {
  const st = { got: false }, kill = () => { wFetch(`/job/${id}`, { method: "DELETE", keepalive: true }).catch(() => {}); };
  signal?.addEventListener("abort", kill, { once: true });
  let n = from, misses = 0;
  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
      let r;
      try {
        r = start ? await startJob(id, { ...start, signal }) : await wFetch(`/job/${id}?from=${n}`, { signal, cache: "no-store" });
        start = null;
      } catch (e) {
        if (e?.name === "AbortError") throw e;
        if (++misses > 6) throw Object.assign(netError(), { got: st.got });
        await visible(); await pause(Math.min(8000, 500 * 2 ** misses), signal); continue;
      }
      if (!r.ok) {
        if (r.status === 404 && st.got) throw Object.assign(new Error("Der Auftrag ist beim Worker nicht mehr da."), { got: true });
        throw Object.assign(await failed(r), { got: st.got });
      }
      const reader = r.body.getReader(), dec = new TextDecoder(), before = n;
      let buf = "", end = null, dead = false;
      try {
        for (;;) {
          const x = await readOr(reader), { done, value } = x;
          if (x.dead) { dead = true; break; }
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            if (!line) continue;
            let j; try { j = JSON.parse(line); } catch { n++; continue; }
            if (j.yun) { end = j; continue; }
            n++; chunk(j, st, onChunk);
          }
        }
      } catch (e) {
        if (e?.name === "AbortError" || signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
        if (e?.got !== undefined && !e.net) throw e;   /* Fehler vom Anbieter, kein Netzproblem */
      }
      if (dead) { misses = 0; await visible(); continue; }   /* der Auftrag läuft beim Worker weiter: neu verbinden, ab Zeile n */
      if (!end) {                                      /* Verbindung weg: ab Zeile n weiterlesen */
        if (n > before) misses = 0;
        if (++misses > 6) throw Object.assign(netError(), { got: st.got });
        await visible(); await pause(Math.min(8000, 250 * 2 ** misses), signal); continue;
      }
      if (end.state === "done") return;
      if (end.state === "stopped") throw new DOMException("Abgebrochen", "AbortError");
      throw Object.assign(end.status ? apiError(end.status, end.error || "") : new Error(end.error || "Fehler beim Worker."), { got: st.got, net: !end.status && !st.got });
    }
  } finally { signal?.removeEventListener("abort", kill); }
}

/* Eine Anfrage ohne Streaming, für Bilder: die Antwort kommt am Stück. */
export async function askOnce2(body, signal) {
  const r = await post(body, false, signal);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw apiError(r.ok ? Number(j.error?.code) || 0 : r.status, j.error?.message || "");
  return j;
}
