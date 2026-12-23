// Backend tests for the Markaz Donation Register, on the Apps Script stand-in. Invented people only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createEnv } = require('./gas-mock');
const NAMES = 'n'.repeat(24), COUNCIL = 'c'.repeat(24), T0 = Date.parse('2027-01-10T06:00:00Z');

function env(o = {}) {
  const e = createEnv({ file: 'Markaz.gs', exports: '{ doGet, doPost, setup, hourly, mobile_, safe_, box_ }', now: o.now || T0, mailQuota: o.mailQuota, props: Object.assign({ MODE: 'live', OFFICE_KEY: NAMES, COUNCIL_KEY: COUNCIL }, o.props) });
  e.code = () => e.mails.filter(m => /code$/.test(m.subject)).at(-1).subject.slice(0, 6);
  e.fresh = () => { delete e.cache.summary; return e.get({}); };
  return e;
}
let n = 0;
const body = (x = {}) => { n++; const { who, ...rest } = x; return Object.assign({ action: 'send', cid: 'dev' + n, amount: 100000, start: '2027-03', n: 1, sure: 'certain', kind: 'gift', help: [], srcs: [], ok: true, agree: true, link: 'grp-a',
  who: Object.assign({ name: 'Test Person ' + n, mobile: String(9000000000 + n), email: `p${n}@example.com`, age: '30 to 44', gender: 'Female', job: 'Salaried', passport: 'Indian', area: 'Sector 50' }, who) }, rest); };
function pledge(e, x) { const b = body(x), s = e.post(b); assert.ok(s.ok, JSON.stringify(s)); const r = e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid }); assert.ok(r.ok, JSON.stringify(r)); return Object.assign(r, { b }); }
const council = (e, key = NAMES) => e.post({ action: 'council', key });

test('a pledge counts only after the emailed code is typed', () => {
  const e = env(), b = body(), s = e.post(b);
  assert.equal(e.rowsOf('Pledges').length, 0);
  assert.equal(e.mails[0].to, b.who.email);
  assert.ok(!e.mails[0].body.includes(b.who.name), 'the code email carries no text a stranger could choose');
  const wrong = e.code() === '000000' ? '111111' : '000000';
  assert.deepEqual(e.post({ action: 'verify', token: s.token, code: wrong, cid: b.cid }), { ok: false, error: 'code', left: 4 });
  assert.equal(e.post({ action: 'verify', token: s.token, code: e.code(), cid: 'other' }).error, 'expired');
  const r = e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid });
  assert.equal(r.id, 'M0001'); assert.equal(e.rowsOf('Pledges')[0].status, 'confirmed');
  assert.match(e.mails.at(-1).body, /Rs 1,00,000, in one payment in March 2027/);
  const again = e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid });
  assert.deepEqual([again.id, again.sess, e.rowsOf('Pledges').length], [r.id, r.sess, 1], 'a repeated reply does not make a second pledge');
});
test('five wrong codes end the attempt', () => {
  const e = env(), b = body(), s = e.post(b), wrong = e.code() === '000000' ? '111111' : '000000'; let r;
  for (let i = 0; i < 5; i++) r = e.post({ action: 'verify', token: s.token, code: wrong, cid: b.cid });
  assert.equal(r.error, 'expired'); assert.equal(e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid }).error, 'expired');
});
test('bad input is refused and names the field', () => {
  const e = env(), f = x => e.post(body(x)).field;
  assert.equal(f({ who: { name: '' } }), 'name'); assert.equal(f({ who: { mobile: '12345' } }), 'mobile'); assert.equal(f({ who: { email: 'a@b' } }), 'email');
  for (const k of ['age', 'gender', 'job', 'passport']) assert.equal(f({ who: { [k]: '' } }), k);
  assert.equal(f({ amount: 500 }), 'amount'); assert.equal(f({ amount: 2e9 }), 'amount'); assert.equal(f({ start: '2020-01' }), 'start'); assert.equal(f({ sure: '' }), 'sure'); assert.equal(f({ ok: false }), 'ok'); assert.equal(f({ agree: false }), 'agree');
  assert.equal(f({ amount: 0 }), 'empty'); assert.equal(e.mails.length, 0);
});
test('mobile numbers are normalised', () => {
  const m = env().api.mobile_;
  for (const v of ['9876500000', '+91 98765 00000', '09876500000', '919876500000', '0091 98765 00000']) assert.equal(m(v), '919876500000', v);
  assert.equal(m('+971 50 123 4567'), '971501234567'); assert.equal(m('1234567890'), ''); assert.equal(m(''), '');
});
test('a name cannot run as a formula', () => {
  const e = env(); let raw; const b = body({ who: { name: '=HYPERLINK("x")' } });
  const s = e.post(b), sh = e.sheet('Pledges') || null; e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid });
  const { data } = e.sheet('Pledges'); raw = data[1]; assert.ok(raw.includes('=HYPERLINK("x")'));  // the stand-in drops the text-forcing apostrophe, as Sheets does
  assert.match(require('fs').readFileSync(__dirname + '/../backend/Markaz.gs', 'utf8'), /"'" \+ v/); assert.equal(sh, null);
});
const u = (e, id) => council(e).pledges.find(p => p.id === id).u;
test('the same mobile and email changes the pledge; a different email waits for the Council', () => {
  const e = env(), a = pledge(e, { srcs: [{ who: 'A friend', place: 'Delhi and NCR', amount: 50000, by: '2027-06', stage: 'They have agreed' }] }); e.advance(60000);
  const c = pledge(e, { amount: 200000, who: { mobile: a.b.who.mobile, email: a.b.who.email } });
  assert.deepEqual([c.id, c.was, e.rowsOf('Pledges').length, council(e).pledges[0].srcs.length], [a.id, 100000, 1, 0]);
  const d = pledge(e, { amount: 900000, who: { mobile: a.b.who.mobile } });
  assert.equal(d.check, true); assert.deepEqual(e.rowsOf('Pledges').map(r => [r.amount, r.status]), [[200000, 'confirmed'], [900000, 'check']]);
  assert.ok(e.post({ action: 'mark', key: NAMES, id: d.id, what: 'confirm', u: u(e, d.id) }).ok);
  assert.deepEqual(e.rowsOf('Pledges').map(r => r.status), ['removed', 'confirmed']);
});
test('a family may share one email', () => { const e = env(), a = pledge(e); e.advance(60000); const b = pledge(e, { who: { email: a.b.who.email } }); assert.notEqual(a.id, b.id); });
test('only the person holding the pledge can withdraw it', () => {
  const e = env(), a = pledge(e);
  assert.equal(e.post({ action: 'withdraw', id: a.id, sess: 'x' }).ok, false); assert.equal(e.post({ action: 'withdraw', id: a.id, sess: '' }).ok, false);
  assert.ok(e.post({ action: 'withdraw', id: a.id, sess: a.sess }).ok); assert.equal(e.fresh().people, 0);
  e.advance(60000); assert.equal(pledge(e, { who: { mobile: a.b.who.mobile, email: a.b.who.email } }).id, a.id); assert.equal(e.fresh().people, 1);
});
test('public totals hide small numbers and never carry a name', () => {
  const e = env(); for (let i = 0; i < 4; i++) pledge(e);
  let s = e.fresh(); assert.deepEqual([s.people, s.total, s.ages.length], [4, null, 0]);
  pledge(e, { who: { age: '60 and over' }, kind: 'khums' }); s = e.fresh();
  assert.equal(s.total, 500000); assert.ok(s.ages.filter(a => a.few).length === 2, 'the one older person cannot be worked out by subtraction'); assert.equal(s.waiting, null);
  const t = JSON.stringify(s); for (const r of e.rowsOf('Pledges')) for (const k of ['name', 'email', 'mobile', 'id']) assert.ok(!t.includes(String(r[k])), k);
});
test('hidden groups always hold five or more people between them', () => {
  const f = env().api.safe_;
  const out = f([{ k: 'a', n: 2, a: 1 }, { k: 'b', n: 1, a: 1 }, { k: 'c', n: 9, a: 9 }, { k: 'd', n: 20, a: 9 }]);
  assert.deepEqual(Array.from(out, x => !!x.few), [true, true, true, false]);
});
test('a large pledge joins the total only after a person confirms it, and only what that person saw', () => {
  const e = env(); for (let i = 0; i < 5; i++) pledge(e); e.fresh();
  const src = a => ({ amount: 5000000, srcs: [{ who: 'My employer or business', place: 'Gurgaon', amount: a, by: '2027-09', stage: 'They have agreed' }] }), b = pledge(e, src(1000000)); assert.equal(b.large, true);
  const seen = u(e, b.id); e.advance(60000); pledge(e, Object.assign(src(90000000), { who: b.b.who }));
  assert.equal(e.post({ action: 'mark', key: NAMES, id: b.id, what: 'confirm', u: seen }).error, 'changed');
  for (let i = 0; i < 5; i++) pledge(e); assert.equal(e.fresh().total, 1000000);
  assert.ok(e.post({ action: 'mark', key: NAMES, id: b.id, what: 'confirm', u: u(e, b.id) }).ok);
  for (let i = 0; i < 4; i++) pledge(e); assert.equal(e.fresh().total, 6400000);
});
test('public amounts move in groups of five, so one new pledge gives nothing away', () => {
  const e = env(); for (let i = 0; i < 5; i++) pledge(e); const a = e.fresh(); assert.equal(a.total, 500000);
  for (let i = 0; i < 4; i++) { pledge(e, { amount: 37000 }); const s = e.fresh(); assert.equal(s.total, a.total); assert.deepEqual(s.ages, a.ages); assert.equal(s.people, 6 + i); }
  pledge(e, { amount: 37000 }); assert.equal(e.fresh().total, a.total + 185000);
});
test('the two Council keys: both see names, only the office sees contact details and can act', () => {
  const e = env(), a = pledge(e, { help: ['My time'] }); e.post(body());
  assert.equal(council(e, 'x').error, 'key'); assert.equal(council(e, '').error, 'key');
  assert.equal(council(e).pledges[0].mobile, '91' + a.b.who.mobile); assert.equal(council(e).pending.length, 1);
  const c = council(e, COUNCIL), t = JSON.stringify(c); assert.equal(c.pledges[0].name, a.b.who.name); for (const k of ['email', 'mobile']) assert.ok(!t.includes(a.b.who[k]), k); assert.equal(c.pending.length, 0);
  assert.equal(e.post({ action: 'mark', key: COUNCIL, id: a.id, what: 'remove' }).error, 'key');
});
test('no key set means nobody gets in', () => { const e = env({ props: { OFFICE_KEY: '', COUNCIL_KEY: '' } }); assert.equal(council(e, '').error, 'key'); });
test('payments typed by the Treasurer reach both views; stray and unreadable rows are listed', () => {
  const e = env(), ids = []; e.api.setup(); const pay = (...x) => e.sheet('Payments').appendRow([new Date(), ...x]);
  for (let i = 0; i < 5; i++) ids.push(pledge(e).id);
  ids.forEach((id, i) => pay(' ' + id.toLowerCase(), i === 1 ? '\u20b910,000/-' : 10000, '', '')); pay('M9999', 5, '', ''); pay('M0001', 'ten', '', ''); pay('', 700, '', ''); pay('M0001', 9, 'others', '');
  assert.equal(e.fresh().paid, 50000); const c = council(e); assert.deepEqual([c.pledges[0].paid, c.pledges[0].via, c.cash], [10000, 9, 50014]); assert.deepEqual(c.strayPayments, ['M9999', 'row 8', 'row 9']);
  pay(ids[0], 1000, '', ''); assert.equal(e.fresh().paid, 50000); e.setNow(Date.parse('2027-01-11T00:40:00Z')); e.api.hourly(); assert.equal(e.fresh().paid, 51000);
});
test('test pledges never count once the register is live', () => {
  const e = env({ props: { MODE: 'test' } }); for (let i = 0; i < 5; i++) pledge(e); assert.equal(e.fresh().people, 5);
  e.props.MODE = 'live'; assert.equal(e.fresh().people, 0); assert.equal(council(e).pledges.length, 0);
  e.props.MODE = 'closed'; assert.equal(e.post(body()).error, 'closed');
});
test('email limits: one person cannot be flooded, and a full day says so', () => {
  const e = env(), who = { email: 'same@example.com' }; assert.ok(e.post(body({ who })).ok); assert.equal(e.post(body({ who })).error, 'wait');
  for (let i = 0; i < 4; i++) { e.advance(46000); assert.ok(e.post(body({ who })).ok); } e.advance(46000); assert.equal(e.post(body({ who })).error, 'limit');
  const f = env({ mailQuota: 0 }); assert.equal(f.post(body()).error, 'full'); assert.equal(council(f).pending[0].state, 'daily email limit');
});
test('codes come before receipts when the allowance runs low; receipts catch up later', () => {
  const e = env({ mailQuota: 41 }); pledge(e); assert.equal(e.mails.length, 1); e.mailQuota.left = 100; e.api.hourly(); assert.equal(e.mails.length, 2); e.api.hourly(); assert.equal(e.mails.length, 2);
});
test('unconfirmed attempts are deleted after two weeks', () => { const e = env(); e.post(body()); e.api.hourly(); assert.equal(e.rowsOf('Pending').length, 1); e.setNow(T0 + 15 * 86400000); e.api.hourly(); assert.equal(e.rowsOf('Pending').length, 0); });
test('robots that fill the hidden box get nothing', () => { const e = env(); assert.ok(e.post(body({ website: 'x' })).ok); assert.equal(e.mails.length, 0); });
test('five hundred pledges in a day fit a Workspace allowance', () => { const e = env({ mailQuota: 1500 }); for (let i = 0; i < 500; i++) { if (i === 250) e.advance(3700000); pledge(e); } const s = e.fresh(); assert.deepEqual([s.people, s.total, e.mailQuota.left], [500, 50000000, 500]); });
test('a sheet that reaches its last row grows', () => { const e = env({ mailQuota: 1e6, props: { CODES_HOUR: '9999' } }); for (let i = 0; i < 1010; i++) assert.ok(e.post(body()).ok, String(i)); assert.equal(e.rowsOf('Pending').length, 1010); });
test('nobody can use up the day of emails in an hour', () => { const e = env({ props: { CODES_HOUR: '3' } }); for (let i = 0; i < 3; i++) assert.ok(e.post(body()).ok); assert.equal(e.post(body()).error, 'limit'); assert.equal(e.mails.length, 3); });
test('a lost answer is given again; changed answers never travel under an old code', () => {
  const e = env(), b = body(), a = e.post(b), again = e.post(b); assert.deepEqual([again.ok, again.token, e.mails.length], [true, a.token, 1]);
  assert.equal(e.post(Object.assign({}, b, { amount: 500000 })).error, 'wait');
});
test('a code lasts thirty minutes', () => { const e = env(), b = body(), s = e.post(b); e.advance(31 * 60000); assert.equal(e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid }).error, 'expired'); });
test('the mobile number is the person', () => {
  const e = env(), a = pledge(e, { who: { name: 'Ali Raza', mobile: '98765 43210' } }); e.advance(60000);
  const b = pledge(e, { amount: 300000, who: { name: 'A. Raza', mobile: '+91 98765-43210', email: a.b.who.email } }); assert.deepEqual([b.id, b.was, e.rowsOf('Pledges').length], [a.id, 100000, 1], 'the same number, written another way, is the same person');
  e.advance(60000); assert.equal(pledge(e, { who: { name: 'Ali Raza', email: a.b.who.email } }).check, false, 'another number is another person');
});
test('one mailbox cannot stand for a crowd', () => { const e = env(), q = []; for (let i = 0; i < 4; i++) q.push(pledge(e, { who: { email: `a.b+${i}@gmail.com` } }).check); assert.deepEqual(q, [false, false, false, true]); });
test('a number is never reused after a row is deleted by hand', () => { const e = env(); pledge(e); pledge(e); e.sheet('Pledges').deleteRow(3); assert.equal(pledge(e).id, 'M0003'); });
test('hand edits: a month turned into a date, and a column that has moved', () => {
  const e = env(), a = pledge(e), sh = e.sheet('Pledges'), c = sh.data[0].indexOf('start'); sh.data[1][c] = new Date('2027-04-30T18:30:00Z'); assert.equal(council(e).pledges[0].start, '2027-05');
  sh.insertColumnsAfter(1, 1); sh.data.forEach((r, i) => r.unshift(i ? 'my note' : 'Treasurer')); assert.ok(e.post({ action: 'mark', key: NAMES, id: a.id, what: 'thanked' }).ok);
  const row = e.rowsOf('Pledges')[0]; assert.deepEqual([row.Treasurer, row.id, row.name], ['my note', a.id, a.b.who.name]);
});
test('thirty days after a withdrawal nothing names the person', () => { const e = env(), a = pledge(e); e.post({ action: 'withdraw', id: a.id, sess: a.sess }); e.setNow(T0 + 31 * 86400000); e.api.hourly(); const t = JSON.stringify(e.rowsOf('Pledges')); for (const k of ['name', 'email', 'mobile']) assert.ok(!t.includes(a.b.who[k]), k); });
test('pledging again says what it replaced', () => { const e = env(), a = pledge(e); e.advance(60000); const b = pledge(e, { amount: 0, help: ['My time'], who: a.b.who }); assert.deepEqual([b.was, b.amount], [100000, 0]); });
test('every pledge is complete by July 2028, whenever it is made', () => {
  const e = env(), send = x => e.post(body(x));
  assert.ok(send({ start: '2027-02', n: 18 }).ok); assert.ok(send({ start: '2028-07', n: 1 }).ok);
  assert.equal(send({ start: '2027-03', n: 18 }).field, 'n'); assert.equal(send({ start: '2027-02', n: 24 }).field, 'n'); assert.equal(send({ start: '2028-08', n: 1 }).field, 'start');
  { const l = env({ now: Date.parse('2027-12-10T06:00:00Z') }); assert.ok(l.post(body({ start: '2028-01', n: 6 })).ok); assert.equal(l.post(body({ start: '2028-01', n: 12 })).field, 'n'); }
  assert.equal(send({ srcs: [{ who: 'A friend', place: 'Delhi and NCR', amount: 50000, by: '2028-08', stage: 'They have agreed' }] }).field, 'srcs');
});
test('money from elsewhere says where, and foreign money is marked', () => {
  const e = env(), src = x => ({ srcs: [Object.assign({ who: 'Family', place: 'The Gulf', amount: 50000, by: '2027-06', stage: 'They have agreed', passport: 'Indian passport' }, x)] });
  assert.equal(e.post(body(src({ place: 'Mars' }))).field, 'srcs'); assert.equal(e.post(body(src({ passport: '' }))).field, 'srcs');
  pledge(e, src({})); pledge(e, src({ who: 'A trust or foundation', passport: '' })); pledge(e, src({ place: 'Gurgaon' }));
  assert.deepEqual(council(e).pledges.map(p => p.srcs[0].place + '|' + p.srcs[0].passport).sort(), ['Gurgaon|', 'The Gulf|Indian passport', 'The Gulf|Registered abroad']);
});

/* ---------- the code on WhatsApp ---------- */
const WA = { PHONE_OTP: 'whatsapp', WA_KEY: 'k', WA_OTP: 'markaz_otp' }, wcode = e => e.fetches.at(-1).body.templateParams[0];
function wapp(e, x) { const b = body(x), s = e.post(b); assert.deepEqual([s.ok, s.via], [true, 'mobile']); return Object.assign(e.post({ action: 'verify', token: s.token, code: wcode(e), cid: b.cid }), { b }); }
test('one code on WhatsApp is enough, and no email code is sent', () => {
  const e = env({ props: WA }), a = wapp(e); assert.equal(a.id, 'M0001'); assert.equal(e.fetches[0].body.destination, '91' + a.b.who.mobile); assert.equal(e.mails.filter(m => /code$/.test(m.subject)).length, 0); assert.equal(e.rowsOf('Pledges')[0].proved, 'mobile');
  e.advance(60000); const c = wapp(e, { amount: 300000, who: { mobile: a.b.who.mobile, email: 'new@example.com' } }); assert.deepEqual([c.id, c.was, c.check, e.rowsOf('Pledges').length], ['M0001', 100000, false, 1], 'a proved number replaces its own pledge, even with a new email');
});
test('the email fallback: when asked for, and by itself when WhatsApp fails', () => {
  const e = env({ props: WA }), b = body(); assert.equal(e.post(b).via, 'mobile'); const s = e.post(Object.assign({}, b, { via: 'email' })); assert.equal(s.via, 'email', 'no waiting to switch'); assert.ok(e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid }).id);
  const f = env({ props: Object.assign({}, WA, { WA_KEY: '' }) }), c = body(), t = f.post(c); assert.equal(t.via, 'email'); assert.ok(f.post({ action: 'verify', token: t.token, code: f.code(), cid: c.cid }).id); assert.equal(f.rowsOf('Pledges')[0].proved, 'email');
});
test('an email code cannot overwrite the pledge of someone else’s number; the number’s own code settles it', () => {
  const e = env({ props: WA }), a = wapp(e); e.advance(60000); const b = body({ amount: 900000, via: 'email', who: { mobile: a.b.who.mobile, email: 'x@example.com' } }), s = e.post(b); assert.equal(e.post({ action: 'verify', token: s.token, code: e.code(), cid: b.cid }).check, true); assert.equal(e.fresh().people, 1);
  e.advance(60000); wapp(e, { amount: 200000, who: a.b.who }); assert.deepEqual(e.rowsOf('Pledges').map(x => [x.amount, x.status]), [[200000, 'confirmed'], [900000, 'removed']]);
});
test('WhatsApp codes: a pause between them and five an hour for one number', () => {
  const e = env({ props: WA }), who = { mobile: '9811100000' }, ask = () => e.post(body({ who })); assert.ok(ask().ok); assert.equal(ask().error, 'wait'); for (let i = 0; i < 4; i++) { e.advance(46000); assert.ok(ask().ok); } e.advance(46000); assert.equal(ask().error, 'limit'); assert.equal(e.fetches.length, 5);
});
test('email is the default until WhatsApp is switched on', () => { const e = env(); assert.equal(e.post(body()).via, 'email'); assert.equal(e.fetches.length, 0); });
