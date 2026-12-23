// Test matches on the Predictor tab: win, draw or lose, par and what-ifs. The rest of the match is played out thousands of
// times on the phone, with the same engine as the PC (tests.json is made from CricAnalytica/app: npm run engine:phone).
const CricTests = (function () {
  let e = null, F = null, loading = null, failed = false, redraw = () => undefined;
  let any = { a: 'Australia', b: 'New Zealand', ground: 'Melbourne Cricket Ground' }, s = fresh(), turn = 0;
  function fresh() { return { inns: [{ side: 0, runs: 0, wkts: 0, balls: 0 }] }; }
  const pc = (p) => (p > 0 && p < 0.01 ? '<1' : p < 1 && p > 0.99 ? '>99' : String(Math.round(p * 100))) + '%';

  function load() {
    failed = false;
    loading = loading || fetch('tests.json').then((r) => { if (!r.ok) throw new Error('tests'); return r.json(); })
      .then((d) => { F = d.facts; e = new Cric.Five({ ...d.model, tune: Cric.FIVE_TUNE }); })
      .catch(() => { loading = null; failed = true; }).then(() => redraw());
  }
  /** Runs sums a few milliseconds at a time so taps stay quick; stops if the screen has been redrawn since. */
  function work(jobs) {
    const mine = turn; let i = 0;
    const step = () => { if (mine !== turn) return; const t = performance.now(); while (i < jobs.length && performance.now() - t < 20) jobs[i++](); if (i < jobs.length) setTimeout(step, 0); };
    setTimeout(step, 30);
  }
  /** Starts the next innings when one has finished and the match hasn't. */
  const open = (x) => { const q = x.inns[x.inns.length - 1]; return !q.done || x.inns.length >= 4 || Cric.decided(x) ? x : { ...x, inns: [...x.inns, { side: 1 - q.side, runs: 0, wkts: 0, balls: 0 }] }; };

  function view(v, ui) {
    const { h, card } = ui; redraw = ui.redraw; turn++;
    if (!F) {
      const box = h('div', 'empty', h('b', null, failed ? 'The predictor didn\'t load' : 'Getting the predictor ready…'), failed ? h('p', null, 'Check your connection.') : null);
      if (failed) { const b = h('button', 'big-btn', 'Try again'); b.addEventListener('click', () => { load(); redraw(); }); box.append(b); } else load();
      v.append(box); return;
    }
    const btn = (cls, on, ...kids) => { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', on); return b; };
    const sel = (label, options, value, on) => { const x = ui.select(options, value); x.setAttribute('aria-label', label); x.addEventListener('change', () => on(x.value)); return h('div', 'f', x); };
    const go = (x) => { s = x; redraw(); }, teams = Object.keys(F.teams).sort().map((t) => [t, t]);
    const swap = (k, t) => { const o = k === 'a' ? 'b' : 'a'; any = { ...any, [k]: t, ...(any[o] === t ? { [o]: any[k] } : {}) }; redraw(); };
    v.append(h('div', 'pp-pick', h('div', 'two', sel('Batting first', teams, any.a, (t) => swap('a', t)), sel('Against', teams, any.b, (t) => swap('b', t))),
      sel('Ground', [['', 'Neutral ground']].concat(Object.keys(F.venues).sort().map((g) => [g, g.split('|')[0]])), any.ground, (g) => { any = { ...any, ground: g }; redraw(); })));

    const c = Cric.testContext(F, any.a, any.b, any.ground || undefined), r = e.run(c, s, 3000, 30), over = Cric.decided(s), n = s.inns.length, x = s.inns[n - 1], name = (k) => (k ? any.b : any.a), bat = name(x.side), field = name(1 - x.side), lead = Cric.leadOf(s), left = Cric.oversLeft(s), b = Cric.forBatting(s, r);
    const put = (y) => ({ ...s, inns: [...s.inns.slice(0, -1), { ...x, ...y }] });

    // ---------- where are we ----------
    const col = (t, p, cls) => h('div', null, h('span', 'nm', cls ? h('i', 'key ' + cls) : null, t), h('b', null, pc(p)));
    const bar = h('div', 'pp-split', h('i', 'home'), h('i', 'draw'), h('i', 'away')); bar.children[0].style.width = r.win * 100 + '%'; bar.children[1].style.width = r.draw * 100 + '%';
    const hero = h('div', 'card pp-hero', h('div', 'pp-sides three', col(any.a, over ? +(over === 'a') : r.win, 'home'), col('Draw', over ? +(over === 'draw') : r.draw), col(any.b, over ? +(over === 'b') : r.lose, 'away')), bar);
    const say = h('p', 'pp-say', ' '), sub = h('p', 'pp-sub', ' '), started = x.balls > 0, saving = n === 4 && b.win < 0.03;
    hero.append(say, sub); v.append(hero);
    const jobs = [];
    if (over) say.textContent = over === 'draw' ? 'Out of time: a draw' : over === 'tie' ? 'A tie' : `${name(over === 'a' ? 0 : 1)} win`;
    else if (!started && n === 1) jobs.push(() => { say.textContent = `About ${Cric.levelScore(e, c, { inns: [{ side: 0, runs: 0, wkts: 10, balls: 540, done: true }] })} is par here`; sub.textContent = 'The total that would leave two equal sides level.'; });
    else {
      const need = n === 4 ? `${1 - lead} needed, ${left} overs left.` : started && n > 1 ? `${bat} are ${lead > 0 ? `${lead} ahead` : lead < 0 ? `${-lead} behind` : 'level'} overall.` : '';
      if (!started) say.textContent = n === 4 ? `${bat} need ${1 - lead} to win` : `${bat} start ${lead > 0 ? `${lead} ahead` : lead < 0 ? `${-lead} behind` : 'level'}`;
      else if (saving) { say.textContent = `${bat} are batting to save it`; sub.textContent = `${need} ${field} need ${10 - x.wkts} ${x.wkts === 9 ? 'wicket' : 'wickets'}.`; }
      else jobs.push(() => {
        const par = Cric.levelScore(e, c, s), d = x.runs - par, tone = d >= 0 ? 'up' : 'dn', at = 50 + (d / Math.max(60, Math.abs(d) + 25)) * 46;
        say.textContent = d === 0 ? `${bat} level with par` : `${bat} ${Math.abs(d)} ${d > 0 ? 'ahead of' : 'behind'} par`; sub.textContent = `Equal sides would be level at ${par}/${x.wkts}. ${need}`;
        const rail = h('div', 'pp-rail', h('div', 't'), h('div', 'fill ' + tone), h('div', 'mark'), h('div', 'dot ' + tone), h('em', 'a', 'Par ' + par), h('em', 'b', `${x.runs}/${x.wkts}`));
        rail.children[1].style.left = Math.min(50, at) + '%'; rail.children[1].style.width = Math.abs(at - 50) + '%'; rail.children[3].style.left = at + '%'; rail.children[5].style.left = Math.min(92, Math.max(8, at)) + '%';
        sub.after(rail);
      });
    }
    if (n > 1 || started || s.left != null) hero.append(btn('pp-back', () => go(fresh()), 'Start again'));

    // ---------- set the score ----------
    const step = (label, val, min, max, set) => { const to = (k) => () => set(Math.max(min, Math.min(max, k))); const a = btn('', to(val - 1), '−'), z = btn('', to(val + 1), '+'), box = ui.input('text', val, { inputmode: 'numeric', 'aria-label': label }); a.setAttribute('aria-label', 'Fewer ' + label); z.setAttribute('aria-label', 'More ' + label);
      box.addEventListener('focus', () => box.select()); box.addEventListener('change', () => to(Number(box.value.replace(/\D/g, '')) || 0)()); return h('div', 'pp-step', a, h('div', null, box, h('small', null, label)), z); };
    const slider = (label, val, max, text, on) => { const q = ui.input('range', val, { min: 0, max, 'aria-label': label }), now = h('b', null, text(val)); q.addEventListener('input', () => { now.textContent = text(+q.value); }); q.addEventListener('change', () => on(+q.value)); return h('label', 'pp-ov', h('span', null, label, now), q); };
    const batTo = (o) => { const extra = o - Math.floor(x.balls / 6), rate = x.balls >= 60 ? x.runs / x.balls : 0.56, most = n === 4 ? x.runs - lead : 900; go({ ...put({ balls: o * 6, runs: o === 0 ? 0 : Math.max(0, Math.min(most, Math.round(x.runs + extra * 6 * rate))) }), ...(s.left != null ? { left: Math.max(0, s.left - extra) } : {}) }); };
    const past = s.inns.slice(0, -1).map((q) => `${name(q.side)} ${q.runs}${q.wkts < 10 ? `/${q.wkts} dec` : ''}`).join(', ');
    const ctl = h('div', 'card pp-ctl', h('p', 'pp-inn', h('b', null, `${bat}, ${Cric.ordinal(n)} innings`), past ? h('small', null, past) : null),
      slider('Overs in this innings', Math.floor(x.balls / 6), n === 4 ? 150 : 200, String, batTo),
      h('div', 'two', step('runs', x.runs, 0, n === 4 ? Math.max(1, x.runs - lead + 1) : 900, (k) => go(put({ runs: k }))), step('wickets', x.wkts, 0, 10, (k) => go(put({ wkts: k, done: k >= 10 && n === 4 })))),
      slider('Overs left in the match', left, Math.max(1, Math.round(Cric.FULL_OVERS - Cric.usedOvers(s))), (o) => `${o}, ${Cric.clock(o)}`, (o) => go({ ...s, left: o })));
    if (n === 3 && x.balls === 0 && s.inns[0].runs - s.inns[1].runs >= 200) ctl.append(ui.segmented([[String(s.inns[0].side), `${name(s.inns[0].side)} bat`], [String(s.inns[1].side), 'Follow-on']], String(x.side), (k) => setTimeout(() => go(put({ side: +k })))));
    const acts = h('div', 'two');
    if (n > 1) acts.append(btn('pp-act', () => go({ inns: [...s.inns.slice(0, -2), { ...s.inns[n - 2], done: false }] }), 'Back an innings'));
    if (n < 4 && !over && (x.balls || x.runs)) acts.append(btn('pp-act', () => go(open(put({ done: true }))), x.wkts >= 10 ? 'Next innings' : 'End this innings'));
    if (acts.children.length) ctl.append(acts);
    v.append(ctl);
    if (over) return;

    // ---------- what if ----------
    const live = Cric.current(s);
    if (live) {
      const a = r.ahead.reduce((q, k) => ({ p: q.p + k.chance, r: q.r + k.chance * k.runs }), { p: 0, r: 0 }), list = Cric.testIfs(s, a.p > 0.05 ? a.r / a.p / 30 : 3.3);
      let now = null; jobs.push(() => { now = b === null ? null : Cric.forBatting(s, e.run(c, s, 2000)); });
      if (list.length) v.append(card('What if', h('p', 'small', `${bat}'s chance of winning, and of a draw.`), h('div', 'pp-ifs', list.map((q) => {
        const big = h('b', null, '…'), small = h('small', null, ' ');
        jobs.push(() => { const w = Cric.decided(q.state), o = w ? { win: +(w === (live.side === s.inns[0].side ? 'a' : 'b')), draw: +(w === 'draw' || w === 'tie') } : Cric.forBatting(s, e.run(c, q.state, 2000)), d = Math.round((o.win - now.win) * 100); big.textContent = pc(o.win); big.className = d >= 0 ? 'up' : 'dn'; small.textContent = `${d === 0 ? 'no change' : `${d > 0 ? '+' : '−'}${Math.abs(d)} points`}, draw ${pc(o.draw)}`; });
        return btn('', () => go(open(q.state)), h('span', null, q.label), big, small);
      }))));
      const rows = r.ahead.map((q, k) => ({ k, chance: q.chance, runs: q.runs })).filter((q) => q.k <= 5 && x.wkts + q.k < 10 && q.chance > 0.004);
      if (left >= 35 && rows.length > 1) v.append(card('If wickets fall in the next session', h('p', 'small', `${bat}'s chances 30 overs from now, with the score they'd usually have.`), h('div', 'pp-rows', rows.map((q) => {
        const to = { inns: [...s.inns.slice(0, -1), { ...x, runs: Math.round(x.runs + q.runs), wkts: x.wkts + q.k, balls: x.balls + 180 }], ...(s.left != null ? { left: Math.max(0, s.left - 30) } : {}) }, y = to.inns[n - 1], fill = h('i', 'b', h('i')), small = h('small', null, `${y.runs}/${y.wkts} · ${pc(q.chance)} likely`), big = h('b', null, '…');
        jobs.push(() => { const o = Cric.forBatting(s, e.run(c, to, 1500)); fill.firstChild.style.width = o.win * 100 + '%'; big.textContent = pc(o.win); small.textContent += ` · draw ${pc(o.draw)}`; });
        return btn('', () => go(to), h('span', null, q.k ? String(q.k) : 'None'), h('span', null, fill, small), big);
      }))));
      if (x.balls >= 6) {
        let most = 0;
        v.append(card(`Par after ${Cric.oversText(x.balls)} overs, by wickets down`, h('p', 'small', 'The score that keeps two equal sides level. "Any" means ahead whatever the score.'), h('div', 'pp-par', [0, 1, 2, 3, 4, 5, 6, 7, 8].map((w) => {
          const num = h('b', null, '…'); let par = null;
          jobs.push(() => { const p = Cric.levelScore(e, c, put({ wkts: w })); par = most = w === x.wkts ? p : Math.max(most, p); num.textContent = par < x.balls / 6 ? 'Any' : par; });
          return btn(w === x.wkts ? 'on' : '', () => { if (par != null) go(put({ wkts: w, runs: par })); }, h('small', null, w + ' down'), num);
        }))));
      }
    }
    if (r.total) v.append(card('Where this innings ends up', h('div', 'pp-ends', [[r.total.lo, '1 in 10 below'], [r.total.mid, 'middle'], [r.total.hi, '1 in 10 above']].map(([q, t]) => h('div', null, h('b', null, q), h('small', null, t)))),
      h('p', 'pp-sub pp-after', `Usually about ${Math.max(1, r.lasts)} more overs, bowled out ${pc(r.bowled)} of the time.${r.target ? ` That would set about ${r.target.mid} (${r.target.lo} to ${r.target.hi}).` : ''}`)));
    const t = F.test;
    v.append(h('p', 'small lead', `From ${F.matches} men's Tests on Cricsheet, up to ${ui.day(F.upto)}.${t ? ` On ${t.matches} it hadn't seen, stopped at random moments, the result it thought likeliest happened ${Math.round(t.stages.all.right)}% of the time (guessing gets 33%).` : ''} It doesn't know the XIs, the pitch or the forecast.`));
    work(jobs);
  }
  return { view };
})();
