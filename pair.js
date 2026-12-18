// Pairing the phone with the desktop app, shared by the phone app (pwa/) and the desktop app (electron/pair.cjs).
// The desktop posts its sync secret (see sync.js) to a throwaway ntfy.sh topic and the phone reads it. The phone never
// posts: ntfy.sh has refused messages sent from web pages since 16 Dec 2026. The message is encrypted with a key made
// from the 8-character code shown on the PC, so the relay only sees noise, and the topic name is a hash of the code.
(function (root) {
  const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   // no 0/O, 1/I/L
  const RELAY = 'https://ntfy.sh/';
  const subtle = () => globalThis.crypto.subtle;
  const enc = new TextEncoder();

  const b64u = (bytes) => {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64u = (str) => {
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  };

  /** "k7x2 qm9a" or "K7X2-QM9A" -> "K7X2QM9A"; null if it isn't a valid code. */
  function normalise(code) {
    const c = String(code || '').toUpperCase().replace(/[\s-]/g, '');
    return c.length === 8 && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
  }

  function newCode() {
    const r = globalThis.crypto.getRandomValues(new Uint8Array(8));
    return Array.from(r, (b) => ALPHABET[b % ALPHABET.length]).join('');
  }

  const show = (code) => code.slice(0, 4) + '-' + code.slice(4);

  async function topic(code) {
    const h = new Uint8Array(await subtle().digest('SHA-256', enc.encode('cricanalytica-topic:' + code)));
    return 'cricanalytica-pair-' + Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function key(code) {
    const base = await subtle().importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'PBKDF2', salt: enc.encode('cricanalytica-pair-v1'), iterations: 150000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function seal(code, obj) {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, await key(code), enc.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return b64u(out);
  }

  /** The message, or null if it wasn't sealed with this code (someone else's noise, or tampered with). */
  async function open(code, text) {
    try {
      const b = unb64u(String(text).trim());
      const pt = await subtle().decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await key(code), b.slice(12));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (_) { return null; }
  }

  async function post(code, obj) {
    const r = await fetch(RELAY + await topic(code), { method: 'POST', body: await seal(code, obj) });
    if (!r.ok) throw new Error('relay answered ' + r.status);
  }

  /** Every message of type `t` sealed with this code in the last 20 minutes, oldest first. */
  async function read(code, t) {
    const r = await fetch(RELAY + await topic(code) + '/json?poll=1&since=20m');
    if (!r.ok) throw new Error('relay answered ' + r.status);
    const out = [];
    for (const line of (await r.text()).split('\n')) {
      if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch (_) { continue; }
      if (m.event !== 'message' || !m.message) continue;
      const o = await open(code, m.message);
      if (o && o.t === t) out.push(o);
    }
    return out;
  }

  const api = { ALPHABET, normalise, newCode, show, topic, seal, open, post, read, b64u, unb64u };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CricPair = api;
})(typeof self !== 'undefined' ? self : this);
