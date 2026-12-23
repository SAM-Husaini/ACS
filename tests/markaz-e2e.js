// The register in a real browser, against the backend on the Apps Script stand-in. Nothing leaves this computer.
// Usage: node tests/markaz-e2e.js [part of a check's name]   (SHOTS=/some/dir also saves a picture of every screen; W=360 H=640 sets the phone)
'use strict';
const { chromium } = require('playwright'), assert = require('node:assert'), { start } = require('./markaz-server');
const dir = process.env.SHOTS, size = { width: +process.env.W || 390, height: +process.env.H || 844 };
const jobs = [];
const job = (name, port, n, props, fn) => (!process.argv[2] || name.includes(process.argv[2])) && jobs.push(async b => {
  const s = await start(port, n, props), errs = [], ctx = await b.newContext({ viewport: size }), url = `http://localhost:${port}/markaz/`;
  ctx.setDefaultTimeout(9000); const page = async (hash = '', heard = true) => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); if (heard) await p.addInitScript(() => localStorage.setItem('markaz-heard', '1')); await p.goto(url + hash); return p; };
  try { await fn({ s, page, shot: (p, k, ms = 700) => dir ? p.waitForTimeout(ms).then(() => p.screenshot({ path: `${dir}/${k}.png` })) : null, next: p => p.click('[data-next]:not([disabled])'), h2: (p, t) => p.waitForFunction(t => document.querySelector('#body h2') && document.querySelector('#body h2').textContent.includes(t), t) }); assert.deepEqual(errs, []); console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').concat(await ctx.pages().at(-1).evaluate(() => (document.querySelector('#body') || document.body).innerText.slice(0, 400))).slice(0, 12).join('\n     ')); process.exitCode = 1; }
  await ctx.close(); s.server.close();
});
const about = async (p, m = '98765 00000', wrong) => { await p.fill('#w-name', 'Zainab Sample'); await p.fill('#w-mobile', m); await p.fill('#w-email', 'zainab@example.com'); await p.click('[data-next]'); if (wrong) { await p.waitForSelector('[data-w=age]'); await p.click('[data-next]'); assert.equal(await p.locator('#body .err:not(:empty)').count(), wrong); } for (const [k, v] of [['age', '30 to 44'], ['gender', 'Female'], ['job', 'Salaried'], ['passport', 'Indian']]) await p.click(`[data-w="${k}"][data-v="${v}"]`); };
const when = async (p, sure = 'certain', by = 0) => { await p.locator('[data-q=by]').nth(by).click(); await p.click(`[data-q=sure][data-v=${sure}]`); };
const at = (p, k) => p.waitForFunction(k => document.querySelector('#body').dataset.k === k, k);
const at_ = at;
const quick = async (p, next, amt = '100000') => { await p.click(`[data-amt="${amt}"]`); await next(p); await when(p); await at(p, 'bring'); await p.waitForTimeout(650); await next(p); await at(p, 'about'); await about(p); await next(p); await p.check('#ok'); await p.check('#agree'); await next(p); await p.waitForSelector('#code'); };

job('the whole journey, story to live results', 8781, 80, {}, async ({ s, page, shot, next, h2 }) => {
  const p = await page('?g=academy'); await shot(p, '00', 1200); await p.evaluate(() => to('asked'));
  for (const k of ['asked', 'plot', 'promises', 'khums']) { await shot(p, '01-' + k, 900); await next(p); }
  await at(p, 'two'); await shot(p, '02'); await next(p); await shot(p, '02-empty'); await next(p); assert.match(await p.textContent('#ae'), /1,000 or more/);
  await p.click('[data-amt="500000"]'); await shot(p, '03', 1500); await next(p); await next(p); assert.match(await p.textContent('#body'), /tap a month/); await p.click('[data-mon="1"]'); await p.locator('[data-q=by]').nth(3).click(); await shot(p, '04'); await p.click('[data-q=sure][data-v=certain]');
  await at(p, 'bring'); await p.waitForTimeout(650); await shot(p, '05'); assert.match(await p.textContent('[data-next]'), /Nothing just now/); await p.click('[data-amt="200000"]'); assert.match(await p.textContent('[data-next]'), /^Next$/); await next(p);
  await at(p, 'from'); await p.click('[data-d=who][data-v="Family"]'); await shot(p, '06-none'); await p.click('[data-d=place][data-v="The Gulf"]'); await at(p, 'by'); await p.locator('[data-d=by]').nth(1).click(); await shot(p, '06'); await p.click('[data-d=stage] >> nth=1');
  await at(p, 'about'); await p.waitForTimeout(650); await shot(p, '07'); await next(p); assert.equal(await p.locator('[aria-invalid=true]').count(), 3); await about(p, undefined, 4); await shot(p, '08'); await next(p); await at(p, 'confirm'); await shot(p, '09'); await next(p); assert.equal(await p.locator('#body .err:not(:empty)').count(), 2);
  await p.click('.rec [data-to=kind]'); await p.click('[data-v=loan]'); await at(p, 'confirm'); await p.click('.rec [data-to=brought]'); await at(p, 'brought'); await shot(p, '09b'); await p.click('[data-more]'); await p.click('[data-amt="50000"]'); await p.waitForTimeout(650); await next(p); await p.click('[data-d=who][data-v="A friend"]'); await p.click('[data-d=place][data-v="Gurgaon"]'); await at(p, 'by'); await p.locator('[data-d=by]').nth(1).click(); await p.click('[data-d=stage] >> nth=0'); await at(p, 'confirm'); assert.match(await p.textContent('.rec'), /2.5 lakh/); await p.waitForTimeout(650);
  await p.check('#ok'); await p.check('#agree'); await next(p); await p.waitForSelector('#code'); await shot(p, '10');
  await p.fill('#code', s.code() === '000000' ? '111111' : '000000'); await p.waitForFunction(() => /not the code/.test(document.querySelector('#ce').textContent));
  await p.fill('#code', s.code()); await h2(p, 'You have pledged ₹5 lakh'); await shot(p, '11', 1800);
  const [cal] = await Promise.all([p.waitForEvent('popup'), p.click('[data-cal]')]); assert.match(cal.url(), /calendar\.google\.com|accounts\.google|chrome-error|about:blank/); await cal.close(); await p.click('.tabs [data-tab="floor"]'); await p.waitForFunction(() => /we may bring in/.test(document.querySelector('#slive').textContent)); await shot(p, '12', 2200); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.now .bars')).display), 'grid', 'the live bars sit one under another'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), size.width);
  const row = s.env.rowsOf('Pledges').at(-1); assert.deepEqual([row.amount, row.n, row.link, row.mobile, row.status], [500000, 11, 'academy', '919876500000', 'confirmed']);
});
job('leaving the page to read the email loses nothing', 8782, 0, {}, async ({ s, page, next, h2 }) => {
  const p = await page('#amount'); await quick(p, next); await p.reload(); await p.waitForSelector('#code'); await p.goto(p.url().split('#')[0]); await p.click('.hero .btn'); await p.waitForSelector('#code');
  await p.fill('#code', s.code()); await h2(p, 'You have pledged ₹1 lakh'); assert.equal(s.env.mails.filter(m => /code$/.test(m.subject)).length, 1);
});
job('an amount changed after the code is never recorded under the old one', 8783, 0, {}, async ({ s, page, next, h2 }) => {
  const p = await page('#amount'); await quick(p, next); await p.click('[data-back]'); await p.click('.rec [data-to="amount"]'); await p.click('[data-amt="500000"]'); await next(p); await at(p, 'confirm'); await next(p);
  await p.waitForFunction(() => /changed your answers/.test(document.querySelector('#body').textContent)); assert.equal(s.env.rowsOf('Pledges').length, 0);
  s.env.advance(46000); await next(p); await p.waitForSelector('#code'); await p.fill('#code', s.code()); await h2(p, '₹5 lakh'); assert.equal(s.env.rowsOf('Pledges')[0].amount, 500000);
});
job('no connection: answers stay, and a second try works', 8784, 0, {}, async ({ s, page, next, h2 }) => {
  const p = await page('#amount'); await quick(p, next); s.env.down = true; await p.fill('#code', s.code()); await p.waitForFunction(() => /could not reach/.test(document.querySelector('#ce').textContent));
  s.env.down = false; await next(p); await h2(p, 'You have pledged'); assert.equal(s.env.rowsOf('Pledges').length, 1);
});
job('change, then withdraw', 8785, 0, {}, async ({ s, page, shot, next, h2 }) => {
  const p = await page('#amount'); await quick(p, next, '50000'); await p.fill('#code', s.code()); await h2(p, 'You have pledged'); s.env.advance(60000);
  await p.click('[data-edit]'); await p.click('.rec [data-to="amount"]'); await p.click('[data-amt="200000"]'); await next(p); await at(p, 'confirm'); await next(p); await p.waitForSelector('#code'); await p.fill('#code', s.code()); await h2(p, '₹2 lakh'); assert.match(await p.textContent('#body'), /replaces your earlier pledge of ₹50,000/);
  await p.click('[data-ask]'); await shot(p, '13'); await p.click('[data-out]'); await h2(p, 'withdrawn'); await shot(p, '14'); assert.equal(s.env.rowsOf('Pledges')[0].status, 'withdrawn'); await next(p); await p.waitForSelector('#app', { state: 'hidden' });
});
job('large, duplicate, closed and full are each explained', 8786, 0, {}, async ({ s, page, next, h2 }) => {
  let p = await page('#amount'); await quick(p, next, '1000000'); await p.fill('#code', s.code()); await h2(p, 'pledged'); assert.match(await p.textContent('#body'), /Because of its size/);
  await p.evaluate(() => localStorage.removeItem('markaz')); s.env.advance(60000); s.env.mailQuota.left = 0; p = await page('#amount'); await p.click('[data-amt="10000"]'); await next(p); await when(p, 'hope'); await at(p, 'bring'); await p.waitForTimeout(650); await next(p); await about(p); await p.click('[data-back]'); await p.fill('#w-email', 'other@example.com'); await next(p); await next(p); await p.check('#ok'); await p.check('#agree'); await next(p);
  await p.waitForFunction(() => /email limit/.test(document.querySelector('#body').textContent)); s.env.mailQuota.left = 9; await next(p); await p.waitForSelector('#code'); await p.fill('#code', s.code()); await h2(p, 'pledged'); assert.match(await p.textContent('#body'), /already on another pledge/);
  s.env.props.MODE = 'closed'; delete s.env.cache.summary; await p.evaluate(() => localStorage.removeItem('markaz')); p = await page('#floor'); await p.waitForFunction(() => /closed for now/i.test(document.querySelector('#slive').textContent) || /opens soon/i.test(document.querySelector('#slive').textContent));
});
job('the opening: without sound, skipped, played from home, and not shown again once heard', 8787, 0, {}, async ({ page, shot }) => {
  const p = await page('', false); await p.waitForSelector('#open:not([hidden])'); await shot(p, '20'); await p.click('[data-silent]'); await p.waitForFunction(() => /bhaiyo aur behno/.test(document.querySelector('#cap').textContent)); await shot(p, '21', 5200);
  await p.click('[data-pause]'); const t = await p.textContent('#cap'); await p.waitForTimeout(1500); assert.equal(await p.textContent('#cap'), t); await p.click('.tell [data-quiet]'); await p.waitForSelector('#open', { state: 'hidden' }); await p.reload(); await p.waitForTimeout(400); assert.ok(await p.isVisible('#open [data-play]'), 'a skipped story is offered again'); await p.click('.gate [data-quiet]'); await p.waitForSelector('#open', { state: 'hidden' }); await p.click('.hero [data-story]'); await p.waitForSelector('#open.told'); await p.evaluate(() => localStorage.setItem('markaz-heard', '1')); await p.reload(); await p.waitForTimeout(400); assert.ok(await p.isHidden('#open'));
});
job('the tabs: each is one phone screen, and Back returns', 8789, 80, {}, async ({ page, shot }) => {
  const p = await page(), at2 = k => at_(p, k), at = () => p.getAttribute('.tabs [aria-current]', 'data-tab');
  for (const [k, w] of [['floor', /squares are pledged/], ['markaz', /Walk through/], ['more', /More about/]]) { await p.click(`.tabs [data-tab="${k}"]`); await p.waitForFunction(r => new RegExp(r).test(document.querySelector('.view').textContent), w.source); assert.equal(await at(), k); await shot(p, '30-' + k); }
  await p.goBack(); assert.equal(await at(), 'markaz'); await p.goBack(); await p.goBack(); assert.equal(await at(), 'home'); assert.ok(await p.isVisible('.hero .btn'));
  await p.click('.tabs .add'); await at2('two'); await p.click('[data-next]'); await p.waitForSelector('#amt'); await p.click('[data-amt="200000"]'); await p.click('[data-next]'); await p.click('.tabs [data-tab="markaz"]'); await p.waitForSelector('#app', { state: 'hidden' }); assert.equal(await at(), 'markaz'); await p.click('.tabs .add'); await at(p, 'when'); assert.equal(await p.evaluate(() => S.p.amount), 200000); await p.click('.tabs [data-tab="home"]');
  await p.evaluate(() => to('asked')); await p.waitForSelector('.tabs.low'); await p.click('.tabs .add'); await at2('two'); await p.click('[data-next]'); await p.waitForSelector('#amt'); await p.click('.tabs [data-tab="home"]'); await p.click('.hero .btn'); await p.waitForSelector('#amt'); await p.goBack(); await p.waitForSelector('#app', { state: 'hidden' }); assert.equal(await at(), 'home');
  assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth));
});
job('the pages: rooms light up, and every page in More opens, returns and fits', 8790, 80, {}, async ({ page, shot }) => {
  const p = await page('#markaz'); await p.focus('svg [data-room="2"]'); await p.keyboard.press('Enter'); assert.match(await p.textContent('#room'), /ACS Academy/); await p.click('svg [data-room="10"] .wall'); assert.match(await p.textContent('#room'), /caretaker/); for (let i = 0; i < 4; i++) await p.click('[data-step]'); assert.match(await p.textContent('#room'), /The mosque/); assert.equal(await p.locator('svg [aria-pressed=true]').count(), 1);
  await p.click('.parts button >> nth=1'); await p.click('[data-moment="5"]'); assert.match(await p.textContent('#room'), /hardest day/); assert.equal(await p.locator('.house .on').count(), 7);
  for (const [k, w] of [['plan', 'We are here'], ['trust', 'due diligence'], ['ijaza', 'representative in India'], ['help', 'pay anything'], ['invite', 'Send on WhatsApp']]) { await p.click('.tabs [data-tab="more"]'); await p.click(`.tiles [data-tab="${k}"]`); assert.ok((await p.textContent('.view')).includes(w), k); assert.equal(await p.getAttribute('.tabs [aria-current]', 'data-tab'), 'more'); assert.ok(await p.evaluate(() => { const c = document.documentElement.classList; c.remove('moves'); const ok = document.querySelector('.view').scrollWidth <= innerWidth; c.add('moves'); return ok; }), k + ' fits'); const n = await p.locator('.parts button').count(); for (let i = 1; i < n; i++) { const was = await p.textContent('#part'); await p.click(`.parts button >> nth=${i}`); assert.notEqual(await p.textContent('#part'), was); assert.equal(await p.locator('.parts [aria-pressed=true]').count(), 1); } await shot(p, '32-' + k); await p.click('.up'); }
  await p.click('[data-sound]'); assert.equal(await p.getAttribute('[data-sound]', 'aria-checked'), 'false'); await p.reload(); assert.equal(await p.getAttribute('[data-sound]', 'aria-checked'), 'false');
  await p.goto(p.url().split('#')[0] + '#trust'); await p.reload(); assert.match(await p.textContent('.view h1'), /trust is guarded/);
});
job('the code on WhatsApp, or by email when asked', 8791, 0, { PHONE_OTP: 'whatsapp', WA_KEY: 'k', WA_OTP: 'c' }, async ({ s, page, shot, next, h2 }) => {
  const p = await page('#amount'); await quick(p, next); await h2(p, 'Check your WhatsApp'); await shot(p, '40'); await p.click('[data-mail]'); await h2(p, 'Check your email'); await p.fill('#code', s.code()); await h2(p, 'You have pledged ₹1 lakh'); await p.evaluate(() => localStorage.removeItem('markaz')); s.env.advance(60000);
  const q = await page('#amount'); await quick(q, next, '50000'); await q.reload(); await h2(q, 'Check your WhatsApp'); await q.fill('#code', s.env.fetches.at(-1).body.templateParams[0]); await h2(q, 'You have pledged ₹50,000'); assert.match(await q.textContent('#body'), /replaces your earlier pledge/); assert.deepEqual(s.env.rowsOf('Pledges').map(r => [r.amount, r.proved]), [[50000, 'mobile']]);
});
job('one tap answers and moves on', 8792, 0, {}, async ({ page, next, h2 }) => {
  const p = await page('#amount'); await p.click('[data-amt="100000"]'); await next(p); await when(p); await h2(p, 'bring in'); await p.waitForTimeout(900); await h2(p, 'bring in'); await p.click('.duo button >> nth=0'); await h2(p, 'can I contribute'); await p.goto(p.url().split('#')[0] + '#confirm'); await h2(p, 'My details');
});
job('the Council page', 8788, 120, {}, async ({ s, page, shot }) => {
  const p = await page('council.html'), open = async k => { await p.fill('#k', k); await p.click('#kf .b'); await p.waitForSelector('main .part'); };
  await p.fill('#k', 'wrong-key-wrong-key'); await p.click('#kf .b'); await p.waitForFunction(() => document.querySelector('#ke').textContent); await open('names-key-for-tests-000'); await shot(p, '30', 1500);
  const says = () => p.textContent('#land-says'), before = await says(); await p.focus('#land'); for (let i = 0; i < 12; i++) await p.keyboard.press('ArrowRight'); assert.notEqual(await says(), before); await p.click('[data-rise="10"]'); assert.equal(await p.getAttribute('[data-rise="10"]', 'aria-pressed'), 'true');
  await p.click('[data-part="2"]'); assert.equal(await p.locator('.tor').count(), 6); await p.check('#ijaza'); assert.equal(await p.locator('.tor').count(), 5); await shot(p, '31');
  await p.click('[data-tab=calls]'); await p.click('[data-part="1"]'); const n = await p.locator('[data-mark=confirm]').count(); await p.locator('[data-mark=confirm]').first().click(); await p.waitForFunction(n => document.querySelectorAll('[data-mark=confirm]').length === n - 1, n); await shot(p, '32');
  await p.click('[data-act=out]'); await open('council-key-for-tests-0'); let t = '';
  for (const k of ['forecast', 'calls', 'due', 'people']) { await p.click(`[data-tab=${k}]`); for (let i = 0; i < await p.locator('[data-part]').count(); i++) { await p.click(`[data-part="${i}"]`); t += await p.content(); assert.equal(await p.locator('[data-mark],[data-thank]').count(), 0); } }
  assert.ok(/Sample Person/.test(t)); assert.ok(!/example\.com|tel:|wa\.me/.test(t));
});
(async () => { const b = await chromium.launch(); await Promise.all(jobs.map(f => f(b))); await b.close(); })();
