// Backend tests: run with `node --test tests/`. Dummy names and numbers only; AiSensy is mocked.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gas-mock');

const BASE_PROPS = { COUNCIL_KEY: 'council-test', APP_URL: 'https://example.test/ACS/', WA_KEY: 'dummy-key', WA_OTP: 'acs_otp', WA_INVITE_ACS: 'acs_invite_members', WA_INVITE_SG: 'acs_invite_community', VIDEO_URL: 'https://youtu.be/DUMMY', CLOSE_AT: '2099-01-01T00:00:00Z' };
const IMPORT_ROWS = [
  ['name', 'phone', 'group', 'test', 'result'],
  ['Test Member One', '90000 00001', 'ACS', '', ''],
  ['Test Member Two', '+91-90000-00002', 'acs members', '', ''],
  ['Test Community One', '09000000003', 'SG', '', ''],
  ['Test Community Two', 919000000004, 'Shia community', '', ''],
  ['Test Member One', '9000000001', 'SG', '', ''],            // also a member: must not get the community survey
  ['Spouse Of Community Two', '9000000004', 'SG', '', ''],    // shared family phone: still gets a link
  ['Bad Number', '12345', 'SG', '', ''],
  ['No Group', '9000000005', 'visitor', '', ''],
  ['Gulf Member', '+971 50 000 0006', 'ACS', '', ''],
  ['Tester', '9000000009', 'SG', 'TRUE', ''],
];
function seeded(props) {
  const env = createEnv({ props: Object.assign({}, BASE_PROPS, props || {}) });
  env.api.importRoster_(); // creates the Import and Codes sheets
  const sheet = env.sheets.Import;
  sheet.data.length = 0; IMPORT_ROWS.forEach(r => sheet.data.push(r.slice()));
  const res = env.api.importRoster_();
  return { env, res };
}
const codeOf = (env, name) => env.rowsOf('Codes').find(r => r.name === name);
// gives the shared-phone spouse a phone of their own, for tests about other things; the one-per-phone rule has its own test
const ownPhone = (env) => { const i = env.rowsOf('Codes').findIndex(r => r.name === 'Spouse Of Community Two'); env.sheets.Codes.data[i + 1][2] = '919000000008'; };

test('phone and group normalisation', () => {
  const { api } = createEnv({ props: BASE_PROPS });
  assert.equal(api.normPhone_('98100 00000').phone, '919810000000');
  assert.equal(api.normPhone_('+91 98100-00000').phone, '919810000000');
  assert.equal(api.normPhone_('098100 00000').phone, '919810000000');
  assert.equal(api.normPhone_(919810000000).phone, '919810000000');
  assert.equal(api.normPhone_('9.1981E+11').ok, true);
  assert.equal(api.normPhone_('+971 50 123 4567').phone, '971501234567');
  assert.equal(api.normPhone_('12345').ok, false);
  assert.equal(api.normPhone_('5810000000').ok, false); // Indian mobiles start 6 to 9
  assert.equal(api.normGroup_('ACS Members'), 'ACS');
  assert.equal(api.normGroup_('shia community'), 'SG');
  assert.equal(api.normGroup_('visitor'), '');
});

test('import merges, rejects bad rows and keeps members off the community list', () => {
  const { env, res } = seeded();
  assert.deepEqual({ ...res }, { added: 7, updated: 0, unchanged: 0, rejected: 2, movedToMembers: 1, sharedPhone: 1 });
  const codes = env.rowsOf('Codes');
  assert.equal(codes.length, 7);
  assert.match(codeOf(env, 'Test Member One').code, /^ACS-[A-Z2-9]{8}$/);
  assert.match(codeOf(env, 'Test Community One').code, /^SG-[A-Z2-9]{8}$/);
  assert.equal(codeOf(env, 'Test Community One').phone, '919000000003');
  assert.equal(codes.filter(r => r.name === 'Test Member One').length, 1);
  const results = env.rowsOf('Import').map(r => r.result);
  assert.ok(results.some(r => /members' list/.test(r)));
  assert.ok(results.some(r => /not a valid mobile/.test(r)));
  assert.ok(results.some(r => /group must be/.test(r)));
  // running it again changes nothing
  const again = env.api.importRoster_();
  assert.equal(again.added, 0); assert.equal(again.unchanged, 7);
});

test('import fills a phone into an existing v3 link without changing its code', () => {
  const env = createEnv({ props: BASE_PROPS });
  env.get({ action: 'summary', g: 'ACS' });
  env.api.importRoster_(); // creates Import and Codes
  env.sheets.Codes.data.push(['ACS-OLD123', 'Legacy Member', '', '', 'ACS']);
  env.sheets.Import.data.push(['Legacy Member', '9000000010', 'ACS', '', '']);
  const r = env.api.importRoster_();
  assert.equal(r.updated, 1);
  const row = codeOf(env, 'Legacy Member');
  assert.equal(row.code, 'ACS-OLD123'); assert.equal(row.phone, '919000000010');
});

test('open reveals only the last four digits and asks for OTP', () => {
  const { env } = seeded();
  const c = codeOf(env, 'Test Member One').code;
  const o = env.get({ action: 'open', code: c, cid: 'phoneA' });
  assert.equal(o.ok, true); assert.equal(o.otp, true); assert.equal(o.verified, false);
  assert.equal(o.masked, '•••• 00 01');
  assert.ok(!JSON.stringify(o).includes('9000000001'));
  assert.equal(env.get({ action: 'open', code: 'ACS-NOPE', cid: 'x' }).error, 'unknown');
});

test('full OTP flow: send, wrong code, right code, submit once', () => {
  const { env } = seeded();
  const c = codeOf(env, 'Test Member One').code;
  const s = env.post({ action: 'otp_send', code: c, cid: 'phoneA' });
  assert.equal(s.ok, true);
  const call = env.fetches.at(-1);
  assert.equal(call.body.campaignName, 'acs_otp'); assert.equal(call.body.destination, '919000000001');
  const otp = call.body.templateParams[0]; assert.match(otp, /^\d{6}$/);
  assert.equal(call.body.buttons[0].parameters[0].text, otp);
  // the OTP is never stored in clear
  assert.ok(!JSON.stringify(env.cache).includes(otp));
  // cooldown
  assert.equal(env.post({ action: 'otp_send', code: c, cid: 'phoneA' }).error, 'wait');
  // submit without verifying is refused
  assert.equal(env.post({ code: c, cid: 'phoneA', answers: { q01: 'Satisfied' } }).error, 'verify');
  // a different phone cannot use this phone's code
  assert.equal(env.post({ action: 'otp_verify', code: c, cid: 'phoneB', otp }).error, 'expired');
  const wrong = otp === '000000' ? '111111' : '000000';
  const w = env.post({ action: 'otp_verify', code: c, cid: 'phoneA', otp: wrong });
  assert.equal(w.error, 'otp'); assert.equal(w.left, 4);
  const v = env.post({ action: 'otp_verify', code: c, cid: 'phoneA', otp });
  assert.equal(v.ok, true); assert.match(v.sess, /^[0-9a-f]{32}$/);
  assert.equal(env.get({ action: 'open', code: c, cid: 'phoneA', sess: v.sess }).verified, true);
  // a forged session fails
  assert.equal(env.post({ code: c, cid: 'phoneA', sess: 'f'.repeat(32), answers: {} }).error, 'verify');
  const answers = { q01: 'Satisfied', q04: ['ACS Academy', 'AGM'], q19: { keep: 'The Academy', change: 'More notice' }, about: { age: '40 to 59', gender: 'Man', name: '' } };
  const sub = env.post({ code: c, cid: 'phoneA', sess: v.sess, answers, durationSec: 300 });
  assert.equal(sub.ok, true);
  assert.equal(env.rowsOf('Responses').length, 0);          // the answer waits for a batch; nothing in the register yet
  assert.equal(env.get({ action: 'summary', g: 'ACS' }).n, 1); // but it already counts
  env.api.flushAnswers(true);
  const reg = env.rowsOf('Responses');
  assert.equal(reg.length, 1); assert.equal(reg[0].code, ''); assert.equal(reg[0].q04, 'ACS Academy | AGM');
  assert.equal(reg[0].cid, ''); assert.equal(reg[0].ua, ''); assert.match(String(reg[0].submittedAt), /^\d{4}-\d{2}-\d{2}$/); assert.equal(reg[0].durationSec, 300);
  assert.ok(!JSON.stringify(reg).includes('919000000001')); assert.ok(!JSON.stringify(reg).includes('phoneA'));
  // the same phone resending gets an idempotent receipt; another phone is refused
  assert.equal(env.post({ code: c, cid: 'phoneA', sess: v.sess, answers }).dup, 'cid');
  assert.equal(env.post({ code: c, cid: 'phoneB', sess: v.sess, answers }).dup, 'code');
  assert.equal(env.post({ action: 'otp_send', code: c, cid: 'phoneB' }).error, 'used');
  assert.equal(env.rowsOf('Responses').length, 1);
  assert.equal(env.get({ action: 'summary', g: 'ACS' }).n, 1);
});

test('verifying on a second phone moves the binding; the first phone can no longer submit', () => {
  const { env } = seeded();
  const c = codeOf(env, 'Test Community One').code;
  env.post({ action: 'otp_send', code: c, cid: 'oldPhone' });
  const v1 = env.post({ action: 'otp_verify', code: c, cid: 'oldPhone', otp: env.fetches.at(-1).body.templateParams[0] });
  for (const k of Object.keys(env.cache)) if (k.startsWith('otpcd:')) delete env.cache[k];
  env.post({ action: 'otp_send', code: c, cid: 'newPhone' });
  const v2 = env.post({ action: 'otp_verify', code: c, cid: 'newPhone', otp: env.fetches.at(-1).body.templateParams[0] });
  assert.equal(v2.ok, true);
  assert.equal(env.post({ code: c, cid: 'oldPhone', sess: v1.sess, answers: { s01: 'I attend regularly' } }).error, 'verify');
  assert.equal(env.post({ code: c, cid: 'newPhone', sess: v2.sess, answers: { s01: 'I attend regularly', about: { years: 'Over 10 years' } } }).ok, true);
  env.api.flushAnswers(true);
  assert.equal(env.rowsOf('Responses_SG').length, 1);
  assert.equal(env.rowsOf('Responses').length, 0);
});

test('OTP guards: five wrong tries kill the code; per-link and hourly caps; no phone', () => {
  const { env } = seeded({ OTP_HOURLY_CAP: '3' });
  const c = codeOf(env, 'Test Member Two').code;
  env.post({ action: 'otp_send', code: c, cid: 'p' });
  const otp = env.fetches.at(-1).body.templateParams[0]; const wrong = otp === '123456' ? '654321' : '123456';
  for (let i = 0; i < 5; i++) env.post({ action: 'otp_verify', code: c, cid: 'p', otp: wrong });
  assert.equal(env.post({ action: 'otp_verify', code: c, cid: 'p', otp }).error, 'expired');
  // hourly cap of 3 across everyone
  const clearCd = () => { for (const k of Object.keys(env.cache)) if (k.startsWith('otpcd:')) delete env.cache[k]; };
  clearCd(); env.post({ action: 'otp_send', code: codeOf(env, 'Test Community One').code, cid: 'q' });
  clearCd(); env.post({ action: 'otp_send', code: codeOf(env, 'Test Community Two').code, cid: 'r' });
  clearCd(); assert.equal(env.post({ action: 'otp_send', code: codeOf(env, 'Gulf Member').code, cid: 's' }).error, 'busy');
  // a link with no phone
  env.sheets.Codes.data.push(['ACS-NOPHONE1', 'Nobody', '', '', 'ACS']);
  assert.equal(env.post({ action: 'otp_send', code: 'ACS-NOPHONE1', cid: 't' }).error, 'nophone');
  assert.equal(env.get({ action: 'open', code: 'ACS-NOPHONE1', cid: 't' }).nophone, true);
});

test('per-link OTP limit', () => {
  const { env } = seeded();
  const c = codeOf(env, 'Test Member Two').code;
  for (let i = 0; i < 6; i++) { for (const k of Object.keys(env.cache)) if (k.startsWith('otpcd:')) delete env.cache[k]; assert.equal(env.post({ action: 'otp_send', code: c, cid: 'p' }).ok, true); }
  for (const k of Object.keys(env.cache)) if (k.startsWith('otpcd:')) delete env.cache[k];
  assert.equal(env.post({ action: 'otp_send', code: c, cid: 'p' }).error, 'limit');
});

test('OTP_MODE=test never calls AiSensy and refuses real people', () => {
  const { env } = seeded({ OTP_MODE: 'test', WA_KEY: '' });
  const n = env.fetches.length;
  assert.equal(env.post({ action: 'otp_send', code: codeOf(env, 'Test Member One').code, cid: 'p' }).error, 'otp_test_mode');
  const t = codeOf(env, 'Tester').code;
  assert.equal(env.post({ action: 'otp_send', code: t, cid: 'p' }).ok, true);
  assert.equal(env.fetches.length, n);
  const otp = env.rowsOf('TestOTP').at(-1).otp;
  const v = env.post({ action: 'otp_verify', code: t, cid: 'p', otp: String(otp) });
  assert.equal(v.ok, true);
  assert.equal(env.post({ code: t, cid: 'p', sess: v.sess, answers: { s01: 'I attend regularly' } }).ok, true);
  // a test row's answer is stored apart and never counted
  assert.equal(env.get({ action: 'summary', g: 'SG' }).n, 0);
  assert.equal(env.get({ action: 'summary', g: 'SG' }).memberTotal, 3); // the test row is not counted
});

test('closing time is enforced from the script property', () => {
  const { env } = seeded({ CLOSE_AT: '2020-01-01T00:00:00Z' });
  const c = codeOf(env, 'Test Member One').code;
  assert.equal(env.post({ action: 'otp_send', code: c, cid: 'p' }).closed, true);
  assert.equal(env.post({ code: c, cid: 'p', answers: {} }).closed, true);
  assert.equal(env.get({ action: 'summary', g: 'ACS' }).closeAt, '2020-01-01T00:00:00Z');
});

test('invitations: dry run sends nothing; live needs SEND_MODE=live; test sends to test rows only; cap holds', () => {
  const { env } = seeded();
  ownPhone(env);
  const n0 = env.fetches.length;
  const dry = env.api.sendInvites_('SG', 'dry');
  assert.equal(dry.attempted, 3); assert.equal(env.fetches.length, n0);
  assert.deepEqual(Array.from(dry.previews[0].params).slice(1), ['https://youtu.be/DUMMY', 'https://example.test/ACS/?m=' + codeOf(env, 'Test Community One').code]);
  assert.equal(dry.previews[0].params[0], 'Test');
  assert.equal(env.rowsOf('SendLog').length, 3);
  assert.equal(codeOf(env, 'Test Community One').sentAt, '');
  const live = env.api.sendInvites_('SG', 'live');
  assert.match(live.error, /SEND_MODE/); assert.equal(env.fetches.length, n0);
  const t = env.api.sendInvites_('SG', 'test');
  assert.equal(t.sent, 1); assert.equal(env.fetches.at(-1).body.destination, '919000000009');
  assert.equal(env.fetches.at(-1).body.campaignName, 'acs_invite_community');
  assert.notEqual(codeOf(env, 'Tester').sentAt, '');
  // live with a cap of 2 sends two, leaves one; a failure is recorded and retried next run
  env.props.SEND_MODE = 'live'; env.props.DAILY_CAP = '2';
  let k = 0; env.setFetch(() => (++k === 2 ? 500 : 200));
  const l1 = env.api.sendInvites_('SG', 'live');
  assert.equal(l1.sent, 1); assert.equal(l1.failed, 1); assert.equal(l1.capped, true); assert.equal(l1.remaining, 1);
  const L = env.api.launch_(); assert.equal(L.SG.sent, 1); assert.equal(L.SG.failed, 1); assert.equal(L.SG.total, 3);
  env.setFetch(() => 200);
  const l2 = env.api.sendInvites_('SG', 'live'); // one sent in the last 24h, cap 2: one more
  assert.equal(l2.sent, 1); assert.equal(l2.remaining, 1);
  assert.ok(!JSON.stringify(env.rowsOf('SendLog')).includes('dummy-key'));
});

test('council view carries launch status; status endpoint needs the key', () => {
  const { env } = seeded();
  assert.equal(env.get({ action: 'status', key: 'wrong' }).error, 'key');
  const c = codeOf(env, 'Test Member One').code;
  env.get({ action: 'open', code: c, cid: 'p' });
  env.post({ action: 'otp_send', code: c, cid: 'p' });
  const v = env.post({ action: 'otp_verify', code: c, cid: 'p', otp: env.fetches.at(-1).body.templateParams[0] });
  env.post({ code: c, cid: 'p', sess: v.sess, answers: { q01: 'Very satisfied', q18: 'One family', about: { name: 'Test Member One' } } });
  const st = env.get({ action: 'status', key: 'council-test' });
  assert.equal(st.ok, true); assert.equal(st.sendMode, 'dry');
  assert.deepEqual({ ...st.launch.ACS }, { total: 3, withPhone: 3, sent: 0, failed: 0, opened: 1, verified: 1, answered: 1 });
  const co = env.get({ action: 'council', g: 'ACS', key: 'council-test' });
  assert.equal(co.ok, true); assert.equal(co.n, 1); assert.equal(co.launch.SG.total, 3);
  assert.equal(co.commitments[0].name, 'Test Member One');
  assert.equal(co.pending.length, 2);
  // the public summary never carries names, phones or launch detail
  const pub = JSON.stringify(env.get({ action: 'summary', g: 'ACS' }));
  assert.ok(!/Test Member|91900|launch/.test(pub));
});

test('OTP_REQUIRED=false restores the v3.0 first-phone binding', () => {
  const { env } = seeded({ OTP_REQUIRED: 'false' });
  const c = codeOf(env, 'Test Member One').code;
  assert.equal(env.get({ action: 'open', code: c, cid: 'a' }).bound, true);
  assert.equal(env.get({ action: 'open', code: c, cid: 'b' }).error, 'device');
  assert.equal(env.post({ code: c, cid: 'a', answers: { q01: 'Satisfied' } }).ok, true);
});

test('reminders and thank-yous stay silent unless sending is live', () => {
  const { env } = seeded();
  env.sheets.Codes.data.forEach((r, i) => { if (i > 0) r[5] = '2020-01-01T00:00:00Z'; }); // pretend all were sent long ago
  const n = env.fetches.length; env.api.dailyReminders(); assert.equal(env.fetches.length, n);
});

test('opted-out rows are never invited', () => {
  const { env } = seeded(); ownPhone(env);
  const row = env.sheets.Codes.data.findIndex(r => r[1] === 'Test Community One');
  env.sheets.Codes.data[row][3] = 'Opted out (replied STOP)';
  const dry = env.api.sendInvites_('SG', 'dry');
  assert.equal(dry.attempted, 2); assert.equal(dry.skipped, 1);
});

test('five-day schedule: reminder two days after the invitation, last call on the closing day, daily cap shared', () => {
  const { env } = seeded({ CLOSE_AT: '2026-12-10T18:30:00Z', SEND_MODE: 'live', WA_REMIND: 'acs_remind', DAILY_CAP: '2' }); ownPhone(env);
  const at = (s) => Date.parse(s);
  // invitations go out Sunday 6 December, 10:30 IST; cap 2 a day
  env.setNow(at('2026-12-06T05:00:00Z'));
  const w1 = env.api.sendInvites_('SG', 'live'); assert.equal(w1.sent, 2); assert.equal(w1.remaining, 1);
  // Monday: the third person, nobody due a reminder yet
  env.setNow(at('2026-12-07T05:30:00Z'));
  assert.equal(env.api.dailyReminders().reminded, 0);
  assert.equal(env.api.sendInvites_('SG', 'live').sent, 1);
  // Tuesday 10:00 IST: Sunday's two are due, but Monday's invitation still counts in the last 24h: one now, one deferred
  env.setNow(at('2026-12-08T04:30:00Z'));
  const t = env.api.dailyReminders(); assert.equal(t.reminded, 1); assert.equal(t.deferred, 1);
  assert.equal(env.fetches.at(-1).body.campaignName, 'acs_remind');
  // Wednesday: the deferred one and Monday's invitee
  env.setNow(at('2026-12-09T04:30:00Z'));
  assert.equal(env.api.dailyReminders().reminded, 2);
  // Thursday 10 December: last call to those reminded on an earlier day
  env.setNow(at('2026-12-10T04:30:00Z'));
  const th = env.api.dailyReminders(); assert.equal(th.lastCall, 2); assert.equal(th.deferred, 1); // all three were reminded on an earlier day; the cap of 2 holds
  // after the close nothing goes
  env.setNow(at('2026-12-10T19:00:00Z'));
  const n = env.fetches.length; env.api.dailyReminders(); assert.equal(env.fetches.length, n);
});

test('video invitations: media header carries the MP4, params drop the video link, VIDEO_URL not needed', () => {
  const { env } = seeded({ VIDEO_URL: '', INVITE_MEDIA_URL: 'https://example.test/ACS/media/president.mp4' });
  const dry = env.api.sendInvites_('SG', 'dry');
  assert.equal(dry.error, undefined);
  assert.deepEqual(Array.from(dry.previews[0].params), ['Test', 'https://example.test/ACS/?m=' + codeOf(env, 'Test Community One').code]);
  const t = env.api.sendInvites_('SG', 'test');
  assert.equal(t.sent, 1);
  const body = env.fetches.at(-1).body;
  assert.deepEqual(body.media, { url: 'https://example.test/ACS/media/president.mp4', filename: 'president.mp4' });
  assert.equal(body.templateParams.length, 2);
  const none = seeded({ VIDEO_URL: '' }).env.api.sendInvites_('SG', 'dry');
  assert.match(none.error, /VIDEO_URL|INVITE_MEDIA_URL/);
});

test('each phone gets each message once: shared phones, a phone in both groups, reminders; greeting name used', () => {
  const env = createEnv({ props: Object.assign({}, BASE_PROPS, { SEND_MODE: 'live', DAILY_CAP: '100', REMIND_AFTER_DAYS: '2' }) });
  env.api.importRoster_();
  [['name','phone','group','test','result','greeting'],
   ['Syed Test Alpha', '9000000021', 'ACS', '', '', 'Test Alpha'],
   ['Test Beta', '9000000022', 'SG', '', '', 'Brother / Sister'],
   ['Test Beta Spouse', '9000000022', 'SG', '', '', ''],         // same phone, same group
   ['Test Gamma', '9000000023', 'SG', '', '', ''],
   ['President Test', '9000000021', 'SG', 'TRUE', '', ''],       // a test row may reuse a member's phone
  ].forEach((r, i) => { env.sheets.Import.data[i] = r; });
  const imp = env.api.importRoster_();
  assert.equal(imp.added, 5); assert.equal(imp.movedToMembers, 0);
  // a stray real row with the member's phone in the community list (e.g. left from an older Codes sheet)
  env.sheets.Codes.data.push(['SG-STRAY001', 'Stray Copy', '919000000021', '', 'SG']);
  const dry = env.api.sendInvites_('SG', 'dry');
  assert.equal(dry.attempted, 3); assert.equal(dry.duplicates, 1);           // Beta, Gamma, Stray; spouse skipped
  const a = env.api.sendInvites_('ACS', 'live'); assert.equal(a.sent, 1);
  assert.equal(env.fetches.at(-1).body.templateParams[0], 'Test Alpha');   // greeting name, not "Syed"
  const s = env.api.sendInvites_('SG', 'live');
  assert.equal(s.sent, 2); assert.equal(s.duplicates, 2);                   // spouse (shared) and stray (already a member)
  const dests = env.fetches.filter(f => /invite/.test(f.body.campaignName)).map(f => f.body.destination);
  assert.equal(new Set(dests).size, dests.length);                         // no phone invited twice
  assert.equal(env.fetches.find(f => f.body.destination === '919000000022').body.templateParams[0], 'Brother / Sister');
  assert.match(env.rowsOf('Codes').find(r => r.name === 'Stray Copy').sendStatus, /already invited/);
  // running again sends nothing
  const n = env.fetches.length; env.api.sendInvites_('SG', 'live'); env.api.sendInvites_('ACS', 'live'); assert.equal(env.fetches.length, n);
  // the test row still gets its one test message
  assert.equal(env.api.sendInvites_('SG', 'test').sent, 1);
});

test('archive: starts a fresh Codes sheet, but never after a real invitation has gone out', () => {
  const { env } = seeded();
  const r = env.api.archiveCodes_();
  assert.equal(r.archived, 7); assert.ok(env.sheets[r.name]); assert.ok(!env.sheets.Codes);
  const again = env.api.importRoster_(); assert.equal(again.added, 7);     // new links for everyone
  env.props.SEND_MODE = 'live'; env.api.sendInvites_('ACS', 'live');
  const refused = env.api.archiveCodes_(); assert.match(refused.error, /already been sent/); assert.ok(env.sheets.Codes);
});

test('import: two different people with the same name in one paste both get links; an exact repeat does not', () => {
  const env = createEnv({ props: BASE_PROPS });
  env.api.importRoster_();
  [['name','phone','group','test','result','greeting'],
   ['Abbas', '9000000031', 'SG', '', '', ''],
   ['Abbas', '9000000032', 'SG', '', '', ''],   // a different Abbas
   ['Abbas', '9000000031', 'SG', '', '', ''],   // the first Abbas pasted twice
  ].forEach((r, i) => { env.sheets.Import.data[i] = r; });
  const r = env.api.importRoster_();
  assert.equal(r.added, 2); assert.equal(r.unchanged, 1); assert.equal(r.updated, 0);
  const rows = env.rowsOf('Codes').filter(x => x.name === 'Abbas');
  assert.deepEqual(rows.map(x => x.phone).sort(), ['919000000031', '919000000032']);
  assert.ok(rows.every(x => /^SG-/.test(x.code)));
});

test('Sunday then Monday: opted-in community rows first, the rest next run, nobody twice', () => {
  const { env } = seeded({ SEND_MODE: 'live' }); ownPhone(env);
  const i = env.rowsOf('Codes').findIndex(r => r.name === 'Test Community Two'); env.sheets.Codes.data[i + 1][3] = 'Opted in 5 Dec';
  const sun = env.api.sendInvites_('SG', 'live', { optedInOnly: true });
  assert.equal(sun.sent, 1); assert.equal(env.fetches.at(-1).body.destination, '919000000004');
  const mon = env.api.sendInvites_('SG', 'live');
  assert.equal(mon.sent, 2);
  const dests = env.fetches.filter(f => f.body.campaignName === 'acs_invite_community').map(f => f.body.destination);
  assert.equal(new Set(dests).size, dests.length);
});

test('thank-you on WhatsApp after a counted answer: once, with the greeting name, only when sending is live', () => {
  const { env } = seeded({ SEND_MODE: 'live', WA_THANKS: 'acs_thanks' });
  const i = env.rowsOf('Codes').findIndex(r => r.name === 'Test Member One'); env.sheets.Codes.data[i + 1][env.sheets.Codes.data[0].indexOf('greeting')] = 'Brother Test';
  const c = codeOf(env, 'Test Member One').code;
  env.post({ action: 'otp_send', code: c, cid: 'phoneA' }); const otp = env.fetches.at(-1).body.templateParams[0];
  const v = env.post({ action: 'otp_verify', code: c, cid: 'phoneA', otp });
  assert.equal(env.post({ code: c, cid: 'phoneA', sess: v.sess, answers: { q01: 'Satisfied' } }).ok, true);
  const t = env.fetches.at(-1);
  assert.equal(t.body.campaignName, 'acs_thanks'); assert.equal(t.body.destination, '919000000001');
  assert.deepEqual(Array.from(t.body.templateParams), ['Brother Test']);
  assert.notEqual(codeOf(env, 'Test Member One').thankedAt, '');
  const n = env.fetches.length; env.post({ code: c, cid: 'phoneA', sess: v.sess, answers: { q01: 'Satisfied' } }); assert.equal(env.fetches.length, n); // a resend thanks nobody twice
  // not live: no thank-you
  const off = seeded({ WA_THANKS: 'acs_thanks' }).env; const c2 = codeOf(off, 'Test Member Two').code;
  off.post({ action: 'otp_send', code: c2, cid: 'p' }); const o2 = off.fetches.at(-1).body.templateParams[0];
  const v2 = off.post({ action: 'otp_verify', code: c2, cid: 'p', otp: o2 }); off.post({ code: c2, cid: 'p', sess: v2.sess, answers: { q01: 'Satisfied' } });
  assert.ok(!off.fetches.some(f => f.body.campaignName === 'acs_thanks'));
});

test('v4.1 run limit: a live send stops before Apps Script\'s 6 minutes, saves as it goes, and a re-run sends only the rest', () => {
  const { env } = seeded({ SEND_MODE: 'live', INVITE_MEDIA_URL: 'https://example.test/ACS/media/president.mp4' }); ownPhone(env);
  env.setNow(Date.parse('2026-12-06T04:30:00Z'));
  env.setFetch(() => { env.advance(200 * 1000); return 200; }); // each send takes 200 s here, so only two fit in 5 minutes
  const r1 = env.api.sendInvites_('SG', 'live');
  assert.equal(r1.sent, 2); assert.equal(r1.capped, true); assert.equal(r1.remaining, 1);
  assert.ok(env.flushes.n > 0);
  assert.equal(env.rowsOf('SendLog').filter(r => r.mode === 'live').length, 2);
  assert.equal(env.rowsOf('Codes').filter(r => r.group === 'SG' && r.sentAt && !r.test).length, 2);
  env.newRun(); env.setFetch(() => 200);
  const r2 = env.api.sendInvites_('SG', 'live');
  assert.equal(r2.sent, 1); assert.equal(r2.capped, false);
  const phones = env.fetches.filter(f => /invite/.test(f.body.campaignName)).map(f => f.body.destination);
  assert.equal(phones.length, 3); assert.equal(new Set(phones).size, 3); // nobody twice
  // time spent in the menu's dialogs counts against the same limit
  const { env: e2 } = seeded({ SEND_MODE: 'live', INVITE_MEDIA_URL: 'https://example.test/ACS/media/president.mp4' }); ownPhone(e2);
  e2.setNow(Date.parse('2026-12-06T04:30:00Z'));
  e2.advance(280 * 1000); // SAM reading and typing SEND SG
  e2.setFetch(() => { e2.advance(30 * 1000); return 200; });
  const r3 = e2.api.sendInvites_('SG', 'live');
  assert.equal(r3.sent, 1); assert.equal(r3.remaining, 2);
});

test('v4.1 reminders that do not fit in one run carry on a minute later, and nobody gets two', () => {
  const { env } = seeded({ SEND_MODE: 'live', WA_REMIND: 'acs_remind' }); ownPhone(env);
  const gi = env.sheets.Codes.data[0].indexOf('greeting'); const ri = env.rowsOf('Codes').findIndex(r => r.name === 'Test Community One');
  env.sheets.Codes.data[ri + 1][gi] = 'Brother / Sister';
  env.setNow(Date.parse('2026-12-06T04:30:00Z'));
  assert.equal(env.api.sendInvites_('SG', 'live').sent, 3);
  env.setNow(Date.parse('2026-12-08T04:30:00Z')); // Tuesday 10:00 IST
  env.setFetch(() => { env.advance(200 * 1000); return 200; });
  const t1 = env.api.dailyReminders();
  assert.equal(t1.reminded, 2); assert.equal(t1.more, 1);
  const more = env.triggers.filter(t => t.fn === 'dailyRemindersMore');
  assert.equal(more.length, 1); assert.equal(more[0].spec.after, 60000);
  env.setNow(Date.parse('2026-12-08T04:47:00Z')); env.setFetch(() => 200);
  const t2 = env.api.dailyRemindersMore();
  assert.equal(t2.reminded, 1); assert.equal(t2.more, 0);
  assert.equal(env.triggers.filter(t => t.fn === 'dailyRemindersMore').length, 0);
  const sent = env.fetches.filter(f => f.body.campaignName === 'acs_remind');
  assert.equal(sent.length, 3); assert.equal(new Set(sent.map(f => f.body.destination)).size, 3);
  const bs = sent.find(f => f.body.templateParams[0] === 'Brother / Sister');
  assert.ok(bs); assert.equal(bs.body.userName, 'Test'); // the message opens with the greeting; the AiSensy contact keeps the person's name
  env.setNow(Date.parse('2026-12-08T05:00:00Z'));
  assert.equal(env.api.dailyReminders().reminded, 0); // a third run the same day sends nothing
});

test('v4.1 installTriggers: one daily reminder run at 10:00 IST and one digest at 21:00 IST, however often it is run', () => {
  const env = createEnv({ props: BASE_PROPS });
  env.api.installTriggers(); env.api.installTriggers();
  const t = env.triggers.map(x => x.fn + '@' + (x.spec.everyHours ? 'every ' + x.spec.everyHours + 'h' : x.spec.atHour + ' ' + x.spec.tz)).sort();
  assert.deepEqual(t, ['dailyReminders@10 Asia/Kolkata', 'flushAnswers@every 2h', 'nightlyDigest@21 Asia/Kolkata']);
});

test('v4.2 anonymity: answers wait and join the register in shuffled batches of five, with no device, time or browser', () => {
  const env = createEnv({ props: Object.assign({}, BASE_PROPS, { OTP_REQUIRED: 'false' }), now: Date.parse('2026-12-07T06:30:00Z') }); // 12:00 IST
  env.api.importRoster_(); const imp = env.sheets.Import; imp.data.length = 0; imp.data.push(['name', 'phone', 'group', 'test', 'result']);
  for (let i = 0; i < 7; i++) imp.data.push(['Community ' + i, '90000001' + String(i).padStart(2, '0'), 'SG', '', '']);
  env.api.importRoster_();
  const codes = env.rowsOf('Codes').map(r => r.code);
  const submit = (i) => env.post({ code: codes[i], cid: 'device' + i, answers: { s01: 'I attend regularly', s15: { keep: 'k' + i, start: '' }, about: { years: 'Over 10 years' } }, durationSec: 410 + i, ua: 'Mozilla/5.0 test' });
  for (let i = 0; i < 4; i++) assert.equal(submit(i).ok, true);
  assert.equal(env.api.flushAnswers().SG, 0);                 // four waiting: not enough for a batch at midday
  assert.equal(env.rowsOf('Responses_SG').length, 0);
  assert.equal(env.get({ action: 'summary', g: 'SG' }).n, 4);  // still counted live
  assert.equal(env.get({ action: 'council', g: 'SG', key: 'council-test' }).comments.length, 4);
  submit(4);
  assert.equal(env.api.flushAnswers().SG, 5);                 // the fifth makes a batch
  let reg = env.rowsOf('Responses_SG'); assert.equal(reg.length, 5); assert.equal(env.api.pendingAnswers_().length, 0);
  assert.equal(env.get({ action: 'summary', g: 'SG' }).n, 5);  // no double counting after the move
  reg.forEach(r => { assert.equal(r.cid, ''); assert.equal(r.ua, ''); assert.equal(r.code, ''); assert.equal(r.submittedAt, '2026-12-07'); assert.equal(r.durationSec, 300); });
  assert.ok(!JSON.stringify(reg).match(/device\d|Mozilla|9000000/));
  submit(5); env.setNow(Date.parse('2026-12-07T17:00:00Z'));  // 22:30 IST: the day's stragglers go in
  assert.equal(env.api.flushAnswers().SG, 1); assert.equal(env.rowsOf('Responses_SG').length, 6);
});

test('v4.2 scrub: answers already in lose time, device and browser, keep their answers, and are shuffled', () => {
  const env = createEnv({ props: BASE_PROPS });
  const H = ['submittedAt', 'durationSec', 'q01', 'cid', 'code', 'ua'];
  env.api.summary_('ACS'); const sh = env.sheets.Responses; sh.data.length = 0; sh.data.push(['submittedAt', 'durationSec', 'q01', 'q02', 'q03', 'q04', 'q05', 'q06', 'q06b', 'q07', 'q08', 'q09', 'q10', 'q11', 'q12', 'q13', 'q14', 'q15', 'q16', 'q17', 'q18', 'q19_keep', 'q19_change', 'age', 'gender', 'name', 'cid', 'code', 'ua']);
  const row = (at, dur, q01, cid) => { const r = new Array(29).fill(''); r[0] = at; r[1] = dur; r[2] = q01; r[26] = cid; r[28] = 'Mozilla'; return r; };
  sh.data.push(row('2026-12-06T05:52:15.000Z', 433, 'Satisfied', 'dev1'), row('2026-12-06T19:10:00.000Z', 61, 'Neutral', 'dev2'), row('TEST 2026-12-05T10:00:00.000Z', 90, 'x', 'dev3'));
  const r = env.api.scrubAnswers_(); assert.equal(r.ACS, 3);
  const reg = env.rowsOf('Responses');
  assert.deepEqual(reg.map(x => x.submittedAt).sort(), ['2026-12-06', '2026-12-07', 'TEST 2026-12-05']); // 19:10 UTC is 00:40 IST on the 7th
  reg.forEach(x => { assert.equal(x.cid, ''); assert.equal(x.ua, ''); assert.ok([300, 600].includes(x.durationSec)); });
  assert.deepEqual(reg.map(x => x.q01).sort(), ['Neutral', 'Satisfied', 'x']);
});

test('v4.2 a date cell in the register reads back as yyyy-MM-dd', () => {
  const env = createEnv({ props: BASE_PROPS });
  env.api.summary_('SG'); const sh = env.sheets.Responses_SG; const h = sh.data[0]; const r = new Array(h.length).fill(''); r[0] = new Date('2026-12-06T00:00:00+05:30'); r[2] = 'I attend regularly'; sh.data.push(r);
  const s = env.api.summary_('SG'); assert.deepEqual(s.dayLabels, ['2026-12-06']); assert.equal(s.n, 1);
});

