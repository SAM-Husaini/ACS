/*
 * What the pledges are worth, and when: a thousand possible futures, drawn from what people have told us and from what the community has really paid.
 *
 * Four things are uncertain, and each is drawn afresh in every future:
 *   1. how often each kind of promise is kept. We start with an opening guess worth `weight` people of evidence, and the record of first dates that have passed takes over (Beta-binomial);
 *   2. how much of a promise arrives: all of it, none of it, or a part, when someone starts and has to stop;
 *   3. how late the money comes;
 *   4. the year itself, which is good or bad for everybody at once. Without this the range would look far too narrow.
 * The same seed gives the same futures, so a change in the answer comes from the change in the question.
 */
const Forecast = (() => {
  const dice = seed => { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  function gamma(k, r) { if (k < 1) return gamma(k + 1, r) * Math.pow(1 - r(), 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { const x = norm(r), v = Math.pow(1 + c * x, 3); if (v > 0 && Math.log(1 - r()) < .5 * x * x + d - d * v + d * Math.log(v)) return d * v; } }
  const beta = (a, b, r) => { const x = gamma(a, r), y = gamma(b, r); return x / (x + y); };

  /** What we believe about one kind of promise: the opening guess, then the record. n people are past their first date, and between them they paid `sum` of their due shares. */
  function belief(guess, weight, n = 0, sum = 0) { const g = Math.min(.98, Math.max(.02, guess)), a = weight * g + sum, b = weight * (1 - g) + Math.max(0, n - sum); return { a, b, mean: a / (a + b) }; }
  /** The share of a promise that arrives, on average q. The middle band is people who begin and have to stop. */
  function share(q, u) { const part = .8 * Math.min(q, 1 - q), none = 1 - q - part / 2; return u < none ? 0 : u < none + part ? (u - none) / part : 1; }

  /**
   * open: [{ who, k, a, months: [[month, rupees], ...] }], money not yet received. Pieces with the same `who` stand or fall together.
   * beliefs: { k: belief }. have: money in hand. now, H: the first month and how many to look ahead. slip: months late, on average. year: the size of a good or bad year.
   */
  function run({ open, beliefs, have, now, H = 42, slip = 2, year = .5, runs = 1000, seed = 99 }) {
    const r = dice(seed), kinds = Object.keys(beliefs), M = Array.from({ length: H }, () => new Float64Array(runs)), all = new Float64Array(runs), people = [...new Set(open.map(x => x.who))], at = new Map(people.map((w, i) => [w, i]));
    const list = open.map(x => ({ p: at.get(x.who), k: x.k, a: x.a, m: x.months.map(([m, v]) => [m - now, v]) })), U = new Float64Array(people.length), D = new Int32Array(people.length), add = new Float64Array(H), q = {};
    for (let s = 0; s < runs; s++) {
      const z = Math.exp(norm(r) * year); add.fill(0); let t = 0;
      for (const k of kinds) { const v = beta(beliefs[k].a, beliefs[k].b, r), o = v / (1 - v + 1e-12) * z; q[k] = o / (1 + o); }
      for (let i = 0; i < people.length; i++) { U[i] = r(); const late = r(), by = r(); D[i] = late < .5 ? 0 : Math.round(-2 * slip * Math.log(1 - by)); }
      for (const x of list) { let left = x.a * share(q[x.k], U[x.p]); t += left; for (const [m, v] of x.m) { if (left <= 0) break; const got = Math.min(v, left), j = Math.max(0, m) + D[x.p]; left -= got; if (j < H) add[j] += got; } }
      let c = have; for (let i = 0; i < H; i++) { c += add[i]; M[i][s] = c; } all[s] = have + t;
    }
    M.forEach(a => a.sort()); all.sort(); const pick = (a, p) => a[Math.min(runs - 1, Math.floor(p * runs))];
    return { at: M.map(a => ({ low: pick(a, .1), safe: pick(a, .2), mid: pick(a, .5), high: pick(a, .9) })), all: { low: pick(all, .1), safe: pick(all, .2), mid: pick(all, .5), high: pick(all, .9) },
      /** The share of futures in which at least `need` is in hand by month i. */
      chance: (i, need) => { const a = M[i]; let lo = 0, hi = runs; while (lo < hi) { const mid = lo + hi >> 1; a[mid] < need ? lo = mid + 1 : hi = mid; } return 1 - lo / runs; } };
  }
  return { run, belief, share, dice, beta, norm };
})();
if (typeof module !== 'undefined') module.exports = Forecast;
