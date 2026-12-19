// How the desktop app and the phone app swap data. Shared by the phone app (pwa/sync.js) and the desktop app
// (electron/sync.cjs): keep the two copies the same.
//
// Pairing hands the phone a long random secret (see pair.js). Everything is gzipped and sealed with AES-GCM using a
// key made from that secret, so wherever it's stored only ever holds noise. Two places:
//
// - ntfy.sh (read-only phones): the desktop posts the snapshot to a topic named from a hash of the secret, in pieces
//   small enough for one message each. ntfy.sh keeps it for about 12 hours, and refuses anything sent from a web page,
//   so the phone can only read.
// - A private GitHub repo (two-way): the desktop writes the snapshot to the file "snapshot"; the phone writes each
//   change it makes (a new bet, a settle, an edit, a delete) as its own file in "inbox/", which the desktop picks up,
//   applies and deletes. The repo and a token for it reach the phone inside the pairing message.
(function (root) {
  const RELAY = 'https://ntfy.sh/';
  const PIECE = 3600;                       // ntfy.sh turns bodies over 4096 bytes into attachments
  const subtle = () => globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const Pair = root.CricPair || (typeof require !== 'undefined' ? require('./pair.cjs') : null);

  const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const rand = (n) => Pair.b64u(globalThis.crypto.getRandomValues(new Uint8Array(n)));

  function newSecret() { return rand(32); }
  /** A short unique id, oldest first when sorted: for phone changes and bets made on the phone. */
  function newId(prefix) { return (prefix || '') + Date.now().toString(36) + rand(4); }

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

  /** Anything as sealed text (letters, digits, - and _). */
  async function seal(secret, obj) {
    const zipped = await through(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip'));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, await key(secret), zipped));
    const all = new Uint8Array(12 + ct.length);
    all.set(iv); all.set(ct, 12);
    return Pair.b64u(all);
  }

  /** Sealed text back to what was sealed, or null if it wasn't sealed with this secret. */
  async function open(secret, text) {
    try {
      const b = Pair.unb64u(text);
      const zipped = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await key(secret), b.slice(12)));
      return JSON.parse(new TextDecoder().decode(await through(zipped, new DecompressionStream('gzip'))));
    } catch (_) { return null; }
  }

  // ---------- ntfy.sh (read-only) ----------

  /** The snapshot as ntfy message bodies: "<id>.<piece>.<pieces>.<sealed text>". */
  async function pack(secret, obj) {
    const text = await seal(secret, obj);
    const id = Date.now().toString(36) + rand(3);
    const n = Math.ceil(text.length / PIECE);
    return Array.from({ length: n }, (_, i) => `${id}.${i}.${n}.${text.slice(i * PIECE, (i + 1) * PIECE)}`);
  }

  const unpack = (secret, pieces) => open(secret, pieces.join(''));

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

  // ---------- private GitHub repo (two-way) ----------

  let API = 'https://api.github.com/';
  /** Tests only: point the GitHub calls somewhere else. */
  function setApi(url) { API = url; }

  /** gh = { repo: "owner/name", token } */
  async function gh(g, method, path, body) {
    const url = API + 'repos/' + g.repo + '/contents/' + path + (method === 'GET' ? (path.includes('?') ? '&' : '?') + 't=' + Date.now() : '');
    const headers = { Authorization: 'Bearer ' + g.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404 && method === 'GET') return null;
    if (!r.ok) {
      const why = r.status === 401 ? 'the GitHub token was refused (expired or mistyped?)'
        : r.status === 403 ? 'the GitHub token can\'t write to that repo (it needs Contents: read and write)'
        : r.status === 404 ? 'GitHub can\'t find that repo with this token'
        : 'GitHub answered ' + r.status;
      const err = new Error(why); err.status = r.status; throw err;
    }
    return r.status === 204 ? {} : r.json();
  }
  const fromB64 = (s) => (typeof atob === 'function' ? atob(s.replace(/\s/g, '')) : Buffer.from(s, 'base64').toString('latin1'));
  const toB64 = (s) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'latin1').toString('base64'));

  async function ghRead(g, path) {
    const f = await gh(g, 'GET', path);
    return f && typeof f.content === 'string' ? { text: fromB64(f.content), sha: f.sha } : null;
  }

  /** Checks the token can see the repo: throws with a plain reason if not. (Writing is checked by the first snapshot.) */
  async function ghCheck(g) {
    const r = await fetch(API + 'repos/' + g.repo, { headers: { Authorization: 'Bearer ' + g.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (r.status === 401) throw new Error('the GitHub token was refused (expired or mistyped?)');
    if (!r.ok) throw new Error('GitHub can\'t find ' + g.repo + ' with this token (check the name, and that the token includes that repo)');
  }

  /** Desktop: replaces the snapshot. */
  async function ghPublish(secret, g, obj) {
    const text = await seal(secret, obj);
    for (let tries = 0; ; tries++) {
      const old = await gh(g, 'GET', 'snapshot');
      try {
        await gh(g, 'PUT', 'snapshot', { message: 'snapshot', content: toB64(text), ...(old && old.sha ? { sha: old.sha } : {}) });
        return;
      } catch (err) {
        if (err.status !== 409 || tries >= 2) throw err;   // someone wrote it between the read and the write
      }
    }
  }

  /** Phone: the snapshot, or null if there isn't one yet. */
  async function ghLatest(secret, g) {
    const f = await ghRead(g, 'snapshot');
    return f ? open(secret, f.text) : null;
  }

  /** Phone: sends one change ({ id, ... }) for the desktop to apply. */
  async function ghSend(secret, g, change) {
    await gh(g, 'PUT', 'inbox/' + change.id, { message: 'phone change', content: toB64(await seal(secret, change)) });
  }

  /** Desktop: the changes waiting, oldest first, as { change, path, sha } (change is null if it can't be opened). */
  async function ghInbox(secret, g) {
    const list = await gh(g, 'GET', 'inbox');
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const f of list.filter((x) => x.type === 'file').sort((a, b) => a.name.localeCompare(b.name))) {
      const got = await ghRead(g, f.path);
      out.push({ change: got ? await open(secret, got.text) : null, path: f.path, sha: f.sha });
    }
    return out;
  }

  /** Desktop: removes changes it has dealt with. */
  async function ghDone(g, items) {
    for (const it of items) {
      try { await gh(g, 'DELETE', it.path, { message: 'applied', sha: it.sha }); } catch (err) { if (err.status !== 404) throw err; }
    }
  }

  const api = { newSecret, newId, topic, seal, open, pack, unpack, publish, latest, setApi, ghCheck, ghPublish, ghLatest, ghSend, ghInbox, ghDone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CricSync = api;
})(typeof self !== 'undefined' ? self : this);
