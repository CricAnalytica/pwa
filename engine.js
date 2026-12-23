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
    K: () => K,
    RUNS: () => RUNS,
    buildInnings: () => buildInnings,
    contextFor: () => contextFor,
    duelsFor: () => duelsFor,
    edgeText: () => edgeText,
    findGround: () => findGround,
    findTeam: () => findTeam,
    groundsIn: () => groundsIn,
    historyAt: () => historyAt,
    moment: () => moment,
    newGame: () => newGame,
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
    similar: () => similar,
    story: () => story,
    summary: () => summary,
    surgeComp: () => surgeComp,
    surgeWorth: () => surgeWorth,
    teamFacts: () => teamFacts,
    teamsIn: () => teamsIn,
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
    softmax(row, c, out, off) {
      const z = new Float64Array(K);
      for (let i = 0; i < row.length; i++) {
        const v = row[i];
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
      const n = B1.length * W1.length, out = new Float32Array(NL * 180 * 10 * K), row = new Float64Array(n + 4);
      const hb = new Float64Array(B1.length), hw = new Float64Array(W1.length);
      for (let l = 0; l < NL; l++) for (let j0 = 0; j0 < (this.surge ? 180 : 120); j0++) for (let w = 0; w < 10; w++) {
        const on = j0 >= 120, b = on ? j0 - 60 : j0;
        hats(b / 6, B1, hb, 0);
        hats(w, W1, hw, 0);
        for (let i = 0; i < hb.length; i++) for (let j = 0; j < hw.length; j++) row[i * hw.length + j] = hb[i] * hw[j];
        row.fill(0, n);
        if (this.surge && b >= 24) row[n + (on ? 2 : b < 36 ? 0 : 1)] = 1;
        row[n + 3] = LEVELS[l];
        this.softmax(row, c1, out, ((l * 180 + j0) * 10 + w) * K);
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
        const N = this.ahead(R, 0, st, b + 1, CAP), pr = (l * 180 + this.prow(st, b)) * 10;
        for (let w = 0; w < 10; w++) {
          const q = (pr + w) * K, o = (this.row(st, b) * 10 + w) * CAP, n = w * CAP, nw = n + CAP;
          for (let x = 0; x < CAP; x++) {
            let v = p[q] * N[n + x];
            for (let k = 1; k < 6; k++) if (x >= RUNS[k]) v += p[q + k] * N[n + x - RUNS[k]];
            v += p[q + 6] * (w < 9 ? N[nw + x] : x === 0 ? 1 : 0);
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
      const N = CAP + 1, C = new Float32Array(this.rows * 10 * N), p = this.p2[l];
      for (let i = 0; i < this.rows * 10; i++) C[i * N] = 1;
      for (const st of this.statuses) for (let w = 0; w < 10; w++) C[(this.row(st, 120) * 10 + w) * N + 1] = 0.5;
      for (let b = 119; b >= 0; b--) for (const st of this.statuses) {
        if (!this.lives(st, b)) continue;
        const A = this.ahead(C, 1, st, b + 1, N), pr = this.prow(st, b) * 10;
        for (let w = 0; w < 10; w++) {
          const o = (this.row(st, b) * 10 + w) * N, n = w * N;
          for (let need = 1; need < N; need++) {
            const rr = Math.min(72, Math.round(need / (120 - b) * 12)), q = ((pr + w) * 73 + rr) * K;
            let v = 0;
            for (let k = 0; k < 6; k++) v += p[q + k] * A[n + Math.max(0, need - RUNS[k])];
            v += p[q + 6] * (w < 9 ? A[n + N + need] : need === 1 ? 0.5 : 0);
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
            const N = new Float64Array(11 * width), j = this.prow(st, b);
            for (let k = s.wkts; k <= W; k++) for (let x = 0; x < width; x++) {
              const v = C[k * width + x];
              if (v < 1e-10) continue;
              const need = target != null ? target - s.runs - x : 1;
              if (k >= 10 || need <= 0) {
                N[k * width + x] += v;
                continue;
              }
              const q = target != null ? ((j * 10 + k) * 73 + Math.min(72, Math.round(need / (120 - b) * 12))) * K : ((l * 180 + j) * 10 + k) * K;
              if (x + 1 < width) C[k * width + x + 1] += v * pl[q + 7];
              if (x + 5 < width) C[k * width + x + 5] += v * pl[q + 8];
              for (let i = 0; i < 6; i++) if (x + RUNS[i] < width) N[k * width + x + RUNS[i]] += v * pl[q + i];
              if (k < W) N[(k + 1) * width + x] += v * pl[q + 6];
            }
            for (const [t, h] of b + 1 < 120 ? this.next(inn, st, b + 1) : [[st, 1]]) {
              const Q = (_a = nx[t]) != null ? _a : nx[t] = new Float64Array(11 * width);
              for (let i = 0; i < N.length; i++) Q[i] += h * N[i];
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
  var powerplay = (e) => e.surge ? 4 : 6;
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
    const lg = m.comp === "T20I" && !(FULL.includes(m.bat) && FULL.includes(m.bowl)) ? "T20IA" : m.comp;
    const ground = findGround(f, m.ground, m.city), a = r.of(m.comp, m.bat), b = r.of(m.comp, m.bowl), missing = [];
    if (a == null) missing.push(m.bat);
    if (b == null) missing.push(m.bowl);
    if (m.ground && !ground) missing.push(m.ground);
    return { mu: ((_a = f.leagues[lg]) != null ? _a : 168) + (ground ? f.venues[ground].adj : 0), gap: a == null || b == null ? 0 : a - b, ground, missing };
  }
  var possessive = (t) => t + (t.endsWith("s") ? "'" : "'s");
  var oversText = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? "." + balls % 6 : ""}`;
  function read(e, c, s) {
    const win = e.win(c, s), par = e.par(c, s), left = 120 - s.balls;
    return { win, par, diff: s.runs - par, project: s.target == null ? e.project(c, s) : void 0, need: s.target != null ? s.target - s.runs : void 0, ballsLeft: left, rate: s.balls ? s.runs / s.balls * 6 : 0, needRate: s.target != null && left > 0 ? (s.target - s.runs) / left * 6 : void 0 };
  }
  function whatIfs(e, c, s) {
    if (s.balls >= 120 || s.wkts >= 10 || s.target != null && s.runs >= s.target) return [];
    const now = e.win(c, s), out = [];
    const over = Math.min(6, 120 - s.balls), ends = "after " + oversText(s.balls + over);
    const add = (id, label, n) => {
      if (n.target != null) n.runs = Math.min(n.runs, n.target);
      const w = e.win(c, n);
      out.push({ id, label, detail: `${n.runs}/${n.wkts} ${ends}`, win: w, change: w - now, state: n, total: n.target == null ? e.project(c, n).mid : void 0 });
    };
    const per = Math.round(e.after(c, s, over, 0).runs - s.runs);
    add("quiet", `Quiet over: ${Math.min(4, over)}, no wicket`, { ...s, balls: s.balls + over, runs: s.runs + Math.min(4, over) });
    add("big", `Big over: ${Math.max(15, per + 6)}, no wicket`, { ...s, balls: s.balls + over, runs: s.runs + Math.max(15, per + 6) });
    for (const k of [1, 2]) if (s.wkts + k <= 10) {
      const r = Math.round(e.after(c, s, over, k).runs);
      add("w" + k, k === 1 ? "Lose a wicket next over" : "Lose two next over", { ...s, balls: s.balls + over, wkts: s.wkts + k, runs: r });
    }
    return out;
  }
  function phaseOutcomes(e, c, s, toOver) {
    const over = toOver != null ? toOver : [powerplay(e), 10, 15].find((o) => o * 6 - s.balls >= 6);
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
    var _a;
    const over = Math.round(s.balls / 6);
    if (over < 1 || over > 19 || s.wkts > 9) return null;
    const shift = over * 6 - s.balls, rate = s.balls ? s.runs / s.balls : 1.3, runs = s.runs + shift * rate, chase = s.target != null;
    const mid = Math.floor((chase ? s.target - runs : runs) / 5);
    for (const spread of [1, 2, 3]) {
      let n = 0, won = 0, fin = 0;
      for (const r of chase ? f.like2 : f.like1) if (r[0] === over && r[1] === s.wkts && Math.abs(r[2] - mid) <= spread) {
        n += r[3];
        won += r[4];
        fin += (_a = r[5]) != null ? _a : 0;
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
    const out = [{ inn: 1, balls: 0, runs: 0, wkts: 0, win: e.win(c, { balls: 0, wkts: 0, runs: 0 }) }];
    first.forEach(([runs, wkts], i) => out.push({ inn: 1, balls: Math.min(120, (i + 1) * 6), runs, wkts, win: e.win(c, { balls: Math.min(120, (i + 1) * 6), wkts, runs, surge: sg(0, (i + 1) * 6) }) }));
    if (second && total != null) second.forEach(([runs, wkts], i) => {
      const balls = Math.min(120, (i + 1) * 6);
      out.push({ inn: 2, balls, runs, wkts, win: 1 - e.win(c, { balls, wkts, runs, target: total + 1, surge: sg(1, balls) }) });
    });
    return out;
  }
  function parseScore(t) {
    var _a;
    const m = /^\s*(\d+)\s*(?:\/\s*(\d+))?\s*(?:\((\d+)(?:\.(\d))?\s*ov(?:ers?)?\))?/i.exec(t != null ? t : "");
    if (!m) return null;
    const wkts = m[2] == null ? 10 : Math.min(10, +m[2]), balls = m[3] == null ? 120 : Math.min(120, +m[3] * 6 + Math.min(5, +((_a = m[4]) != null ? _a : 0)));
    if (m[3] == null && +m[1] === 0 && wkts === 0) return { runs: 0, wkts: 0, balls: 0, done: false };
    return { runs: +m[1], wkts, balls, done: m[3] == null || wkts >= 10 || balls >= 120 };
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
  var planPhases = (e) => [{ name: "Powerplay", overs: `overs 1 to ${powerplay(e)}`, end: powerplay(e) * 6 }, { name: "Middle", overs: `overs ${powerplay(e) + 1} to 15`, end: 90 }, { name: "Death", overs: "overs 16 to 20", end: 120 }];
  var planStarts = (e) => e.surge ? [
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
  var parLine = (e, c) => [[0, 0], ...[[powerplay(e) * 6, 1], [60, 2], [90, 4], [120, 6]].map(([balls, wkts]) => [balls, e.par(c, { balls, wkts, runs: 0 })])];
  function winBoard(e, c, over, target, side = 4, gap = 7, surge) {
    const at = (w, r) => e.win(c, { balls: over * 6, wkts: w, runs: r, target, surge }), top = target != null ? target - 1 : 299;
    const mid = Math.round(e.par(c, { balls: over * 6, wkts: Math.min(3, Math.ceil(over / 5)), runs: 0, target, surge }));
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
  return __toCommonJS(index_exports);
})();
