/* Vorlesen (Stimme des Geräts kostenlos, oder natürliche Stimme über OpenRouter) und Diktieren (Aufnahme mit Abschrift über OpenRouter, ohne Schlüssel Apples Spracherkennung). */
import { el, icon } from "./ui.js";
import { orFetch } from "./worker.js";

/* ---------- Vorlesen ---------- */
export const canSpeak = () => "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

/* cloud(): natürliche Stimme an? key(): OpenRouter-Schlüssel, onError(text): Meldung, wenn das Vorlesen scheitert */
const speech = { cloud: () => false, key: () => "", onError: () => {} };
export const configureSpeech = (o) => Object.assign(speech, o);
const TTS_MODEL = "microsoft/mai-voice-2.1-flash", TTS_VOICE = "de-DE-Mia:MAI-Voice-2.1-Flash";

/* Markdown, Code und Formelzeichen klingen vorgelesen unsinnig */
function speakable(text) {
  return String(text)
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .replace(/```[\s\S]*?(```|$)/g, "\nCode ausgelassen.\n")
    .replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g, " Formel. ")
    .replace(/\\\(([\s\S]*?)\\\)|\$(?!\s)([^$\n]*?[^$\s])\$(?!\d)/g, (_, a, b) => (a ?? b).replace(/\\[a-zA-Z]+|[{}\\]/g, " "))
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "Link")
    .replace(/^\s*\|?[\s|:-]*-{3,}[\s|:-]*$/gm, "")
    .replace(/^\s*(#{1,6}|>|[-*+•])\s+/gm, "")
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, "$1")
    .replace(/\*\*|__|`|(?<!\w)\*(?=\S)|(?<=\S)\*(?!\w)/g, "")
    .replace(/[ \t]*\|[ \t]*/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
/* Kurze Stücke: lange Texte bricht iOS sonst mittendrin ab */
function chunks(text, max = 220) {
  const out = [];
  for (const line of text.split("\n")) {
    let part = "";
    for (let piece of line.split(/(?<=[.!?:;])\s+/)) {
      while (piece.length > max) {
        const cut = Math.max(piece.lastIndexOf(", ", max), piece.lastIndexOf(" ", max));
        if (part) { out.push(part); part = ""; }
        const at = cut > 0 ? cut + 1 : max;
        out.push(piece.slice(0, at).trim()); piece = piece.slice(at).trim();
      }
      if (part && part.length + piece.length + 1 > max) { out.push(part); part = ""; }
      part = part ? `${part} ${piece}` : piece;
    }
    if (part.trim()) out.push(part.trim());
  }
  return out;
}

let reading = null;                  /* laufendes Vorlesen */
export function stopSpeaking() {
  const was = reading; reading = null;
  if (!was) return;
  was.stop?.();
  speechSynthesis.cancel();
  was.onState(false);
}
/* Beste installierte deutsche Stimme: Premium vor Erweitert vor Standard. Siri-Stimmen gibt iOS an Web-Apps nicht heraus. */
const tier = (v) => (/premium/i.test(`${v.name} ${v.voiceURI}`) ? 3 : /enhanced|erweitert/i.test(`${v.name} ${v.voiceURI}`) ? 2 : /compact|kompakt/i.test(v.voiceURI) ? 0 : 1);
function germanVoice() {
  const de = speechSynthesis.getVoices().filter((v) => /^de([-_]|$)/i.test(v.lang));
  const rank = (v) => tier(v) * 4 + (/de[-_]DE/i.test(v.lang) ? 2 : 0) + (v.default ? 1 : 0);
  return de.sort((a, b) => rank(b) - rank(a))[0] || null;
}
/* Ein Tipp startet, der nächste auf denselben Knopf stoppt */
export function toggleSpeak(id, text, onState) {
  const same = reading?.id === id;
  stopSpeaking();
  if (same) return;
  const cloud = speech.cloud() && !!speech.key();
  const parts = chunks(speakable(text), cloud ? 700 : 220);
  if (!parts.length) return;
  const job = { id, onState, utterance: null, stop: null };
  reading = job;
  onState(true);
  if (cloud) { cloudSpeak(job, parts); return; }
  const voice = germanVoice();
  const next = (i) => {
    if (reading !== job) return;
    if (i >= parts.length) { reading = null; onState(false); return; }
    const u = new SpeechSynthesisUtterance(parts[i]);
    u.lang = "de-DE"; if (voice) u.voice = voice;
    u.onend = () => next(i + 1);
    u.onerror = () => { if (reading === job) { reading = null; onState(false); } };
    job.utterance = u;               /* festhalten, sonst verschwindet das Ende-Ereignis */
    speechSynthesis.speak(u);
  };
  speechSynthesis.cancel();
  next(0);
}
/* Natürliche Stimme: Stück für Stück holen, das nächste schon laden, während das aktuelle spricht.
   Der Audio-Kontext entsteht im Tipp, sonst sperrt iOS die Wiedergabe. */
function cloudSpeak(job, parts) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx;
  try { ctx = new AC(); ctx.resume?.(); } catch { reading = null; job.onState(false); speech.onError("Vorlesen geht in diesem Browser nicht."); return; }
  const abort = new AbortController();
  let src = null;
  const close = () => { try { ctx.close(); } catch {} };
  job.stop = () => { abort.abort(); try { src?.stop(); } catch {} close(); };
  const fetchPart = async (input) => {
    const r = await orFetch("audio/speech", {
      method: "POST", signal: abort.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: TTS_MODEL, voice: TTS_VOICE, input, response_format: "mp3" }),
    });
    if (!r.ok) {
      let why = ""; try { why = (await r.json())?.error?.message || ""; } catch {}
      throw new Error({ 401: "Schlüssel ungültig.", 402: "Guthaben reicht nicht.", 429: "Zu viele Anfragen. Kurz warten." }[r.status] || `Vorlesen ging nicht (${r.status}). ${why}`.trim());
    }
    return ctx.decodeAudioData(await r.arrayBuffer());
  };
  (async () => {
    try {
      let next = fetchPart(parts[0]); next.catch(() => {});
      for (let i = 0; i < parts.length; i++) {
        const buf = await next;
        if (reading !== job) return;
        if (i + 1 < parts.length) { next = fetchPart(parts[i + 1]); next.catch(() => {}); }
        await new Promise((ok) => { src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.onended = ok; src.start(); });
      }
      if (reading === job) { reading = null; close(); job.onState(false); }
    } catch (e) {
      if (reading !== job) return;
      reading = null; close(); job.onState(false);
      if (e?.name !== "AbortError") speech.onError(e?.message || "Vorlesen ging nicht.");
    }
  })();
}
if (typeof addEventListener === "function") addEventListener("pagehide", stopSpeaking);

/* ---------- Diktieren ---------- */
const STT_MODEL = "openai/whisper-large-v3-turbo";
const MAX_SECONDS = 300;
const TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

const base64 = (blob) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => fail(r.error);
  r.readAsDataURL(blob);
});
/* Apples Spracherkennung: nur im Safari-Tab ohne Schlüssel, sie ist dort unzuverlässig. Scheitert sie einmal, merkt sich Yún das und nimmt danach mit Whisper auf. */
const APPLE_FLAG = "aql.dictApple";
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
/* Als Home-Bildschirm-App liefert Apples Erkennung auf dem iPhone keinen Text: dort gleich Whisper */
const standalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const appleBroken = () => { try { return localStorage.getItem(APPLE_FLAG) === "off"; } catch { return false; } };
const markAppleBroken = () => { try { localStorage.setItem(APPLE_FLAG, "off"); } catch {} };

/* app: { button, host, canvas, key(), needKey(), insert(text), submit(), onRec(an), cents(c), pegel?(0…1) } */
export function createDictation(app) {
  const { button, host, canvas } = app;
  let state = "idle", recorder = null, stream = null, started = 0, ticker = 0, hide = 0, abort = null, kept = null;
  let audio = null, analyser = null, raf = 0, levels = [], goAfter = false, shown = "";
  let sr = null, srText = "", srErr = "", srTimer = 0;
  /* Live-Abschreiben: die Aufnahme wird in Abschnitte geteilt (nach einer Sprechpause, spätestens nach 20 s); jeder fertige Abschnitt wird sofort abgeschrieben und erscheint im Feld */
  let recParts = [], segStart = 0, segHeard = false, voiceAt = 0, segTimer = 0, queue = Promise.resolve(), session = null, anyText = false, failed = null, wbuf = null;

  const release = () => {
    clearInterval(ticker); clearInterval(segTimer); cancelAnimationFrame(raf); raf = 0;
    stream?.getTracks().forEach((t) => t.stop()); stream = null; recorder = null;
    try { audio?.close(); } catch {}
    audio = null; analyser = null;
  };
  /* Aufnahme wie in Claude (aus dem Video gemessen): Striche 2,5 pt breit im Raster von 6 pt, rechts das Neueste, links wächst die Vergangenheit.
     Leise = kleine graue Punkte, Sprache = weiße Striche zwischen 6 und 26 pt; 15 Messungen pro Sekunde, dazwischen gleitet alles nach links */
  function showWave() {
    if (!canvas) return;
    levels = Array(Math.ceil((canvas.clientWidth || 260) / 6) + 2).fill(0);   /* von Anfang an eine volle Reihe Punkte, die Stimme wächst von rechts hinein */
    const g = canvas.getContext("2d"), EVERY = 1000 / 15, PITCH = 6, BW = 2.5, buf = analyser ? new Uint8Array(analyser.fftSize) : null;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = 0, smooth = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      if (!last) last = now - EVERY;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      const slots = Math.ceil(w / PITCH) + 2;
      if (now - last >= EVERY) {
        last = now - last > 4 * EVERY ? now : last + EVERY;
        let v = 0;
        if (analyser) {
          analyser.getByteTimeDomainData(buf);
          let sum = 0; for (const b of buf) { const d = (b - 128) / 128; sum += d * d; }
          v = Math.max(0, Math.min(1, (Math.sqrt(sum / buf.length) - 0.008) / 0.09)) ** 0.6;   /* Rauschen bleibt ein Punkt */
        }
        smooth = v > smooth ? smooth * 0.25 + v * 0.75 : smooth * 0.65 + v * 0.35;            /* Hüllkurve: Striche folgen einander weich */
        levels.push(smooth); app.pegel?.(smooth);
      }
      if (levels.length > slots) levels.splice(0, levels.length - slots);
      const frac = calm ? 0 : Math.min(1, (now - last) / EVERY);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const mid = h / 2, MIN = 6, MAXH = Math.min(26, h * .74);
      for (let i = 0; i < levels.length; i++) {
        const v = levels[i], x = w - (levels.length - i - 1 + (1 - frac)) * PITCH - BW;
        if (x < -PITCH || x > w) continue;
        if (v < 0.08) { g.fillStyle = "rgba(239,239,239,.5)"; g.beginPath(); g.arc(x + BW / 2, mid, BW / 2 + .25, 0, 7); g.fill(); continue; }
        const bh = MIN + v * (MAXH - MIN);
        g.fillStyle = "rgba(239,239,239,.96)";
        g.beginPath(); if (g.roundRect) g.roundRect(x, mid - bh / 2, BW, bh, BW / 2); else g.rect(x, mid - bh / 2, BW, bh); g.fill();
      }
    };
    raf = requestAnimationFrame(tick);
  }
  function mark() {
    const rec = state === "recording";
    button.setAttribute("aria-pressed", String(rec));
    button.setAttribute("aria-label", rec ? "Aufnahme beenden" : "Diktieren");
    button.disabled = state === "sending";   /* nicht schon beim Starten sperren: beim Halten liegt der Finger noch darauf */
    const key = rec ? "r" : state === "sending" ? "s" : "";
    if (shown !== key) { shown = key; app.onRec?.(!!key, key === "s"); }
  }
  function tip(text, { go, onGo, onX, long } = {}) {
    clearTimeout(hide);
    const box = el(`div.tip${long ? ".long" : ""}`, { role: "status" }, el("span", { text }));
    if (go) box.append(el("button.tip-go", { type: "button", text: go, onclick: onGo }));
    if (onX) box.append(el("button.tip-x", { type: "button", "aria-label": "Verwerfen", html: icon("xmark"), onclick: onX }));
    host.replaceChildren(box);
    return box.firstChild;
  }
  function idle() { state = "idle"; kept = null; clearTimeout(hide); host.replaceChildren(); mark(); }
  function fail(text, retry) {
    state = "idle"; mark();
    tip(text, { long: true, go: retry ? "Nochmal" : "", onGo: () => send(kept), onX: idle });
  }

  /* ---------- Apples Spracherkennung (kostenlos) ---------- */
  function appleFail() {
    markAppleBroken();
    fail("Apples Diktat geht in dieser App nicht. Tippe nochmal, dann nimmt Yún mit Whisper auf.");
  }
  function startApple() {
    stopSpeaking();
    let r;
    try { r = new (SR())(); } catch { appleFail(); return; }
    r.lang = "de-DE"; r.continuous = true; r.interimResults = true;   /* iOS meldet "final" nicht überall: der letzte Stand zählt */
    srText = ""; srErr = ""; sr = r; goAfter = false;
    state = "starting"; mark();
    r.onstart = () => {
      if (sr !== r) return;
      clearTimeout(srTimer);
      state = "recording"; started = Date.now(); mark();
      host.replaceChildren();
      showWave();                                   /* ohne Mikrofon-Pegel: nur die ruhige Punktreihe */
      ticker = setInterval(() => { if ((Date.now() - started) / 1000 >= MAX_SECONDS) finish(); }, 500);
    };
    r.onresult = (e) => { srText = Array.from(e.results, (x) => x[0]?.transcript || "").join(" ").replace(/\s+/g, " ").trim(); };
    r.onerror = (e) => { srErr = e.error || "error"; };
    r.onend = () => {
      if (sr !== r) return;
      sr = null; clearTimeout(srTimer); clearInterval(ticker); cancelAnimationFrame(raf); raf = 0;
      const err = srErr, text = srText.trim(), go = goAfter, started4 = state === "starting";
      if (err === "aborted") { idle(); return; }
      if (["service-not-allowed", "not-allowed", "language-not-supported"].includes(err) || (started4 && !text)) { state = "idle"; appleFail(); return; }
      if (err && err !== "no-speech" && !text) { fail("Diktieren ging nicht. Nutze das Mikrofon der Tastatur."); return; }
      state = "idle"; kept = null; mark();
      if (text) app.insert(text);
      if (text && go) app.submit?.();
      if (!text) { tip(`Nichts verstanden${err ? ` (${err})` : ""}`); hide = setTimeout(() => host.replaceChildren(), 4000); }
    };
    /* Manche iOS-Versionen melden weder Start noch Fehler: dann nach 4 Sekunden aufgeben */
    srTimer = setTimeout(() => { if (sr === r && state === "starting") { sr = null; try { r.abort(); } catch {} state = "idle"; appleFail(); } }, 4000);
    try { r.start(); } catch { sr = null; clearTimeout(srTimer); state = "idle"; appleFail(); }
  }

  /* Schläft der Audio-Kontext (iOS weckt ihn erst beim Loslassen), misst er nur Stille: dann gilt der Abschnitt als gesprochen */
  const misst = () => !!analyser && audio?.state === "running";
  function startSeg() {
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), ps = [];
    rec.ondataavailable = (e) => { if (e.data?.size) ps.push(e.data); };
    rec.start(1000);
    recorder = rec; recParts = ps; segStart = Date.now(); segHeard = false;
  }
  /* alle 150 ms: Sprache erkennen und den Abschnitt bei einer Pause (ab 4 s) oder nach 20 s schließen */
  function watch() {
    if (state !== "recording" || !recorder) return;
    const now = Date.now();
    if (analyser) {
      wbuf ||= new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(wbuf);
      let sum = 0; for (const b of wbuf) { const d = (b - 128) / 128; sum += d * d; }
      if (Math.sqrt(sum / wbuf.length) > 0.02) { segHeard = true; voiceAt = now; }
    }
    const len = now - segStart;
    if ((misst() && segHeard && len >= 4000 && now - voiceAt >= 700) || len >= 20000) cutSeg();
  }
  function cutSeg() {
    const old = recorder, ps = recParts, heard = segHeard || !misst(), secs = Math.max(1, Math.round((Date.now() - segStart) / 1000));
    if (!old || old.state === "inactive") return;
    try { startSeg(); } catch { return; }
    old.onstop = () => { if (heard) enqueue(new Blob(ps, { type: old.mimeType || ps[0]?.type || "audio/mp4" }), secs); };
    old.stop();
  }
  function enqueue(blob, seconds) {
    const sig = session?.signal; if (!sig) return;
    queue = queue.then(async () => {
      if (sig.aborted) return;
      try { const t = await stt(blob, sig); if (t && !sig.aborted) { anyText = true; app.insert(t); } }
      catch (e) { if (!sig.aborted) { failed = e; kept = { blob, seconds, go: false }; } }
    });
  }
  async function stt(blob, signal) {
    if (!blob.size) throw new Error("Die Aufnahme ist leer.");
    const t = blob.type, format = /webm/.test(t) ? "webm" : /ogg/.test(t) ? "ogg" : "m4a";
    const data = await base64(blob);
    let r;
    try {
      r = await orFetch("audio/transcriptions", {
        method: "POST", signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: STT_MODEL, input_audio: { data, format }, language: "de" }),
      });
    } catch {
      if (signal.aborted) return null;
      throw new Error("Keine Verbindung zum Abschreiben. Netz prüfen oder das Mikrofon der Tastatur nutzen.");
    }
    let j = null; try { j = await r.json(); } catch {}
    if (signal.aborted) return null;
    if (!r.ok || typeof j?.text !== "string") {
      const why = { 401: "Schlüssel ungültig.", 402: "Guthaben reicht nicht.", 429: "Zu viele Anfragen. Kurz warten." }[r.status] || `Abschreiben ging nicht (${r.status}).`;
      throw new Error(j?.error?.message ? `${why} ${j.error.message}` : why);
    }
    return j.text.trim();
  }
  let lauf = 0;
  async function start() {
    if (state !== "idle") return;
    const mein = ++lauf;
    if (!app.key() && SR() && !appleBroken() && !standalone()) { startApple(); return; }
    if (!app.key()) { app.needKey(); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { fail("Diktieren geht in diesem Browser nicht. Nutze das Mikrofon der Tastatur."); return; }
    stopSpeaking();
    state = "starting"; mark();
    /* Der Audio-Kontext muss im Tipp entstehen, sonst lässt iOS ihn nicht laufen */
    try { const AC = window.AudioContext || window.webkitAudioContext; audio = AC ? new AC() : null; audio?.resume?.(); } catch { audio = null; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (state !== "starting" || mein !== lauf) { s.getTracks().forEach((t) => t.stop()); return; }   /* inzwischen abgebrochen */
      stream = s; audio?.resume?.();   /* bei offenem Mikrofon darf iOS den Kontext auch ohne Tipp starten */
      if (audio) { try { const src = audio.createMediaStreamSource(stream); analyser = audio.createAnalyser(); analyser.fftSize = 512; src.connect(analyser); } catch { analyser = null; } }
      session = abort = new AbortController(); queue = Promise.resolve(); anyText = false; failed = null; wbuf = null;
      startSeg();
    } catch (e) {
      if (mein !== lauf || state !== "starting") return;
      release();
      fail(e?.name === "NotAllowedError" ? "Mikrofon nicht erlaubt. In den iOS-Einstellungen freigeben." : "Mikrofon nicht erreichbar. Nutze das Mikrofon der Tastatur.");
      return;
    }
    state = "recording"; started = Date.now(); mark();
    host.replaceChildren();
    showWave();
    voiceAt = Date.now(); segTimer = setInterval(watch, 150);
    ticker = setInterval(() => { if ((Date.now() - started) / 1000 >= MAX_SECONDS) finish(); }, 500);
  }
  function cancel() {
    lauf++;
    try { abort?.abort(); } catch {} abort = null;
    if (sr) { const r = sr; sr = null; clearTimeout(srTimer); try { r.abort(); } catch {} release(); idle(); return; }
    if (recorder && recorder.state !== "inactive") { recorder.onstop = null; recorder.stop(); }
    release(); idle();
  }
  function finish(go) {
    if (sr && state === "recording") {
      goAfter = go === true; state = "sending"; mark(); clearInterval(ticker);
      const r = sr; try { r.stop(); } catch {}
      setTimeout(() => { if (sr === r && state === "sending") { try { r.abort(); } catch {} sr = null; idle(); } }, 6000);
      return;
    }
    if (state !== "recording" || !recorder) return;
    goAfter = go === true;
    state = "sending"; mark();
    clearInterval(ticker); clearInterval(segTimer);
    const rec = recorder, ps = recParts, heard = segHeard || !misst(), sig = session, fin = goAfter, secs = Math.max(1, Math.round((Date.now() - segStart) / 1000));
    rec.onstop = () => {
      const blob = new Blob(ps, { type: rec.mimeType || ps[0]?.type || "audio/mp4" });
      release();
      if (heard) enqueue(blob, secs);
      queue = queue.then(() => {
        if (!sig || sig.aborted) return;
        if (failed) { const m = failed.message; failed = null; fail(m || "Abschreiben ging nicht.", true); return; }
        state = "idle"; kept = null; mark(); host.replaceChildren();
        if (!anyText) { tip("Nichts verstanden"); hide = setTimeout(() => host.replaceChildren(), 4000); }
        else if (fin) app.submit?.();
      });
    };
    if (rec.state === "inactive") rec.onstop(); else rec.stop();
  }
  async function send(audio) {
    if (!audio) return;
    kept = audio; state = "sending"; mark();
    abort = new AbortController();
    const mine = abort;
    try {
      const text = await stt(audio.blob, mine.signal);
      if (text === null || mine.signal.aborted) return;
      state = "idle"; kept = null; mark();
      if (text) app.insert(text);
      if (text && audio.go) app.submit?.();
      host.replaceChildren();
      if (!text) { tip("Nichts verstanden"); hide = setTimeout(() => host.replaceChildren(), 4000); }
    } catch (e) {
      if (!mine.signal.aborted) fail(e?.message || "Abschreiben ging nicht.", true);
    }
  }

  button.addEventListener("click", () => { if (state === "recording") finish(); else if (state === "idle") start(); });
  /* Wechselt die App in den Hintergrund, kappt iOS das Mikrofon: dann gleich abschreiben */
  document.addEventListener("visibilitychange", () => { if (document.hidden) finish(); });
  mark();
  return { start, finish, cancel, recording: () => state === "recording", busy: () => state === "sending", ruht: () => state === "idle",
    dauer: () => (state === "recording" ? Date.now() - started : 0), wecken: () => { if (audio?.state === "suspended") audio.resume?.(); } };
}
