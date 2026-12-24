// How far each page runs past one phone screen, in pixels. Usage: node tests/markaz-fit.js [WIDTHxHEIGHT ...]   (SHOTS=/some/dir saves a picture of each)
// The default sizes are what a phone really leaves for a page once the browser's own bars are drawn: iPhone 14 in Safari, a common Android, and a small one.
'use strict';
const { chromium } = require('playwright'), { start } = require('./markaz-server');
const sizes = process.argv.slice(2).length ? process.argv.slice(2) : ['390x664', '412x732', '360x640'], who = { name: 'Zainab Sample', mobile: '98765 00000', email: 'zainab@example.com', age: '30 to 44', gender: 'Female', job: 'Salaried', passport: 'Indian' };
(async () => {
  const s = await start(8820, 80), b = await chromium.launch(), out = {};
  await Promise.all(sizes.map(async z => {
    const [width, height] = z.split('x').map(Number), c = await b.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }), p = await c.newPage();
    await p.addInitScript(who => { localStorage.setItem('markaz-heard', '1'); localStorage.setItem('markaz', JSON.stringify({ p: { amount: 500000, start: '2027-03', n: 6, by: '2027-09', mon: true, sure: 'certain', kind: 'gift', srcs: [{ who: ['Family', 'A friend'], place: ['The Gulf', 'Gurgaon'], amount: 200000, by: '2027-06', stage: 'They have agreed', passport: '' }, { who: ['A friend'], place: ['Gurgaon'], amount: 50000, by: '2027-09', stage: 'I have not asked yet', passport: '' }], d: { amount: 100000, who: ['Family'], place: ['The Gulf'], by: '2027-06', stage: '', i: -1 }, help: [], who, ok: false } })); }, who);
    await p.goto('http://localhost:8820/markaz/'); await p.waitForTimeout(500);
    const names = await p.evaluate(() => [...Object.keys(VIEW), ...ORDER.filter(k => !['code', 'gone'].includes(k))]);
    for (const k of names) {
      await p.evaluate(k => { S.done = k === 'thanks' ? { id: 'M0081', amount: 500000 } : null; SCR[k] ? to(k) : (S.open && close(), tabTo(k)); }, k); await p.waitForTimeout(140);
      const parts = await p.evaluate(() => S.open ? 1 : Math.max(1, document.querySelectorAll('.parts button').length));
      for (let i = 0; i < parts; i++) {
        if (i) { await p.evaluate(i => document.querySelectorAll('.parts button')[i].click(), i); await p.waitForTimeout(100); }
        const v = await p.evaluate(() => { const e = document.querySelector(S.open ? '#scr' : '.view'); return e.scrollHeight - e.clientHeight; }), n = k + (parts > 1 ? ' ' + (i + 1) : '');
        (out[n] = out[n] || {})[z] = v; if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${z}_${k}${parts > 1 ? i + 1 : ''}.png` });
      }
    }
  }));
  console.table(out); await b.close(); process.exit(0);
})();
