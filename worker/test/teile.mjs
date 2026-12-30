/* Prüft Zeitplan (Sommerzeit!) und Push-Verschlüsselung ohne Worker: node test/teile.mjs */
import { naechster, okZone } from "../src/zeit.js"; import { neueSchluessel, sendePush, un64, b64u } from "../src/push.js";
let fail = 0; const ok = (c, m) => { console.log((c ? "  ok   " : "  FEHL ") + m); if (!c) fail++; };
const TZ = "Europe/Berlin", u = (s) => Date.parse(s), iso = (t) => t && new Date(t).toISOString();
const taeglich = { art: "tage", zeit: "08:00", tage: [] };
ok(iso(naechster(taeglich, TZ, u("2026-12-30T06:00:00Z"))) === "2026-12-30T07:00:00.000Z", "täglich 8 Uhr, vorher: heute");
ok(iso(naechster(taeglich, TZ, u("2026-12-30T07:00:00Z"))) === "2026-12-31T07:00:00.000Z", "genau um 8 Uhr: morgen, nicht zweimal");
ok(iso(naechster(taeglich, TZ, u("2027-03-27T12:00:00Z"))) === "2027-03-28T06:00:00.000Z", "Beginn der Sommerzeit: weiter 8 Uhr Ortszeit");
ok(iso(naechster(taeglich, TZ, u("2027-10-30T12:00:00Z"))) === "2027-10-31T07:00:00.000Z", "Ende der Sommerzeit: weiter 8 Uhr Ortszeit");
ok(iso(naechster({ art: "tage", zeit: "23:30", tage: [1] }, TZ, u("2026-12-30T10:00:00Z"))) === "2027-01-04T22:30:00.000Z", "montags 23:30 über den Jahreswechsel");
ok(naechster({ art: "einmal", datum: "2026-12-29", zeit: "10:00" }, TZ, u("2026-12-30T10:00:00Z")) === null && iso(naechster({ art: "einmal", datum: "2027-01-01", zeit: "09:15" }, TZ, u("2026-12-30T10:00:00Z"))) === "2027-01-01T08:15:00.000Z", "einmalig: Vergangenes entfällt");
ok(naechster({ art: "jetzt" }, TZ, 1) === null && naechster({ art: "stunden", alle: 3 }, TZ, 0) === 3 * 3600e3 && okZone(TZ) && !okZone("Mond"), "sofort, alle 3 Stunden, Zeitzone");
/* Empfänger nachstellen: entschlüsseln wie ein Browser, Unterschrift prüfen */
const keys = await neueSchluessel(), ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), pub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
let got; globalThis.fetch = async (url, o) => { got = { url, ...o }; return { status: 201 }; };
const st = await sendePush({ endpoint: "https://web.push.apple.com/abc", p256dh: b64u(pub), auth: b64u(auth) }, keys, { titel: "Grüße", text: "Neues für dich" }, "https://katebiehsan.github.io");
const b = got.body, salt = b.slice(0, 16), len = b[20], as = b.slice(21, 21 + len), ct = b.slice(21 + len), e = new TextEncoder(), cat = (...a) => Uint8Array.from(a.flatMap((x) => [...x]));
const hk = async (s, i, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info }, await crypto.subtle.importKey("raw", i, "HKDF", false, ["deriveBits"]), n * 8));
const sec = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", as, { name: "ECDH", namedCurve: "P-256" }, false, []) }, ua.privateKey, 256));
const ikm = await hk(auth, sec, cat(e.encode("WebPush: info\0"), pub, as), 32), cek = await hk(salt, ikm, e.encode("Content-Encoding: aes128gcm\0"), 16), iv = await hk(salt, ikm, e.encode("Content-Encoding: nonce\0"), 12);
const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
ok(st === 201 && plain.at(-1) === 2 && JSON.parse(new TextDecoder().decode(plain.slice(0, -1))).titel === "Grüße", "Push: Gegenseite kann den Text entschlüsseln");
const [, h, p, s, k] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(got.headers.authorization), v = await crypto.subtle.importKey("raw", un64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, v, un64(s), e.encode(`${h}.${p}`)) && JSON.parse(new TextDecoder().decode(un64(p))).aud === "https://web.push.apple.com", "Push: Unterschrift und Empfänger stimmen");
console.log(fail ? `${fail} Fehler` : "Ergebnis: alles in Ordnung"); process.exit(fail ? 1 : 0);
