/**
 * ACS Markaz Donation Register: backend (Google Apps Script, bound to its OWN Google Sheet).
 *
 * Keep this apart from the survey backend. The survey promised anonymity; this register holds names.
 * No payment is ever taken here. A pledge is an intention, confirmed by one code: on WhatsApp when PHONE_OTP is whatsapp, otherwise by email.
 *
 * Script properties (Project settings > Script properties). setup() creates the two keys.
 *   MODE         test | live | closed   (default test: everything works, rows are marked test and never counted once live)
 *   PRESIDENT_KEY, SECRETARY_KEY  the Council page with names, contact details and the buttons that change things. One each, so that the Log says who decided
 *   PRESIDENT_EMAIL, SECRETARY_EMAIL  where the reminder goes when a request has waited more than three days
 *   COUNCIL_KEY  the Council page with names, to read only. The other members of the Governing Council.
 *   LARGE_FROM   rupees; a pledge this size joins the public total only after the President or Secretary confirms it (default 1000000)
 *   CODES_HOUR   the most codes sent in one hour (default 300), so that nobody can use up the day's emails
 *   PHONE_OTP    whatsapp = the code goes to the mobile on WhatsApp, and to the email if WhatsApp fails or the person asks. Empty = email only
 *   WA_KEY, WA_OTP  the AiSensy key, and the name of its API campaign on the approved Authentication template. While MODE is test and these are empty, the code is written to the Log sheet instead
 *   MAIL_RESERVE emails kept back for codes before receipts are sent (default 40; about 400 on a Workspace account)
 *   SNAP, NEWS, LAST, REMINDED  kept by the script: the figures on public show, the pledges waiting to join them, the last number given
 *   LINKS        the links ACS has given out, kept by the Council page. While there are any, a new pledge needs one that is on
 *   APP_URL      the public address of the register, used in emails
 *
 * Sheets: Pledges, Sources, Payments (typed by the President or the Secretary, from the Treasurer's record), Pending, Log.
 */
const VERSION = 'markaz-1.1';
const FUND = 4707702;          // audited Building Fund, 31 March 2026
const TARGET = 100000000, PEOPLE_GOAL = 500, MIN_GROUP = 5;
const MIN_AMT = 1000, MAX_AMT = 100000000, MAX_SRC = 10;
const CODE_TTL = 1800, COOLDOWN = 45, MAX_TRIES = 5, PER_HOUR = 5, PENDING_DAYS = 14, FORGET_DAYS = 30, PER_EMAIL = 3, AISENSY = 'https://backend.aisensy.com/campaign/t1/api/v2';

const PH = ['id','status','test','createdAt','updatedAt','name','mobile','email','age','gender','job','area','passport','amount','start','n','sure','kind','help','link','pubAmt','okAt','thankedAt','receiptAt','sessHash','proved','agreedAt','terms','ask','askAt'];   // proved: 'mobile' or 'email', whichever the code went to; ask: 'withdraw' while a person waits for the call that settles it
const SH = ['pledgeId','who','amount','by','stage','passport','place'];
const YH = ['date','pledgeId','amount','from','note'];   // from: leave empty for the person's own money, write "others" for money they brought
const NH = ['token','at','test','name','mobile','email','amount','link','state'];
const LH = ['at','pledgeId','event','detail','by','why'];   // by: President or Secretary. why: what the person told them on the call
const WHY = ['Money is tight','Needs more time','Wants to give more','Entered by mistake','Has a concern about the project','Would rather not say'], WAIT_DAYS = 3;

const SURE = ['certain','likely','hope'], KIND = ['gift','khums','loan','unsure'];
const AGES = ['18 to 29','30 to 44','45 to 59','60 and over'], GENDERS = ['Male','Female'];
const TERMS = '2026-12-24';   // the date of the declarations and the data notice on the page; change it whenever their words change
const JOBS = ['Salaried','Business owner','Self-employed professional','Homemaker','Student','Retired','Other'];
const PASS = ['Indian','Foreign or OCI'], SRC_PASS = ['Indian passport','Foreign passport or OCI','I am not sure'];
const WHO = ['Family','A friend','My employer or business','A trust or foundation','An anjuman or community'], PEOPLE = WHO.slice(0, 2);
const PLACE = ['Gurgaon','Delhi and NCR','Elsewhere in India','The Gulf','UK or Europe','USA or Canada','Another country'], ABROAD = PLACE.slice(3);
const STAGE = ['I have not asked yet','I have spoken to them','They have agreed'];
const HELP = ['A plot or land lead','Legal and title work','Architecture or engineering','Construction or materials','Accounts and tax','Introductions to large donors','My time'];
const MONTHS = 18, LAST_MONTH = '2028-07';   // 18 months from February 2027: the last month in which any pledge may be paid

/* ---------- small helpers ---------- */
function prop_(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function mode_(){ const m = prop_('MODE').toLowerCase(); return m === 'live' || m === 'closed' ? m : 'test'; }
function large_(){ return Number(prop_('LARGE_FROM')) || 1000000; }
function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
const TEXT = ['start','by','mobile','pledgeId'];
function sheet_(name, header){
  const ss = SpreadsheetApp.getActiveSpreadsheet(); let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name); if (sh.getMaxColumns() < header.length) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns());
    sh.appendRow(header); sh.setFrozenRows(1);
    header.forEach((k, j) => { if (TEXT.indexOf(k) >= 0) sh.getRange(1, j + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });   // so that a hand edit like 2027-05 stays as typed
  }
  return sh;
}
function hex_(b){ return b.map(x => ('0' + (x & 0xff).toString(16)).slice(-2)).join(''); }
function sha_(s){ return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); }
function rand_(n){ let s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g,''); return s.slice(0, n); }
function clean_(v, n){ return String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0, n); }
/** Every string is written with a leading apostrophe: Sheets then stores it as text, so a name can never run as a formula and "2027-02" never turns into a date. */
function cell_(v){ return typeof v === 'string' && v !== '' ? "'" + v : v; }
function read_(name, header){
  const sh = sheet_(name, header), last = sh.getLastRow(); if (last < 2) return { sh, rows: [] };
  const w = sh.getLastColumn(), v = sh.getRange(1, 1, last, w).getValues(), h = v[0];
  return { sh, rows: v.slice(1).map((r, i) => { const o = { _row: i + 2 }; h.forEach((k, j) => { o[k] = r[j] instanceof Date && (k === 'start' || k === 'by') ? month_(r[j]) : r[j]; }); return o; }) };
}
/** Follows the header row in the Sheet, so a column that someone has moved or added does not scramble the rows. */
function line_(sh, o){ const w = sh.getLastColumn(); return sh.getRange(1, 1, 1, w).getValues()[0].map(k => cell_(o[k] == null ? '' : o[k])); }
function add_(name, header, rows){
  if (!rows.length) return; const sh = sheet_(name, header), last = sh.getLastRow(), more = last + rows.length - sh.getMaxRows();
  if (more > 0) sh.insertRowsAfter(sh.getMaxRows(), more + 500);      // a new sheet stops at 1,000 rows and does not grow by itself
  const v = rows.map(o => line_(sh, o)); sh.getRange(last + 1, 1, v.length, v[0].length).setValues(v);
}
function put_(name, header, o){ const sh = sheet_(name, header), v = line_(sh, o); sh.getRange(o._row, 1, 1, v.length).setValues([v]); }
function log_(id, event, detail, by, why){ add_('Log', LH, [{ at: new Date().toISOString(), pledgeId: id, event: event, detail: detail || '', by: by || '', why: why || '' }]); }
function locked_(fn){ const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { SpreadsheetApp.flush(); l.releaseLock(); } }
function yes_(v){ return v === true || String(v).toLowerCase() === 'true'; }
function mine_(p){ return yes_(p.test) === (mode_() === 'test'); }  // test rows count only in test mode, real rows only outside it
function setProp_(k, v){ PropertiesService.getScriptProperties().setProperty(k, v); }
function month_(d){ return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd').slice(0, 7); }
function rupees_(n){ const s = String(Math.round(n)); return 'Rs ' + (s.length > 3 ? s.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ',') + ',' + s.slice(-3) : s); }

/** Indian numbers become 91 + 10 digits. Others must be typed with + and a country code. '' when it cannot be a mobile. */
function mobile_(raw){
  const s = String(raw || '').trim(); let d = s.replace(/\D/g, '');
  if (/^(\+|00)/.test(s) && !/^(\+|00)\s*91/.test(s)) { if (s.indexOf('00') === 0) d = d.slice(2); return d.length >= 8 && d.length <= 15 ? d : ''; }
  d = d.replace(/^0+/, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  return /^[6-9]\d{9}$/.test(d) ? '91' + d : '';
}

/* ---------- checking what the page sends ---------- */
function pledge_(p){
  const bad = f => { throw { field: f }; }, one = (v, list, f) => list.indexOf(v) >= 0 ? v : bad(f);
  const w = p.who || {}, o = {};
  o.name = clean_(w.name, 80); if (o.name.length < 2) bad('name');
  o.mobile = mobile_(w.mobile); if (!o.mobile) bad('mobile');
  o.email = clean_(w.email, 120).toLowerCase(); if (!/^[^\s@,;:"'()]+@[^\s@,;:"'()]+\.[a-z]{2,}$/.test(o.email)) bad('email');
  o.age = one(w.age, AGES, 'age'); o.gender = one(w.gender, GENDERS, 'gender'); o.job = one(w.job, JOBS, 'job'); o.passport = one(w.passport, PASS, 'passport');
  o.area = clean_(w.area, 60);
  const amt = (v, f) => { const n = Math.round(Number(v)); return n >= MIN_AMT && n <= MAX_AMT ? n : bad(f); };
  const k = v => Number(v.slice(0, 4)) * 12 + Number(v.slice(5, 7)) - 1, lo = k(month_(new Date())), last = k(LAST_MONTH), mon = (v, f) => /^20\d\d-(0[1-9]|1[0-2])$/.test(v) && k(v) >= lo && k(v) <= last ? v : bad(f);
  o.amount = 0; o.start = ''; o.n = ''; o.sure = ''; o.kind = '';
  if (Number(p.amount) > 0) { o.amount = amt(p.amount, 'amount'); o.start = mon(p.start, 'start'); o.n = Number(p.n); if (!(o.n % 1 === 0 && o.n >= 1 && o.n <= MONTHS)) bad('n'); if (k(o.start) + o.n - 1 > last) bad('n'); o.sure = one(p.sure, SURE, 'sure'); o.kind = one(p.kind, KIND, 'kind'); }
  o.help = (Array.isArray(p.help) ? p.help : []).filter((h, i, a) => HELP.indexOf(h) >= 0 && a.indexOf(h) === i).join(' | ');
  const some = (v, list) => { const l = Array.isArray(v) ? v : []; if (!l.length || l.some(x => list.indexOf(x) < 0)) bad('srcs'); return list.filter(x => l.indexOf(x) >= 0); };
  o.srcs = (Array.isArray(p.srcs) ? p.srcs : []).slice(0, MAX_SRC).map(s => {
    const who = some(s.who, WHO), place = some(s.place, PLACE), abroad = place.some(x => ABROAD.indexOf(x) >= 0), people = who.some(x => PEOPLE.indexOf(x) >= 0);   // one sum may come from several people and places
    return { who: who.join(', '), place: place.join(', '), amount: amt(s.amount, 'srcs'), by: mon(s.by, 'srcs'), stage: one(s.stage, STAGE, 'srcs'), passport: !abroad ? '' : people ? one(s.passport, SRC_PASS, 'srcs') : 'Registered abroad' };
  });

  if (!o.amount && !o.srcs.length && !o.help) bad('empty');
  if (p.ok !== true) bad('ok'); if (p.agree !== true) bad('agree');   // the declarations, and separately the consent to use personal details
  o.link = word_(p.link);
  return o;
}

/* ---------- HTTP ---------- */
function doGet(e){ return out_(Object.assign({}, summary_(), { gate: gate_(e && e.parameter && e.parameter.g) })); }
function doPost(e){
  let p; try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return out_({ ok: false, error: 'bad' }); }
  try {
    if (p.action === 'send') return out_(send_(p));
    if (p.action === 'verify') return out_(verify_(p));
    if (p.action === 'withdraw') return out_(withdraw_(p));
    if (p.action === 'mine') return out_(state_(p));
    if (p.action === 'council') return out_(council_(p));
    if (p.action === 'mark') return out_(mark_(p));
    if (p.action === 'link') return out_(link_(p));
    return out_({ ok: false, error: 'unknown' });
  } catch (x) {
    if (x && x.field) return out_({ ok: false, error: 'field', field: x.field });
    console.error(x); return out_({ ok: false, error: 'server' });
  }
}

/* ---------- who may open it ---------- */
/** The links ACS has given out: { word: { on, at } }. With none, anyone may open the register. A link that is off stops new people; those who have pledged keep their page. */
function links_(){ return JSON.parse(prop_('LINKS') || '{}'); }
function gate_(g){ const l = links_(); g = word_(g); return !Object.keys(l).length || !!(Object.prototype.hasOwnProperty.call(l, g) && l[g].on); }
function word_(v){ return String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24); }
function link_(p){
  if (role_(p.key) !== 'office') return { ok: false, error: 'key' };
  return locked_(() => {
    const l = links_(); let g = word_(p.link);
    if (p.what === 'new') { const name = g.replace(/^-+|-+$/g, '').slice(0, 18).replace(/-+$/, ''); if (name.length < 2) return { ok: false, error: 'name' }; if (Object.keys(l).length >= 60) return { ok: false, error: 'limit' }; g = name + '-' + rand_(5); l[g] = { on: true, at: new Date().toISOString() }; }   // the ending cannot be guessed from the name of the group
    else if (!Object.prototype.hasOwnProperty.call(l, g)) return { ok: false, error: 'unknown' };
    else if (p.what === 'on' || p.what === 'off') l[g].on = p.what === 'on';
    else return { ok: false, error: 'unknown' };
    setProp_('LINKS', JSON.stringify(l)); log_('', 'link ' + p.what, g, by_(p.key)); return { ok: true, link: g };
  });
}

/* ---------- the code: one only, on WhatsApp or by email ---------- */
function bump_(key, max){ const c = CacheService.getScriptCache(), n = Number(c.get(key) || 0); if (n >= max) return false; c.put(key, String(n + 1), 3600); return true; }
function whatsapp_(to, code){
  const key = prop_('WA_KEY'), name = prop_('WA_OTP');
  if (!key || !name) { if (mode_() !== 'test') return false; log_('', 'test code', code + ' for ' + to.slice(-4)); return true; }
  try {   // the same request as deliverOtp_() in the survey backend: the code goes in the text and in the copy button
    const r = UrlFetchApp.fetch(AISENSY, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ apiKey: key, campaignName: name, destination: to, userName: 'Friend', templateParams: [code],
      buttons: [{ type: 'button', sub_type: 'url', index: 0, parameters: [{ type: 'text', text: code }] }], source: 'acs-markaz-otp' }) });
    if (r.getResponseCode() < 300) return true; console.error('AiSensy answered ' + r.getResponseCode());
  } catch (x) { console.error(x); }
  return false;
}
/** WhatsApp first. If it cannot be sent, the email code goes at once, so that nobody is stopped at the last step. */
function send_(p){
  const wa = prop_('PHONE_OTP').toLowerCase() === 'whatsapp' && p.via !== 'email', r = code_(p, wa ? 'mobile' : 'email');
  return wa && r.error === 'wa' ? code_(p, 'email') : r;
}
function code_(p, via){
  if (mode_() === 'closed') return { ok: false, error: 'closed' };
  if (p.website) return { ok: true, token: rand_(32), cooldown: COOLDOWN };   // a hidden box only robots fill in
  if (!gate_(p.link) && !held_(p)) return { ok: false, error: 'link' };
  const o = pledge_(p), cid = clean_(p.cid, 40); if (!cid) return { ok: false, error: 'bad' };
  const cache = CacheService.getScriptCache(), wa = via === 'mobile', who = sha_(wa ? o.mobile : o.email).slice(0, 24), same = sha_(cid + JSON.stringify(o)).slice(0, 24), cd = JSON.parse(cache.get('cd:' + who) || 'null');
  if (cd) return cd.same === same ? { ok: true, token: cd.token, cooldown: COOLDOWN, via: via } : { ok: false, error: 'wait', wait: COOLDOWN };   // the first answer was lost on the way: give it again
  const token = rand_(32), code = ('000000' + parseInt(rand_(12), 16) % 1000000).slice(-6);
  const wait = { token: token, at: new Date().toISOString(), test: mode_() === 'test', name: o.name, mobile: o.mobile, email: o.email, amount: o.amount, link: o.link };
  let why = !wa && MailApp.getRemainingDailyQuota() < 1 ? 'full' : '';
  if (!why && (!bump_('e:' + who, PER_HOUR) || !bump_('all', Number(prop_('CODES_HOUR')) || 300))) return { ok: false, error: 'limit' };
  if (!why) try {
    cache.put('cd:' + who, JSON.stringify({ same: same, token: token }), COOLDOWN);
    cache.put('t:' + token, JSON.stringify({ h: sha_(code + '|' + token), cid: cid, tries: 0, till: Date.now() + CODE_TTL * 1000, o: o, via: via }), 4 * CODE_TTL);   // a full cache drops what expires soonest, so codes are given the longest life and checked against till
    if (wa) { if (!whatsapp_(o.mobile, code)) { why = 'wa'; cache.remove('cd:' + who); cache.remove('t:' + token); } }
    else MailApp.sendEmail({ to: o.email, name: 'ACS Gurgaon, Markaz Register', subject: code + ' is your Markaz pledge code',
      body: 'Assalamu Alaikum,\n\nYour code is ' + code + '. Type it on the page where you made your pledge. It works for 30 minutes.\n\nIf you did not ask for this, please ignore this email. No pledge is counted without the code, and what was typed is deleted after ' + PENDING_DAYS + ' days.\n\nAhlebait Cultural Society, Gurgaon' });
  } catch (x) { console.error(x); why = 'mail'; cache.remove('cd:' + who); }
  try { locked_(() => add_('Pending', NH, [Object.assign(wait, { state: { full: 'daily email limit', mail: 'email failed', wa: 'WhatsApp failed' }[why] || 'code sent' })])); } catch (x) { console.error(x); }   // the person already has the code: never fail for this
  return why ? { ok: false, error: why } : { ok: true, token: token, cooldown: COOLDOWN, via: via };
}

function verify_(p){
  const token = String(p.token || ''), code = String(p.code || '').replace(/\D/g, ''), cid = clean_(p.cid, 40), cache = CacheService.getScriptCache();
  if (!/^[0-9a-f]{32}$/.test(token)) return { ok: false, error: 'expired' };
  const res = locked_(() => {
    const raw = cache.get('t:' + token); if (!raw) return { ok: false, error: 'expired' };
    const st = JSON.parse(raw);
    if (st.cid !== cid || (!st.done && Date.now() > st.till)) return { ok: false, error: 'expired' };
    if (st.h !== sha_(code + '|' + token)) {
      st.tries++; if (st.tries >= MAX_TRIES) { cache.remove('t:' + token); return { ok: false, error: 'expired' }; }
      cache.put('t:' + token, JSON.stringify(st), 4 * CODE_TTL); return { ok: false, error: 'code', left: MAX_TRIES - st.tries };
    }
    if (st.done) return st.done;                       // the first answer was lost on a weak connection; say it again
    if (mode_() === 'closed') return { ok: false, error: 'closed' };
    st.done = save_(st.o, st.via); cache.put('t:' + token, JSON.stringify(st), 4 * CODE_TTL);
    const N = read_('Pending', NH), row = N.rows.filter(r => r.token === token)[0]; if (row) { row.state = 'confirmed'; put_('Pending', NH, row); }
    return st.done;
  });
  if (res.ok) { try { receipts_(res.id); } catch (x) { console.error(x); } }
  return res;
}

/**
 * The mobile number is the person: one number, one pledge. The first pledge counts at once. A change never does: it waits beside
 * the pledge it would replace until the President or the Secretary has called, and the earlier pledge stands until then.
 */
function save_(o, via){
  const now = new Date().toISOString(), test = mode_() === 'test', P = read_('Pledges', PH), box = box_(o.email), sess = rand_(32), big = large_(), sure = via === 'mobile';
  const same = P.rows.filter(r => String(r.mobile) === o.mobile && yes_(r.test) === test && r.status !== 'removed'), known = r => sure || r.email === o.email, find = st => same.filter(r => r.status === st && known(r))[0];
  const held = same.some(r => r.status === 'confirmed'), base = find('confirmed'), old = find('check') || (base ? null : find('withdrawn'));   // base: this person's own pledge, proved. old: the row this one is written over
  const crowd = P.rows.filter(r => r !== old && r !== base && r.status === 'confirmed' && yes_(r.test) === test && box_(r.email) === box).length >= PER_EMAIL;
  const row = Object.assign({}, old || {}, o, { test: test, updatedAt: now, sessHash: sha_(sess), receiptAt: '', proved: sure ? 'mobile' : 'email', agreedAt: now, terms: TERMS, ask: '', askAt: '' });
  row.status = held || crowd ? 'check' : 'confirmed';
  if (!old) { row.id = nextId_(P.rows); setProp_('LAST', row.id.slice(1)); row.createdAt = now; }
  // what the public total shows: small pledges at once, large ones only after a person has confirmed them
  const needs = o.amount >= big;
  row.pubAmt = needs ? 0 : o.amount; row.okAt = '';
  if (old) put_('Pledges', PH, row); else add_('Pledges', PH, [row]);
  if (base && base.ask) { base.ask = ''; base.askAt = ''; base.updatedAt = now; put_('Pledges', PH, base); }   // asking for a change takes back an earlier wish to withdraw
  if (old) shelve_(row.id);
  add_('Sources', SH, o.srcs.map(s => Object.assign({ pledgeId: row.id }, s)));
  log_(base ? base.id : row.id, base ? 'change asked' : 'new', (base ? rupees_(base.amount || 0) + ' to ' : '') + rupees_(o.amount));
  if (row.status === 'confirmed') news_(row.id);
  return { ok: true, id: base ? base.id : row.id, sess: sess, amount: o.amount, was: base ? Number(base.amount) || 0 : null, check: row.status === 'check', change: !!base, large: needs };
}
function shelve_(id){ sources_(id).forEach(s => { s.pledgeId = 'old ' + id; put_('Sources', SH, s); }); }
/** One mailbox can be written many ways: a+x@ and, on Gmail, a.b@ are the same person. */
function box_(e){ const a = String(e).toLowerCase().split('@'), n = a[0].split('+')[0]; return (/^(gmail|googlemail)\.com$/.test(a[1]) ? n.replace(/\./g, '') : n) + '@' + a[1]; }
/** A number is never given twice, even after its row has been deleted by hand. */
function nextId_(rows){ const n = rows.reduce((m, r) => Math.max(m, Number(String(r.id).slice(1)) || 0), Number(prop_('LAST')) || 0) + 1; return 'M' + (n > 9999 ? n : ('000' + n).slice(-4)); }
function sources_(id){ return read_('Sources', SH).rows.filter(s => s.pledgeId === id); }
function pub_(r){ return Number(r.pubAmt) || 0; }

/** The row that the phone's own secret opens. A phone that asked for a change holds the secret of the waiting row. */
function held_(p){ const h = String(p.sess || '').length === 32 ? sha_(p.sess) : ''; return h ? read_('Pledges', PH).rows.filter(x => x.sessHash === h && x.status !== 'removed' && mine_(x))[0] : null; }
/** Where a pledge stands, for the phone that made it: a change or a withdrawal may have been settled since it last looked. */
function state_(p){
  const r = held_(p); if (!r) return { ok: false, error: 'unknown' };
  const state = r.status === 'withdrawn' ? 'gone' : r.ask === 'withdraw' ? 'out' : r.status === 'check' ? 'check' : 'ok';
  return state !== 'ok' ? { ok: true, state: state } : { ok: true, state: state, id: r.id, amount: Number(r.amount) || 0, start: r.start, n: Number(r.n) || 0, sure: r.sure, kind: r.kind || 'gift', help: r.help ? String(r.help).split(' | ') : [],
    srcs: sources_(r.id).map(s => ({ who: String(s.who).split(', '), place: String(s.place).split(', '), amount: Number(s.amount), by: s.by, stage: s.stage, passport: s.passport })) };
}
/** Asking to withdraw changes nothing by itself. The pledge stands until the President or the Secretary has called and settled it. */
function withdraw_(p){
  return locked_(() => {
    const r = held_(p); if (!r || r.status === 'withdrawn') return { ok: false, error: 'unknown' };
    if (r.ask !== 'withdraw') { r.ask = 'withdraw'; r.askAt = r.updatedAt = new Date().toISOString(); put_('Pledges', PH, r); log_(r.id, 'withdrawal asked', rupees_(r.amount || 0)); }
    return { ok: true };
  });
}

/* ---------- the written record, by email ---------- */
/** Codes come first: a receipt goes out only while enough of the day's email allowance is left. The hourly trigger sends the rest. */
function receipts_(only){
  const due = read_('Pledges', PH).rows.filter(r => r.status === 'confirmed' && !r.receiptAt && mine_(r) && (!only || r.id === only)).slice(0, 30);
  const stamp = (id, v) => locked_(() => { const x = read_('Pledges', PH).rows.filter(y => y.id === id)[0]; if (!x || (v && x.receiptAt)) return false; x.receiptAt = v; put_('Pledges', PH, x); return true; });
  for (const r of due) {
    if (MailApp.getRemainingDailyQuota() <= (Number(prop_('MAIL_RESERVE')) || 40)) return;
    if (!stamp(r.id, new Date().toISOString())) continue;
    const src = sources_(r.id), L = [];
    if (r.amount) L.push('Primary Pledge, I contribute: ' + rupees_(r.amount) + (Number(r.n) > 1 ? ', over ' + r.n + ' months from ' : ', in one payment in ') + monthName_(r.start));
    if (r.kind === 'khums') L.push('Kind: Khums. We will not collect it until the ijaza is in writing.');
    if (r.kind === 'loan') L.push('Kind: interest-free loan, on terms to be agreed in writing.');
    if (src.length) L.push('Secondary Pledge, I can bring in: ' + rupees_(src.reduce((a, s) => a + Number(s.amount), 0)) + ' from ' + src.length + (src.length > 1 ? ' sources' : ' source'));
    if (r.help) L.push('Skills and help: ' + String(r.help).split(' | ').join(', '));
    try { MailApp.sendEmail({ to: r.email, name: 'ACS Gurgaon, Markaz Register', subject: 'Your Markaz pledge, ' + r.id,
      body: 'Assalamu Alaikum,\n\nJazakAllah Khair. This is what you told us.\n\n' + L.join('\n') + '\n\nThis is a sincere niyyat. It is not a nazr, an ahd, an oath or a legal contract. Nothing has been charged.\n\nYou declared that you are 18 or over, that your details are true, and that money you give will be lawfully yours. You agreed that ACS may use your details for this register and to reach you about it. You may withdraw that consent at any time: ask on your pledge page, or write to the Secretary.\n\nYour name and pledge will be visible only to the ACS Governing Council. Everyone else sees only the number of people and the total, live.\n\nWe will never ask you for a password, a code or card details. Before you pay anyone, check the account details on the register itself.\n\nQuestions? Ask the Secretary of ACS' + (prop_('SECRETARY_PHONE') ? ', on WhatsApp at ' + prop_('SECRETARY_PHONE') : '') + '.\n\nTo change or withdraw it, open My pledge on the phone you used, or write to the Secretary. The President or the Secretary will call you before anything changes. Until then, your pledge stands.\n\nAhlebait Cultural Society, Gurgaon' }); } catch (x) { console.error(x); stamp(r.id, ''); }
  }
}
function monthName_(ym){ return ['January','February','March','April','May','June','July','August','September','October','November','December'][Number(String(ym).slice(5)) - 1] + ' ' + String(ym).slice(0, 4); }
function hourly(){
  purge_();
  if (Utilities.formatDate(new Date(), 'Asia/Kolkata', 'H') === '6') locked_(() => { const s = JSON.parse(prop_('SNAP') || 'null'); if (s && s.mode === mode_()) { s.paid = figures_().paid; setProp_('SNAP', JSON.stringify(s)); } });   // payments are typed by hand, so they need no pledge to bring them in
  receipts_(); remind_();
}
/** A request that nobody has settled in three days: one email each morning to the President and the Secretary, with pledge numbers and no names. */
function remind_(){
  const now = new Date(), day = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd'), to = ['PRESIDENT_EMAIL', 'SECRETARY_EMAIL'].map(prop_).filter(Boolean);
  if (!to.length || Number(Utilities.formatDate(now, 'Asia/Kolkata', 'H')) < 9 || prop_('REMINDED') === day) return;
  const old = read_('Pledges', PH).rows.filter(r => mine_(r) && (r.ask || r.status === 'check') && (r.status === 'confirmed' || r.status === 'check') && now - Date.parse(r.askAt || r.updatedAt) > WAIT_DAYS * 86400000); if (!old.length) return;
  if (MailApp.getRemainingDailyQuota() <= to.length) return;
  setProp_('REMINDED', day);
  try { MailApp.sendEmail({ to: to.join(','), name: 'ACS Gurgaon, Markaz Register', subject: old.length + (old.length > 1 ? ' Markaz requests are' : ' Markaz request is') + ' waiting for your call',
    body: 'Assalamu Alaikum,\n\nWaiting more than ' + WAIT_DAYS + ' days:\n\n' + old.map(r => r.id + ', ' + (r.ask ? 'asks to withdraw' : 'a pledge to check, or a change') + ', since ' + Utilities.formatDate(new Date(r.askAt || r.updatedAt), 'Asia/Kolkata', 'd MMMM')).join('\n') + '\n\nOpen the Council page, then Calls, To confirm. This reminder comes each morning until they are settled.\n\nAhlebait Cultural Society, Gurgaon' }); } catch (x) { console.error(x); setProp_('REMINDED', ''); }
}
/** Personal data we no longer need. Unconfirmed attempts go after two weeks; a withdrawn or replaced pledge loses everything that names the person after thirty days, unless money was received against it. */
function purge_(){ locked_(() => {
  const N = read_('Pending', NH), cut = Date.now() - PENDING_DAYS * 86400000; N.rows.filter(r => Date.parse(r.at) < cut).reverse().forEach(r => N.sh.deleteRow(r._row));
  const old = Date.now() - FORGET_DAYS * 86400000, paid = money_().by;
  read_('Pledges', PH).rows.filter(r => (r.status === 'withdrawn' || r.status === 'removed') && r.name !== 'Deleted' && Date.parse(r.updatedAt) < old && !paid[r.id]).forEach(r => { ['mobile', 'email', 'age', 'gender', 'job', 'area', 'passport', 'sessHash'].forEach(k => { r[k] = ''; }); r.name = 'Deleted'; put_('Pledges', PH, r); log_(r.id, 'details deleted', ''); });
}); }

/* ---------- what everyone sees ---------- */
/**
 * Hides any group of fewer than five people. When hidden groups together still hold fewer than five, the next smallest
 * is hidden too, because otherwise the total minus the visible groups would give the hidden amount away.
 */
function safe_(groups){
  const g = groups.map(x => Object.assign({}, x)); let hidden = 0;
  g.forEach(x => { if (x.n > 0 && x.n < MIN_GROUP) { x.hide = true; hidden += x.n; } });
  while (hidden > 0 && hidden < MIN_GROUP) { const next = g.filter(x => !x.hide && x.n > 0).sort((a, b) => a.n - b.n)[0]; if (!next) break; next.hide = true; hidden += next.n; }
  return g.map(x => x.hide ? { k: x.k, few: true } : { k: x.k, a: x.a });
}
/** The Payments sheet, read forgivingly: "1,00,000" and "Rs 50000" are amounts too. Rows that cannot be understood are listed, never dropped in silence. */
function money_(){
  const by = {}, odd = []; let all = 0;
  read_('Payments', YH).rows.forEach(y => {
    const id = String(y.pledgeId).trim().toUpperCase(), raw = String(y.amount).trim(), n = typeof y.amount === 'number' ? y.amount : Number(raw.replace(/^(rs\.?|inr|\u20b9)/i, '').replace(/[,\s]|\/-$/g, '') || NaN);
    if (!id && !raw) return; if (!id || !isFinite(n)) { odd.push('row ' + y._row); return; }
    const o = by[id] = by[id] || { own: 0, via: 0 }; o[/other/i.test(y.from) ? 'via' : 'own'] += n; all += n;
  });
  return { by: by, odd: odd, all: all };
}
/**
 * The public amounts move only when at least five pledges have been added or changed since they last moved. Otherwise anyone
 * who reads "I have just pledged" in a WhatsApp group could look at the total before and after, and know how much.
 */
function news_(id){ const n = prop_('NEWS').split(',').filter(Boolean); if (n.indexOf(id) < 0) { n.push(id); setProp_('NEWS', n.join(',')); } }
function figures_(rows){
  const big = large_(), sum = q => q.reduce((t, r) => t + r.pub, 0), five = (n, v) => n >= MIN_GROUP ? v : null;
  const all = rows || counted_(), own = all.filter(r => r.pub > 0), paid = money_().by, ok = {}; all.forEach(r => { ok[r.id] = r.okAt ? 2 : 1; });
  const payers = own.filter(r => paid[r.id] && paid[r.id].own > 0), src = read_('Sources', SH).rows.filter(s => ok[s.pledgeId] && (Number(s.amount) < big || ok[s.pledgeId] === 2));
  const wait = own.filter(r => r.kind === 'khums' || r.passport !== 'Indian'), loan = own.filter(r => r.kind === 'loan'), show = own.length >= MIN_GROUP;
  const asks = new Set(src.map(x => x.pledgeId)).size;
  const cut = (keys, f) => show ? safe_(keys.map(k => { const q = own.filter(r => f(r) === k); return { k: k, n: q.length, a: sum(q) }; })) : [];
  return { mode: mode_(), total: show ? sum(own) : null, paid: five(payers.length, payers.reduce((t, r) => t + paid[r.id].own, 0)), via: five(asks, src.reduce((t, x) => t + Number(x.amount), 0)), ownN: show ? own.length : null, viaN: five(asks, asks),
    waiting: five(wait.length, sum(wait)), loans: five(loan.length, sum(loan)),
    years: cut(['Before 2028','2028 or later'], r => String(r.start) < '2028' ? 'Before 2028' : '2028 or later'), ages: cut(AGES, r => r.age) };
}
function counted_(){ const q = read_('Pledges', PH).rows.filter(r => r.status === 'confirmed' && mine_(r)); q.forEach(r => { r.pub = pub_(r); }); return q; }
function summary_(){
  const cache = CacheService.getScriptCache(), hit = cache.get('summary'); if (hit) return JSON.parse(hit);
  const rows = counted_(); let snap = JSON.parse(prop_('SNAP') || 'null');
  if (!snap || snap.mode !== mode_() || (snap.total == null && rows.filter(r => r.pub > 0).length >= MIN_GROUP) || prop_('NEWS').split(',').filter(Boolean).length >= MIN_GROUP) locked_(() => { snap = figures_(); setProp_('SNAP', JSON.stringify(snap)); setProp_('NEWS', ''); });
  const s = Object.assign({ ok: true, fund: FUND, target: TARGET, goal: PEOPLE_GOAL, people: rows.length, at: new Date().toISOString() }, snap);
  cache.put('summary', JSON.stringify(s), 60); return s;
}

/* ---------- what the Council sees ---------- */
function by_(key){ key = String(key || ''); return key.length < 16 ? '' : key === prop_('PRESIDENT_KEY') ? 'President' : key === prop_('SECRETARY_KEY') ? 'Secretary' : ''; }
function role_(key){ key = String(key || ''); if (key.length < 16) return ''; if (by_(key)) return 'office'; return key === prop_('COUNCIL_KEY') ? 'council' : ''; }
/** The last decisions on requests, newest first: what was decided, by whom, and what the person said. */
function settled_(){
  const who = {}; read_('Pledges', PH).rows.filter(mine_).forEach(r => { who[r.id] = r.name; });
  return read_('Log', LH).rows.filter(x => ['changed', 'withdrawn', 'stayed', 'declined'].indexOf(x.event) >= 0 && x.by && who[x.pledgeId] !== undefined).slice(-40).reverse().map(x => ({ at: x.at, id: x.pledgeId, name: who[x.pledgeId], what: x.event, detail: x.detail, by: x.by, why: x.why }));
}
function council_(p){
  const role = role_(p.key); if (!role) return { ok: false, error: 'key' };
  const office = role === 'office', M = money_(), src = {}, big = large_(), none = { own: 0, via: 0 };
  read_('Sources', SH).rows.forEach(s => { (src[s.pledgeId] = src[s.pledgeId] || []).push({ who: s.who, place: s.place, a: Number(s.amount), by: s.by, stage: s.stage, passport: s.passport }); });
  const rows = read_('Pledges', PH).rows.filter(r => mine_(r) && (r.status === 'confirmed' || r.status === 'check')), ids = {}, now = {};
  rows.forEach(r => { if (r.status === 'confirmed') now[String(r.mobile)] = r; });
  rows.forEach(r => { ids[r.id] = 1; });
  const pledges = rows.map(r => {
    const s = src[r.id] || [], a = Number(r.amount) || 0, y = M.by[r.id] || none, o = { id: r.id, u: r.updatedAt, name: r.name, check: r.status === 'check', ask: r.ask || '', since: r.ask ? r.askAt : r.status === 'check' ? r.updatedAt : '', from: r.status === 'check' && now[String(r.mobile)] ? { id: now[String(r.mobile)].id, a: Number(now[String(r.mobile)].amount) || 0 } : null, a: a, paid: y.own, via: y.via, start: r.start, n: Number(r.n) || 1, sure: r.sure, kind: r.kind, foreign: r.passport !== 'Indian', srcs: s, help: r.help ? String(r.help).split(' | ') : [], link: r.link,
      confirm: r.status === 'confirmed' && !r.okAt && (a >= big || (a && r.kind === 'unsure') || s.some(x => x.a >= big)), thanked: !!r.thankedAt, at: r.createdAt };
    return office ? Object.assign(o, { mobile: String(r.mobile), email: r.email, age: r.age, gender: r.gender, job: r.job, area: r.area }) : o;
  });
  const done = {}; rows.forEach(r => { done[String(r.mobile)] = 1; });
  const seen = {}, pend = read_('Pending', NH).rows.filter(r => mine_(r) && r.state !== 'confirmed' && !done[String(r.mobile)]).reverse().filter(r => seen[r.mobile] ? false : (seen[r.mobile] = true));
  return { ok: true, office: office, mode: mode_(), now: month_(new Date()), at: new Date().toISOString(), fund: FUND, goal: PEOPLE_GOAL, cash: M.all, mailLeft: MailApp.getRemainingDailyQuota(), pledges: pledges,
    by: by_(p.key), reminders: !!(prop_('PRESIDENT_EMAIL') || prop_('SECRETARY_EMAIL')), settled: office ? settled_() : [],
    links: office ? Object.keys(links_()).map(k => ({ k: k, on: links_()[k].on })) : [],
    pendingCount: pend.length, pending: office ? pend.slice(0, 100).map(r => ({ at: r.at, name: r.name, mobile: String(r.mobile), a: Number(r.amount) || 0, state: r.state })) : [],
    strayPayments: Object.keys(M.by).filter(id => !ids[id]).concat(M.odd) };
}
/** What the President or Secretary can do about a pledge from the Council page. Everything else is done in the Sheet. */
const TAKES = ['name','email','age','gender','job','area','passport','amount','start','n','sure','kind','help','sessHash','proved','agreedAt','terms'];
function mark_(p){
  if (role_(p.key) !== 'office') return { ok: false, error: 'key' };
  return locked_(() => {
    const all = read_('Pledges', PH).rows, r = all.filter(x => x.id === p.id)[0]; if (!r) return { ok: false, error: 'unknown' };
    const now = new Date().toISOString(), twin = all.filter(x => x.id !== r.id && String(x.mobile) === String(r.mobile) && yes_(x.test) === yes_(r.test) && (x.status === 'confirmed' || x.status === 'check'));
    if (p.what !== 'thanked' && p.u !== r.updatedAt) return { ok: false, error: 'changed' };         // edited since the page was loaded
    const by = by_(p.key), base = twin.filter(x => x.status === 'confirmed')[0], request = r.ask || (r.status === 'check' && base), why = WHY.indexOf(p.why) >= 0 ? p.why : '';
    let event = p.what, id = r.id;
    if (request && p.what !== 'thanked' && !why) return { ok: false, error: 'why' };                 // a request is settled only with what the person said
    if (p.what === 'thanked') r.thankedAt = now;
    else if (p.what === 'confirm' && r.ask === 'withdraw') {                                         // after the call: everything under this number is withdrawn
      twin.concat(r).forEach(x => { x.status = 'withdrawn'; x.ask = ''; x.updatedAt = now; put_('Pledges', PH, x); log_(x.id, 'withdrawn', rupees_(x.amount || 0), by, why); }); news_(r.id);
      try { if (MailApp.getRemainingDailyQuota() > (Number(prop_('MAIL_RESERVE')) || 40)) MailApp.sendEmail({ to: r.email, name: 'ACS Gurgaon, Markaz Register', subject: 'Your Markaz pledge is withdrawn', body: 'Assalamu Alaikum,\n\nAs you asked, your Markaz pledge is withdrawn. Nothing more is needed. Your details are deleted after ' + FORGET_DAYS + ' days, unless money has been received.\n\nThe door stays open.\n\nAhlebait Cultural Society, Gurgaon' }); } catch (x) { console.error(x); }
      return { ok: true };
    }
    else if (p.what === 'keep' && r.ask) { event = 'stayed'; r.ask = ''; r.askAt = ''; r.updatedAt = now; }              // after the call they chose to stay
    else if (p.what === 'confirm') {
      if (r.status === 'check' && base) {                                                            // the change is written into the pledge already held, so its number and its payments stay together
        TAKES.forEach(k => { base[k] = r[k]; }); base.ask = ''; base.askAt = ''; base.receiptAt = ''; base.okAt = base.updatedAt = now; base.pubAmt = Number(r.amount) || 0; put_('Pledges', PH, base);
        shelve_(base.id); sources_(r.id).forEach(s => { s.pledgeId = base.id; put_('Sources', SH, s); });
        r.status = 'removed'; r.updatedAt = now; r.sessHash = ''; put_('Pledges', PH, r); log_(base.id, 'changed', 'To ' + rupees_(base.amount || 0) + ', asked as ' + r.id, by, why); news_(base.id); return { ok: true };
      }
      r.okAt = now; r.pubAmt = Number(r.amount) || 0; r.status = 'confirmed'; news_(r.id);
    }
    else if (p.what === 'remove') {
      if (r.status === 'check' && base) { event = 'declined'; id = base.id; if (base.email === r.email || r.proved === 'mobile') { base.sessHash = r.sessHash; base.updatedAt = now; put_('Pledges', PH, base); } r.sessHash = ''; }   // the earlier pledge stands, and the person's phone goes back to it
      else news_(r.id);
      r.status = 'removed'; r.updatedAt = now;
    }
    else return { ok: false, error: 'unknown' };
    put_('Pledges', PH, r); log_(id, event, event === 'declined' ? 'Stays at ' + rupees_(base.amount || 0) + ', asked as ' + r.id : '', by, why); return { ok: true };
  });
}

/* ---------- run once, by hand ---------- */
function setup(){
  [['Pledges', PH], ['Sources', SH], ['Payments', YH], ['Pending', NH], ['Log', LH]].forEach(x => sheet_(x[0], x[1]));
  const P = PropertiesService.getScriptProperties();
  ['PRESIDENT_KEY', 'SECRETARY_KEY', 'COUNCIL_KEY'].forEach(k => { if (!prop_(k)) P.setProperty(k, rand_(24)); });
  if (!prop_('MODE')) P.setProperty('MODE', 'test');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'hourly').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
}
