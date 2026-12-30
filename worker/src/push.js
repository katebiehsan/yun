/* Web-Push ohne Bibliothek: VAPID (RFC 8292) und verschlüsselter Inhalt (RFC 8291, aes128gcm), nur mit WebCrypto.
   Das Schlüsselpaar entsteht beim ersten Gebrauch und bleibt im Speicher des Workers: es ist nichts einzurichten. */
const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };
const EC = { name: "ECDSA", namedCurve: "P-256" }, DH = { name: "ECDH", namedCurve: "P-256" };

export async function neueSchluessel() {
  const k = await crypto.subtle.generateKey(EC, true, ["sign", "verify"]);
  return { pub: b64u(await crypto.subtle.exportKey("raw", k.publicKey)), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
export async function verschluesseln(text, p256dh, auth) {
  const ua = un64(p256dh), eph = await crypto.subtle.generateKey(DH, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const peer = await crypto.subtle.importKey("raw", ua, DH, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, eph.privateKey, 256));
  const ikm = await hkdf(un64(auth), secret, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, body);
}
async function vapid(endpoint, keys, sub) {
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub })}`;
  const k = await crypto.subtle.importKey("jwk", keys.jwk, EC, false, ["sign"]);
  return `vapid t=${head}.${b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(head)))}, k=${keys.pub}`;
}
/* Gibt den HTTP-Status zurück; 404 und 410 heißen: dieses Gerät hat sich abgemeldet */
export async function sendePush(abo, keys, daten, sub) {
  const r = await fetch(abo.endpoint, { method: "POST", signal: AbortSignal.timeout(15000),
    headers: { authorization: await vapid(abo.endpoint, keys, sub), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "normal" },
    body: await verschluesseln(JSON.stringify(daten), abo.p256dh, abo.auth) });
  return r.status;
}
