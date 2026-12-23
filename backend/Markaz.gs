/**
 * ACS Markaz Donation Register: backend (Google Apps Script, bound to its OWN Google Sheet).
 *
 * Keep this apart from the survey backend. The survey promised anonymity; this register holds names.
 * No payment is ever taken here. A pledge is an intention, confirmed by a code sent to the person's email.
 *
 * Script properties (Project settings > Script properties). setup() creates the two keys.
 *   MODE         test | live | closed   (default test: everything works, rows are marked test and never counted once live)
 *   NAMES_KEY    opens the Council page with names. President and Treasurer only.
 *   COUNCIL_KEY  opens the Council page without names or contact details.
 *   LARGE_FROM   rupees; a pledge this size joins the public total only after the President or Treasurer confirms it (default 1000000)
 *   APP_URL      the public address of the register, used in emails
 *
 * Sheets: Pledges, Sources, Payments (the Treasurer types payments here), Pending, Log.
 */
const VERSION = 'markaz-1.0';
const FUND = 4707702;          // audited Building Fund, 31 March 2026
const TARGET = 100000000, PEOPLE_GOAL = 500, MIN_GROUP = 5;
const MIN_AMT = 1000, MAX_AMT = 100000000, MAX_SRC = 10;
const CODE_TTL = 1800, COOLDOWN = 45, MAX_TRIES = 5, PER_HOUR = 5, PENDING_DAYS = 14, MAIL_RESERVE = 40;

const PH = ['id','status','test','createdAt','updatedAt','name','mobile','email','age','gender','job','area','passport','amount','start','n','sure','kind','help','link','pubAmt','pubNext','pubFrom','okAt','thankedAt','receiptAt','sessHash'];
const SH = ['pledgeId','who','amount','by','stage','passport'];
const YH = ['date','pledgeId','amount','note'];
const NH = ['token','at','test','name','mobile','email','amount','link','state'];
const LH = ['at','pledgeId','event','detail'];

const SURE = ['certain','likely','hope'], KIND = ['gift','khums','loan','unsure'];
const AGES = ['18 to 29','30 to 44','45 to 59','60 and over'], GENDERS = ['Male','Female'];
const JOBS = ['Salaried','Business owner','Self-employed professional','Homemaker','Student','Retired','Other'];
const PASS = ['Indian','Foreign or OCI'], SRC_PASS = ['Indian passport','Foreign passport or OCI','I am not sure'];
const WHO = ['Family in India','Family abroad','A friend','My employer or business','A trust or foundation'];
const STAGE = ['I have not asked yet','I have spoken to them','They have agreed'];
const HELP = ['A plot or land lead','Legal and title work','Architecture or engineering','Construction or materials','Accounts and tax','Introductions to large donors','My time'];
const SPREAD = [1,6,12,24,36];

/* ---------- small helpers ---------- */
function prop_(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function mode_(){ const m = prop_('MODE').toLowerCase(); return m === 'live' || m === 'closed' ? m : 'test'; }
function large_(){ return Number(prop_('LARGE_FROM')) || 1000000; }
function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function sheet_(name, header){
  const ss = SpreadsheetApp.getActiveSpreadsheet(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(header); sh.setFrozenRows(1); }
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
  return { sh, rows: v.slice(1).map((r, i) => { const o = { _row: i + 2 }; h.forEach((k, j) => { o[k] = r[j]; }); return o; }) };
}
function add_(name, header, rows){ if (!rows.length) return; const sh = sheet_(name, header); sh.getRange(sh.getLastRow() + 1, 1, rows.length, header.length).setValues(rows.map(o => header.map(k => cell_(o[k] == null ? '' : o[k])))); }
function put_(name, header, o){ sheet_(name, header).getRange(o._row, 1, 1, header.length).setValues([header.map(k => cell_(o[k] == null ? '' : o[k]))]); }
function log_(id, event, detail){ add_('Log', LH, [{ at: new Date().toISOString(), pledgeId: id, event: event, detail: detail || '' }]); }
function locked_(fn){ const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { SpreadsheetApp.flush(); l.releaseLock(); } }
function yes_(v){ return v === true || String(v).toLowerCase() === 'true'; }
function mine_(p){ return yes_(p.test) === (mode_() === 'test'); }  // test rows count only in test mode, real rows only outside it
function nextMorning_(){ const d = Date.now() + 19800000, day = Math.floor((d - 21600000) / 86400000) + 1; return new Date(day * 86400000 + 21600000 - 19800000).toISOString(); } // next 6 AM IST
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
  const lo = month_(new Date()), mon = (v, f) => /^20\d\d-(0[1-9]|1[0-2])$/.test(v) && v >= lo && v <= (Number(lo.slice(0, 4)) + 4) + lo.slice(4) ? v : bad(f);
  o.amount = 0; o.start = ''; o.n = ''; o.sure = ''; o.kind = '';
  if (Number(p.amount) > 0) { o.amount = amt(p.amount, 'amount'); o.start = mon(p.start, 'start'); o.n = one(Number(p.n), SPREAD, 'n'); o.sure = one(p.sure, SURE, 'sure'); o.kind = one(p.kind, KIND, 'kind'); }
  o.help = (Array.isArray(p.help) ? p.help : []).filter((h, i, a) => HELP.indexOf(h) >= 0 && a.indexOf(h) === i).join(' | ');
  o.srcs = (Array.isArray(p.srcs) ? p.srcs : []).slice(0, MAX_SRC).map(s => ({ who: one(s.who, WHO, 'srcs'), amount: amt(s.amount, 'srcs'), by: mon(s.by, 'srcs'), stage: one(s.stage, STAGE, 'srcs'), passport: s.who === 'Family abroad' ? one(s.passport, SRC_PASS, 'srcs') : '' }));
  if (!o.amount && !o.srcs.length && !o.help) bad('empty');
  if (p.ok !== true) bad('ok');
  o.link = String(p.link || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  return o;
}

/* ---------- HTTP ---------- */
function doGet(){ return out_(summary_()); }
function doPost(e){
  let p; try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return out_({ ok: false, error: 'bad' }); }
  try {
    if (p.action === 'send') return out_(send_(p));
    if (p.action === 'verify') return out_(verify_(p));
    if (p.action === 'withdraw') return out_(withdraw_(p));
    if (p.action === 'council') return out_(council_(p));
    if (p.action === 'mark') return out_(mark_(p));
    return out_({ ok: false, error: 'unknown' });
  } catch (x) {
    if (x && x.field) return out_({ ok: false, error: 'field', field: x.field });
    console.error(x); return out_({ ok: false, error: 'server' });
  }
}

/* ---------- the email code ---------- */
function bump_(key, max){ const c = CacheService.getScriptCache(), n = Number(c.get(key) || 0); if (n >= max) return false; c.put(key, String(n + 1), 3600); return true; }
function send_(p){
  if (mode_() === 'closed') return { ok: false, error: 'closed' };
  if (p.website) return { ok: true, token: rand_(32), cooldown: COOLDOWN };   // a hidden box only robots fill in
  const o = pledge_(p), cid = clean_(p.cid, 40); if (!cid) return { ok: false, error: 'bad' };
  const cache = CacheService.getScriptCache(), who = sha_(o.email).slice(0, 24);
  if (cache.get('cd:' + who)) return { ok: false, error: 'wait', wait: COOLDOWN };
  if (!bump_('e:' + who, PER_HOUR) || !bump_('c:' + sha_(cid).slice(0, 24), PER_HOUR * 2)) return { ok: false, error: 'limit' };
  const token = rand_(32), code = ('000000' + parseInt(rand_(12), 16) % 1000000).slice(-6);
  const wait = { token: token, at: new Date().toISOString(), test: mode_() === 'test', name: o.name, mobile: o.mobile, email: o.email, amount: o.amount, link: o.link };
  const full = MailApp.getRemainingDailyQuota() < 1;
  let sent = false;
  if (!full) try {
    cache.put('t:' + token, JSON.stringify({ h: sha_(code + '|' + token), cid: cid, tries: 0, o: o }), CODE_TTL);
    MailApp.sendEmail({ to: o.email, name: 'ACS Gurgaon, Markaz Register', subject: code + ' is your Markaz pledge code',
      body: 'Assalamu Alaikum,\n\nYour code is ' + code + '. Type it on the page where you made your pledge. It works for 30 minutes.\n\nIf you did not ask for this, please ignore this email. Nothing is recorded without the code.\n\nAhlebait Cultural Society, Gurgaon' });
    sent = true; cache.put('cd:' + who, '1', COOLDOWN);
  } catch (x) { console.error(x); }
  locked_(() => add_('Pending', NH, [Object.assign(wait, { state: sent ? 'code sent' : full ? 'daily email limit' : 'email failed' })]));
  return sent ? { ok: true, token: token, cooldown: COOLDOWN } : { ok: false, error: full ? 'full' : 'mail' };
}

function verify_(p){
  const token = String(p.token || ''), code = String(p.code || '').replace(/\D/g, ''), cid = clean_(p.cid, 40), cache = CacheService.getScriptCache();
  if (!/^[0-9a-f]{32}$/.test(token)) return { ok: false, error: 'expired' };
  const res = locked_(() => {
    const raw = cache.get('t:' + token); if (!raw) return { ok: false, error: 'expired' };
    const st = JSON.parse(raw);
    if (st.cid !== cid) return { ok: false, error: 'expired' };
    if (st.h !== sha_(code + '|' + token)) {
      st.tries++; if (st.tries >= MAX_TRIES) { cache.remove('t:' + token); return { ok: false, error: 'expired' }; }
      cache.put('t:' + token, JSON.stringify(st), CODE_TTL); return { ok: false, error: 'code', left: MAX_TRIES - st.tries };
    }
    if (st.done) return st.done;                       // the first answer was lost on a weak connection; say it again
    if (mode_() === 'closed') return { ok: false, error: 'closed' };
    st.done = save_(st.o); cache.put('t:' + token, JSON.stringify(st), CODE_TTL);
    const N = read_('Pending', NH), row = N.rows.filter(r => r.token === token)[0]; if (row) { row.state = 'confirmed'; put_('Pending', NH, row); }
    return st.done;
  });
  if (res.ok) { cache.remove('summary'); try { receipts_(res.id); } catch (x) { console.error(x); } }
  return res;
}

/** One mobile number holds one pledge. The same mobile with the same email replaces it; with a different email it waits for the Council. */
function save_(o){
  const now = new Date().toISOString(), test = mode_() === 'test', P = read_('Pledges', PH), sess = rand_(32), big = large_();
  const same = P.rows.filter(r => String(r.mobile) === o.mobile && yes_(r.test) === test && r.status !== 'removed');
  const old = same.filter(r => r.email === o.email && r.status !== 'check')[0] || same.filter(r => r.email === o.email)[0];
  const clash = same.some(r => r.email !== o.email && r.status === 'confirmed');
  const row = Object.assign({}, old || {}, o, { test: test, updatedAt: now, sessHash: sha_(sess), receiptAt: '' });
  row.status = clash && !(old && old.status === 'confirmed') ? 'check' : 'confirmed';
  if (!old) { row.id = nextId_(P.rows); row.createdAt = now; }
  // what the public total shows: small pledges at once, large ones only after a person has confirmed them
  const shown = old && old.status === 'confirmed' ? pub_(old) : 0, needs = o.amount >= big && o.amount > shown;
  row.pubAmt = needs ? shown : o.amount; row.pubNext = ''; row.pubFrom = '';
  row.okAt = needs || o.srcs.some(s => s.amount >= big) ? '' : row.okAt || '';
  if (old) put_('Pledges', PH, row); else add_('Pledges', PH, [row]);
  if (old) sources_(row.id).forEach(s => { s.pledgeId = 'old ' + row.id; put_('Sources', SH, s); });
  add_('Sources', SH, o.srcs.map(s => Object.assign({ pledgeId: row.id }, s)));
  log_(row.id, old ? 'changed' : 'new', (old ? rupees_(old.amount || 0) + ' to ' : '') + rupees_(o.amount));
  return { ok: true, id: row.id, sess: sess, changed: !!old, check: row.status === 'check', large: needs };
}
function nextId_(rows){ return 'M' + ('000' + (rows.reduce((m, r) => Math.max(m, Number(String(r.id).slice(1)) || 0), 0) + 1)).slice(-4); }
function sources_(id){ return read_('Sources', SH).rows.filter(s => s.pledgeId === id); }
function pub_(r){ return r.pubFrom && Date.now() >= Date.parse(r.pubFrom) ? Number(r.pubNext) || 0 : Number(r.pubAmt) || 0; }

function withdraw_(p){
  const h = sha_(String(p.sess || ''));
  const res = locked_(() => {
    const r = read_('Pledges', PH).rows.filter(x => x.id === p.id && x.sessHash === h)[0]; if (!r) return { ok: false, error: 'unknown' };
    if (r.status !== 'withdrawn') { r.status = 'withdrawn'; r.updatedAt = new Date().toISOString(); put_('Pledges', PH, r); log_(r.id, 'withdrawn', rupees_(r.amount || 0)); }
    return { ok: true };
  });
  CacheService.getScriptCache().remove('summary'); return res;
}

/* ---------- the written record, by email ---------- */
/** Codes come first: a receipt goes out only while enough of the day's email allowance is left. The hourly trigger sends the rest. */
function receipts_(only){
  const due = read_('Pledges', PH).rows.filter(r => r.status === 'confirmed' && !r.receiptAt && mine_(r) && (!only || r.id === only));
  for (const r of due) {
    if (MailApp.getRemainingDailyQuota() <= MAIL_RESERVE) return;
    const claimed = locked_(() => { const x = read_('Pledges', PH).rows.filter(y => y.id === r.id)[0]; if (!x || x.receiptAt) return false; x.receiptAt = new Date().toISOString(); put_('Pledges', PH, x); return true; });
    if (!claimed) continue;
    const src = sources_(r.id), L = [];
    if (r.amount) L.push('My gift: ' + rupees_(r.amount) + (Number(r.n) > 1 ? ', over ' + r.n + ' months from ' : ', in one payment in ') + monthName_(r.start));
    if (r.kind === 'khums') L.push('Kind: Khums. We will not collect it until the ijaza is in writing.');
    if (r.kind === 'loan') L.push('Kind: interest-free loan, on terms to be agreed in writing.');
    if (src.length) L.push('Through others: ' + rupees_(src.reduce((a, s) => a + Number(s.amount), 0)) + ' from ' + src.length + (src.length > 1 ? ' sources' : ' source'));
    if (r.help) L.push('Skills and help: ' + String(r.help).split(' | ').join(', '));
    MailApp.sendEmail({ to: r.email, name: 'ACS Gurgaon, Markaz Register', subject: 'Your Markaz pledge, ' + r.id,
      body: 'Assalamu Alaikum,\n\nJazakAllah Khair. This is what you told us.\n\n' + L.join('\n') + '\n\nThis is a sincere intention. It is not a nazr, a vow or a legal contract. Nothing has been charged, and nobody should ask you for money by quoting this email.\n\nTo change it, open the register again and use the same mobile number and email' + (prop_('APP_URL') ? ':\n' + prop_('APP_URL') : '.') + '\n\nAhlebait Cultural Society, Gurgaon' });
  }
}
function monthName_(ym){ return ['January','February','March','April','May','June','July','August','September','October','November','December'][Number(String(ym).slice(5)) - 1] + ' ' + String(ym).slice(0, 4); }
function hourly(){ receipts_(); purge_(); }
/** Unconfirmed attempts are personal data we have no lasting use for. */
function purge_(){ locked_(() => { const N = read_('Pending', NH), cut = Date.now() - PENDING_DAYS * 86400000; N.rows.filter(r => Date.parse(r.at) < cut).reverse().forEach(r => N.sh.deleteRow(r._row)); }); }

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
function paidBy_(){ const o = {}; read_('Payments', YH).rows.forEach(y => { const id = String(y.pledgeId).trim().toUpperCase(); if (id) o[id] = (o[id] || 0) + (Number(y.amount) || 0); }); return o; }
function summary_(){
  const cache = CacheService.getScriptCache(), hit = cache.get('summary'); if (hit) return JSON.parse(hit);
  const big = large_(), sum = q => q.reduce((t, r) => t + r.pub, 0), five = (n, v) => n >= MIN_GROUP ? v : null;
  const all = read_('Pledges', PH).rows.filter(r => r.status === 'confirmed' && mine_(r)); all.forEach(r => { r.pub = pub_(r); });
  const own = all.filter(r => r.pub > 0), paid = paidBy_(), ok = {}; all.forEach(r => { ok[r.id] = r.okAt ? 2 : 1; });
  const payers = own.filter(r => paid[r.id] > 0), src = read_('Sources', SH).rows.filter(s => ok[s.pledgeId] && (Number(s.amount) < big || ok[s.pledgeId] === 2));
  const wait = own.filter(r => r.kind === 'khums' || r.passport !== 'Indian'), loan = own.filter(r => r.kind === 'loan'), show = own.length >= MIN_GROUP;
  const cut = (keys, f) => show ? safe_(keys.map(k => { const q = own.filter(r => f(r) === k); return { k: k, n: q.length, a: sum(q) }; })) : [];
  const s = { ok: true, mode: mode_(), fund: FUND, target: TARGET, goal: PEOPLE_GOAL, people: own.length, total: show ? sum(own) : null,
    paid: five(payers.length, payers.reduce((t, r) => t + paid[r.id], 0)), via: five(new Set(src.map(x => x.pledgeId)).size, src.reduce((t, x) => t + Number(x.amount), 0)),
    waiting: five(wait.length, sum(wait)), loans: five(loan.length, sum(loan)),
    years: cut(['Before 2028','2028 or later'], r => String(r.start) < '2028' ? 'Before 2028' : '2028 or later'), ages: cut(AGES, r => r.age), at: new Date().toISOString() };
  cache.put('summary', JSON.stringify(s), 30); return s;
}

/* ---------- what the Council sees ---------- */
function role_(key){ key = String(key || ''); if (key.length < 16) return ''; if (key === prop_('NAMES_KEY')) return 'names'; return key === prop_('COUNCIL_KEY') ? 'council' : ''; }
function council_(p){
  const role = role_(p.key); if (!role) return { ok: false, error: 'key' };
  const names = role === 'names', paid = paidBy_(), src = {}, big = large_();
  read_('Sources', SH).rows.forEach(s => { (src[s.pledgeId] = src[s.pledgeId] || []).push({ who: s.who, a: Number(s.amount), by: s.by, stage: s.stage, passport: s.passport }); });
  const rows = read_('Pledges', PH).rows.filter(r => mine_(r) && (r.status === 'confirmed' || r.status === 'check')), ids = {};
  rows.forEach(r => { ids[r.id] = 1; });
  const pledges = rows.map(r => {
    const s = src[r.id] || [], o = { id: r.id, check: r.status === 'check', a: Number(r.amount) || 0, paid: paid[r.id] || 0, start: r.start, n: Number(r.n) || 1, sure: r.sure, kind: r.kind, foreign: r.passport !== 'Indian', srcs: s, help: r.help ? String(r.help).split(' | ') : [], link: r.link,
      confirm: r.status === 'confirmed' && !r.okAt && ((Number(r.amount) || 0) >= big || s.some(x => x.a >= big)), at: r.createdAt };
    return names ? Object.assign(o, { name: r.name, mobile: String(r.mobile), email: r.email, age: r.age, gender: r.gender, job: r.job, area: r.area, thanked: !!r.thankedAt }) : o;
  });
  const done = {}; rows.forEach(r => { done[String(r.mobile)] = 1; });
  const seen = {}, pend = read_('Pending', NH).rows.filter(r => mine_(r) && r.state !== 'confirmed' && !done[String(r.mobile)]).reverse().filter(r => seen[r.mobile] ? false : (seen[r.mobile] = true));
  return { ok: true, names: names, mode: mode_(), now: month_(new Date()), at: new Date().toISOString(), fund: FUND, goal: PEOPLE_GOAL, mailLeft: MailApp.getRemainingDailyQuota(), pledges: pledges,
    pendingCount: pend.length, pending: names ? pend.slice(0, 100).map(r => ({ at: r.at, name: r.name, mobile: String(r.mobile), a: Number(r.amount) || 0, state: r.state })) : [],
    strayPayments: Object.keys(paid).filter(id => !ids[id]) };
}
/** Three things the President or Treasurer can do from the Council page. Everything else is done in the Sheet. */
function mark_(p){
  if (role_(p.key) !== 'names') return { ok: false, error: 'key' };
  const res = locked_(() => {
    const all = read_('Pledges', PH).rows, r = all.filter(x => x.id === p.id)[0]; if (!r) return { ok: false, error: 'unknown' };
    const now = new Date().toISOString();
    if (p.what === 'thanked') r.thankedAt = now;
    else if (p.what === 'confirm') {
      if (Number(p.amount) !== (Number(r.amount) || 0)) return { ok: false, error: 'changed' };   // edited since the page was loaded
      r.okAt = now;
      if (r.status === 'check') {                                                                   // this one replaces the pledge already held under the number
        all.filter(x => x.id !== r.id && x.mobile === r.mobile && yes_(x.test) === yes_(r.test) && x.status === 'confirmed').forEach(x => { x.status = 'removed'; x.updatedAt = now; put_('Pledges', PH, x); log_(x.id, 'replaced', 'by ' + r.id); });
        r.status = 'confirmed';
      }
      if ((Number(r.amount) || 0) >= large_()) { r.pubAmt = pub_(r); r.pubNext = Number(r.amount); r.pubFrom = nextMorning_(); }
    }
    else if (p.what === 'remove') { r.status = 'removed'; r.updatedAt = now; }
    else return { ok: false, error: 'unknown' };
    put_('Pledges', PH, r); log_(r.id, p.what, ''); return { ok: true };
  });
  CacheService.getScriptCache().remove('summary'); return res;
}

/* ---------- run once, by hand ---------- */
function setup(){
  [['Pledges', PH], ['Sources', SH], ['Payments', YH], ['Pending', NH], ['Log', LH]].forEach(x => sheet_(x[0], x[1]));
  const P = PropertiesService.getScriptProperties();
  ['NAMES_KEY', 'COUNCIL_KEY'].forEach(k => { if (!prop_(k)) P.setProperty(k, rand_(24)); });
  if (!prop_('MODE')) P.setProperty('MODE', 'test');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'hourly').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
}
