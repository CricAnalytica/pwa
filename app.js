// CricAnalytica phone app: pair with the desktop app once, then show the snapshot it sends (P/L, Stakebook and
// Dashboard) and the Predictor (predict.js). Every number is worked out on the PC (src/data/phone.ts); this only displays it. When the PC has a
// private GitHub repo set up, bets can also be logged, settled, edited and deleted here: each change goes to the repo,
// the PC applies it (src/data/phoneOps.ts) and sends back a fresh snapshot saying how it went.
(function () {
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const SECRET = 'cricanalytica-sync-secret';
  const SNAP = 'cricanalytica-snapshot';
  const TAB = 'cricanalytica-tab';
  const GH = 'cricanalytica-github';         // { repo, token } from pairing, when the PC has two-way set up
  const OUTBOX = 'cricanalytica-outbox';     // [{ change, sent }]: changes the PC hasn't confirmed yet
  const REFUSED = 'cricanalytica-refused';   // [{ what, why }]: changes the PC turned down, until dismissed

  const VERSION = '2.7.1';                   // change CACHE in sw.js with it

  // Keeps itself up to date: looks for a new version when opened, when you come back to it and every half hour, then loads it as
  // soon as nothing would be lost by it (not with a form open, a code being typed, or on the Predictor).
  let newVersion = false;
  function loadNew() {
    if (newVersion && tab !== 'pred' && !document.querySelector('.sheet-back') && !$('code').value && !checking) { newVersion = false; location.reload(); }
  }
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;      // the very first install isn't an update
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { newVersion = true; loadNew(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      const look = () => reg.update().catch(() => undefined);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { look(); loadNew(); } });
      setInterval(look, 30 * 60000);
    }).catch(() => undefined);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* full or private */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (_) { /* ignore */ } }
  };

  const getJSON = (k, d) => { try { return JSON.parse(store.get(k) || 'null') ?? d; } catch (_) { return d; } };
  const setJSON = (k, v) => store.set(k, JSON.stringify(v));

  // ---------- formatting ----------
  const MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const num = (v, dp) => Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const gbp = (v, dp = 2) => (v < 0 ? '−£' : '£') + num(v, dp);
  const signed = (v, dp = 2) => (v > 0 ? '+£' : v < 0 ? '−£' : '£') + num(v, dp);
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
  let tab = store.get(TAB) || 'book';
  let range = 'all';
  let betFilter = 'open';

  function render() {
    const v = $('view');
    v.textContent = '';
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'pred') { CricPredict.view(v, snap, { h, s, card, select, input, segmented, dayLabel, day, logBet: canLog() ? (fx) => betForm(null, fx) : null, redraw: () => { if (tab === 'pred') render(); } }); return; }
    if (!snap) {
      v.append(h('div', 'empty', h('b', null, 'Waiting for your PC'), h('p', null, 'Paired. The first copy arrives within a minute of CricAnalytica being open on your PC. Tap ↻ to check again.')));
      return;
    }
    if (snap.testData) v.append(h('div', 'testbar', 'Test data is on in the PC app, so these bets and accounts are made up.'));
    outboxBanners(v);
    if (tab === 'pnl') pnlView(v);
    if (tab === 'book') bookView(v);
    if (tab === 'dash') dashView(v);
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

    if (snap.now) v.append(nowTiles());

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

  /** This week and this month so far, each against the one before. */
  function nowTiles() {
    const n = snap.now, was = (w, x) => (x.bets ? `last ${w} ${signed(x.profit, 0)}` : `none last ${w}`);
    return h('div', 'tiles',
      tile('This week', signed(n.week.profit), was('week', n.lastWeek), tone(n.week.profit)),
      tile('This month', signed(n.month.profit), was('month', n.lastMonth), tone(n.month.profit)));
  }

  function bookView(v) {
    const t = snap.totals;
    v.append(h('div', 'hero',
      h('div', 'k', 'Bankroll'),
      h('div', 'big', gbp(t.bankroll)),
      h('div', 's', `${gbp(t.balance)} in accounts · ${gbp(t.open)} in open bets`)));
    const bets = betsWithPending();
    const settledShown = snap.bets.filter((b) => b.st !== 'open').length;
    const settledAll = snap.betCount - snap.openCount;
    const openNow = bets.filter((b) => b.st === 'open').length;
    if (betFilter === 'open' && !openNow) betFilter = 'settled';
    if (canLog()) {
      const add = h('button', 'primary big-btn wide', 'Log a bet');
      add.addEventListener('click', () => betForm());
      v.append(add);
    }
    const c = card('Bets');
    if (snap.twoWay && !canLog()) c.append(h('p', 'small', 'Your PC can take bets from the phone now. Pair this phone again (☰ › Phone app on the PC) to log them here.'));
    c.append(chips([
      { value: 'open', label: `Open (${openNow})` }, { value: 'settled', label: 'Settled' }, { value: 'all', label: 'All' }
    ], betFilter, (f) => { betFilter = f; render(); }));
    const shown = bets.filter((b) => betFilter === 'all' || (betFilter === 'open' ? b.st === 'open' : b.st !== 'open'));
    const list = h('div', 'bets');
    if (!shown.length) list.append(h('p', 'muted', betFilter === 'open' ? 'No open bets.' : 'No settled bets yet.'));
    shown.forEach((b) => {
      const opp = b.p === b.h ? 'v ' + b.a : b.p === b.a ? 'v ' + b.h : b.h + ' v ' + b.a;
      const right = b.pending ? h('span', 'tag wait', b.pending)
        : b.st === 'open' ? h('span', 'tag open', 'Open') : b.st === 'void' ? h('span', 'tag', 'Void') : h('b', tone(b.pr), signed(b.pr));
      const row = h(canLog() ? 'button' : 'div', 'bet st-' + b.st + (b.pending ? ' pending' : ''),
        h('div', 'l1', h('b', 'pick', pickText(b)), right),
        h('div', 'l2', `${opp} · ${b.c} · ${day(b.d)}`),
        h('div', 'l3', `${b.o.toFixed(2)} · ${gbp(b.s, b.s % 1 ? 2 : 0)} stake · ${b.acc}`));
      row.dataset.id = b.id;
      if (canLog()) row.addEventListener('click', () => betSheet(b));
      list.append(row);
    });
    c.append(list);
    if (betFilter !== 'open' && settledAll > settledShown) c.append(h('p', 'small', `Showing the latest ${settledShown} of ${settledAll} settled bets. The full list is on your PC.`));
    v.append(c);
    if (snap.accounts.length) {
      const list = h('div', 'rows');
      snap.accounts.forEach((a) => list.append(h('div', 'row', h('span', 'name', a.name), h('span', 'right', h('b', null, gbp(a.balance)), a.open ? h('small', null, gbp(a.open, 0) + ' open') : null))));
      v.append(card('Accounts', list));
    }
    v.append(h('div', 'tiles three',
      tile('Paid in', gbp(t.paidIn, 0)), tile('Withdrawn', gbp(t.withdrawn, 0)), tile('Commission', gbp(t.commission, 0))));
  }

  /** "Perth Scorchers", "Lay Perth Scorchers", or "A Batter (Top Batsman)" when it isn't on who wins. */
  const pickText = (b) => (b.y === 'lay' ? 'Lay ' : '') + b.p + (b.m ? ` (${b.m})` : '');

  function dashView(v) {
    const SMALL = 10;
    const grid = (title, label, rows, fmt) => card(title, rows.length ? table([label, 'Bets', 'Won', 'Profit', 'Return'],
      rows.map((r) => ({ muted: r.b < SMALL, cells: [fmt ? fmt(r.k) : r.k, r.b, r.w, money(r.p), roi(r.p, r.s)] }))) : h('p', 'muted', 'No settled bets yet.'));
    v.append(h('p', 'small lead', `All settled bets. Greyed rows have fewer than ${SMALL} bets, too few to read much into.`));
    v.append(grid('By competition', 'Competition', snap.v >= 2 ? snap.compRows : snap.comps));
    if (snap.stakes) v.append(grid('By stake size', 'Stake', snap.stakes));
    v.append(grid('By odds', 'Odds', snap.odds));
    if (snap.months.length) v.append(grid('By month', 'Month', [...snap.months].reverse(), month));
    const unpair = h('button', 'link', 'Unpair this phone');
    unpair.addEventListener('click', () => {
      if (!confirm('Unpair this phone? It forgets the key and its saved copy. You can pair it again any time.')) return;
      [SECRET, SNAP, GH, OUTBOX, REFUSED].forEach(store.del); snap = null; route();
    });
    v.append(h('div', 'foot', unpair), h('p', 'small version', 'Version ' + VERSION));
  }

  // ---------- changes made on the phone ----------
  const canLog = () => !!(snap && snap.v >= 2 && snap.twoWay && getJSON(GH, null) && store.get(SECRET));
  const outbox = () => getJSON(OUTBOX, []);
  const accName = (id) => (snap.accounts.find((a) => a.id === id) || {}).name || '–';
  const compShort = (code) => ((snap.comps || []).find((x) => x.code === code) || {}).short || code;

  /** The snapshot's bets with the changes still waiting for the PC laid over them, marked so they look different. */
  function betsWithPending() {
    let bets = snap.bets.map((b) => ({ ...b }));
    for (const { change: c } of outbox()) {
      const asBet = (f, id) => ({ id, d: f.date, cc: f.comp, c: compShort(f.comp), h: f.home, a: f.away, p: f.pick, ai: f.accountId,
        acc: accName(f.accountId), o: f.odds, s: f.stake, st: f.status, pr: 0, n: f.notes, fx: f.fixtureId });
      if (c.t === 'add') bets = [asBet(c.bet, c.betId), ...bets.filter((b) => b.id !== c.betId)];
      if (c.t === 'edit') bets = bets.map((b) => (b.id === c.betId ? { ...asBet(c.bet, b.id), y: b.y, m: b.m } : b));
      if (c.t === 'settle') bets = bets.map((b) => (b.id === c.betId ? { ...b, st: c.status } : b));
      if (c.t === 'delete') bets = bets.map((b) => (b.id === c.betId ? { ...b, deleting: true } : b));
      const label = { add: 'New · waiting for PC', edit: 'Edited · waiting for PC', settle: 'Settled · waiting for PC', delete: 'Deleting · waiting for PC' }[c.t];
      bets = bets.map((b) => (b.id === c.betId ? { ...b, pending: label } : b));
    }
    return bets;
  }

  function describe(c) {
    const b = c.bet || snap.bets.find((x) => x.id === c.betId) || {};
    const name = (c.bet ? c.bet.pick : b.p) || 'a bet';
    const label = { won: 'won', lost: 'lost', void: 'void', open: 'not settled' }[c.status];
    return { add: 'New bet on ' + name, edit: 'Your edit to ' + name, settle: name + ' as ' + label, delete: 'Deleting ' + name }[c.t] || 'A change';
  }

  function outboxBanners(v) {
    const refused = getJSON(REFUSED, []);
    refused.forEach((r, i) => {
      const x = h('button', 'x', '×');
      x.setAttribute('aria-label', 'Dismiss');
      x.addEventListener('click', () => { const all = getJSON(REFUSED, []); all.splice(i, 1); setJSON(REFUSED, all); render(); });
      v.append(h('div', 'refused', h('div', null, h('b', null, r.what + ' wasn\'t saved'), h('div', null, 'Your PC said: ' + r.why + '.')), x));
    });
    const unsent = outbox().filter((o) => !o.sent).length;
    const waiting = outbox().length;
    if (unsent) v.append(h('div', 'waitbar', `${unsent} change${unsent > 1 ? 's' : ''} not sent yet (no connection?). They go as soon as the phone is back online: tap ↻ to try now.`));
    else if (waiting) v.append(h('div', 'waitbar', `${waiting} change${waiting > 1 ? 's' : ''} waiting for your PC. It picks them up within a minute while CricAnalytica is open; the totals update then.`));
  }

  async function sendChange(change) {
    const box = outbox();
    box.push({ change, sent: false, what: describe(change) });
    setJSON(OUTBOX, box);
    render();
    await flush();
    render();
    watchForPC();
  }

  /** Sends anything not sent yet. */
  async function flush() {
    const gh = getJSON(GH, null), secret = store.get(SECRET);
    if (!gh || !secret) return;
    for (const o of outbox()) {
      if (o.sent) continue;
      try {
        await CricSync.ghSend(secret, gh, o.change);
        setJSON(OUTBOX, outbox().map((x) => (x.change.id === o.change.id ? { ...x, sent: true } : x)));
      } catch (err) {
        if (err && (err.status === 401 || err.status === 403 || err.status === 404)) setStatus('Couldn\'t send: ' + err.message + '. Check ☰ › Phone app on the PC, then pair again.', 'old');
        return;
      }
    }
  }

  /** Clears changes the new snapshot answers; keeps the PC's reason for any it refused. */
  function settleOutbox() {
    const results = (snap && snap.changes) || {};
    const left = [], refused = getJSON(REFUSED, []);
    for (const o of outbox()) {
      const r = results[o.change.id];
      if (!r) left.push(o);
      else if (r !== 'ok') refused.push({ what: o.what || describe(o.change), why: r });
    }
    setJSON(OUTBOX, left);
    setJSON(REFUSED, refused.slice(-10));
  }

  // While changes wait for the PC, look for its answer every 15 seconds (for up to 5 minutes, while the app is open).
  let watching = null;
  function watchForPC() {
    if (watching) return;
    let n = 0;
    watching = setInterval(() => {
      if (!outbox().length || ++n > 20) { clearInterval(watching); watching = null; return; }
      if (!document.hidden) check();
    }, 15000);
  }

  // ---------- sheets (forms that slide up) ----------
  function sheet(title, body) {
    const back = h('div', 'sheet-back');
    const close = () => { back.remove(); document.body.classList.remove('noscroll'); setTimeout(loadNew, 1500); };
    const x = h('button', 'x', '×');
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', close);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    const panel = h('div', 'sheet', h('div', 'sheet-head', h('h2', null, title), x), body);
    back.append(panel);
    document.body.append(back);
    document.body.classList.add('noscroll');
    return close;
  }

  /** A stake as typed ("25", "£12.50", "1,250", or "12,50" from a comma keypad), to the penny; NaN if not a number. */
  function parseStake(t) {
    const v = String(t || '').replace(/[£\s]/g, '');
    const n = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(v) ? v.replace(/,/g, '') : v.replace(',', '.');
    return n ? Math.round(Number(n) * 100) / 100 : NaN;
  }

  /** Decimal (1.85), fraction (9/4) or evens, as decimal odds; NaN if not recognised. Same as the PC's form. */
  function parseOdds(t) {
    const v = String(t || '').trim().toLowerCase();
    if (/^(evens|evs|even|ev)$/.test(v)) return 2;
    const f = v.match(/^(\d+(?:\.\d+)?)\s*[/-]\s*(\d+(?:\.\d+)?)$/);
    if (f) return Number(f[2]) > 0 ? Math.round((1 + Number(f[1]) / Number(f[2])) * 1000) / 1000 : NaN;
    const d = Number(v.replace(',', '.'));
    return v && isFinite(d) ? d : NaN;
  }

  const isoOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const todayIso = () => isoOf(new Date());
  const dayLabel = (iso) => { const t = new Date(); t.setDate(t.getDate() + 1); return iso === todayIso() ? 'Today' : iso === isoOf(t) ? 'Tomorrow' : day(iso); };

  function field(label, input, hint) {
    const l = h('label', 'f', h('span', 'fl', label), input);
    if (hint) l.append(hint);
    return l;
  }
  function input(type, value, attrs) {
    const i = h('input');
    i.type = type;
    // limits first: a slider given 110 before it knows it goes past 100 would stop at 100
    Object.entries(attrs || {}).forEach(([k, val]) => i.setAttribute(k, val));
    i.value = value == null ? '' : value;
    return i;
  }
  function select(options, value) {
    const sel = h('select');
    options.forEach(([v, label]) => { const o = h('option', null, label); o.value = v; if (v === value) o.selected = true; sel.append(o); });
    return sel;
  }
  function segmented(items, value, onPick) {
    const row = h('div', 'seg');
    const draw = (val) => { row.textContent = ''; items.forEach(([v, label]) => { const b = h('button', v === val ? 'on' : '', label); b.type = 'button'; b.addEventListener('click', () => { onPick(v); draw(v); }); row.append(b); }); };
    draw(value);
    return row;
  }

  /** New bet, or edit one (bet = a snapshot bet). `game`: a fixture to start on, when opened from the Predictor.
   *  A new bet is four things: match, team, odds, stake. The last stake and account are filled in. */
  function betForm(bet, game) {
    const fixtures = snap.fixtures || [];
    const last = [...outbox()].reverse().map((o) => o.change).find((c) => c.t === 'add') || null;
    const start = game || fixtures[0];
    const f = bet
      ? { fixtureId: bet.fx, date: bet.d, comp: bet.cc, home: bet.h, away: bet.a, pick: bet.p, accountId: bet.ai, odds: String(bet.o), stake: String(bet.s), status: bet.st, notes: bet.n || '' }
      : { fixtureId: undefined, date: todayIso(), comp: (snap.comps[0] || {}).code || 'BBL', home: '', away: '', pick: '', odds: '', status: 'open', notes: '',
        accountId: (last && last.bet.accountId) || (snap.bets[0] || {}).ai || (snap.accounts[0] || {}).id, stake: String((last && last.bet.stake) || snap.lastStake || (snap.bets[0] || {}).s || '') };
    if (!snap.accounts.some((a) => a.id === f.accountId)) f.accountId = (snap.accounts[0] || {}).id;
    const choose = (x) => Object.assign(f, { fixtureId: x.id, date: x.d, comp: x.cc, home: x.h, away: x.a, pick: '' });
    if (!bet && start) choose(start);
    const body = h('div', 'form');
    const err = h('p', 'msg bad');

    // Match: today's and the next few days' fixtures, or type one in.
    let manual = !!bet || !start;
    const matchBox = h('div');
    const teamsBox = h('div');
    function drawMatch() {
      matchBox.textContent = '';
      if (!manual) {
        const list = h('div', 'fixlist');
        (game && !fixtures.some((x) => x.id === game.id) ? [game, ...fixtures] : fixtures).forEach((x) => {
          const b = h('button', 'fix' + (f.fixtureId === x.id ? ' on' : ''), h('b', null, `${x.h} v ${x.a}`), h('span', null, `${dayLabel(x.d)} ${x.t} · ${x.c}`));
          b.type = 'button';
          b.addEventListener('click', () => { const top = list.scrollTop; choose(x); drawMatch(); drawTeams(); matchBox.querySelector('.fixlist').scrollTop = top; });
          list.append(b);
        });
        const other = h('button', 'link small-link', 'Not listed? Type it in');
        other.type = 'button';
        other.addEventListener('click', () => { manual = true; Object.assign(f, { fixtureId: undefined, home: '', away: '', pick: '' }); drawMatch(); drawTeams(); });
        matchBox.append(h('div', 'f', h('span', 'fl', 'Match'), list), other);
        return;
      }
      const date = input('date', f.date); date.addEventListener('change', () => { f.date = date.value; });
      const comp = select(snap.comps.map((c) => [c.code, c.name]), f.comp); comp.addEventListener('change', () => { f.comp = comp.value; drawTeams(); });
      const home = input('text', f.home, { placeholder: 'Home team', autocapitalize: 'words' });
      const away = input('text', f.away, { placeholder: 'Away team', autocapitalize: 'words' });
      home.addEventListener('input', () => { if (f.pick === f.home) f.pick = home.value; f.home = home.value; f.fixtureId = undefined; drawTeams(); });
      away.addEventListener('input', () => { if (f.pick === f.away) f.pick = away.value; f.away = away.value; f.fixtureId = undefined; drawTeams(); });
      matchBox.append(h('div', 'two', field('Date', date), field('Competition', comp)), h('div', 'two', field('Home', home), field('Away', away)));
      if (fixtures.length && !bet) {
        const back = h('button', 'link small-link', 'Pick from fixtures');
        back.type = 'button';
        back.addEventListener('click', () => { manual = false; choose(fixtures[0]); drawMatch(); drawTeams(); });
        matchBox.append(back);
      }
    }
    const pickLabel = bet && bet.y === 'lay' ? 'Who did you lay?' : 'Who did you back?';
    function drawTeams() {
      teamsBox.textContent = '';
      if (bet && bet.m) return;                        // on something other than who wins: the pick stays as it is
      const teams = [f.home.trim(), f.away.trim()].filter(Boolean);
      if (teams.length < 2) { teamsBox.append(h('div', 'f', h('span', 'fl', pickLabel), h('p', 'muted', 'Choose the match first.'))); return; }
      if (f.comp === 'TEST') teams.push('Draw');
      teamsBox.append(h('div', 'f', h('span', 'fl', pickLabel), segmented(teams.map((t) => [t, t]), f.pick, (v) => { f.pick = v; err.textContent = ''; if (!f.odds) odds.focus(); })));
    }
    drawMatch(); drawTeams();

    const stake = input('text', f.stake, { placeholder: 'Any amount', inputmode: 'decimal', enterkeyhint: 'done' });
    stake.addEventListener('input', () => { f.stake = stake.value; showHint(); });
    stake.addEventListener('focus', () => stake.select());
    const acc = select(snap.accounts.map((a) => [a.id, a.name]), f.accountId); acc.addEventListener('change', () => { f.accountId = acc.value; showHint(); });
    const odds = input('text', f.odds, { placeholder: '1.85', inputmode: 'decimal', enterkeyhint: 'done', autocapitalize: 'off', autocorrect: 'off' });
    const oddsHint = h('p', 'wins');
    function showHint() {
      const o = parseOdds(odds.value), st = parseStake(stake.value), fee = (snap.accounts.find((a) => a.id === f.accountId) || {}).c || 0;
      oddsHint.textContent = '';
      if (odds.value.trim() && !(o > 1)) oddsHint.append('Those odds aren\'t recognised yet');
      else if (o > 1 && st > 0) oddsHint.append('Wins ', h('b', null, gbp((bet && bet.y === 'lay' ? st : st * (o - 1)) * (1 - fee / 100))), fee ? ` after ${fee}% commission` : '');
      oddsHint.hidden = !oddsHint.childNodes.length;
    }
    odds.addEventListener('input', () => { f.odds = odds.value; err.textContent = ''; showHint(); });
    [odds, stake].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } }));
    showHint();

    body.append(matchBox, teamsBox, h('div', 'two', field('Odds', odds), field('Stake (£)', stake)), oddsHint);
    if (bet || snap.accounts.length > 1) body.append(field('Account', acc));
    if (bet) {
      const status = select([['open', 'Not settled yet'], ['won', 'Won'], ['lost', 'Lost'], ['void', 'Void']], f.status);
      status.addEventListener('change', () => { f.status = status.value; });
      const notes = h('textarea'); notes.value = f.notes; notes.placeholder = 'Optional'; notes.addEventListener('input', () => { f.notes = notes.value; });
      body.append(field('Result', status), field('Notes', notes));
    }
    const save = h('button', 'primary big-btn', bet ? 'Save changes' : 'Log bet');
    save.type = 'button';
    body.append(err, save);
    const close = sheet(bet ? 'Edit bet' : 'Log a bet', body);

    save.addEventListener('click', () => {
      const o = parseOdds(f.odds), st = parseStake(f.stake);
      if (!f.home.trim() || !f.away.trim()) return (err.textContent = 'Choose the match, or type both teams.');
      if (!f.pick) return (err.textContent = 'Pick the team you backed.');
      if (!f.accountId) return (err.textContent = 'Add an account on the PC first.');
      if (!(o > 1)) return (err.textContent = 'Enter the odds, such as 1.85.');
      if (!(st > 0)) return (err.textContent = 'Enter your stake.');
      const fields = { date: f.date, comp: f.comp, home: f.home.trim(), away: f.away.trim(), pick: f.pick.trim(), accountId: f.accountId,
        odds: o, stake: st, status: f.status, notes: f.notes.trim() || undefined, fixtureId: f.fixtureId };
      const at = new Date().toISOString();
      const change = bet ? { id: CricSync.newId('c'), at, t: 'edit', betId: bet.id, bet: fields } : { id: CricSync.newId('c'), at, t: 'add', betId: CricSync.newId('bet_p'), bet: fields };
      close();
      if (!bet) betFilter = 'open';
      sendChange(change);
    });
  }

  /** A bet's details, with settle, edit and delete. */
  function betSheet(b) {
    const body = h('div', 'form');
    const opp = b.h + ' v ' + b.a;
    body.append(h('div', 'betinfo',
      h('div', 'l1', h('b', 'pick', pickText(b)), b.st === 'open' ? h('span', 'tag open', 'Open') : b.st === 'void' ? h('span', 'tag', 'Void') : b.pending ? h('span', 'tag', b.st === 'won' ? 'Won' : 'Lost') : h('b', tone(b.pr), signed(b.pr))),
      h('div', 'l2', `${opp} · ${b.c} · ${day(b.d)}`),
      h('div', 'l3', `${b.o.toFixed(2)} · ${gbp(b.s, b.s % 1 ? 2 : 0)} stake · ${b.acc}`),
      b.n ? h('div', 'l3', b.n) : null,
      b.pending ? h('p', 'small', b.pending.replace(' · ', ': ') + '.') : null));
    let close;
    const settle = (status) => { close(); sendChange({ id: CricSync.newId('c'), at: new Date().toISOString(), t: 'settle', betId: b.id, status }); };
    if (b.deleting) {
      body.append(h('p', 'muted', 'This bet is being deleted. Your PC removes it within a minute while CricAnalytica is open.'));
    } else {
      if (b.st === 'open') {
        const row = h('div', 'settle');
        [['won', 'Won'], ['lost', 'Lost'], ['void', 'Void']].forEach(([st, label]) => { const btn = h('button', 'res res-' + st, label); btn.type = 'button'; btn.addEventListener('click', () => settle(st)); row.append(btn); });
        body.append(h('span', 'fl', 'Settle it'), row);
      } else {
        const reopen = h('button', 'ghost', 'Mark as not settled');
        reopen.type = 'button';
        reopen.addEventListener('click', () => settle('open'));
        body.append(reopen);
      }
      const edit = h('button', 'ghost', 'Edit bet');
      edit.type = 'button';
      edit.addEventListener('click', () => { close(); betForm(b); });
      const del = h('button', 'ghost danger', 'Delete bet');
      del.type = 'button';
      del.addEventListener('click', () => {
        if (!confirm(`Delete ${gbp(b.s)} on ${b.p} at ${b.o.toFixed(2)}? The PC removes it for good (yesterday's backup there still has it).`)) return;
        close();
        sendChange({ id: CricSync.newId('c'), at: new Date().toISOString(), t: 'delete', betId: b.id });
      });
      body.append(h('div', 'two', edit, del));
    }
    close = sheet('Bet', body);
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
      const gh = getJSON(GH, null);
      await flush();
      const got = gh ? await CricSync.ghLatest(secret, gh) : await CricSync.latest(secret);
      if (got && (got.v === 1 || got.v === 2) && (!snap || got.at > snap.at)) {
        snap = got;
        store.set(SNAP, JSON.stringify(got));
        settleOutbox();
      }
      render();
      showUpdated();
    } catch (_) {
      showUpdated();
      setStatus(($('status').textContent ? $('status').textContent + ' · ' : '') + 'Offline: showing the saved copy.', 'old');
    } finally {
      checking = false;
      $('refresh').classList.remove('spin');
      loadNew();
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
      store.set(SECRET, offer.secret);
      if (offer.gh && offer.gh.repo && offer.gh.token) setJSON(GH, offer.gh); else store.del(GH);
      store.del(SNAP);
      $('code').value = '';
      msg('');
      route();
      // The PC sends its first copy as soon as it shows the code; look again a few times in case it's still on its way.
      for (let i = 0; i < 6 && !snap; i++) { await sleep(5000); await check(); }
    } catch (err) {
      msg('Something went wrong: ' + (err && err.message ? err.message : err), 'bad');
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- tabs and refresh ----------
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab; store.set(TAB, tab); render(); window.scrollTo(0, 0); loadNew();
  }));
  $('refresh').addEventListener('click', () => check());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && store.get(SECRET)) check(); });

  route();
})();
