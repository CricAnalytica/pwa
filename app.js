// CricAnalytica phone app: pair with the desktop app once, then show the read-only snapshot it sends
// (P/L, Stakebook and Dashboard). Every number is worked out on the PC (src/data/phone.ts); this only displays it.
(function () {
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const SECRET = 'cricanalytica-sync-secret';
  const SNAP = 'cricanalytica-snapshot';
  const PHONE_ID = 'cricanalytica-phone-id';
  const TAB = 'cricanalytica-tab';

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => undefined);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* full or private */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (_) { /* ignore */ } }
  };

  // ---------- formatting ----------
  const MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const num = (v, dp) => Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const gbp = (v, dp = 2) => (v < 0 ? '−£' : '£') + num(v, dp);
  const signed = (v, dp = 2) => (v >= 0 ? '+£' : '−£') + num(v, dp);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
  const roi = (p, s) => (s ? (p >= 0 ? '+' : '−') + Math.abs((p / s) * 100).toFixed(1) + '%' : '–');
  const day = (iso) => { const [, m, d] = iso.split('-').map(Number); return d + ' ' + MS[m - 1]; };
  const month = (k) => { const [y, m] = k.split('-').map(Number); return MS[m - 1] + ' ' + String(y).slice(2); };
  const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
  const ago = (iso) => {
    const d = new Date(iso), now = new Date();
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'today at ' + time;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'yesterday at ' + time;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' at ' + time;
  };

  // ---------- tiny DOM helpers ----------
  function h(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
    return e;
  }
  const SVG = 'http://www.w3.org/2000/svg';
  function s(tag, attrs) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    return e;
  }
  const card = (title, ...kids) => h('div', 'card', title ? h('h2', null, title) : null, ...kids);
  const tile = (k, v, sub, t) => h('div', 'tile', h('div', 'k', k), h('div', 'v' + (t ? ' ' + t : ''), v), sub ? h('div', 's', sub) : null);
  function chips(items, value, onPick) {
    const row = h('div', 'chips');
    for (const it of items) {
      const b = h('button', 'chip' + (it.value === value ? ' on' : ''), it.label);
      b.addEventListener('click', () => onPick(it.value));
      row.append(b);
    }
    return row;
  }
  function table(head, rows, numFrom = 1) {
    const t = h('table', 't');
    t.append(h('thead', null, h('tr', null, head.map((c, i) => h('th', i >= numFrom ? 'num' : '', c)))));
    const tb = h('tbody');
    rows.forEach((r) => tb.append(h('tr', r.muted ? 'muted' : '', r.cells.map((c, i) => h('td', i >= numFrom ? 'num' : '', c)))));
    t.append(tb);
    return h('div', 'tscroll', t);
  }
  const money = (v, dp = 0) => h('span', tone(v), signed(v, dp));

  // ---------- charts (plain SVG, sized by viewBox so they fit any phone) ----------
  function lineChart(points) {
    const W = 340, H = 170, L = 44, R = 8, T = 10, B = 22;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Running profit after each settled bet' });
    if (points.length < 2) { const t = s('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'lbl' }); t.textContent = 'Not enough settled bets yet'; svg.append(t); return svg; }
    const vals = points.map((p) => p[1]);
    let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    if (hi === lo) hi = lo + 1;
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const x = (i) => L + (i / (points.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    for (const v of ticks(lo, hi)) {
      svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' }));
      const t = s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'lbl' }); t.textContent = short(v); svg.append(t);
    }
    const d = points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ');
    const last = vals[vals.length - 1];
    svg.append(s('path', { d: d + ` L${x(points.length - 1).toFixed(1)} ${y(0).toFixed(1)} L${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`, class: 'area ' + (last >= 0 ? 'pos' : 'neg') }));
    svg.append(s('path', { d, class: 'ln ' + (last >= 0 ? 'pos' : 'neg') }));
    svg.append(s('circle', { cx: x(points.length - 1), cy: y(last), r: 3.5, class: 'dot ' + (last >= 0 ? 'pos' : 'neg') }));
    const a = s('text', { x: L, y: H - 5, class: 'lbl' }); a.textContent = day(points[0][0]); svg.append(a);
    const b = s('text', { x: W - R, y: H - 5, 'text-anchor': 'end', class: 'lbl' }); b.textContent = day(points[points.length - 1][0]); svg.append(b);
    return svg;
  }

  function barChart(rows) {
    const W = 340, H = 170, L = 44, R = 8, T = 10, B = 22;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Profit by month' });
    let lo = Math.min(0, ...rows.map((r) => r.p)), hi = Math.max(0, ...rows.map((r) => r.p));
    if (hi === lo) hi = lo + 1;
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    for (const v of ticks(lo, hi)) {
      svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' }));
      const t = s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'lbl' }); t.textContent = short(v); svg.append(t);
    }
    const slot = (W - L - R) / rows.length, bw = Math.min(26, slot * 0.66);
    rows.forEach((r, i) => {
      const cx = L + slot * (i + 0.5);
      const top = Math.min(y(r.p), y(0)), ht = Math.max(1, Math.abs(y(r.p) - y(0)));
      svg.append(s('rect', { x: cx - bw / 2, y: top, width: bw, height: ht, rx: 2, class: 'bar ' + (r.p >= 0 ? 'pos' : 'neg') }));
      if (rows.length <= 7 || (rows.length - 1 - i) % 2 === 0) {
        const t = s('text', { x: cx, y: H - 5, 'text-anchor': 'middle', class: 'lbl' }); t.textContent = month(r.k).split(' ')[0]; svg.append(t);
      }
    });
    return svg;
  }

  function ticks(lo, hi) {
    const raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => st >= raw) || raw;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
    return out;
  }
  const short = (v) => { const a = Math.abs(v); const t = a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.round(a)); return (v < 0 ? '−£' : '£') + t; };

  // ---------- screens ----------
  let snap = null;
  let tab = store.get(TAB) || 'pnl';
  let range = 'all';
  let betFilter = 'open';

  function render() {
    const v = $('view');
    v.textContent = '';
    if (!snap) {
      v.append(h('div', 'empty', h('b', null, 'Waiting for your PC'), h('p', null, 'Paired. The first copy arrives within a minute of CricAnalytica being open on your PC. Tap ↻ to check again.')));
      return;
    }
    if (snap.testData) v.append(h('div', 'testbar', 'Test data is on in the PC app, so these bets and accounts are made up.'));
    if (tab === 'pnl') pnlView(v);
    if (tab === 'book') bookView(v);
    if (tab === 'dash') dashView(v);
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  }

  function pnlView(v) {
    const k = snap.kpis[range === 'all' ? 'all' : range];
    v.append(chips([{ value: 'all', label: 'All time' }, { value: 'd90', label: '90 days' }, { value: 'd30', label: '30 days' }], range, (r) => { range = r; render(); }));
    v.append(h('div', 'hero',
      h('div', 'k', 'Profit'),
      h('div', 'big ' + tone(k.profit), signed(k.profit)),
      h('div', 's', k.bets ? `after commission · ${roi(k.profit, k.staked)} on ${gbp(k.staked, 0)} staked` : 'no settled bets in this period')));
    v.append(h('div', 'tiles',
      tile('Bets', String(k.bets), `${k.won} won`),
      tile('Strike rate', pct(k.won, k.decided), 'of bets with a result'),
      tile('Average odds', k.avgOdds ? k.avgOdds.toFixed(2) : '–', k.avgOdds ? `about a ${Math.round(100 / k.avgOdds)}% chance` : ''),
      tile('Biggest drop', gbp(k.drop, 0), 'peak to low')));

    // The line for a shorter period starts from zero at its first day.
    let pts = snap.pnl;
    if (range !== 'all') {
      const days = range === 'd90' ? 90 : 30;
      const from = new Date(snap.at); from.setDate(from.getDate() - days);
      const cut = from.toISOString().slice(0, 10);
      const before = pts.filter((p) => p[0] < cut);
      const base = before.length ? before[before.length - 1][1] : 0;
      pts = pts.filter((p) => p[0] >= cut).map((p) => [p[0], Math.round((p[1] - base) * 100) / 100]);
      if (pts.length) pts = [[pts[0][0], 0], ...pts];
    }
    v.append(card('Profit and loss over time', h('p', 'small', 'Running total after each settled bet, after commission.'), lineChart(pts)));
    if (range === 'all' && snap.months.length) v.append(card('Profit by month', barChart(snap.months)));
  }

  function bookView(v) {
    const t = snap.totals;
    v.append(h('div', 'hero',
      h('div', 'k', 'Bankroll'),
      h('div', 'big', gbp(t.bankroll)),
      h('div', 's', `${gbp(t.balance)} in accounts · ${gbp(t.open)} in open bets`)));
    if (snap.accounts.length) {
      const list = h('div', 'rows');
      snap.accounts.forEach((a) => list.append(h('div', 'row', h('span', 'name', a.name), h('span', 'right', h('b', null, gbp(a.balance)), a.open ? h('small', null, gbp(a.open, 0) + ' open') : null))));
      v.append(card('Accounts', list));
    }
    v.append(h('div', 'tiles three',
      tile('Paid in', gbp(t.paidIn, 0)), tile('Withdrawn', gbp(t.withdrawn, 0)), tile('Commission', gbp(t.commission, 0))));

    const settledShown = snap.bets.filter((b) => b.st !== 'open').length;
    const settledAll = snap.betCount - snap.openCount;
    if (betFilter === 'open' && !snap.openCount) betFilter = 'settled';
    const head = h('div', 'cardhead', h('h2', null, 'Bets'));
    const c = card(null, head, chips([
      { value: 'open', label: `Open (${snap.openCount})` }, { value: 'settled', label: 'Settled' }, { value: 'all', label: 'All' }
    ], betFilter, (f) => { betFilter = f; render(); }));
    const shown = snap.bets.filter((b) => betFilter === 'all' || (betFilter === 'open' ? b.st === 'open' : b.st !== 'open'));
    const list = h('div', 'bets');
    if (!shown.length) list.append(h('p', 'muted', betFilter === 'open' ? 'No open bets.' : 'No settled bets yet.'));
    shown.forEach((b) => {
      const opp = b.p === b.h ? 'v ' + b.a : b.p === b.a ? 'v ' + b.h : b.h + ' v ' + b.a;
      const right = b.st === 'open' ? h('span', 'tag open', 'Open') : b.st === 'void' ? h('span', 'tag', 'Void') : h('b', tone(b.pr), signed(b.pr));
      list.append(h('div', 'bet st-' + b.st,
        h('div', 'l1', h('b', 'pick', b.p), right),
        h('div', 'l2', `${opp} · ${b.c} · ${day(b.d)}`),
        h('div', 'l3', `${b.o.toFixed(2)} · ${gbp(b.s, b.s % 1 ? 2 : 0)} stake · ${b.acc} · grade ${b.g}`)));
    });
    c.append(list);
    if (betFilter !== 'open' && settledAll > settledShown) c.append(h('p', 'small', `Showing the latest ${settledShown} of ${settledAll} settled bets. The full list is on your PC.`));
    v.append(c);
  }

  function dashView(v) {
    const SMALL = 10;
    const grid = (title, label, rows, fmt) => card(title, rows.length ? table([label, 'Bets', 'Won', 'Profit', 'Return'],
      rows.map((r) => ({ muted: r.b < SMALL, cells: [fmt ? fmt(r.k) : r.k, r.b, r.w, money(r.p), roi(r.p, r.s)] }))) : h('p', 'muted', 'No settled bets yet.'));
    v.append(h('p', 'small lead', `All settled bets. Greyed rows have fewer than ${SMALL} bets, too few to read much into.`));
    v.append(grid('By competition', 'Competition', snap.comps));
    v.append(grid('By grade', 'Grade', snap.grades, (k) => 'Grade ' + k));
    v.append(grid('By odds', 'Odds', snap.odds));
    if (snap.months.length) v.append(grid('By month', 'Month', [...snap.months].reverse(), month));
    const unpair = h('button', 'link', 'Unpair this phone');
    unpair.addEventListener('click', () => {
      if (!confirm('Unpair this phone? It forgets the key and its saved copy. You can pair it again any time.')) return;
      store.del(SECRET); store.del(SNAP); snap = null; route();
    });
    v.append(h('div', 'foot', unpair));
  }

  // ---------- getting the snapshot ----------
  function setStatus(text, kind) { const st = $('status'); st.textContent = text; st.className = 'status' + (kind ? ' ' + kind : ''); }
  function showUpdated() {
    if (!snap) { setStatus(''); return; }
    const hours = (Date.now() - Date.parse(snap.at)) / 3600000;
    setStatus(`Updated ${ago(snap.at)} from your PC` + (hours > 12 ? '. Open CricAnalytica on the PC for newer figures.' : ''), hours > 12 ? 'old' : '');
  }

  let checking = false;
  async function check() {
    const secret = store.get(SECRET);
    if (!secret || checking) return;
    checking = true;
    $('refresh').classList.add('spin');
    try {
      const got = await CricSync.latest(secret);
      if (got && got.v === 1 && (!snap || got.at > snap.at)) {
        snap = got;
        store.set(SNAP, JSON.stringify(got));
        render();
      }
      showUpdated();
    } catch (_) {
      showUpdated();
      setStatus(($('status').textContent ? $('status').textContent + ' · ' : '') + 'Offline: showing the saved copy.', 'old');
    } finally {
      checking = false;
      $('refresh').classList.remove('spin');
    }
  }

  function route() {
    const paired = !!store.get(SECRET);
    $('pair').hidden = paired;
    $('app').hidden = !paired;
    $('tabs').hidden = !paired;
    $('refresh').hidden = !paired;
    $('hstip').hidden = !(isIOS && !standalone);
    if (!paired) return;
    try { snap = JSON.parse(store.get(SNAP) || 'null'); } catch (_) { snap = null; }
    render();
    showUpdated();
    check();
  }

  // ---------- pairing ----------
  const msg = (text, kind) => { const m = $('pairmsg'); m.textContent = text; m.className = 'msg' + (kind ? ' ' + kind : ''); };
  $('code').addEventListener('input', (e) => {
    const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    e.target.value = raw.length > 4 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw;
  });
  $('pairform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = CricPair.normalise($('code').value);
    if (!code) { msg('The code is 8 letters and numbers, like K7X2-QM9A.', 'bad'); return; }
    const btn = $('pairbtn');
    btn.disabled = true;
    try {
      msg('Finding your PC…');
      const offers = await CricPair.read(code, 'sync');
      const offer = offers[offers.length - 1];
      if (!offer || !offer.secret) { msg('No PC is waiting with that code. Check it, and that "Pair a phone" is open on the PC (a code lasts 15 minutes).', 'bad'); return; }
      let id = store.get(PHONE_ID);
      if (!id) { id = CricPair.b64u(crypto.getRandomValues(new Uint8Array(9))); store.set(PHONE_ID, id); }
      const name = /iPad/.test(ua) ? 'iPad' : isIOS ? 'iPhone' : /Android/.test(ua) ? 'Android phone' : 'Phone';
      await CricPair.post(code, { t: 'joined', name, id });
      store.set(SECRET, offer.secret);
      store.del(SNAP);
      $('code').value = '';
      msg('');
      route();
      // The PC sends its first copy as soon as it sees the phone; look again a few times while it does.
      for (let i = 0; i < 6 && !snap; i++) { await sleep(5000); await check(); }
    } catch (err) {
      msg('Something went wrong: ' + (err && err.message ? err.message : err), 'bad');
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- tabs and refresh ----------
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab; store.set(TAB, tab); render(); window.scrollTo(0, 0);
  }));
  $('refresh').addEventListener('click', () => check());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && store.get(SECRET)) check(); });

  route();
})();
