'use strict';
// The forecast is tested on invented communities whose true outcome is known, because the real one will not be known for years.
const test = require('node:test'), assert = require('node:assert'), F = require('../markaz/forecast.js');
const G = { certain: .65, likely: .45, hope: .2 }, KEYS = Object.keys(G), beliefs = (n = {}, sum = {}) => Object.fromEntries(KEYS.map(k => [k, F.belief(G[k], 12, n[k], sum[k])]));
/** A community of 150 with amounts as uneven as real giving, and what truly arrived by month 18. Written apart from the forecast's own loop. */
function town(seed, truth, { year = .5, slip = 2 } = {}) {
  const r = F.dice(seed), z = F.norm(r) * year, open = []; let came = 0;
  for (let i = 0; i < 150; i++) {
    const k = KEYS[Math.floor(r() * 3)], a = [1e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2.5e6][Math.floor(Math.pow(r(), 1.6) * 7)], n = [1, 6, 12, 24][Math.floor(r() * 4)], first = 1 + Math.floor(r() * 14), months = Array.from({ length: n }, (_, j) => [first + j, a / n]); open.push({ who: 'p' + i, k, a, months });
    const l = Math.log(truth[k] / (1 - truth[k])) + z, q = 1 / (1 + Math.exp(-l)), part = .8 * Math.min(q, 1 - q), u = r(), got = u < q - part / 2 ? 1 : u < q + part / 2 ? r() : 0, d = r() < .5 ? 0 : Math.round(-2 * slip * Math.log(1 - r()));
    let left = a * got; for (const [m, v] of months) { const x = Math.min(v, left); left -= x; if (m + d < 18 + 1) came += x; }
  }
  return { open, came };
}
const cast = (open, b, o) => F.run(Object.assign({ open, beliefs: b, have: 0, now: 0, H: 30, runs: 600 }, o));

test('the average share that arrives is the rate, at every rate', () => { for (const q of [.05, .2, .5, .65, .9]) { let t = 0; for (let i = 0; i < 1e4; i++) t += F.share(q, (i + .5) / 1e4); assert.ok(Math.abs(t / 1e4 - q) < .002, q + ''); } });
test('the 10 to 90 range holds the true outcome about 8 times in 10', () => {
  let inside = 0, above = 0; const N = 300;
  for (let i = 0; i < N; i++) { const r = F.dice(7000 + i), truth = Object.fromEntries(KEYS.map(k => { const b = F.belief(G[k], 12); return [k, F.beta(b.a, b.b, r)]; })), t = town(i + 1, truth), c = cast(t.open, beliefs()).at[18]; if (t.came >= c.low && t.came <= c.high) inside++; if (t.came >= c.safe) above++; }
  console.log(`   true outcome inside the range ${Math.round(inside / N * 100)}% of the time (80% is right); above the safe figure ${Math.round(above / N * 100)}% (80% is right)`);
  assert.ok(inside / N > .74 && inside / N < .87, 'inside ' + inside / N); assert.ok(above / N > .74 && above / N < .87, 'above ' + above / N);
});
test('when a community pays less than we assumed, the record corrects the forecast', () => {
  const truth = { certain: .4, likely: .25, hope: .1 }; let before = 0, after = 0; const N = 80;
  for (let i = 0; i < N; i++) { const t = town(i + 900, truth, { year: .01 }), n = {}, sum = {}, r = F.dice(i + 1); for (const k of KEYS) { n[k] = 40; sum[k] = 0; for (let j = 0; j < 40; j++) sum[k] += F.share(truth[k], r()); }
    before += Math.abs(cast(t.open, beliefs()).at[18].mid - t.came) / N; after += Math.abs(cast(t.open, beliefs(n, sum)).at[18].mid - t.came) / N; }
  console.log(`   average miss: ${(before / 1e5).toFixed(0)} lakh on the opening guess, ${(after / 1e5).toFixed(0)} lakh after 40 people of each kind are past their first date`); assert.ok(after < before * .6);
});
test('money never goes backwards, more need means less chance, and the same question gives the same answer', () => {
  const t = town(5, G), a = cast(t.open, beliefs()), b = cast(t.open, beliefs()); assert.deepEqual(a.at, b.at); a.at.forEach((x, i) => { assert.ok(x.low <= x.safe && x.safe <= x.mid && x.mid <= x.high); if (i) assert.ok(x.mid >= a.at[i - 1].mid); });
  assert.ok(a.chance(18, 1e6) >= a.chance(18, 1e7)); assert.equal(a.chance(18, 0), 1); assert.equal(cast([], beliefs(), { have: 5 }).at[3].low, 5);
});
test('money that is expected later, or comes later, is less likely to be there in time', () => { const t = town(6, G); assert.ok(cast(t.open, beliefs(), { slip: 6 }).at[18].mid < cast(t.open, beliefs(), { slip: 0 }).at[18].mid); });
