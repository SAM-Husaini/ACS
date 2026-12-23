// Backend tests for the Markaz Donation Register, on the Apps Script stand-in. Invented people only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createEnv } = require('./gas-mock');
const NAMES = 'n'.repeat(24), COUNCIL = 'c'.repeat(24), T0 = Date.parse('2027-01-10T06:00:00Z');

function env(o = {}) {
  const e = createEnv({ file: 'Markaz.gs', exports: '{ doGet, doPost, setup, hourly, mobile_, safe_, nextMorning_ }', now: o.now || T0, mailQuota: o.mailQuota, props: Object.assign({ MODE: 'live', NAMES_KEY: NAMES, COUNCIL_KEY: COUNCIL }, o.props) });
  e.code = () => e.mails.filter(m => /code$/.test(m.subject)).at(-1).subject.slice(0, 6);
  e.fresh = () => { delete e.cache.summary; return e.get({}); };
  return e;
}
let n = 0;
const body = (x = {}) => { n++; const { who, ...rest } = x; return Object.assign({ action: 'send', cid: 'dev' + n, amount: 100000, start: '2027-03', n: 1, sure: 'certain', kind: 'gift', help: [], srcs: [], ok: true, link: 'grp-a',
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
  assert.equal(f({ amount: 500 }), 'amount'); assert.equal(f({ amount: 2e9 }), 'amount'); assert.equal(f({ start: '2020-01' }), 'start'); assert.equal(f({ sure: '' }), 'sure'); assert.equal(f({ ok: false }), 'ok');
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
test('the same mobile and email changes the pledge; a different email waits for the Council', () => {
  const e = env(), a = pledge(e, { srcs: [{ who: 'A friend', amount: 50000, by: '2027-06', stage: 'They have agreed' }] }); e.advance(60000);
  const c = pledge(e, { amount: 200000, who: { mobile: a.b.who.mobile, email: a.b.who.email } });
  assert.deepEqual([c.id, c.changed, e.rowsOf('Pledges').length, council(e).pledges[0].srcs.length], [a.id, true, 1, 0]);
  const d = pledge(e, { amount: 900000, who: { mobile: a.b.who.mobile } });
  assert.equal(d.check, true); assert.deepEqual(e.rowsOf('Pledges').map(r => [r.amount, r.status]), [[200000, 'confirmed'], [900000, 'check']]);
  assert.ok(e.post({ action: 'mark', key: NAMES, id: d.id, what: 'confirm', amount: 900000 }).ok);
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
test('a large pledge joins the total the morning after a person confirms it', () => {
  const e = env(); for (let i = 0; i < 5; i++) pledge(e);
  const b = pledge(e, { amount: 5000000 }); assert.equal(b.large, true); assert.equal(e.fresh().total, 500000);
  assert.equal(council(e).pledges.at(-1).confirm, true);
  assert.equal(e.post({ action: 'mark', key: NAMES, id: b.id, what: 'confirm', amount: 1 }).error, 'changed');
  assert.ok(e.post({ action: 'mark', key: NAMES, id: b.id, what: 'confirm', amount: 5000000 }).ok); assert.equal(e.fresh().total, 500000);
  e.setNow(Date.parse('2027-01-11T00:31:00Z')); assert.equal(e.fresh().total, 5500000);
});
test('next morning is 6 AM in India', () => {
  assert.equal(env({ now: Date.parse('2027-01-10T18:00:00Z') }).api.nextMorning_(), '2027-01-11T00:30:00.000Z');
  assert.equal(env({ now: Date.parse('2027-01-10T20:00:00Z') }).api.nextMorning_(), '2027-01-11T00:30:00.000Z');
});
test('the two Council keys: names for one, none for the other', () => {
  const e = env(), a = pledge(e, { help: ['My time'] }); e.post(body());
  assert.equal(council(e, 'x').error, 'key'); assert.equal(council(e, '').error, 'key');
  assert.equal(council(e).pledges[0].name, a.b.who.name); assert.equal(council(e).pending.length, 1);
  const t = JSON.stringify(council(e, COUNCIL)); for (const k of ['name', 'email', 'mobile']) assert.ok(!t.includes(a.b.who[k]), k);
  assert.equal(e.post({ action: 'mark', key: COUNCIL, id: a.id, what: 'remove' }).error, 'key');
});
test('no key set means nobody gets in', () => { const e = env({ props: { NAMES_KEY: '', COUNCIL_KEY: '' } }); assert.equal(council(e, '').error, 'key'); });
test('payments typed by the Treasurer reach both views, and stray ones are flagged', () => {
  const e = env(), ids = []; for (let i = 0; i < 5; i++) ids.push(pledge(e).id); e.api.setup();
  ids.forEach(id => e.sheet('Payments').appendRow([new Date(), ' ' + id.toLowerCase(), 10000, ''])); e.sheet('Payments').appendRow([new Date(), 'M9999', 5, '']);
  assert.equal(e.fresh().paid, 50000); assert.equal(council(e).pledges[0].paid, 10000); assert.deepEqual(council(e).strayPayments, ['M9999']);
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
test('five hundred pledges in a day fit a Workspace allowance', () => { const e = env({ mailQuota: 1500 }); for (let i = 0; i < 500; i++) pledge(e); const s = e.fresh(); assert.deepEqual([s.people, s.total, e.mailQuota.left], [500, 50000000, 500]); });
