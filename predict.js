// The Predictor tab: win chance, par and what-ifs for men's T20s and ODIs (Tests are in predict-test.js), worked out on the phone with the same engine as the
// PC, as a match desk, a par board and an innings builder (engine.js, model.json and facts.json are made from CricAnalytica/app: npm run engine:phone). The PC's snapshot
// supplies the fixtures, live scores and recent results. Works without it too, for any two teams.
const CricPredict = (function () {
  let E = null, F = null, M = null, failed = false;
  const FORMAT = 'cricanalytica-format', files = { t20: null, odi: null }, loading = {};
  let fmt = 't20'; try { const f = localStorage.getItem(FORMAT); if (f === 'odi' || f === 'test') fmt = f; } catch (_) { /* starts on T20 */ }
  const odi = () => fmt === 'odi';
  let kind = null, making = null;             // which engine is loaded: 'surge' for the Big Bash, 'plain' for the rest
  let said = [undefined, undefined];          // what you've said about each side's Power Surge
  let pick = null, first = 'home', any = null;
  const usual = () => (odi() ? { comp: 'ODI', home: 'South Africa', away: 'England', ground: 'Boland Park' } : { comp: 'BBL', home: 'Perth Scorchers', away: 'Sydney Sixers' });
  let mode = 'desk', plan = null;
  let mine = null, redraw = () => undefined, snapNow = null;

  function load() {
    failed = false;
    const k = fmt, get = (f) => fetch(f).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
    loading[k] = loading[k] || (k === 'odi' ? get('odi.json').then((d) => { files.odi = { M: { ...d.model, start: [], tune: Cric.ODI_TUNE }, F: d.facts }; }) : Promise.all([get('model.json'), get('facts.json')]).then(([m, f]) => { files.t20 = { M: m, F: f }; }))
      .catch(() => { loading[k] = null; failed = true; }).then(() => redraw());
  }

  /** Gets the engine this competition needs. Only one is kept, to go easy on the phone's memory; it takes a second or two. */
  function ready(comp) {
    const want = odi() ? 'odi' : Cric.surgeComp(comp) ? 'surge' : 'plain';
    if (kind === want) return true;
    if (making !== want) {
      making = want; E = null; kind = null;
      (want === 'odi' ? Cric.OneDay.make(M) : Cric.Engine.make(M, want === 'surge')).then((e) => { if (making === want) { E = e; kind = want; making = null; redraw(); } });
    }
    return false;
  }
  let by = 0;
  let taps = [];                              // the positions before each tap, for Undo
  const reset = () => { mine = null; taps = []; plan = null; by = 0; said = [undefined, undefined]; };

  const pc = (p) => (p > 0 && p < 0.01 ? '<1' : p < 1 && p > 0.99 ? '>99' : String(Math.round(p * 100))) + '%';
  const DOWN = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const START = { balls: 0, wkts: 0, runs: 0 };
  const T20S = [['BBL', 'Big Bash'], ['SA20', 'SA20'], ['T20I', 'T20 internationals']], ODIS = [['ODI', 'ODIs']];
  let COMPS = T20S;
  const short = (t) => (odi() || Cric.teamsIn(F, 'T20I').includes(t) ? t : t.split(' ').slice(-1)[0]);
  const mins = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));

  const scoreText = (s) => (s.balls === 0 && s.target == null ? '' : `${s.runs}/${s.wkts} (${Math.floor(s.balls / 6)}${s.balls % 6 ? '.' + (s.balls % 6) : ''} ov)${s.target != null ? `, chasing ${s.target}` : ''}`);

  /** The chance for each side of a fixture now (0 to 1) and the score, for a bet logged from the Stakebook tab. Null if it can't be worked out. */
  let spare = null;                           // [kind, engine] made for this, kept for the next bet
  async function chances(snap, g) {
    if (!T20S.some((c) => c[0] === g.cc)) return null;
    const get = (f) => fetch(f).then((r) => r.json());
    if (!files.t20) { const [m, f] = await Promise.all([get('model.json'), get('facts.json')]); files.t20 = { M: m, F: f }; }
    const t = files.t20, want = Cric.surgeComp(g.cc) ? 'surge' : 'plain';
    if (kind !== want && (!spare || spare[0] !== want)) spare = [want, await Cric.Engine.make(t.M, want === 'surge')];
    const e = kind === want ? E : spare[1];
    const rates = Cric.ratings(t.F, (snap.res || []).map(([date, comp, a, b, w]) => ({ date, comp, a, b, aWon: !!w })));
    const s = g.s ? { balls: g.s[0], wkts: g.s[1], runs: g.s[2], ...(g.s[3] ? { target: g.s[3] } : {}) } : START;
    let missing = false;
    const home = (bf) => {
      const c = Cric.contextFor(t.F, { comp: g.cc, bat: bf === 'home' ? g.h : g.a, bowl: bf === 'home' ? g.a : g.h, ground: g.g, city: g.ci }, rates);
      if (c.missing.length) missing = true;
      const p = Cric.read(e, c, s).win, batting = s.target == null ? bf : bf === 'home' ? 'away' : 'home';
      return batting === 'home' ? p : 1 - p;
    };
    const p = g.f ? home(g.f) : (home('home') + home('away')) / 2;
    return missing ? null : { p: { [g.h]: p, [g.a]: 1 - p }, score: scoreText(s) };
  }

  /** Everything about the match on screen: teams, conditions, the real position and the one being looked at. */
  function desk() {
    const games = ((snapNow && snapNow.fixtures) || []).filter((g) => COMPS.some((c) => c[0] === g.cc)).slice().sort((a, b) => (b.s ? 1 : 0) - (a.s ? 1 : 0) || (a.d + a.t).localeCompare(b.d + b.t));
    if (pick == null || (pick !== 'any' && !games.some((g) => g.id === pick))) { pick = games.length ? games[0].id : 'any'; mine = null; }
    const g = games.find((x) => x.id === pick);
    const m = g ? { home: g.h, away: g.a, comp: g.cc, ground: g.g, city: g.ci } : { ...any };
    const known = g && g.f, bf = known || first;
    const later = ((snapNow && snapNow.res) || []).map(([date, comp, a, b, w]) => ({ date, comp, a, b, aWon: !!w }));
    const c = Cric.contextFor(F, { comp: m.comp, bat: m[bf], bowl: m[bf === 'home' ? 'away' : 'home'], ground: m.ground, city: m.city }, Cric.ratings(F, later));
    const real = g && g.s ? { balls: g.s[0], wkts: g.s[1], runs: g.s[2], ...(g.s[3] ? { target: g.s[3] } : {}) } : START;
    const x = mine || real, s = { ...x, surge: Cric.surgeComp(m.comp) ? said[x.target == null ? 0 : 1] : undefined }, batting = s.target == null ? bf : bf === 'home' ? 'away' : 'home';
    return { games, g, m, known, bf, c, real, s, batting, live: !!(g && g.s) };
  }

  function view(v, snap, ui) {
    const { h, card } = ui;
    redraw = ui.redraw; snapNow = snap;
    const tabs = h('div', 'pp-fmt', [['t20', 'T20'], ['odi', 'ODI'], ['test', 'Test']].map(([k, t]) => { const b = h('button', fmt === k ? 'on' : '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(fmt === k)); b.addEventListener('click', () => { if (fmt !== k) change(k); }); return b; }));
    v.append(tabs);
    if (fmt === 'test') { E = null; kind = null; making = null; CricTests.view(v, ui); return; }
    COMPS = odi() ? ODIS : T20S; any = any || usual(); F = files[fmt] && files[fmt].F; M = files[fmt] && files[fmt].M;
    if (!F) {
      const box = h('div', 'empty', h('b', null, failed ? 'The predictor didn\'t load' : 'Getting the predictor ready…'), failed ? h('p', null, 'Check your connection.') : null);
      if (failed) { const b = h('button', 'big-btn', 'Try again'); b.addEventListener('click', () => { load(); redraw(); }); box.append(b); } else load();
      v.append(box); return;
    }
    const D = desk(), { m, c, s, batting } = D;
    const wait = !ready(m.comp);
    const go = (n) => { mine = n; redraw(); };
    const mix = (p) => `color-mix(in oklab, ${p >= 0.5 ? '#0860C4' : '#D9480F'} ${Math.round(Math.min(1, Math.abs(p - 0.5) * 2.1) * 88)}%, #EDEFF3)`;
    const btn = (cls, on, ...kids) => { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', on); return b; };
    const sel = (label, options, value, on) => { const e = ui.select(options, value); e.setAttribute('aria-label', label); e.addEventListener('change', () => on(e.value)); return h('div', 'f', e); };

    const modes = h('div', 'pp-modes', [['desk', 'Desk'], ['board', 'Par board'], ['build', 'Builder'], ['blind', 'Blind test']].map(([k, t]) => { const b = btn(mode === k ? 'on' : '', () => { mode = k; redraw(); }, t); b.setAttribute('aria-pressed', String(mode === k)); return b; }));
    v.append(modes);
    if (mode === 'blind') { blindTest(v, ui, btn); return; }

    // ---------- the match ----------
    const picks = D.games.map((g) => [g.id, `${g.s ? 'Live' : `${ui.dayLabel(g.d)} ${g.t}`}: ${short(g.h)} v ${short(g.a)}`]).concat([['any', 'Any two teams']]);
    const top = h('div', 'pp-pick', sel('Match', picks, pick, (x) => { pick = x; reset(); redraw(); }));
    if (!D.g) {
      const teams = Cric.teamsIn(F, any.comp);
      if (!odi()) top.append(sel('Competition', COMPS, any.comp, (x) => { const t = Cric.teamsIn(F, x); any = { comp: x, home: t[0], away: t[1] }; reset(); redraw(); }));
      top.append(h('div', 'two', sel('Team', teams.filter((t) => t !== any.away).map((t) => [t, t]), any.home, (x) => { any = { ...any, home: x }; redraw(); }), sel('Against', teams.filter((t) => t !== any.home).map((t) => [t, t]), any.away, (x) => { any = { ...any, away: x }; redraw(); })),
        sel('Ground', [['', 'Average ground']].concat(Cric.groundsIn(F, any.comp).map((x) => [x, x.split('|')[0]])), any.ground || '', (x) => { any = { ...any, ground: x || undefined }; redraw(); }));
    }
    if (!D.known) top.append(h('div', 'pp-first', h('span', null, 'Batting first'), ui.segmented([['home', short(m.home)], ['away', short(m.away)]], first, (x) => { first = x; mine = null; setTimeout(redraw); })));
    v.append(top);
    if (c.missing.length) v.append(h('p', 'waitbar', `No data for ${c.missing.join(' or ')}, so ${c.missing.length > 1 ? 'they count' : 'it counts'} as average.`));

    if (wait) { v.append(h('div', 'empty', h('b', null, 'Getting the predictor ready…'))); return; }
    if (mode === 'build') { builder(v, D, ui, btn); return; }

    // ---------- where are we ----------
    const r = Cric.read(E, c, s), homeP = batting === 'home' ? r.win : 1 - r.win, bat = short(m[batting]), field = short(m[batting === 'home' ? 'away' : 'home']);
    const side = (x, p) => h('div', null, h('span', 'nm', h('i', 'key ' + x), short(m[x])), h('b', null, pc(p)), h('small', null, `Fair odds ${p > 0.005 ? (1 / p).toFixed(2) : '–'}`));
    const bar = h('div', 'pp-split', h('i', 'home'), h('i', 'away')); bar.firstChild.style.width = homeP * 100 + '%';
    const over = s.target != null && (s.runs >= s.target || s.balls >= E.balls || s.wkts >= 10), d = Math.round(r.diff), left = E.balls - s.balls, long = odi();
    const hero = h('div', 'card pp-hero', h('div', 'pp-sides', side('home', homeP), side('away', 1 - homeP)), bar);
    if (over) hero.append(h('p', 'pp-say', r.win === 0.5 ? 'Scores level' : `${r.win > 0.5 ? bat : field} win`));
    else if (s.balls < 6) hero.append(h('p', 'pp-say', s.target != null ? `${bat} need ${s.target}` : `${bat} need about ${Math.round(E.parTotal(c))}`), h('p', 'pp-sub', s.target != null ? `At ${((s.target / E.balls) * 6).toFixed(1)} an over.` : 'Batting first, that\'s the total for an even chance here.'));
    else {
      hero.append(h('p', 'pp-say', d === 0 ? `${bat} level with par` : `${bat} ${Math.abs(d)} ${d > 0 ? 'ahead of' : 'behind'} par`),
        h('p', 'pp-sub', `With ${DOWN[s.wkts]} down after ${Cric.oversText(s.balls)}, ${Math.round(r.par)} is the 50:50 score.${s.target != null ? ` They need ${s.target - s.runs} off ${left}.` : ''}`));
      const x = 50 + (d / Math.max(30, Math.abs(d) + 14)) * 46, tone = d >= 0 ? 'up' : 'dn', rail = h('div', 'pp-rail', h('div', 't'), h('div', 'fill ' + tone), h('div', 'mark'), h('div', 'dot ' + tone), h('em', 'a', 'Par ' + Math.round(r.par)), h('em', 'b', `${s.runs}/${s.wkts}`));
      rail.children[1].style.left = Math.min(50, x) + '%'; rail.children[1].style.width = Math.abs(x - 50) + '%'; rail.children[3].style.left = x + '%'; rail.children[5].style.left = Math.min(92, Math.max(8, x)) + '%';
      hero.append(rail);
    }
    if (mine) hero.append(btn('pp-back', () => go(null), D.live ? 'Back to the live score' : 'Clear the score'));
    else if (D.live) hero.append(h('p', 'pp-live', `Live: ${s.runs}/${s.wkts} after ${Cric.oversText(s.balls)}, sent by your PC ${mins(D.g.sa) < 1 ? 'just now' : mins(D.g.sa) + ' min ago'}`));
    const started = D.live || (D.g && Date.now() > Date.parse(`${D.g.d}T${D.g.t}:00`)), won = s.target != null && s.runs >= s.target, done = won || s.wkts >= 10 || s.balls >= E.balls;
    if (D.g && ui.logBet && !(done && s.target != null)) hero.append(btn('big-btn', () => ui.logBet(D.g, { [m.home]: homeP, [m.away]: 1 - homeP }, started ? scoreText(s) : ''), 'Log a bet'));
    if (mine && D.live) hero.append(h('p', 'pp-sub', `Your score. Your PC's last was ${D.real.runs}/${D.real.wkts} after ${Cric.oversText(D.real.balls)}.`));
    v.append(hero);

    if (mode === 'board') { board(v, D, ui, btn, mix, go, bat); return; }

    // ---------- one tap a ball ----------
    const tap = (n) => { taps.push(s); if (taps.length > 60) taps.shift(); go(n); };
    const pad = h('div', 'pp-taps', [['0', 0, 1], ['1', 1, 1], ['2', 2, 1], ['3', 3, 1], ['4', 4, 1, 'four'], ['6', 6, 1, 'four'], ['Wicket', 0, 1, 'out'], ['Wide', 1, 0, 'ex'], ['No ball', 1, 0, 'ex']].map(([t, n, ball, cls]) => { const b = btn(cls || '', () => tap({ ...s, balls: s.balls + ball, runs: s.runs + n, wkts: s.wkts + (cls === 'out' ? 1 : 0) }), t); b.disabled = done; return b; }));
    const undo = btn('ghost', () => go(taps.pop()), 'Undo'); undo.disabled = !taps.length;
    v.append(card('Tap each ball as it happens', h('p', 'small', `${bat} ${s.runs}/${s.wkts} after ${Cric.oversText(s.balls)}`), pad, h('div', 'two pp-under', undo, done && s.target == null ? btn('ghost', () => tap({ ...START, target: s.runs + 1 }), `Chase of ${s.runs + 1}`) : null)));

    // ---------- set the score ----------
    const topRuns = s.target != null ? s.target - 1 : long ? 449 : 299;
    const step = (label, val, min, max, by, set) => { const to = (n) => () => set(Math.max(min, Math.min(max, n))); const a = btn('', to(val - by), '−'), b = btn('', to(val + by), '+'); a.setAttribute('aria-label', 'Fewer ' + label); b.setAttribute('aria-label', 'More ' + label); return h('div', 'pp-step', a, h('div', null, h('b', null, val), h('small', null, label)), b); };
    const range = ui.input('range', Math.min(E.balls - 1, s.balls), { min: 0, max: E.balls - 1, 'aria-label': 'Overs bowled' }), now = h('b', null, Cric.oversText(Math.min(E.balls, s.balls)));
    const at = (b) => (b === 0 ? { ...START, target: s.target } : { ...s, balls: b, runs: Math.max(0, Math.min(topRuns, Math.round(s.runs + (b - s.balls) * (s.target != null ? s.target / E.balls : long ? 0.9 : 1.35)))) });
    range.addEventListener('input', () => { now.textContent = Cric.oversText(+range.value); });
    range.addEventListener('change', () => go(at(+range.value)));
    v.append(h('div', 'card pp-ctl', ui.segmented([['1', 'First innings'], ['2', 'Chase']], s.target == null ? '1' : '2', (x) => setTimeout(() => go(x === '1' ? { balls: s.balls, wkts: s.wkts, runs: s.runs } : { ...s, target: s.target || Math.max(s.runs + 1, Math.round(E.parTotal(c)) + 1) }))),
      h('label', 'pp-ov', h('span', null, 'Overs', now), range),
      h('div', 'two', step('runs', s.runs, 0, topRuns, 1, (n) => go({ ...s, runs: n })), step('wickets', Math.min(9, s.wkts), 0, 9, 1, (n) => go({ ...s, wkts: n }))),
      s.target != null ? step('target', s.target, s.runs + 1, long ? 450 : 300, 1, (n) => go({ ...s, target: n })) : null));

    if (E.surge && s.balls >= 60 && s.balls < 120 && s.wkts < 10) v.append(surgeCard(ui, c, s, sel));

    // ---------- what if ----------
    const w = Cric.whatIfs(E, c, s);
    if (w.length) v.append(card('What if, next over', h('div', 'pp-ifs', w.map((x) => { const n = Math.round(x.change * 100); return btn('', () => go(x.state), h('span', null, x.label), h('b', n >= 0 ? 'up' : 'dn', pc(x.win)), h('small', null, (n === 0 ? 'no change' : `${n > 0 ? '+' : '−'}${Math.abs(n)} points`) + (x.total ? `, heading for ${x.total}` : ''))); }))));
    // the next checkpoint, or any over you slide to
    const next = Math.ceil((s.balls + 6) / 6), lastOver = E.balls / 6 - 1, p = Cric.phaseOutcomes(E, c, s, by >= next && by <= lastOver ? by : Cric.checkpoints(E).find((o) => o * 6 - s.balls >= 6) || (next <= lastOver ? next : undefined));
    const slide = p && next < lastOver ? ui.input('range', p.over, { min: next, max: lastOver, 'aria-label': 'By the end of over' }) : null, byNow = h('b', null, p ? p.over : '');
    if (slide) { slide.addEventListener('input', () => { byNow.textContent = slide.value; }); slide.addEventListener('change', () => { by = +slide.value; redraw(); }); }
    if (p) v.append(card(p.over === Cric.powerplay(E) ? 'If wickets fall in the powerplay' : p.over === next ? 'If a wicket falls this over' : `If wickets fall by over ${p.over}`, h('p', 'small', `${Cric.possessive(bat)} win chance by how many ${s.wkts ? 'more ' : ''}they lose.`), slide ? h('label', 'pp-ov', h('span', null, 'By the end of over', byNow), slide) : null,
      h('div', 'pp-rows', p.rows.map((x) => { const b = h('i', 'b', h('i')); b.firstChild.style.width = x.win * 100 + '%'; return btn('', () => go(x.state), h('span', null, x.lost ? String(x.lost) : 'None'), h('span', null, b, h('small', null, `${x.runs}/${x.wkts}${x.total ? `, heading for ${x.total}` : ''} · ${pc(x.chance)} likely`)), h('b', null, pc(x.win))); }))));

    // ---------- how it ends ----------
    const like = s.balls >= 6 ? Cric.similar(F, s) : null;
    if (r.project && s.balls < E.balls) v.append(card('Where this innings ends up', h('div', 'pp-ends', [[r.project.lo, '1 in 10 below'], [r.project.mid, 'middle'], [r.project.hi, '1 in 10 above']].map(([a, b]) => h('div', null, h('b', null, a), h('small', null, b))))));
    if (like) v.append(card('It\'s happened before', h('p', 'pp-sub', `${like.n.toLocaleString('en-GB')} real innings since ${long ? '2012 were close to this, whatever the teams' : '2018 were close to this, whatever the teams or league'}. ${pc(like.pct)} won${like.avg ? `, and they averaged ${like.avg}` : ''}.`)));
    const t = F.test && F.test.stages;
    v.append(h('p', 'small lead', `From ${F.matches.toLocaleString('en-GB')} men's ${long ? 'ODIs' : 'T20s'} on Cricsheet, up to ${ui.day(F.upto)}.${t ? ` On ${F.test.matches.toLocaleString('en-GB')} matches it hadn't seen, its favourite won ${Math.round(t.pre.right)}% before the start and ${Math.round(t.all.right)}% at random moments during play.` : ''} It doesn't know the teams' XIs, the pitch or the weather.`));
  }
  function change(k) {
    fmt = k; pick = null; any = null; first = 'home'; blind = null; at = null; game = null; locked = false; reset();
    try { localStorage.setItem(FORMAT, k); } catch (_) { /* opens on T20 next time */ }
    redraw();
  }
  /** Big Bash only: has the batting side used its Power Surge? */
  function surgeCard(ui, c, s, sel) {
    const over = Math.floor(s.balls / 6), w = Cric.surgeWorth(E, c, s), pts = w ? Math.round(w.points * 100) : 0, used = s.surge != null && s.surge >= 0 && s.surge <= over;
    const opts = [['', 'Not sure'], ['-1', 'Not taken yet']];
    for (let o = 10; o <= Math.min(18, over); o++) opts.push([String(o), `Taken in overs ${o + 1} and ${o + 2}`]);
    return ui.card('Power Surge', sel('Power Surge', opts, s.surge == null ? '' : used ? String(s.surge) : '-1', (x) => { said[s.target == null ? 0 : 1] = x === '' ? undefined : +x; redraw(); }),
      ui.h('p', 'small pp-after', (!used && pts >= 1 ? `Still having it is worth about ${w.runs ? `${Math.round(w.runs)} runs and ` : ''}${pts} ${pts === 1 ? 'point' : 'points'} of win chance here. ` : '') + 'The live score doesn\'t say when it\'s taken, so set it if you know.'));
  }

  // ---------- the par board ----------
  function board(v, D, ui, btn, mix, go, bat) {
    const { h, card } = ui, { c, s } = D, o = Math.min(E.balls / 6 - 1, Math.max(1, Math.round(s.balls / 6))), g = Cric.winBoard(E, c, o, s.target, 3, odi() ? 16 : 8, s.surge), steps = odi() ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 48] : Array.from({ length: 19 }, (_, i) => i + 1);
    const overs = h('div', 'pp-overs', steps.map((n) => { const b = btn(n === o ? 'on' : '', () => go({ ...s, balls: n * 6, runs: Math.round(E.par(c, { balls: n * 6, wkts: s.wkts, runs: 0, target: s.target })) }), n); b.setAttribute('aria-pressed', String(n === o)); b.setAttribute('aria-label', 'Over ' + n); return b; }));
    const near = s.balls ? g.cols.reduce((a, b) => (Math.abs(b - s.runs) < Math.abs(a - s.runs) ? b : a)) : -1;
    const grid = h('div', 'pp-heat', h('span'), g.cols.map((x) => h('span', null, x)));
    grid.style.gridTemplateColumns = `46px repeat(${g.cols.length}, minmax(0, 1fr))`;
    g.rows.forEach((r) => {
      grid.append(h('span', null, r.w + ' dn'));
      r.p.forEach((p, i) => { const b = btn(r.w === s.wkts && g.cols[i] === near ? 'me' : '', () => go({ ...s, balls: o * 6, runs: g.cols[i], wkts: r.w }), Math.round(p * 100)); b.style.background = mix(p); if (Math.abs(p - 0.5) > 0.27) b.style.color = '#fff'; b.setAttribute('aria-label', `${g.cols[i]} for ${r.w}: ${pc(p)}`); grid.append(b); });
    });
    v.append(card(`${Cric.possessive(bat)} win chance after ${o} ${o === 1 ? 'over' : 'overs'}`, h('p', 'small', 'Runs across, wickets down the side. Blue is winning, orange is losing. Tap a score.'), overs, grid));
    // keep the chosen over in view after each redraw
    const on = overs.querySelector('.on'); if (on) overs.scrollLeft = on.offsetLeft - overs.offsetLeft - overs.clientWidth / 2 + 22;
    if (s.target == null) {
      const rows = [0, 1, 2, 3, 4].map((w) => [w, Cric.historyAt(F, 'ALL', o, w)]).filter((x) => x[1]);
      v.append(card(`What really happened, ${o} ${o === 1 ? 'over' : 'overs'} in`, h('div', 'pp-rows', rows.map(([w, x]) => { const b = h('i', 'b', h('i')); b.firstChild.style.width = x.won * 100 + '%'; return h('div', null, h('span', null, w + ' dn'), h('span', null, b, h('small', null, `${x.n.toLocaleString('en-GB')} innings, ${x.runs} then, ${x.fin} final`)), h('b', null, pc(x.won))); })), h('p', 'small', (odi() ? 'Men\'s ODIs since 2012' : 'Top-level men\'s T20 since 2018') + '. The bar is how many won.')));
    }
  }

  // ---------- the blind test: you against the predictor on real moments, names and result hidden ----------
  const GAME = () => (odi() ? 'cricanalytica-blind-test-odi' : 'cricanalytica-blind-test');
  let blind = null, blindLoading = false, game = null, at = null, you = 50, locked = false;
  const saveGame = () => { try { localStorage.setItem(GAME(), JSON.stringify(game)); } catch (_) { /* not kept */ } };
  function blindTest(v, ui, btn) {
    const { h, card } = ui;
    if (!blind) {
      if (!blindLoading) { blindLoading = true; const k = fmt; fetch(odi() ? 'odi-blind.json' : 'blind.json').then((r) => r.json()).then((x) => { if (fmt === k) blind = x.filter((r) => COMPS.some((c) => c[0] === r[1])); }).catch(() => undefined).then(() => { blindLoading = false; if (blind || fmt !== k) redraw(); else v.append(h('p', 'waitbar', 'The matches didn\'t load. Check your connection and tap Blind test again.')); }); }
      v.append(h('div', 'empty', h('b', null, 'Finding real matches…'))); return;
    }
    if (!game) { try { game = JSON.parse(localStorage.getItem(GAME()) || 'null'); } catch (_) { game = null; } if (!game || !Array.isArray(game.seen)) game = Cric.newGame(); }
    if (at == null) at = Cric.pick(game, blind.length, Math.random());
    const m = Cric.moment(blind[at], at), need = m.target != null ? m.target - m.runs : null, comp = (COMPS.find((c) => c[0] === m.comp) || [])[1];
    const range = ui.input('range', you, { min: 1, max: 99, 'aria-label': 'Your chance for the batting side' }), now = h('b', null, you + '%');
    range.disabled = locked; range.addEventListener('input', () => { you = +range.value; now.textContent = you + '%'; });
    const box = h('div', 'card pp-hero', h('p', 'small', comp), h('div', 'pp-bq', h('b', null, `${m.runs}/${m.wkts}`), h('span', null, `after ${Cric.oversText(m.balls)} overs`, h('br'), need != null ? `need ${need} off ${(odi() ? 300 : 120) - m.balls}` : 'first innings')),
      h('p', 'pp-sub', `${Cric.edgeText(m.edge)}. Average sides would be expected to make about ${Math.round(m.mu)} batting first here.${m.comp === 'BBL' && m.balls >= 60 ? ` Power Surge: ${m.surge < 0 ? 'still to come' : 'taken or on now'}.` : ''}`),
      h('label', 'pp-ov', h('span', null, 'Will the batting side win?', now), range));
    const vs = (a, x, b, y) => h('div', 'pp-vs', h('div', x > y ? 'win' : '', h('span', null, a), h('b', null, x)), h('div', y > x ? 'win' : '', h('span', null, b), h('b', null, y)));
    if (!locked) box.append(btn('big-btn', () => { game = Cric.play(game, at, m, you / 100); saveGame(); locked = true; redraw(); }, 'Lock it in'));
    else box.append(h('p', 'pp-say', m.won ? 'They won' : 'They lost'), h('p', 'pp-sub', `${m.bat} against ${m.bowl}, ${ui.day(m.date)} ${m.date.slice(0, 4)}, ${m.ground}. ${m.result}.`),
      vs(`You said ${you}%`, Cric.points(you / 100, m.won), `Predictor said ${Math.round(m.model * 100)}%`, Cric.points(m.model, m.won)), btn('big-btn', () => { at = null; you = 50; locked = false; redraw(); window.scrollTo(0, 0); }, 'Next moment'));
    v.append(box);
    if (game.n) v.append(card('You against the predictor', vs('Your average', +(game.you / game.n).toFixed(1), 'Predictor', +(game.model / game.n).toFixed(1)), h('p', 'small pp-after', `${game.n} played. You scored higher on ${game.beat}.${game.n < 30 ? ' Give it 30 or more before reading much into it.' : ''}`), btn('link small-link', () => { game = Cric.newGame(); saveGame(); redraw(); }, 'Start again')));
    v.append(h('p', 'small lead', (odi() ? 'Real ODIs since 2022, stopped at a random ball. The predictor\'s answers come from a version that had only seen games before 2022.' : 'Real matches from 2025 and 2026, stopped at a random ball. The predictor\'s answers come from a version that had only seen games before 2025.') + ' 100 points for certain and right, 0 for certain and wrong, 75 for sitting on 50%.'));
  }

  // ---------- the innings builder ----------
  function builder(v, D, ui, btn) {
    const { h, card } = ui, { m, c, bf } = D;
    const starts = Cric.planStarts(E);
    plan = plan || starts[0].plan;
    const pts = Cric.buildInnings(E, c, plan), par = Math.round(E.parTotal(c)), end = pts[2], d = end.runs - par, lost = plan.reduce((n, p) => n + p[1], 0), bat = short(m[bf]);
    const set = (p) => { plan = p; redraw(); }, put = (i, k, n) => () => set(plan.map((p, j) => (j === i ? p.map((x, q) => (q === k ? n : x)) : p)));
    v.append(h('div', 'card pp-hero', h('div', 'pp-sides', h('div', null, h('span', 'nm', bat + ' make'), h('b', null, end.wkts >= 10 ? end.runs : `${end.runs}/${end.wkts}`)), h('div', null, h('span', 'nm', 'and win'), h('b', null, pc(end.win)))),
      h('p', 'pp-say', d === 0 ? 'Level with par' : `${Math.abs(d)} ${d > 0 ? 'above' : 'below'} par`), h('p', 'pp-sub', `${par} is the total for an even chance.`), chart(ui.s, pts, Cric.parLine(E, c))));
    v.append(h('div', 'chips', starts.map((x) => btn('chip' + (JSON.stringify(x.plan) === JSON.stringify(plan) ? ' on' : ''), () => set(x.plan), x.label))));
    const step = (label, val, by, max, i, k) => { const a = btn('', put(i, k, Math.max(0, val - by)), '−'), b = btn('', put(i, k, Math.min(max, val + by)), '+'); a.setAttribute('aria-label', 'Fewer ' + label); b.setAttribute('aria-label', 'More ' + label); return h('div', 'pp-step', a, h('div', null, h('b', null, val), h('small', null, label)), b); };
    v.append(h('div', 'card', Cric.planPhases(E).map((p, i) => h('div', 'pp-phase', h('div', 'pp-ph', h('b', null, p.name), h('small', null, p.overs), h('span', null, pts[i].out ? 'all out' : `${pts[i].runs}/${pts[i].wkts}, ${pc(pts[i].win)}`)),
      h('div', 'two', step('runs', plan[i][0], 2, odi() ? 280 : 180, i, 0), step('wickets', plan[i][1], 1, 10 - lost + plan[i][1], i, 1)),
      i < 2 && pts[i].wkts < 10 ? btn('link small-link', () => { mine = { balls: pts[i].balls, runs: pts[i].runs, wkts: pts[i].wkts }; mode = 'desk'; redraw(); window.scrollTo(0, 0); }, 'Open this on the match desk') : null))));
  }
  function chart(s, pts, par) {
    const W = 330, H = 200, L = 32, R = 8, T = 22, B = 20, top = Math.max(220, pts[2].runs + 15, par[4][1] + 15), x = (b) => L + (b / E.balls) * (W - L - R), y = (n) => T + (1 - n / top) * (H - T - B);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart pp-build', role: 'img', 'aria-label': `Planned innings, ${pts[2].runs} for ${pts[2].wkts}, against par of ${Math.round(par[4][1])}` });
    const text = (t, a) => { const e = s('text', a); e.textContent = t; svg.append(e); };
    const path = (p) => p.map(([b, n], i) => (i ? 'L' : 'M') + x(b).toFixed(1) + ' ' + y(n).toFixed(1)).join('');
    for (let n = 0; n <= top; n += 50) { svg.append(s('line', { x1: L, x2: W - R, y1: y(n), y2: y(n), class: 'grid' })); text(n, { x: L - 6, y: y(n) + 4, 'text-anchor': 'end', class: 'lbl' }); }
    pts.map((p) => [p.balls / 6, p.balls === E.balls ? `${E.balls / 6} overs` : String(p.balls / 6)]).forEach(([o, t]) => text(t, { x: x(o * 6), y: H - 4, 'text-anchor': o === E.balls / 6 ? 'end' : 'middle', class: 'lbl' }));
    const above = pts[1].runs >= par[3][1];
    svg.append(s('path', { d: path(par), class: 'par' })); text('Par', { x: x(par[2][0]), y: y(par[2][1]) + (above ? 18 : -10), 'text-anchor': 'middle', class: 'lbl' });
    svg.append(s('path', { d: path([[0, 0]].concat(pts.map((p) => [p.balls, p.runs]))), class: 'mine' }));
    pts.forEach((p, i) => { svg.append(s('circle', { cx: x(p.balls), cy: y(p.runs), r: 4.5, class: 'pt' })); text(`${p.runs}/${p.wkts}`, { x: x(p.balls) + (i === 2 ? 3 : 0), y: y(p.runs) + (above || i === 2 ? -10 : 18), 'text-anchor': i === 2 ? 'end' : 'middle', class: 'pl' }); });
    return svg;
  }
  return { chances, view };
})();
