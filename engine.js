// Made from src/engine in CricAnalytica/app by engine/phone.mjs. Change it there, not here.
"use strict";
var Cric = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/engine/index.ts
  var index_exports = {};
  __export(index_exports, {
    Engine: () => Engine,
    FIVE_TUNE: () => FIVE_TUNE,
    FULL_OVERS: () => FULL_OVERS,
    Five: () => Five,
    K: () => K,
    ODI_TUNE: () => ODI_TUNE,
    OneDay: () => OneDay,
    RUNS: () => RUNS,
    buildInnings: () => buildInnings,
    checkpoints: () => checkpoints,
    clock: () => clock,
    contextFor: () => contextFor,
    current: () => current,
    decided: () => decided,
    duelsFor: () => duelsFor,
    edgeText: () => edgeText,
    findGround: () => findGround,
    findTeam: () => findTeam,
    forBatting: () => forBatting,
    groundsIn: () => groundsIn,
    historyAt: () => historyAt,
    leadOf: () => leadOf,
    levelScore: () => levelScore,
    moment: () => moment,
    newGame: () => newGame,
    ordinal: () => ordinal,
    oversLeft: () => oversLeft,
    oversText: () => oversText,
    parLine: () => parLine,
    parSheet: () => parSheet,
    parseScore: () => parseScore,
    phaseOutcomes: () => phaseOutcomes,
    pick: () => pick,
    planPhases: () => planPhases,
    planStarts: () => planStarts,
    play: () => play,
    points: () => points,
    possessive: () => possessive,
    powerplay: () => powerplay,
    ratings: () => ratings,
    read: () => read,
    replayPoints: () => replayPoints,
    resultText: () => resultText,
    similar: () => similar,
    story: () => story,
    summary: () => summary,
    surgeComp: () => surgeComp,
    surgeWorth: () => surgeWorth,
    teamFacts: () => teamFacts,
    teamsIn: () => teamsIn,
    testContext: () => testContext,
    testIfs: () => testIfs,
    totalOf: () => totalOf,
    usedOvers: () => usedOvers,
    whatIfs: () => whatIfs,
    winBoard: () => winBoard
  });

  // src/engine/engine.ts
  var SOON = 0;
  var ON1 = 1;
  var ON2 = 2;
  var GONE = 3;
  var K = 9;
  var RUNS = [0, 1, 2, 3, 4, 6, 0, 1, 5];
  var CAP = 330;
  var LEVELS = [-8, -6.5, -5, -3.5, -2, -0.5, 1, 2.5, 4, 5.5, 7];
  var NL = LEVELS.length;
  function hats(x, k, out, off) {
    const n = k.length;
    x = Math.min(k[n - 1], Math.max(k[0], x));
    let j = 0;
    while (j < n - 2 && x >= k[j + 1]) j++;
    const f = (x - k[j]) / (k[j + 1] - k[j]);
    for (let i = 0; i < n; i++) out[off + i] = i === j ? 1 - f : i === j + 1 ? f : 0;
  }
  var Engine = class _Engine {
    constructor(m, surge = false, wait = false) {
      /** Balls in an innings (oneday.ts has 300) */
      this.balls = 120;
      this.fwd2 = /* @__PURE__ */ new Map();
      /** Chance of each status at each ball, by innings, when nobody has said */
      this.usual = [];
      // ---------- answers ----------
      this.ctxKey = "";
      this.defend = [];
      this.m = m;
      this.surge = surge;
      this.rows = surge ? 121 + 3 * 61 : 121;
      this.statuses = surge ? [SOON, ON1, ON2, GONE] : [SOON];
      this.usual = [0, 1].map((inn) => {
        const out = [[1, 0, 0, 0]];
        for (let b = 1; b <= 120; b++) {
          const n = [0, 0, 0, 0];
          out[b - 1].forEach((v, st) => {
            if (v) for (const [t, p] of this.next(inn, st, b)) n[t] += v * p;
          });
          out.push(n);
        }
        return out;
      });
      this.p1 = this.firstProbs();
      this.p2 = [];
      this.rest = [];
      this.fwd = [];
      this.chase = [];
      this.levelMean = [];
      if (!wait) {
        const q = this.parts();
        for (let l = 0; l < NL; l++) this.addLevel(q, l);
      }
    }
    /** The same, a slice at a time, so the screen never freezes while it's getting ready. */
    static async make(m, surge = false) {
      const e = new _Engine(m, surge, true), q = e.parts();
      for (let l = 0; l < NL; l++) {
        await new Promise((r) => setTimeout(r));
        e.addLevel(q, l);
      }
      return e;
    }
    addLevel(q, l) {
      this.p2.push(this.chaseProbs(q, LEVELS[l]));
      this.rest.push(this.buildRest(l));
      this.fwd.push(this.buildFwd(l));
      this.chase.push(this.buildChase(l));
      let s = 0;
      for (let x = 0; x < CAP; x++) s += x * this.rest[l][x];
      this.levelMean.push(s);
    }
    // ---------- the surge ----------
    /** Which row of a table holds this status and ball. The surge can't start before over 11, so the others begin there. */
    row(st, b) {
      return st === SOON ? b : 121 + (st - 1) * 61 + b - 60;
    }
    /** Which row of the next-ball chances: the surge has its own. */
    prow(st, b) {
      return st === ON1 || st === ON2 ? 60 + b : b;
    }
    lives(st, b) {
      return st === SOON || b >= 60 + (st - 1) * 6;
    }
    /** Where a status goes when the innings reaches ball b. It only changes between overs. */
    next(inn, st, b) {
      if (!this.surge || b % 6 || b < 60 || b >= 120) return [[st, 1]];
      if (st !== SOON) return [[Math.min(GONE, st + 1), 1]];
      const h = this.m.start[inn][b / 6 - 10];
      return h > 0 ? [[SOON, 1 - h], [ON1, h]] : [[SOON, 1]];
    }
    /** The statuses a position could be in, from what's known about the surge. */
    mix(s) {
      if (!this.surge || s.balls < 60) return [[SOON, 1]];
      const inn = s.target != null ? 1 : 0, b = Math.min(120, s.balls), over = Math.floor(Math.min(119, b) / 6);
      if (s.surge == null) return this.usual[inn][b].map((p, st) => [st, p]).filter(([, p]) => p > 0);
      if (s.surge >= 0 && s.surge <= over) return [[Math.min(GONE, over - s.surge + 1), 1]];
      return this.next(inn, SOON, b);
    }
    // ---------- next ball ----------
    softmax(row2, c, out, off) {
      const z = new Float64Array(K);
      for (let i = 0; i < row2.length; i++) {
        const v = row2[i];
        if (v) {
          const ci = c[i];
          for (let k = 0; k < K; k++) z[k] += v * ci[k];
        }
      }
      let s = 0;
      for (let k = 0; k < K; k++) {
        z[k] = Math.exp(z[k]);
        s += z[k];
      }
      for (let k = 0; k < K; k++) out[off + k] = z[k] / s;
    }
    firstProbs() {
      const { B1, W1, c1 } = this.m;
      const n = B1.length * W1.length, out = new Float32Array(NL * 180 * 10 * K), row2 = new Float64Array(n + 4);
      const hb = new Float64Array(B1.length), hw = new Float64Array(W1.length);
      for (let l = 0; l < NL; l++) for (let j0 = 0; j0 < (this.surge ? 180 : 120); j0++) for (let w = 0; w < 10; w++) {
        const on = j0 >= 120, b = on ? j0 - 60 : j0;
        hats(b / 6, B1, hb, 0);
        hats(w, W1, hw, 0);
        for (let i = 0; i < hb.length; i++) for (let j = 0; j < hw.length; j++) row2[i * hw.length + j] = hb[i] * hw[j];
        row2.fill(0, n);
        if (this.surge && b >= 24) row2[n + (on ? 2 : b < 36 ? 0 : 1)] = 1;
        row2[n + 3] = LEVELS[l];
        this.softmax(row2, c1, out, ((l * 180 + j0) * 10 + w) * K);
      }
      return out;
    }
    /** The chase model's three added-up parts, worked out once: by (ball, wicket), (ball, rate) and (wicket, rate). */
    parts() {
      const { B2, W1, BR, RR, WR, c2 } = this.m;
      const n1 = B2.length * W1.length, n2 = BR.length * RR.length;
      const add = (na, ka, xa, nb, kb, xb, off) => {
        const out = new Float64Array(na * nb * K), ha = new Float64Array(ka.length), hb = new Float64Array(kb.length);
        for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
          hats(xa(i), ka, ha, 0);
          hats(xb(j), kb, hb, 0);
          for (let x = 0; x < ha.length; x++) if (ha[x]) {
            for (let y = 0; y < hb.length; y++) if (hb[y]) {
              const v = ha[x] * hb[y], c = c2[off + x * hb.length + y];
              for (let k = 0; k < K; k++) out[(i * nb + j) * K + k] += v * c[k];
            }
          }
        }
        return out;
      };
      return { bw: add(120, B2, (i) => i / 6, 10, W1, (j) => j, 0), br: add(120, BR, (i) => i / 6, 73, RR, (j) => j / 2, n1), wr: add(10, WR, (i) => i, 73, RR, (j) => j / 2, n1 + n2), lev: c2[c2.length - 1], extra: c2.slice(-4, -1) };
    }
    /** Chasing: by ball, wicket and required rate in half-run steps up to 36 an over. */
    chaseProbs(q, lv) {
      const n = this.surge ? 180 : 120, out = new Float32Array(n * 10 * 73 * K), z = new Float64Array(K), none = new Array(K).fill(0);
      for (let j0 = 0; j0 < n; j0++) for (let w = 0; w < 10; w++) for (let r = 0; r < 73; r++) {
        const on = j0 >= 120, b = on ? j0 - 60 : j0, ex = this.surge && b >= 24 ? q.extra[on ? 2 : b < 36 ? 0 : 1] : none;
        const i = (b * 10 + w) * K, j = (b * 73 + r) * K, h = (w * 73 + r) * K, o = ((j0 * 10 + w) * 73 + r) * K;
        let s = 0;
        for (let k = 0; k < K; k++) {
          z[k] = Math.exp(q.bw[i + k] + q.br[j + k] + q.wr[h + k] + ex[k] + lv * q.lev[k]);
          s += z[k];
        }
        for (let k = 0; k < K; k++) out[o + k] = z[k] / s;
      }
      return out;
    }
    // ---------- the tables ----------
    /** The rows of a backwards table for the next ball, averaged over what the surge might do there. */
    ahead(V, inn, st, b, width) {
      const m = this.next(inn, st, b), at = (t) => this.row(t, b) * 10 * width;
      if (m.length === 1) return V.subarray(at(m[0][0]), at(m[0][0]) + 10 * width);
      const out = new Float32Array(10 * width);
      for (const [t, p] of m) {
        const o = at(t);
        for (let i = 0; i < out.length; i++) out[i] += p * V[o + i];
      }
      return out;
    }
    buildRest(l) {
      const R = new Float32Array(this.rows * 10 * CAP), p = this.p1;
      for (const st of this.statuses) for (let w = 0; w < 10; w++) R[(this.row(st, 120) * 10 + w) * CAP] = 1;
      for (let b = 119; b >= 0; b--) for (const st of this.statuses) {
        if (!this.lives(st, b)) continue;
        const N2 = this.ahead(R, 0, st, b + 1, CAP), pr = (l * 180 + this.prow(st, b)) * 10;
        for (let w = 0; w < 10; w++) {
          const q = (pr + w) * K, o = (this.row(st, b) * 10 + w) * CAP, n = w * CAP, nw = n + CAP;
          for (let x = 0; x < CAP; x++) {
            let v = p[q] * N2[n + x];
            for (let k = 1; k < 6; k++) if (x >= RUNS[k]) v += p[q + k] * N2[n + x - RUNS[k]];
            v += p[q + 6] * (w < 9 ? N2[nw + x] : x === 0 ? 1 : 0);
            if (x >= 1) v += p[q + 7] * R[o + x - 1];
            if (x >= 5) v += p[q + 8] * R[o + x - 5];
            R[o + x] = v;
          }
        }
      }
      return R;
    }
    buildFwd(l) {
      const F = new Float32Array(this.rows * 11 * CAP), p = this.p1;
      F[0] = 1;
      for (let b = 0; b < 120; b++) for (const st of this.statuses) {
        if (!this.lives(st, b)) continue;
        const to = this.next(0, st, b + 1), here = this.row(st, b) * 11, pr = (l * 180 + this.prow(st, b)) * 10;
        for (const [t, h] of to) {
          const n = (this.row(t, b + 1) * 11 + 10) * CAP;
          for (let x = 0; x < CAP; x++) F[n + x] += h * F[(here + 10) * CAP + x];
        }
        for (let w = 0; w < 10; w++) {
          const q = (pr + w) * K, o = (here + w) * CAP;
          for (let x = 0; x < CAP; x++) {
            const v0 = F[o + x];
            if (v0 < 1e-12) continue;
            if (x + 1 < CAP) F[o + x + 1] += v0 * p[q + 7];
            if (x + 5 < CAP) F[o + x + 5] += v0 * p[q + 8];
            for (const [t, h] of to) {
              const n = (this.row(t, b + 1) * 11 + w) * CAP, v = v0 * h;
              for (let k = 0; k < 6; k++) if (x + RUNS[k] < CAP) F[n + x + RUNS[k]] += v * p[q + k];
              F[n + CAP + x] += v * p[q + 6];
            }
          }
        }
      }
      return F;
    }
    buildChase(l) {
      const N2 = CAP + 1, C = new Float32Array(this.rows * 10 * N2), p = this.p2[l];
      for (let i = 0; i < this.rows * 10; i++) C[i * N2] = 1;
      for (const st of this.statuses) for (let w = 0; w < 10; w++) C[(this.row(st, 120) * 10 + w) * N2 + 1] = 0.5;
      for (let b = 119; b >= 0; b--) for (const st of this.statuses) {
        if (!this.lives(st, b)) continue;
        const A = this.ahead(C, 1, st, b + 1, N2), pr = this.prow(st, b) * 10;
        for (let w = 0; w < 10; w++) {
          const o = (this.row(st, b) * 10 + w) * N2, n = w * N2;
          for (let need = 1; need < N2; need++) {
            const rr = Math.min(72, Math.round(need / (120 - b) * 12)), q = ((pr + w) * 73 + rr) * K;
            let v = 0;
            for (let k = 0; k < 6; k++) v += p[q + k] * A[n + Math.max(0, need - RUNS[k])];
            v += p[q + 6] * (w < 9 ? A[n + N2 + need] : need === 1 ? 0.5 : 0);
            v += p[q + 7] * C[o + need - 1] + p[q + 8] * C[o + Math.max(0, need - 5)];
            C[o + need] = v;
          }
        }
      }
      return C;
    }
    /** Chance of each position on the way through a chase of this target (kept for the last few targets). */
    chaseFwd(target) {
      const had = this.fwd2.get(target);
      if (had) return had;
      const T = target + 1;
      const out = LEVELS.map((_, l) => {
        const F = new Float32Array(this.rows * 10 * T), p = this.p2[l];
        F[target] = 1;
        for (let b = 0; b < 120; b++) for (const st of this.statuses) {
          if (!this.lives(st, b)) continue;
          const to = this.next(1, st, b + 1), pr = this.prow(st, b) * 10;
          for (let w = 0; w < 10; w++) {
            const o = (this.row(st, b) * 10 + w) * T;
            for (let need = target; need >= 1; need--) {
              const v0 = F[o + need];
              if (v0 < 1e-12) continue;
              const rr = Math.min(72, Math.round(need / (120 - b) * 12)), q = ((pr + w) * 73 + rr) * K;
              if (need > 1) F[o + need - 1] += v0 * p[q + 7];
              if (need > 5) F[o + need - 5] += v0 * p[q + 8];
              if (b === 119) continue;
              for (const [t, h] of to) {
                const n = (this.row(t, b + 1) * 10 + w) * T, v = v0 * h;
                for (let k = 0; k < 6; k++) if (need > RUNS[k]) F[n + need - RUNS[k]] += v * p[q + k];
                if (w < 9) F[n + T + need] += v * p[q + 6];
              }
            }
          }
        }
        return F;
      });
      if (this.fwd2.size > (this.surge ? 0 : 3)) this.fwd2.delete(this.fwd2.keys().next().value);
      this.fwd2.set(target, out);
      return out;
    }
    // ---------- conditions ----------
    /** How likely each level is, for an innings expected to make `mean`, give or take `sd`. */
    weights(mean, sd) {
      const t = this.levelMean, w = new Float64Array(NL);
      const cdf = (x) => {
        const z = (x - mean) / sd;
        return 1 / (1 + Math.exp(-1.702 * z));
      };
      for (let i = 0; i < NL; i++) w[i] = (i === NL - 1 ? 1 : cdf((t[i] + t[i + 1]) / 2)) - (i === 0 ? 0 : cdf((t[i - 1] + t[i]) / 2));
      return w;
    }
    norm(w) {
      let s = 0;
      for (const v of w) s += v;
      if (s > 0) for (let i = 0; i < w.length; i++) w[i] /= s;
      return w;
    }
    like(F, bases, x, lo, hi) {
      let v = 0, s = 0;
      for (let d = -3; d <= 3; d++) {
        const y = x + d;
        if (y < lo || y > hi) continue;
        const k = 4 - Math.abs(d);
        for (const base of bases) v += k * F[base + y];
        s += k;
      }
      return v / (s || 1) + 1e-13;
    }
    /** Weighs each level by how likely it makes this position. A position almost never seen (100 off two overs) is read as
     *  the nearest one that is, so it still points the right way. */
    learn(w, F, bases, x, usual, lo, hi) {
      var _a;
      const L = new Float64Array(NL);
      for (let i = 0; i < 150; i++) {
        let top = 0;
        for (let l = 0; l < NL; l++) {
          L[l] = this.like(F[l], bases, x, lo, hi);
          top = Math.max(top, L[l]);
        }
        if (top > 1e-6 || Math.abs(x - usual) < 2) break;
        x += x > usual ? -2 : 2;
      }
      const t = (_a = this.m.tune.trust) != null ? _a : 1;
      for (let l = 0; l < NL; l++) w[l] *= L[l] ** t;
      return this.norm(w);
    }
    means(c) {
      const h = c.gap * this.m.tune.perPoint / 2;
      return [c.mu + h, c.mu - h + this.m.tune.chaseEdge];
    }
    sd() {
      const t = this.m.tune;
      return Math.hypot(t.pitchSd, t.ownSd);
    }
    /** Conditions for the side batting first, given the score so far. */
    first(c, s) {
      const w = this.weights(this.means(c)[0], this.sd());
      if (s.balls > 0 || s.runs > 0) {
        const b = Math.min(120, s.balls), k = Math.min(10, s.wkts), bases = this.mix(s).map(([st]) => (this.row(st, b) * 11 + k) * CAP);
        this.learn(w, this.fwd, bases, Math.min(CAP - 1, s.runs), Math.round(b * 1.35), 0, CAP - 1);
      }
      return this.norm(w);
    }
    /** Conditions for the chase, given how the first innings went: a big score says the pitch is good for both. */
    second(c, w1) {
      const [m1, m2] = this.means(c), t = this.m.tune, v = t.pitchSd ** 2 + t.ownSd ** 2, rho = t.pitchSd ** 2 / v;
      const sd = Math.sqrt(v * (1 - rho * rho)), out = new Float64Array(NL);
      for (let l = 0; l < NL; l++) {
        if (w1[l] < 1e-9) continue;
        const q = this.weights(m2 + rho * (this.levelMean[l] - m1), sd);
        for (let j = 0; j < NL; j++) out[j] += w1[l] * q[j];
      }
      return this.norm(out);
    }
    /** [level of the first innings][total]: the chance the side batting first defends it */
    defendTable(c) {
      const key = c.mu + "|" + c.gap;
      if (key === this.ctxKey) return this.defend;
      this.defend = LEVELS.map((_, l) => {
        const one = new Float64Array(NL);
        one[l] = 1;
        const w2 = this.second(c, one), out = new Float64Array(CAP);
        for (let x = 0; x < CAP; x++) {
          let v = 0;
          for (let j = 0; j < NL; j++) v += w2[j] * this.chase[j][x + 1];
          out[x] = 1 - v;
        }
        return out;
      });
      this.ctxKey = key;
      return this.defend;
    }
    /** The side batting now: its chance of winning, 0 to 1. */
    win(c, s) {
      if (s.target != null) return this.chaseWin(c, s);
      const w = this.first(c, s), D = this.defendTable(c), mix = this.mix(s);
      let v = 0;
      for (let l = 0; l < NL; l++) {
        if (w[l] < 1e-7) continue;
        const d = D[l];
        if (s.wkts >= 10 || s.balls >= 120) {
          v += w[l] * d[Math.min(CAP - 1, s.runs)];
          continue;
        }
        const R = this.rest[l];
        let q = 0;
        for (const [st, h] of mix) {
          const o = (this.row(st, s.balls) * 10 + s.wkts) * CAP;
          for (let x = 0; x < CAP; x++) {
            const p = R[o + x];
            if (p > 1e-9) q += h * p * d[Math.min(CAP - 1, s.runs + x)];
          }
        }
        v += w[l] * q;
      }
      return v;
    }
    chaseWeights(c, s) {
      const target = Math.min(CAP, s.target), total = target - 1;
      const w1 = this.weights(this.means(c)[0], this.sd());
      for (let l = 0; l < NL; l++) {
        let v = 0;
        for (let k = 0; k <= 10; k++) v += this.like(this.fwd[l], this.statuses.map((st) => (this.row(st, 120) * 11 + k) * CAP), Math.min(CAP - 1, total), 0, CAP - 1);
        w1[l] *= v;
      }
      const w2 = this.second(c, this.norm(w1));
      const need = target - s.runs;
      if (s.balls > 0 && s.balls < 120 && s.wkts < 10 && need > 0) {
        const usual = Math.max(1, Math.round(target * (1 - s.balls / 120)));
        this.learn(w2, this.chaseFwd(target), this.mix(s).map(([st]) => (this.row(st, s.balls) * 10 + s.wkts) * (target + 1)), need, usual, 1, target);
      }
      return w2;
    }
    chaseWin(c, s) {
      const need = Math.min(CAP, s.target - s.runs);
      if (need <= 0) return 1;
      if (s.balls >= 120 || s.wkts >= 10) return need === 1 ? 0.5 : 0;
      const w = this.chaseWeights(c, s);
      let v = 0;
      for (const [st, h] of this.mix(s)) {
        const o = (this.row(st, s.balls) * 10 + s.wkts) * (CAP + 1) + need;
        for (let l = 0; l < NL; l++) v += h * w[l] * this.chase[l][o];
      }
      return v;
    }
    /** Chance of every final first-innings total from here. */
    totals(c, s) {
      const out = new Float64Array(CAP);
      if (s.wkts >= 10 || s.balls >= 120) {
        out[Math.min(CAP - 1, s.runs)] = 1;
        return out;
      }
      const w = this.first(c, s);
      for (const [st, h] of this.mix(s)) for (let l = 0; l < NL; l++) {
        const R = this.rest[l], o = (this.row(st, s.balls) * 10 + s.wkts) * CAP;
        for (let x = 0; x + s.runs < CAP; x++) out[x + s.runs] += h * w[l] * R[o + x];
      }
      return out;
    }
    /** Projected total: the middle, and the range it lands in 8 times out of 10. */
    project(c, s) {
      return summary(this.totals(c, s));
    }
    /** The chances for the next ball, in the order of RUNS. */
    nextBall(c, s) {
      const out = new Array(K).fill(0);
      if (s.balls >= 120 || s.wkts >= 10) return out;
      for (const [st, h] of this.mix(s)) {
        const j = this.prow(st, s.balls);
        if (s.target != null) {
          const w = this.chaseWeights(c, s), rr = Math.min(72, Math.round((s.target - s.runs) / (120 - s.balls) * 12)), o = ((j * 10 + s.wkts) * 73 + Math.max(0, rr)) * K;
          for (let l = 0; l < NL; l++) for (let k = 0; k < K; k++) out[k] += h * w[l] * this.p2[l][o + k];
        } else {
          const w = this.first(c, s);
          for (let l = 0; l < NL; l++) for (let k = 0; k < K; k++) out[k] += h * w[l] * this.p1[((l * 180 + j) * 10 + s.wkts) * K + k];
        }
      }
      return out;
    }
    /** The score that would make it 50:50 at this point, with these wickets down (or, with `at`, some other chance). */
    par(c, s, at = 0.5) {
      let lo = 0, hi = s.target != null ? s.target : CAP - 1;
      if (this.win(c, { ...s, runs: lo }) >= at) return lo;
      while (hi - lo > 1) {
        const m = lo + hi >> 1;
        if (this.win(c, { ...s, runs: m }) >= at) hi = m;
        else lo = m;
      }
      const a = this.win(c, { ...s, runs: lo }), b = this.win(c, { ...s, runs: hi });
      return lo + (b > a ? (at - a) / (b - a) : 0);
    }
    /** The first-innings total that gives the side batting first an even chance. */
    parTotal(c) {
      return this.par(c, { balls: 120, wkts: 6, runs: 0 });
    }
    /** From a position, the average score after `more` balls if exactly `lose` wickets fall in them. */
    after(c, s, more, lose) {
      var _a;
      const end = Math.min(120, s.balls + more), W = Math.min(10, s.wkts + lose);
      const target = s.target, w = target != null ? this.chaseWeights(c, s) : this.first(c, s);
      let sum = 0, pr = 0;
      const width = 200, inn = target != null ? 1 : 0, p = target == null ? this.p1 : null;
      const start = this.mix(s);
      for (let l = 0; l < NL; l++) {
        if (w[l] < 1e-3) continue;
        const pl = p != null ? p : this.p2[l];
        let cur = [null, null, null, null];
        for (const [st, h] of start) {
          cur[st] = new Float64Array(11 * width);
          cur[st][s.wkts * width] = h;
        }
        for (let b = s.balls; b < end; b++) {
          const nx = [null, null, null, null];
          for (const st of this.statuses) {
            const C = cur[st];
            if (!C) continue;
            const N2 = new Float64Array(11 * width), j = this.prow(st, b);
            for (let k = s.wkts; k <= W; k++) for (let x = 0; x < width; x++) {
              const v = C[k * width + x];
              if (v < 1e-10) continue;
              const need = target != null ? target - s.runs - x : 1;
              if (k >= 10 || need <= 0) {
                N2[k * width + x] += v;
                continue;
              }
              const q = target != null ? ((j * 10 + k) * 73 + Math.min(72, Math.round(need / (120 - b) * 12))) * K : ((l * 180 + j) * 10 + k) * K;
              if (x + 1 < width) C[k * width + x + 1] += v * pl[q + 7];
              if (x + 5 < width) C[k * width + x + 5] += v * pl[q + 8];
              for (let i = 0; i < 6; i++) if (x + RUNS[i] < width) N2[k * width + x + RUNS[i]] += v * pl[q + i];
              if (k < W) N2[(k + 1) * width + x] += v * pl[q + 6];
            }
            for (const [t, h] of b + 1 < 120 ? this.next(inn, st, b + 1) : [[st, 1]]) {
              const Q = (_a = nx[t]) != null ? _a : nx[t] = new Float64Array(11 * width);
              for (let i = 0; i < N2.length; i++) Q[i] += h * N2[i];
            }
          }
          cur = nx;
        }
        for (const C of cur) if (C) for (let x = 0; x < width; x++) {
          const v = w[l] * C[W * width + x];
          pr += v;
          sum += v * x;
        }
      }
      return { runs: s.runs + (pr > 0 ? sum / pr : 0), chance: pr };
    }
  };
  function summary(p) {
    let c = 0, lo = 0, mid = 0, hi = 0, mean = 0, tot = 0;
    for (const v of p) tot += v;
    for (let x = 0; x < p.length; x++) {
      const b = c;
      c += p[x] / tot;
      mean += x * p[x] / tot;
      if (b < 0.1 && c >= 0.1) lo = x;
      if (b < 0.5 && c >= 0.5) mid = x;
      if (b < 0.9 && c >= 0.9) hi = x;
    }
    return { lo, mid, hi, mean };
  }

  // src/engine/match.ts
  var FULL = ["Australia", "England", "India", "Pakistan", "South Africa", "New Zealand", "Sri Lanka", "West Indies", "Bangladesh", "Ireland", "Zimbabwe"];
  var TEAM_ALIAS = { northernbrave: "Northern Districts", centralstags: "Central Districts", usa: "United States of America", uae: "United Arab Emirates" };
  var GROUND_ALIAS = { mcg: "Melbourne Cricket Ground", scg: "Sydney Cricket Ground", gabba: "The Gabba", utasstadium: "University of Tasmania Stadium", yorkpark: "University of Tasmania Stadium", wankhede: "Wankhede Stadium" };
  var norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
  var loose = (a, b) => a === b || a.length > 4 && b.length > 4 && (a.includes(b) || b.includes(a));
  var powerplay = (e) => e.balls === 300 ? 10 : e.surge ? 4 : 6;
  var checkpoints = (e) => e.balls === 300 ? [10, 20, 30, 40] : [powerplay(e), 10, 15];
  var surgeComp = (comp) => comp === "BBL";
  var pool = (comp) => comp === "T20I" ? "I" : comp;
  function teamsIn(f, comp) {
    const p = pool(comp) + "|";
    return Object.keys(f.teams).filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)).sort();
  }
  function findTeam(f, comp, name) {
    var _a;
    const all = teamsIn(f, comp), x = norm(name), al = TEAM_ALIAS[x];
    if (al && all.includes(al)) return al;
    return (_a = all.find((t) => norm(t) === x)) != null ? _a : all.find((t) => loose(norm(t), x));
  }
  var teamFacts = (f, comp, name) => {
    const t = findTeam(f, comp, name);
    return t ? f.teams[pool(comp) + "|" + t] : void 0;
  };
  function findGround(f, ground, city) {
    var _a;
    if (!ground) return void 0;
    const g0 = ground.replace(/\s*\(.*?\)/g, "").split(",")[0].trim(), g = (_a = f.same[g0]) != null ? _a : g0, x = norm(g), names = Object.keys(f.venues);
    const al = GROUND_ALIAS[x];
    if (al && f.venues[al]) return al;
    const hits = names.filter((v) => norm(v) === x);
    if (hits.length === 1) return hits[0];
    const near = hits.length ? hits : names.filter((v) => loose(norm(v.split("|")[0]), x));
    return near.length === 1 ? near[0] : near.find((v) => city && norm(f.venues[v].city) === norm(city));
  }
  var groundsIn = (f, comp) => Object.keys(f.venues).filter((v) => f.venues[v].comps.includes(comp)).sort();
  function ratings(f, later = []) {
    const r = new Map(Object.entries(f.teams).map(([k, t]) => [k, t.elo]));
    let used = 0;
    [...later].filter((x) => x.date > f.upto).sort((x, y) => x.date.localeCompare(y.date)).forEach((x) => {
      const a = findTeam(f, x.comp, x.a), b = findTeam(f, x.comp, x.b);
      if (!a || !b) return;
      const ka = pool(x.comp) + "|" + a, kb = pool(x.comp) + "|" + b, ea = r.get(ka), eb = r.get(kb);
      const d = 12 * 1.4 * ((x.aWon ? 1 : 0) - 1 / (1 + Math.pow(10, (eb - ea) / 400)));
      r.set(ka, ea + d);
      r.set(kb, eb - d);
      used++;
    });
    return { of: (comp, t) => {
      var _a;
      return r.get(pool(comp) + "|" + ((_a = findTeam(f, comp, t)) != null ? _a : ""));
    }, used };
  }
  function contextFor(f, m, r = ratings(f)) {
    var _a;
    const small = !(FULL.includes(m.bat) && FULL.includes(m.bowl)), lg = m.comp === "T20I" && small ? "T20IA" : m.comp === "ODI" && small ? "ODIA" : m.comp;
    const ground = findGround(f, m.ground, m.city), a = r.of(m.comp, m.bat), b = r.of(m.comp, m.bowl), missing = [];
    if (a == null) missing.push(m.bat);
    if (b == null) missing.push(m.bowl);
    if (m.ground && !ground) missing.push(m.ground);
    const host = ground && f.homeEdge ? f.venues[ground].home : null, edge = host ? host === findTeam(f, m.comp, m.bat) ? f.homeEdge : host === findTeam(f, m.comp, m.bowl) ? -f.homeEdge : 0 : 0;
    return { mu: ((_a = f.leagues[lg]) != null ? _a : 168) + (ground ? f.venues[ground].adj : 0), gap: (a == null || b == null ? 0 : a - b) + edge, ground, missing };
  }
  var possessive = (t) => t + (t.endsWith("s") ? "'" : "'s");
  var oversText = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? "." + balls % 6 : ""}`;
  function read(e, c, s) {
    const win = e.win(c, s), par = e.par(c, s), left = e.balls - s.balls;
    return { win, par, diff: s.runs - par, project: s.target == null ? e.project(c, s) : void 0, need: s.target != null ? s.target - s.runs : void 0, ballsLeft: left, rate: s.balls ? s.runs / s.balls * 6 : 0, needRate: s.target != null && left > 0 ? (s.target - s.runs) / left * 6 : void 0 };
  }
  function whatIfs(e, c, s) {
    if (s.balls >= e.balls || s.wkts >= 10 || s.target != null && s.runs >= s.target) return [];
    const now = e.win(c, s), out = [];
    const long = e.balls === 300, over = Math.min(6, e.balls - s.balls), ends = "after " + oversText(s.balls + over);
    const add = (id, label, n) => {
      if (n.target != null) n.runs = Math.min(n.runs, n.target);
      const w = e.win(c, n);
      out.push({ id, label, detail: `${n.runs}/${n.wkts} ${ends}`, win: w, change: w - now, state: n, total: n.target == null ? e.project(c, n).mid : void 0 });
    };
    const per = Math.round(e.after(c, s, over, 0).runs - s.runs);
    const few = Math.min(long ? 2 : 4, over), many = Math.max(long ? 12 : 15, per + 6);
    add("quiet", `Quiet over: ${few}, no wicket`, { ...s, balls: s.balls + over, runs: s.runs + few });
    add("big", `Big over: ${many}, no wicket`, { ...s, balls: s.balls + over, runs: s.runs + many });
    for (const k of [1, 2]) if (s.wkts + k <= 10) {
      const r = Math.round(e.after(c, s, over, k).runs);
      add("w" + k, k === 1 ? "Lose a wicket next over" : "Lose two next over", { ...s, balls: s.balls + over, wkts: s.wkts + k, runs: r });
    }
    return out;
  }
  function phaseOutcomes(e, c, s, toOver) {
    const over = toOver != null ? toOver : checkpoints(e).find((o) => o * 6 - s.balls >= 6);
    if (!over || over * 6 <= s.balls || s.wkts >= 10) return null;
    const rows = [];
    for (let k = 0; k <= 4 && s.wkts + k < 10; k++) {
      const a = e.after(c, s, over * 6 - s.balls, k);
      let runs = Math.round(a.runs);
      if (s.target != null) runs = Math.min(runs, s.target);
      const n = { ...s, balls: over * 6, wkts: s.wkts + k, runs };
      rows.push({ wkts: n.wkts, lost: k, chance: a.chance, runs, win: e.win(c, n), total: s.target == null ? e.project(c, n).mid : void 0, state: n });
    }
    return { over, rows };
  }
  function parSheet(e, c, target, overs = [2, 4, 6, 8, 10, 12, 14, 16, 18], wkts = [0, 1, 2, 3, 4, 5, 6, 7]) {
    return overs.map((o) => ({ over: o, par: wkts.map((w) => Math.round(e.par(c, { balls: o * 6, wkts: w, runs: 0, target }))) }));
  }
  function similar(f, s) {
    var _a, _b, _c;
    const over = Math.round(s.balls / 6), bin = (_a = f.bin) != null ? _a : 5;
    if (over < 1 || over > ((_b = f.overs) != null ? _b : 20) - 1 || s.wkts > 9) return null;
    const shift = over * 6 - s.balls, rate = s.balls ? s.runs / s.balls : 1.3, runs = s.runs + shift * rate, chase = s.target != null;
    const mid = Math.floor((chase ? s.target - runs : runs) / bin);
    for (const spread of [1, 2, 3]) {
      let n = 0, won = 0, fin = 0;
      for (const r of chase ? f.like2 : f.like1) if (r[0] === over && r[1] === s.wkts && Math.abs(r[2] - mid) <= spread) {
        n += r[3];
        won += r[4];
        fin += (_c = r[5]) != null ? _c : 0;
      }
      if (n >= 30 || spread === 3 && n >= 8) return { n, won, pct: won / n, avg: chase ? void 0 : Math.round(fin / n), over };
    }
    return null;
  }
  function historyAt(f, group, over, wkts) {
    var _a;
    const r = ((_a = f.hist[group]) != null ? _a : []).find((x) => x[0] === over && x[1] === wkts);
    return r ? { n: r[2], won: r[3] / r[2], runs: r[4], fin: r[5] } : null;
  }
  function story(e, c, first, second, total, surges) {
    const sg = (inn, balls) => surges ? surges[inn] >= 0 && surges[inn] <= balls / 6 ? surges[inn] : -1 : void 0;
    const end = (i) => Math.min(e.balls, (i + 1) * 6);
    const out = [{ inn: 1, balls: 0, runs: 0, wkts: 0, win: e.win(c, { balls: 0, wkts: 0, runs: 0 }) }];
    first.forEach(([runs, wkts], i) => out.push({ inn: 1, balls: end(i), runs, wkts, win: e.win(c, { balls: end(i), wkts, runs, surge: sg(0, (i + 1) * 6) }) }));
    if (second && total != null) second.forEach(([runs, wkts], i) => {
      const balls = end(i);
      out.push({ inn: 2, balls, runs, wkts, win: 1 - e.win(c, { balls, wkts, runs, target: total + 1, surge: sg(1, balls) }) });
    });
    return out;
  }
  function parseScore(t, all = 120) {
    var _a;
    const m = /^\s*(\d+)\s*(?:\/\s*(\d+))?\s*(?:\((\d+)(?:\.(\d))?\s*ov(?:ers?)?\))?/i.exec(t != null ? t : "");
    if (!m) return null;
    const wkts = m[2] == null ? 10 : Math.min(10, +m[2]), balls = m[3] == null ? all : Math.min(all, +m[3] * 6 + Math.min(5, +((_a = m[4]) != null ? _a : 0)));
    if (m[3] == null && +m[1] === 0 && wkts === 0) return { runs: 0, wkts: 0, balls: 0, done: false };
    return { runs: +m[1], wkts, balls, done: m[3] == null || wkts >= 10 || balls >= all };
  }
  function surgeWorth(e, c, s) {
    if (!e.surge || s.balls < 72 || s.balls >= 114 || s.wkts >= 10) return null;
    const a = { ...s, surge: -1 }, b = { ...s, surge: 10 };
    return { points: e.win(c, a) - e.win(c, b), runs: s.target == null ? e.project(c, a).mean - e.project(c, b).mean : void 0 };
  }
  function duelsFor(f, comp, a, b) {
    var _a;
    const A = new Set(xiNames(f, comp, a)), B = new Set(xiNames(f, comp, b));
    return ((_a = f.duels[pool(comp)]) != null ? _a : []).filter(([x, y]) => A.has(x) && B.has(y) || B.has(x) && A.has(y)).map(([bat, bowl, runs, balls, out]) => ({ bat, bowl, runs, balls, out, side: A.has(bat) ? "a" : "b" })).sort((x, y) => y.balls - x.balls);
  }
  var xiNames = (f, comp, t) => {
    var _a, _b;
    return (_b = (_a = teamFacts(f, comp, t)) == null ? void 0 : _a.xi) != null ? _b : [];
  };
  var planPhases = (e) => e.balls === 300 ? [{ name: "Powerplay", overs: "overs 1 to 10", end: 60 }, { name: "Middle", overs: "overs 11 to 40", end: 240 }, { name: "Death", overs: "overs 41 to 50", end: 300 }] : [{ name: "Powerplay", overs: `overs 1 to ${powerplay(e)}`, end: powerplay(e) * 6 }, { name: "Middle", overs: `overs ${powerplay(e) + 1} to 15`, end: 90 }, { name: "Death", overs: "overs 16 to 20", end: 120 }];
  var planStarts = (e) => e.balls === 300 ? [
    { label: "Ordinary innings", plan: [[50, 1], [160, 4], [72, 3]] },
    { label: "Two down in the powerplay", plan: [[44, 2], [152, 4], [66, 3]] },
    { label: "Flying start", plan: [[72, 0], [172, 4], [74, 3]] },
    { label: "Early collapse", plan: [[36, 4], [130, 3], [40, 3]] },
    { label: "Slow start, big finish", plan: [[38, 0], [150, 2], [98, 4]] }
  ] : e.surge ? [
    { label: "Ordinary innings", plan: [[32, 1], [84, 2], [54, 3]] },
    { label: "Two down in the powerplay", plan: [[28, 2], [80, 3], [50, 3]] },
    { label: "Flying start", plan: [[45, 0], [94, 3], [54, 3]] },
    { label: "Early collapse", plan: [[20, 3], [68, 3], [44, 3]] },
    { label: "Slow start, big finish", plan: [[25, 0], [72, 2], [74, 3]] }
  ] : [
    { label: "Ordinary innings", plan: [[47, 1], [74, 2], [52, 3]] },
    { label: "Two down in the powerplay", plan: [[42, 2], [70, 3], [48, 3]] },
    { label: "Flying start", plan: [[62, 0], [78, 3], [52, 3]] },
    { label: "Early collapse", plan: [[34, 4], [58, 2], [42, 2]] },
    { label: "Slow start, big finish", plan: [[38, 1], [64, 1], [72, 3]] }
  ];
  function buildInnings(e, c, plan) {
    let runs = 0, wkts = 0;
    return plan.map(([r, w], i) => {
      const out = wkts >= 10;
      if (!out) {
        runs += r;
        wkts = Math.min(10, wkts + w);
      }
      const s = { balls: planPhases(e)[i].end, runs, wkts };
      return { ...s, win: e.win(c, s), out };
    });
  }
  var parLine = (e, c) => [[0, 0], ...(e.balls === 300 ? [[60, 1], [150, 3], [240, 5], [300, 7]] : [[powerplay(e) * 6, 1], [60, 2], [90, 4], [120, 6]]).map(([balls, wkts]) => [balls, e.par(c, { balls, wkts, runs: 0 })])];
  function winBoard(e, c, over, target, side = 4, gap = 7, surge) {
    const at = (w, r) => e.win(c, { balls: over * 6, wkts: w, runs: r, target, surge }), top = target != null ? target - 1 : e.balls === 300 ? 449 : 299;
    const mid = Math.round(e.par(c, { balls: over * 6, wkts: e.balls === 300 ? Math.min(5, Math.ceil(over / 10)) : Math.min(3, Math.ceil(over / 5)), runs: 0, target, surge }));
    const cols = [...new Set(Array.from({ length: side * 2 + 1 }, (_, i) => Math.max(0, Math.min(top, mid + (i - side) * gap))))], rows = [];
    for (let w = 0; w < 8; w++) rows.push({ w, par: Math.round(e.par(c, { balls: over * 6, wkts: w, runs: 0, target, surge })), p: cols.map((r, j) => {
      var _a, _b;
      return Math.min(at(w, r), (_b = (_a = rows[w - 1]) == null ? void 0 : _a.p[j]) != null ? _b : 1);
    }) });
    return { cols, rows };
  }

  // src/engine/blind.ts
  function moment(r, i) {
    const [date, comp, ground, a, b, mu, gap, inn, balls, runs, wkts, surge, model, won, s] = r;
    const first = `${a} ${s[0]}${s[1] < 10 ? "/" + s[1] : ""}`, second = `${b} ${s[2]}${s[3] < 10 ? "/" + s[3] : ""}`;
    return { key: `${date}|${a}|${inn}|${i}`, date, comp, ground, bat: inn ? b : a, bowl: inn ? a : b, mu, edge: inn ? -gap : gap, inn: inn ? 2 : 1, balls, runs, wkts, surge, model, won, result: `${first}, ${second}`, ...inn ? { target: s[0] + 1 } : {} };
  }
  var points = (p, won) => Math.round(100 * (1 - (p - won) ** 2));
  var edgeText = (edge) => {
    const a = Math.abs(edge);
    return a < 35 ? "The sides are rated about level" : `The batting side is rated ${a < 100 ? "a bit" : a < 200 ? "clearly" : "much"} ${edge > 0 ? "stronger" : "weaker"}`;
  };
  var newGame = () => ({ you: 0, model: 0, n: 0, beat: 0, seen: [] });
  function pick(g, count, random) {
    const left = Array.from({ length: count }, (_, i) => i).filter((i) => !g.seen.includes(i));
    const from = left.length ? left : Array.from({ length: count }, (_, i) => i);
    return from[Math.min(from.length - 1, Math.floor(random * from.length))];
  }
  function play(g, i, m, you) {
    const a = points(you, m.won), b = points(m.model, m.won);
    return { you: g.you + a, model: g.model + b, n: g.n + 1, beat: g.beat + (a > b ? 1 : 0), seen: g.seen.includes(i) ? [i] : [...g.seen, i] };
  }

  // src/engine/oneday.ts
  var K2 = 9;
  var CAP2 = 520;
  var N = 300;
  var OVERS = 50;
  var RATES = 73;
  var EXACT = 270;
  var LEVELS2 = [-9, -6.5, -4.5, -2.8, -1.2, 0.3, 1.8, 3.5, 5.5, 8, 10.5];
  var NL2 = LEVELS2.length;
  var ROWS = EXACT / 3 + (N - EXACT) + 1;
  var kept = (b) => b >= EXACT || b % 3 === 0;
  var row = (b) => b >= EXACT ? EXACT / 3 + b - EXACT : Math.round(b / 3);
  function hats2(x, k) {
    const n = k.length, out = new Float64Array(n);
    x = Math.min(k[n - 1], Math.max(k[0], x));
    let j = 0;
    while (j < n - 2 && x >= k[j + 1]) j++;
    const f = (x - k[j]) / (k[j + 1] - k[j]);
    out[j] = 1 - f;
    out[j + 1] = f;
    return out;
  }
  var rateOf = (need, b) => Math.min(RATES - 1, Math.max(0, Math.round(need / (N - b) * 12)));
  var ODI_TUNE = { pitchSd: 35, ownSd: 25, perPoint: 0.25, chaseEdge: 14, trust: 0.5 };
  var OneDay = class _OneDay {
    constructor(m, wait = false) {
      this.balls = N;
      this.surge = false;
      this.levelMean = [];
      /** Next-ball chances, by level: first innings [over][wicket][outcome]; chasing [over][wicket][rate][outcome] */
      this.p1 = [];
      this.p2 = [];
      this.rest = [];
      this.fwd = [];
      this.chase = [];
      this.back = /* @__PURE__ */ new Map();
      this.key = "";
      this.defend = [];
      this.lastW = "";
      this.lastWv = new Float64Array(NL2);
      this.m = m;
      if (!wait) for (let l = 0; l < NL2; l++) this.add(l);
    }
    static async make(m) {
      const e = new _OneDay(m, true);
      for (let l = 0; l < NL2; l++) {
        await new Promise((r) => setTimeout(r));
        e.add(l);
      }
      return e;
    }
    add(l) {
      this.p1.push(this.first1(LEVELS2[l]));
      this.p2.push(this.chase1(LEVELS2[l]));
      this.rest.push(this.buildRest(l));
      this.fwd.push(this.buildFwd(l));
      this.chase.push(this.buildChase(l));
      let s = 0;
      for (let x = 0; x < CAP2; x++) s += x * this.rest[l][x];
      this.levelMean.push(s);
    }
    // ---------- next ball ----------
    sum(z, a, b, c, off) {
      for (let i = 0; i < a.length; i++) if (a[i]) {
        for (let j = 0; j < b.length; j++) if (b[j]) {
          const v = a[i] * b[j], ci = c[off + i * b.length + j];
          for (let k = 0; k < K2; k++) z[k] += v * ci[k];
        }
      }
    }
    soft(z, out, o) {
      let s = 0;
      for (let k = 0; k < K2; k++) {
        z[k] = Math.exp(z[k]);
        s += z[k];
      }
      for (let k = 0; k < K2; k++) out[o + k] = z[k] / s;
    }
    first1(lv) {
      const { B1, W1, c1 } = this.m, out = new Float32Array(OVERS * 10 * K2), g = c1[c1.length - 1];
      for (let o = 0; o < OVERS; o++) for (let w = 0; w < 10; w++) {
        const z = Float64Array.from(g, (v) => v * lv);
        this.sum(z, hats2(o, B1), hats2(w, W1), c1, 0);
        this.soft(z, out, (o * 10 + w) * K2);
      }
      return out;
    }
    chase1(lv) {
      const { B2, W1, BR, RR, WR, c2 } = this.m, out = new Float32Array(OVERS * 10 * RATES * K2), g = c2[c2.length - 1], n1 = B2.length * W1.length, n2 = BR.length * RR.length;
      const hr = Array.from({ length: RATES }, (_, r) => hats2(r / 2, RR));
      for (let o = 0; o < OVERS; o++) {
        const h2 = hats2(o, B2), hb = hats2(o, BR);
        for (let w = 0; w < 10; w++) {
          const h1 = hats2(w, W1), hw = hats2(w, WR);
          for (let r = 0; r < RATES; r++) {
            const z = Float64Array.from(g, (v) => v * lv);
            this.sum(z, h2, h1, c2, 0);
            this.sum(z, hb, hr[r], c2, n1);
            this.sum(z, hw, hr[r], c2, n1 + n2);
            this.soft(z, out, ((o * 10 + w) * RATES + r) * K2);
          }
        }
      }
      return out;
    }
    // ---------- the tables ----------
    buildRest(l) {
      const out = new Float32Array(ROWS * 10 * CAP2), p = this.p1[l];
      let nx = new Float32Array(10 * CAP2), cur = new Float32Array(10 * CAP2);
      for (let w = 0; w < 10; w++) nx[w * CAP2] = 1;
      out.set(nx, row(N) * 10 * CAP2);
      for (let b = N - 1; b >= 0; b--) {
        const ov = Math.floor(b / 6) * 10;
        for (let w = 0; w < 10; w++) {
          const q = (ov + w) * K2, n = w * CAP2, nw = n + CAP2;
          for (let x = 0; x < CAP2; x++) {
            let v = p[q] * nx[n + x];
            for (let k = 1; k < 6; k++) if (x >= RUNS[k]) v += p[q + k] * nx[n + x - RUNS[k]];
            v += p[q + 6] * (w < 9 ? nx[nw + x] : x === 0 ? 1 : 0);
            if (x >= 1) v += p[q + 7] * cur[n + x - 1];
            if (x >= 5) v += p[q + 8] * cur[n + x - 5];
            cur[n + x] = v;
          }
        }
        if (kept(b)) out.set(cur, row(b) * 10 * CAP2);
        [nx, cur] = [cur, nx];
      }
      return out;
    }
    buildFwd(l) {
      const out = new Float32Array(ROWS * 11 * CAP2), p = this.p1[l];
      let cur = new Float32Array(11 * CAP2), nx = new Float32Array(11 * CAP2);
      cur[0] = 1;
      for (let b = 0; b < N; b++) {
        nx.fill(0);
        const ov = Math.floor(b / 6) * 10;
        for (let x = 0; x < CAP2; x++) nx[10 * CAP2 + x] = cur[10 * CAP2 + x];
        const keep = kept(b);
        for (let w = 0; w < 10; w++) {
          const q = (ov + w) * K2, o = w * CAP2;
          for (let x = 0; x < CAP2; x++) {
            const v = cur[o + x];
            if (v < 1e-12) continue;
            if (x + 1 < CAP2) cur[o + x + 1] += v * p[q + 7];
            if (x + 5 < CAP2) cur[o + x + 5] += v * p[q + 8];
            for (let k = 0; k < 6; k++) if (x + RUNS[k] < CAP2) nx[o + x + RUNS[k]] += v * p[q + k];
            nx[o + CAP2 + x] += v * p[q + 6];
          }
        }
        if (keep) out.set(cur, row(b) * 11 * CAP2);
        [cur, nx] = [nx, cur];
      }
      out.set(cur, row(N) * 11 * CAP2);
      return out;
    }
    buildChase(l) {
      const W = CAP2 + 1, out = new Float32Array(ROWS * 10 * W), p = this.p2[l];
      let nx = new Float32Array(10 * W), cur = new Float32Array(10 * W);
      for (let w = 0; w < 10; w++) {
        nx[w * W] = cur[w * W] = 1;
        nx[w * W + 1] = 0.5;
      }
      out.set(nx, row(N) * 10 * W);
      for (let b = N - 1; b >= 0; b--) {
        const ov = Math.floor(b / 6) * 10;
        for (let w = 0; w < 10; w++) {
          const n = w * W, pq = (ov + w) * RATES;
          cur[n] = 1;
          for (let need = 1; need < W; need++) {
            const q = (pq + rateOf(need, b)) * K2;
            let v = p[q + 6] * (w < 9 ? nx[n + W + need] : need === 1 ? 0.5 : 0) + p[q + 7] * cur[n + need - 1] + p[q + 8] * cur[n + Math.max(0, need - 5)];
            for (let k = 0; k < 6; k++) v += p[q + k] * nx[n + Math.max(0, need - RUNS[k])];
            cur[n + need] = v;
          }
        }
        if (kept(b)) out.set(cur, row(b) * 10 * W);
        [nx, cur] = [cur, nx];
      }
      return out;
    }
    /** Chance of each position on the way through a chase of this target. Only the last one asked for is kept. */
    chaseFwd(target) {
      const had = this.back.get(target);
      if (had) return had;
      const T = target + 1;
      const all = LEVELS2.map((_, l) => {
        const out = new Float32Array(ROWS * 10 * T), p = this.p2[l];
        let cur = new Float32Array(10 * T), nx = new Float32Array(10 * T);
        cur[target] = 1;
        for (let b = 0; b < N; b++) {
          nx.fill(0);
          const ov = Math.floor(b / 6) * 10;
          for (let w = 0; w < 10; w++) {
            const o = w * T, pq = (ov + w) * RATES;
            for (let need = target; need >= 1; need--) {
              const v = cur[o + need];
              if (v < 1e-12) continue;
              const q = (pq + rateOf(need, b)) * K2;
              if (need > 1) cur[o + need - 1] += v * p[q + 7];
              if (need > 5) cur[o + need - 5] += v * p[q + 8];
              for (let k = 0; k < 6; k++) if (need > RUNS[k]) nx[o + need - RUNS[k]] += v * p[q + k];
              if (w < 9) nx[o + T + need] += v * p[q + 6];
            }
          }
          if (kept(b)) out.set(cur, row(b) * 10 * T);
          [cur, nx] = [nx, cur];
        }
        return out;
      });
      this.back.clear();
      this.back.set(target, all);
      return all;
    }
    // ---------- conditions (as in engine.ts) ----------
    weights(mean, sd) {
      const t = this.levelMean, w = new Float64Array(NL2), cdf = (x) => 1 / (1 + Math.exp(-1.702 * (x - mean) / sd));
      for (let i = 0; i < NL2; i++) w[i] = (i === NL2 - 1 ? 1 : cdf((t[i] + t[i + 1]) / 2)) - (i === 0 ? 0 : cdf((t[i - 1] + t[i]) / 2));
      return w;
    }
    norm(w) {
      let s = 0;
      for (const v of w) s += v;
      if (s > 0) for (let i = 0; i < NL2; i++) w[i] /= s;
      return w;
    }
    like(F, base, x, lo, hi) {
      let v = 0, s = 0;
      for (let d = -5; d <= 5; d++) {
        const y = x + d;
        if (y < lo || y > hi) continue;
        const k = 6 - Math.abs(d);
        v += k * F[base + y];
        s += k;
      }
      return v / (s || 1) + 1e-13;
    }
    learn(w, F, base, x, usual, lo, hi) {
      const L = new Float64Array(NL2);
      for (let i = 0; i < 200; i++) {
        let top = 0;
        for (let l = 0; l < NL2; l++) {
          L[l] = this.like(F[l], base, x, lo, hi);
          top = Math.max(top, L[l]);
        }
        if (top > 1e-6 || Math.abs(x - usual) < 3) break;
        x += x > usual ? -3 : 3;
      }
      for (let l = 0; l < NL2; l++) w[l] *= L[l] ** this.m.tune.trust;
      return this.norm(w);
    }
    /** A big gap in ratings counts for less and less: upsets happen more than ratings say. */
    means(c) {
      const z = 400, h = z * Math.tanh(c.gap / z) * this.m.tune.perPoint / 2;
      return [c.mu + h, c.mu - h + this.m.tune.chaseEdge];
    }
    sd() {
      return Math.hypot(this.m.tune.pitchSd, this.m.tune.ownSd);
    }
    first(c, s) {
      const w = this.weights(this.means(c)[0], this.sd());
      if (s.balls > 0 || s.runs > 0) this.learn(w, this.fwd, (row(Math.min(N, s.balls)) * 11 + Math.min(10, s.wkts)) * CAP2, Math.min(CAP2 - 1, s.runs), Math.round(s.balls * 0.85), 0, CAP2 - 1);
      return this.norm(w);
    }
    second(c, w1) {
      const [m1, m2] = this.means(c), t = this.m.tune, v = t.pitchSd ** 2 + t.ownSd ** 2, rho = t.pitchSd ** 2 / v, sd = Math.sqrt(v * (1 - rho * rho)), out = new Float64Array(NL2);
      for (let l = 0; l < NL2; l++) {
        if (w1[l] < 1e-9) continue;
        const q = this.weights(m2 + rho * (this.levelMean[l] - m1), sd);
        for (let j = 0; j < NL2; j++) out[j] += w1[l] * q[j];
      }
      return this.norm(out);
    }
    defendTable(c) {
      const t = this.m.tune, key = [c.mu, c.gap, t.perPoint, t.pitchSd, t.ownSd, t.chaseEdge].join("|");
      if (key === this.key) return this.defend;
      this.defend = LEVELS2.map((_, l) => {
        const one = new Float64Array(NL2);
        one[l] = 1;
        const w2 = this.second(c, one), out = new Float64Array(CAP2);
        for (let x = 0; x < CAP2; x++) {
          let v = 0;
          for (let j = 0; j < NL2; j++) v += w2[j] * this.chase[j][x + 1];
          out[x] = 1 - v;
        }
        return out;
      });
      this.key = key;
      return this.defend;
    }
    chaseWeights(c, s) {
      const t = this.m.tune, key = [c.mu, c.gap, s.balls, s.wkts, s.runs, s.target, t.trust, t.pitchSd, t.ownSd, t.perPoint, t.chaseEdge].join("|");
      if (key === this.lastW) return this.lastWv;
      const target = Math.min(CAP2, s.target), w1 = this.weights(this.means(c)[0], this.sd());
      for (let l = 0; l < NL2; l++) {
        let v = 0;
        for (let k = 0; k <= 10; k++) v += this.like(this.fwd[l], (row(N) * 11 + k) * CAP2, Math.min(CAP2 - 1, target - 1), 0, CAP2 - 1);
        w1[l] *= v;
      }
      const w2 = this.second(c, this.norm(w1)), need = target - s.runs;
      if (s.balls > 0 && s.balls < N && s.wkts < 10 && need > 0) this.learn(w2, this.chaseFwd(target), (row(s.balls) * 10 + s.wkts) * (target + 1), need, Math.max(1, Math.round(target * (1 - s.balls / N))), 1, target);
      this.lastW = key;
      this.lastWv = w2;
      return w2;
    }
    // ---------- answers ----------
    win(c, s) {
      if (s.target != null) {
        const need = Math.min(CAP2, s.target - s.runs);
        if (need <= 0) return 1;
        if (s.balls >= N || s.wkts >= 10) return need === 1 ? 0.5 : 0;
        const w2 = this.chaseWeights(c, s), o2 = (row(s.balls) * 10 + s.wkts) * (CAP2 + 1) + need;
        let v2 = 0;
        for (let l = 0; l < NL2; l++) v2 += w2[l] * this.chase[l][o2];
        return v2;
      }
      const w = this.first(c, s), D = this.defendTable(c), o = (row(Math.min(N, s.balls)) * 10 + Math.min(9, s.wkts)) * CAP2;
      let v = 0;
      for (let l = 0; l < NL2; l++) {
        if (w[l] < 1e-7) continue;
        if (s.wkts >= 10 || s.balls >= N) {
          v += w[l] * D[l][Math.min(CAP2 - 1, s.runs)];
          continue;
        }
        const R = this.rest[l];
        let q = 0;
        for (let x = 0; x < CAP2; x++) {
          const p = R[o + x];
          if (p > 1e-9) q += p * D[l][Math.min(CAP2 - 1, s.runs + x)];
        }
        v += w[l] * q;
      }
      return v;
    }
    totals(c, s) {
      const out = new Float64Array(CAP2);
      if (s.wkts >= 10 || s.balls >= N) {
        out[Math.min(CAP2 - 1, s.runs)] = 1;
        return out;
      }
      const w = this.first(c, s), o = (row(s.balls) * 10 + s.wkts) * CAP2;
      for (let l = 0; l < NL2; l++) for (let x = 0; x + s.runs < CAP2; x++) out[x + s.runs] += w[l] * this.rest[l][o + x];
      return out;
    }
    project(c, s) {
      return summary(this.totals(c, s));
    }
    par(c, s, at = 0.5) {
      let lo = 0, hi = s.target != null ? s.target : CAP2 - 1;
      if (this.win(c, { ...s, runs: lo }) >= at) return lo;
      while (hi - lo > 1) {
        const m = lo + hi >> 1;
        if (this.win(c, { ...s, runs: m }) >= at) hi = m;
        else lo = m;
      }
      const a = this.win(c, { ...s, runs: lo }), b = this.win(c, { ...s, runs: hi });
      return lo + (b > a ? (at - a) / (b - a) : 0);
    }
    parTotal(c) {
      return this.par(c, { balls: N, wkts: 7, runs: 0 });
    }
    after(c, s, more, lose) {
      const end = Math.min(N, s.balls + more), W = Math.min(10, s.wkts + lose), target = s.target, w = target != null ? this.chaseWeights(c, s) : this.first(c, s), width = Math.min(CAP2, 60 + more * 2);
      let sum = 0, pr = 0;
      for (let l = 0; l < NL2; l++) {
        if (w[l] < 0.01) continue;
        const p = target != null ? this.p2[l] : this.p1[l];
        let cur = new Float64Array(11 * width);
        cur[s.wkts * width] = 1;
        for (let b = s.balls; b < end; b++) {
          const nx = new Float64Array(11 * width), ov = Math.floor(b / 6) * 10;
          for (let k = s.wkts; k <= W; k++) for (let x = 0; x < width; x++) {
            const v = cur[k * width + x];
            if (v < 1e-10) continue;
            const need = target != null ? target - s.runs - x : 1;
            if (k >= 10 || need <= 0) {
              nx[k * width + x] += v;
              continue;
            }
            const q = target != null ? ((ov + k) * RATES + rateOf(need, b)) * K2 : (ov + k) * K2;
            if (x + 1 < width) cur[k * width + x + 1] += v * p[q + 7];
            if (x + 5 < width) cur[k * width + x + 5] += v * p[q + 8];
            for (let i = 0; i < 6; i++) if (x + RUNS[i] < width) nx[k * width + x + RUNS[i]] += v * p[q + i];
            if (k < W) nx[(k + 1) * width + x] += v * p[q + 6];
          }
          cur = nx;
        }
        for (let x = 0; x < width; x++) {
          const v = w[l] * cur[W * width + x];
          pr += v;
          sum += v * x;
        }
      }
      return { runs: s.runs + (pr > 0 ? sum / pr : 0), chance: pr };
    }
  };

  // src/engine/five.ts
  var FULL_OVERS = 450;
  var FIVE_TUNE = { pitch: 50, inns: 10, pace: 1500, paceInns: 450, carry: 0.2, gap: 1.3 };
  var hat = (x, k, c) => {
    const n = k.length;
    x = Math.min(k[n - 1], Math.max(k[0], x));
    let j = 0;
    while (j < n - 2 && x >= k[j + 1]) j++;
    const f = (x - k[j]) / (k[j + 1] - k[j]);
    return c[j] * (1 - f) + c[j + 1] * f;
  };
  var LEAD = 900;
  var OV = 260;
  var live0 = (inns) => {
    const x = inns[inns.length - 1];
    return x && !x.done ? x : { runs: 0, wkts: 0 };
  };
  var dice = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };
  var Five = class _Five {
    constructor(m) {
      /** Runs in an over, by expected runs in tenths: 128 equally likely outcomes each */
      this.spread = [];
      this.m = m;
      this.W = this.tab(m.wk);
      this.R = this.tab(m.rn);
      for (let k = 0; k <= 140; k++) {
        const mu = Math.max(0.05, k / 10), v = m.disp, p = 1 / v, r = mu / (v - 1), out = new Uint8Array(128);
        let q = p ** r, c = q, x = 0;
        for (let i = 0; i < 128; i++) {
          const u = (i + 0.5) / 128;
          while (c < u && x < 36) {
            q *= (r + x) / (x + 1) * (1 - p);
            x++;
            c += q;
          }
          out[i] = x;
        }
        this.spread.push(out);
      }
      const A = (n, f) => Float64Array.from({ length: n }, (_, i) => f(i)), z = (c) => [0, ...c], a = m.dec1, b = m.dec3;
      this.d1a = A(1100, (r) => a[0] + hat(r, [250, 400, 500, 600, 700], z(a.slice(1, 5))));
      this.d1b = A(10, (w) => hat(w, [3, 6, 9], z(a.slice(5, 7))));
      this.d1c = A(2 * LEAD + 1, (l) => hat(l - LEAD, [-100, 0, 150, 300], z(a.slice(7, 10))));
      this.d1l = A(FULL_OVERS + 1, (l) => hat(l, [100, 250, 400], z(a.slice(10, 12))));
      this.d3a = A(LEAD + 1, (l) => b[0] + hat(l, [150, 250, 300, 350, 400, 475, 600], z(b.slice(1, 7))));
      this.d3b = A(FULL_OVERS + 1, (l) => hat(l, [0, 60, 100, 140, 200, 280], z(b.slice(7, 12))));
      this.d3c = A(101, (q) => hat(q / 10, [1, 2, 3, 4, 5, 7], z(b.slice(12, 17))));
      this.d3w = A(10, (w) => hat(w, [3, 6, 9], z(b.slice(17, 19))));
    }
    tab(r) {
      const m = this.m, A = (n, f) => Float64Array.from({ length: n }, (_, i) => f(i));
      return { w: A(10, (w) => r.m + hat(w, m.KW, r.w)), o: A(OV, (o) => hat(o, m.KO, r.o)), inn: [0, r.i1[0], r.i2[0], r.i3[0]], t0: A(1100, (x) => hat(x, m.KT, r.t0)), d1: A(2 * LEAD + 1, (l) => hat(l - LEAD, m.KD, r.d1)), d2: A(2 * LEAD + 1, (l) => hat(l - LEAD, m.KD, r.d2)), l2: A(FULL_OVERS + 1, (l) => hat(l, m.KL, r.l2)), q3: A(101, (q) => hat(q / 10, m.KR, r.q3)), l3: A(FULL_OVERS + 1, (l) => hat(l, m.KL, r.l3)) };
    }
    eta(T, inn, w, ov, runs, lead, left) {
      const l = Math.min(LEAD, Math.max(-LEAD, lead)) + LEAD, t = Math.min(FULL_OVERS, Math.max(1, Math.round(left)));
      let e = T.w[w] + T.o[Math.min(OV - 1, ov)] + T.inn[inn];
      if (inn === 0) e += T.t0[Math.min(1099, runs)];
      else if (inn === 1) e += T.d1[l];
      else if (inn === 2) e += T.d2[l] + T.l2[t];
      else e += T.q3[Math.min(90, Math.max(0, Math.round((1 - lead) / t * 10)))] + T.l3[t];
      return e;
    }
    /** Gamma draws of the given weight, made from normal dice (Wilson-Hilferty: close enough at these sizes). Scaled so that
     *  not knowing the pitch doesn't by itself make innings longer on average. */
    static gamma(k, z) {
      const c = 1 / (9 * k);
      return Math.max(0.05, (1 - c + z * Math.sqrt(c)) ** 3) * k / (k - 1);
    }
    /** Overs a Test gets in all: from the matches that ran out of time. */
    lengthOf(u, used) {
      const S = this.m.time, at = (x) => {
        const i2 = Math.min(S.length - 1, x / 10), j = Math.floor(i2);
        return j >= S.length - 1 ? S[S.length - 1] : S[j] + (S[j + 1] - S[j]) * (i2 - j);
      };
      const want = u * at(used);
      if (want <= S[S.length - 1]) return FULL_OVERS + 2;
      let i = Math.floor(used / 10);
      while (i < S.length - 1 && S[i + 1] > want) i++;
      const f = (S[i] - want) / Math.max(1e-9, S[i] - S[i + 1]);
      return Math.max(used + 0.5, (i + f) * 10);
    }
    run(c, s, n = 4e3, look = 0, seed = 7) {
      var _a, _b;
      const t = this.m.tune, inns = s.inns, used0 = inns.reduce((a, x) => a + x.balls, 0) / 6, first = (_b = (_a = inns[0]) == null ? void 0 : _a.side) != null ? _b : 0;
      const known = s.left != null, nominal = known ? used0 + s.left : FULL_OVERS - 2 * Math.max(0, inns.length - 1);
      const g = (side) => (side === first ? 1 : -1) * c.gap * t.gap / 100, wk = this.m.wk, rn = this.m.rn;
      const base = [0, 1].map((sd) => [g(sd) * wk.gap[0] + c.pitch * wk.pitch[0], g(sd) * rn.gap[0] + c.pitch * rn.pitch[0]]);
      let pw = 0, pe = 0, rr = 0, re = 0, cw = 0, ce = 0, cr = 0, cre = 0;
      const lead0 = [0, 0];
      let used = 0;
      inns.forEach((x, i) => {
        const N2 = Math.floor(x.balls / 6);
        let ew = 0, er = 0;
        for (let o = 0; o < N2; o++) {
          const f = (o + 0.5) / N2, w2 = Math.min(9, Math.floor(x.wkts * f)), r = Math.round(x.runs * f), ld = lead0[x.side] - lead0[1 - x.side] + r, lf = FULL_OVERS - used - o - 2 * i;
          ew += 6 * Math.exp(this.eta(this.W, Math.min(3, i), w2, o, r, ld, lf) + base[x.side][0]);
          er += 6 * Math.exp(this.eta(this.R, Math.min(3, i), w2, o, r, ld, lf) + base[x.side][1]);
        }
        used += N2;
        lead0[x.side] += x.runs;
        const live2 = i === inns.length - 1 && !x.done, w = Math.min(10, x.wkts);
        if (live2) {
          cw = w;
          ce = ew;
          cr = x.runs;
          cre = er;
        }
        pw += w * t.carry;
        pe += ew * t.carry;
        rr += x.runs * t.carry;
        re += er * t.carry;
      });
      const roll = dice(seed), norm2 = () => Math.sqrt(-2 * Math.log(1 - roll() * 0.999999)) * Math.cos(6.283185307 * roll());
      const kp = t.pitch + pw, mp = (t.pitch + pw) / (t.pitch + pe), kr = t.pace + rr, mr = (t.pace + rr) / (t.pace + re);
      let win = 0, lose = 0, drawn = 0, out = 0;
      const totals = [], targets = [], lasts = [];
      const ahead2 = Array.from({ length: 11 }, () => [0, 0]), at0 = live0(inns);
      const cur = inns[inns.length - 1], live = !!cur && !cur.done;
      const W = this.W, R = this.R;
      for (let i = 0; i < n; i++) {
        const d = dice(seed + i * 7919);
        const pm = mp * _Five.gamma(kp, norm2()), rm = mr * _Five.gamma(kr / 12, norm2());
        let end;
        const u = d();
        if (known) {
          const left = s.left, wet = d();
          end = used0 + left * (wet < 0.17 * Math.min(1, left / FULL_OVERS) ? d() : 1) + (u - 0.5) * 2;
        } else end = this.lengthOf(u, used0);
        let k = Math.max(0, inns.length - 1), ov = used0;
        const tot = [lead0[0], lead0[1]];
        let side = cur ? cur.side : first, runs = 0, w = 0, o = 0, fresh = true, res = -9;
        if (live) {
          runs = cur.runs;
          w = cur.wkts;
          o = Math.floor(cur.balls / 6);
          tot[side] -= runs;
          fresh = false;
        } else if (cur) {
          k = inns.length;
          side = this.nextSide(k, inns.map((x) => x.side), tot, d());
        }
        const order = inns.map((x) => x.side);
        if (!live) order.push(side);
        if (cur && !live && k >= 4) res = Math.sign(tot[first] - tot[1 - first]);
        else if (cur && !live && k === 3 && tot[side] > tot[1 - side]) res = side === first ? 1 : -1;
        let started = !live && k === (cur ? inns.length : 0), watch = live || started;
        while (res === -9) {
          const im = fresh ? _Five.gamma(t.inns, norm2()) : (t.inns + cw / Math.max(0.3, pm)) / (t.inns + ce) * _Five.gamma(t.inns + cw, norm2());
          const ir = fresh ? _Five.gamma(t.paceInns / 12, norm2()) : (t.paceInns + cr / Math.max(0.3, rm)) / (t.paceInns + cre) * _Five.gamma((t.paceInns + cr) / 12, norm2());
          const bw = Math.log(pm * im) + base[side][0], br = Math.log(rm * ir) + base[side][1], ahead = tot[side] - tot[1 - side], o0 = o;
          let ended = 0;
          while (!ended) {
            if (ov >= end) {
              ended = 4;
              break;
            }
            const lead = ahead + runs, left = Math.max(1, nominal - ov);
            if (k < 2 && runs >= 250 && w < 10) {
              const z2 = this.d1a[Math.min(1099, runs)] + this.d1b[w] + (k === 1 ? this.d1c[Math.min(LEAD, Math.max(-LEAD, lead)) + LEAD] : 0) + this.d1l[Math.min(FULL_OVERS, Math.round(left))];
              if (d() < 1 / (1 + Math.exp(-z2))) {
                ended = 2;
                break;
              }
            } else if (k === 2 && lead >= 150) {
              const L2 = Math.min(LEAD, lead), z2 = this.d3a[L2] + this.d3b[Math.min(FULL_OVERS, Math.round(left))] + this.d3c[Math.min(100, Math.round(lead / left * 10))] + this.d3w[w];
              if (d() < 1 / (1 + Math.exp(-z2))) {
                ended = 2;
                break;
              }
            }
            const lam = 6 * Math.exp(this.eta(W, k, w, o, runs, lead, left) + bw), mu = 6 * Math.exp(this.eta(R, k, w, o, runs, lead, left) + br);
            const x = this.spread[Math.min(140, Math.round(mu * 10))][Math.floor(d() * 128)], q = d(), p0 = Math.exp(-lam), p1 = p0 * lam;
            const z = q < p0 ? 0 : q < p0 + p1 ? 1 : q < p0 + p1 + p1 * lam / 2 ? 2 : 3;
            o++;
            ov++;
            if (look && watch && o - o0 === look) {
              const q2 = ahead2[Math.min(10, w + z) - at0.wkts];
              if (q2) {
                q2[0]++;
                q2[1] += runs + x - at0.runs;
              }
            }
            const wins = k === 3 && lead + x > 0, gone = w + z >= 10;
            if (wins && (!gone || d() < 0.5)) {
              runs += x;
              ended = 3;
            } else if (gone) {
              runs += Math.floor(x / 2);
              w = 10;
              ov -= 0.5;
              if (k === 3 && ahead + runs > 0) runs = -ahead;
              ended = 1;
            } else {
              runs += x;
              w += z;
            }
          }
          if (watch) {
            totals.push(runs);
            lasts.push(o - o0);
            if (ended === 1) out++;
            watch = false;
            if (k === 2 && ended !== 4 && ahead + runs >= 0) targets.push(ahead + runs + 1);
          }
          tot[side] += runs;
          const diff = tot[side] - tot[1 - side];
          if (ended === 3) res = side === first ? 1 : -1;
          else if (ended === 4) res = 0;
          else if (k === 3) res = diff === 0 ? 0 : side === first ? -1 : 1;
          else if (k === 2 && diff < 0) res = side === first ? -1 : 1;
          else {
            k++;
            ov += 0.5;
            side = this.nextSide(k, order, tot, d());
            order.push(side);
            runs = 0;
            w = 0;
            o = 0;
            fresh = true;
          }
        }
        if (res > 0) win++;
        else if (res < 0) lose++;
        else drawn++;
      }
      const sum = (a) => {
        if (a.length < n * 0.02) return null;
        a.sort((x, y) => x - y);
        const q = (f) => a[Math.min(a.length - 1, Math.floor(f * a.length))];
        return { lo: q(0.1), mid: q(0.5), hi: q(0.9) };
      };
      const T = sum(totals), L = sum(lasts);
      return { win: win / n, draw: drawn / n, lose: lose / n, total: T, target: sum(targets), lasts: L ? L.mid : null, bowled: totals.length ? out / totals.length : null, ahead: ahead2.map(([k, r]) => ({ chance: k / n, runs: k ? r / k : 0 })) };
    }
    /** Who bats next. Sides 200 ahead or more ask for the follow-on about half the time. */
    nextSide(k, order, tot, u) {
      if (k === 2 && order.length >= 2) {
        const a = order[0], b = order[1];
        return tot[a] - tot[b] >= 200 && u < 0.47 ? b : a;
      }
      return 1 - order[order.length - 1];
    }
  };

  // src/engine/testmatch.ts
  function testContext(f, bat, bowl, ground) {
    var _a;
    const a = f.teams[bat], b = f.teams[bowl], v = ground ? f.venues[ground] : void 0;
    return { gap: (a && b ? a.elo - b.elo : 0) + ((v == null ? void 0 : v.home) === bat ? f.homeEdge : (v == null ? void 0 : v.home) === bowl ? -f.homeEdge : 0), pitch: (_a = v == null ? void 0 : v.pitch) != null ? _a : 0, ground: v ? ground : void 0, missing: [a ? "" : bat, b ? "" : bowl].filter(Boolean) };
  }
  var usedOvers = (s) => s.inns.reduce((n, x) => n + x.balls, 0) / 6;
  var oversLeft = (s) => {
    var _a;
    return Math.max(0, (_a = s.left) != null ? _a : Math.round(FULL_OVERS - usedOvers(s) - 2 * Math.max(0, s.inns.length - 1)));
  };
  var current = (s) => {
    const x = s.inns[s.inns.length - 1];
    return x && !x.done ? x : void 0;
  };
  var totalOf = (s, side) => s.inns.filter((x) => x.side === side).reduce((n, x) => n + x.runs, 0);
  var leadOf = (s) => {
    const x = s.inns[s.inns.length - 1];
    return x ? totalOf(s, x.side) - totalOf(s, 1 - x.side) : 0;
  };
  function clock(left) {
    const gone = Math.max(0, FULL_OVERS - left);
    if (gone < 1) return "the start of day 1";
    if (left <= 0) return "stumps on day 5";
    const day = Math.min(5, Math.floor(gone / 90) + 1), o = gone - (day - 1) * 90;
    return `day ${day}, ${o < 2 ? "the start" : o < 30 ? "the morning" : o < 60 ? "after lunch" : "after tea"}`;
  }
  function decided(s) {
    const n = s.inns.length, x = s.inns[n - 1];
    if (!x) return null;
    const lead = leadOf(s), won = (side) => side === s.inns[0].side ? "a" : "b", other = 1 - x.side;
    if (n === 4 && lead > 0) return won(x.side);
    const closed = x.done || x.wkts >= 10;
    if (n === 4 && closed) return lead === 0 ? "tie" : won(other);
    if (n === 3 && closed && lead < 0) return won(other);
    return s.left != null && s.left <= 0 ? "draw" : null;
  }
  var forBatting = (s, r) => {
    const x = s.inns[s.inns.length - 1], same = !x || x.side === s.inns[0].side;
    return { win: same ? r.win : r.lose, lose: same ? r.lose : r.win, draw: r.draw };
  };
  function levelScore(e, known, s) {
    const c = { ...known, gap: 0 }, x = s.inns[s.inns.length - 1];
    if (!x) return 0;
    const at = (runs, n, seed) => {
      const t = { ...s, inns: [...s.inns.slice(0, -1), { ...x, runs }] }, r = forBatting(t, e.run(c, t, n, 0, seed));
      return r.win - r.lose;
    };
    const top = s.inns.length === 4 ? Math.max(1, x.runs - leadOf(s)) : 700;
    let lo = 0, hi = top;
    while (hi - lo > 40) {
      const m = lo + hi >> 1;
      if (at(m, 250, 7) >= 0) hi = m;
      else lo = m;
    }
    const mid = (lo + hi) / 2, K3 = 8, reach = Math.min(70, top / 3), pts = Array.from({ length: K3 }, (_, i) => {
      const r = Math.max(0, Math.min(top, Math.round(mid + (i / (K3 - 1) * 2 - 1) * reach)));
      return [r, at(r, 700, 101 + i)];
    });
    const mx = pts.reduce((a, p) => a + p[0], 0) / K3, my = pts.reduce((a, p) => a + p[1], 0) / K3, slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / Math.max(1, pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0));
    return slope <= 1e-5 ? Math.round(mid) : Math.round(Math.max(0, Math.min(top, mx - my / slope)));
  }
  function testIfs(s, per) {
    const x = current(s), left = oversLeft(s);
    if (!x || decided(s)) return [];
    const put = (y, overs) => ({ inns: [...s.inns.slice(0, -1), { ...x, ...y }], ...s.left != null ? { left: Math.max(0, s.left - overs) } : {} });
    const cap = (r) => s.inns.length === 4 ? Math.min(r, x.runs - leadOf(s) + 1) : r;
    const go = (overs, runs, w) => {
      const r = cap(x.runs + runs), k = Math.min(10, x.wkts + w);
      return { state: put({ balls: x.balls + overs * 6, runs: r, wkts: k, ...k >= 10 ? { done: true } : {} }, overs), detail: `${r}/${k}` };
    };
    const out = [], R = (o) => Math.round(per * o);
    if (left >= 1) out.push({ id: "w1", label: "Lose a wicket this over", ...go(1, Math.min(2, R(1)), 1) });
    if (left >= 10) {
      if (x.wkts <= 8) out.push({ id: "w2", label: "Lose two in the next 10 overs", ...go(10, Math.round(R(10) * 0.85), 2) });
      out.push({ id: "none", label: "Bat 15 overs, no wicket", ...go(Math.min(15, left), R(Math.min(15, left)), 0) });
    }
    if (s.inns.length < 3 ? x.runs >= 250 : s.inns.length === 3 && leadOf(s) >= 120) out.push({ id: "dec", label: s.inns.length === 3 ? `Declare now, setting ${leadOf(s) + 1}` : "Declare now", detail: `${x.runs}/${x.wkts} declared`, state: put({ done: true }, 0) });
    if (left >= 45) out.push({ id: "rain", label: "Lose a session to rain", detail: "30 overs fewer", state: { ...s, left: left - 30 } });
    return out;
  }
  function replayPoints(m) {
    const out = [{ inns: [] }], past = [];
    m.inns.forEach((q, k) => {
      const side = q[0];
      for (const [o, r, w] of m.path[k]) out.push({ inns: [...past, { side, runs: r, wkts: w, balls: o * 6 }] });
      past.push({ side, runs: q[1], wkts: q[2], balls: q[3], done: true });
      out.push({ inns: [...past] });
    });
    return out;
  }
  function resultText(m) {
    if (m.res === 0.5) return "Match drawn";
    const w = m.res === 1 ? m.a : m.b, { innings, runs, wickets } = m.by;
    return `${w} won${innings ? ` by an innings${runs ? ` and ${runs} runs` : ""}` : runs ? ` by ${runs} ${runs === 1 ? "run" : "runs"}` : wickets ? ` by ${wickets} ${wickets === 1 ? "wicket" : "wickets"}` : ""}`;
  }
  var ordinal = (n) => ["first", "second", "third", "fourth"][n - 1];
  return __toCommonJS(index_exports);
})();
