// The read-only snapshot the desktop app sends to the phone: balances, bets and P/L, already worked out on the PC.
// Shared by the phone app (pwa/sync.js) and the desktop app (electron/sync.cjs): keep the two copies the same.
//
// Pairing hands the phone a long random secret (see pair.js). Each snapshot is gzipped, sealed with AES-GCM using a
// key made from that secret, and posted to an ntfy.sh topic named from a hash of it, in pieces small enough for one
// ntfy message each. The relay only ever sees noise, and keeps it for about 12 hours; the phone keeps its last copy.
(function (root) {
  const RELAY = 'https://ntfy.sh/';
  const PIECE = 3600;                       // ntfy.sh turns bodies over 4096 bytes into attachments
  const subtle = () => globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const Pair = root.CricPair || (typeof require !== 'undefined' ? require('./pair.cjs') : null);

  const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

  function newSecret() { return Pair.b64u(globalThis.crypto.getRandomValues(new Uint8Array(32))); }

  async function topic(secret) {
    const h = new Uint8Array(await subtle().digest('SHA-256', enc.encode('cricanalytica-sync:' + secret)));
    return 'cricanalytica-sync-' + hex(h.slice(0, 16));
  }

  async function key(secret) {
    const base = await subtle().importKey('raw', Pair.unb64u(secret), 'HKDF', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('cricanalytica-sync-v1'), info: enc.encode('snapshot') },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function through(bytes, stream) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await out.arrayBuffer());
  }

  /** The snapshot as ntfy message bodies: "<id>.<piece>.<pieces>.<sealed text>". */
  async function pack(secret, obj) {
    const zipped = await through(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip'));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, await key(secret), zipped));
    const all = new Uint8Array(12 + ct.length);
    all.set(iv); all.set(ct, 12);
    const text = Pair.b64u(all);
    const id = Date.now().toString(36) + Pair.b64u(globalThis.crypto.getRandomValues(new Uint8Array(3)));
    const n = Math.ceil(text.length / PIECE);
    return Array.from({ length: n }, (_, i) => `${id}.${i}.${n}.${text.slice(i * PIECE, (i + 1) * PIECE)}`);
  }

  /** The snapshot from its pieces, or null if they weren't sealed with this secret. */
  async function unpack(secret, pieces) {
    try {
      const b = Pair.unb64u(pieces.join(''));
      const zipped = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await key(secret), b.slice(12)));
      return JSON.parse(new TextDecoder().decode(await through(zipped, new DecompressionStream('gzip'))));
    } catch (_) { return null; }
  }

  async function publish(secret, obj) {
    const url = RELAY + await topic(secret);
    for (const body of await pack(secret, obj)) {
      const r = await fetch(url, { method: 'POST', body });
      if (!r.ok) throw new Error('relay answered ' + r.status);
    }
  }

  /** The newest complete snapshot the relay still holds, or null. */
  async function latest(secret) {
    const r = await fetch(RELAY + await topic(secret) + '/json?poll=1&since=all');
    if (!r.ok) throw new Error('relay answered ' + r.status);
    const sets = new Map();
    for (const line of (await r.text()).split('\n')) {
      if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch (_) { continue; }
      if (m.event !== 'message' || typeof m.message !== 'string') continue;
      const p = m.message.match(/^([A-Za-z0-9_-]+)\.(\d+)\.(\d+)\.([A-Za-z0-9_-]+)$/);
      if (!p) continue;
      const s = sets.get(p[1]) || { n: Number(p[3]), parts: [], time: 0 };
      s.parts[Number(p[2])] = p[4];
      s.time = Math.max(s.time, m.time || 0);
      sets.set(p[1], s);
    }
    const done = [...sets.values()].filter((s) => s.parts.filter(Boolean).length === s.n).sort((a, b) => b.time - a.time);
    for (const s of done) {
      const snap = await unpack(secret, s.parts);
      if (snap) return snap;
    }
    return null;
  }

  const api = { newSecret, topic, pack, unpack, publish, latest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CricSync = api;
})(typeof self !== 'undefined' ? self : this);
