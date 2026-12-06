/**
 * ACS Surveys 2026: Apps Script backend, v4.2 (6 December 2026).
 * v4.2: answers are unlinkable: the register keeps the date only, time taken in 5-minute bands, no device id or browser,
 *       and real answers join it in shuffled batches of at least 5 (every 2 hours; all at day end and after close).
 * v4.1: sends and reminders stop safely inside Apps Script's 6-minute limit and save as they go; reminders carry on by themselves
 *       a minute later; the OTP hourly cap defaults to 600 for the launch-morning rush.
 * Two audiences, two registers: ACS Members (ACS) and Shia Community, Gurgaon (SG).
 *
 * What v4.0 adds to v3.0 (9 Nov 2026):
 *   1. OTP on WhatsApp. A personal link opens the story for anyone, but answering needs a 6-digit code sent by WhatsApp to the
 *      phone number held for that link. Verifying binds the link to that phone's browser with a session token; the answer is
 *      accepted only with that token. One answer per link, as before.
 *   2. Roster import. Paste name | phone | group (| test | result | greeting) into the "Import" sheet and run the menu: phones are checked and put in
 *      international form, duplicates are caught, existing links keep their codes, new people get new codes.
 *   3. Invitations through AiSensy, per group, in three modes: dry run (nothing is sent), test (rows marked test only) and live
 *      (only when the script property SEND_MODE is "live"). A daily cap keeps sends inside the WhatsApp messaging limit.
 *   4. Launch status for the Council: invited, sent, failed, opened, verified, answered, per group (Council view and Status sheet).
 *   5. Dates and switches live in script properties, so the code need not change to move a date.
 *
 * Deploy as Web app: Execute as "Me" (the ACS Google account), Who has access: "Anyone".
 * After pasting this file: Deploy > Manage deployments > edit > New version (the URL stays the same).
 *
 * Script properties (Project Settings > Script properties). Secrets live here only, never in GitHub:
 *   COUNCIL_KEY        private passcode for the Council view (unchanged)
 *   APP_URL            the live app, https://sam-husaini.github.io/ACS/
 *   CLOSE_AT           closing time in ISO form, e.g. 2026-12-11T18:30:00Z (midnight IST at the end of 11 Dec). Falls back to CLOSE_AT_DEFAULT.
 *   WA_KEY             AiSensy API key. Without it nothing is ever sent.
 *   WA_INVITE_ACS      AiSensy API campaign for the members' invitation   (template params: {{1}} first name, {{2}} video link, {{3}} personal link)
 *   WA_INVITE_SG       AiSensy API campaign for the community invitation  (same three params)
 *   WA_OTP             AiSensy API campaign on the Authentication template (param: the code; copy-code button carries it too)
 *   WA_REMIND, WA_THANKS, WA_DIGEST, DIGEST_TO   as in v3.0 (reminder params: {{1}} first name, {{2}} personal link; thank-you: {{1}} greeting name)
 *   VIDEO_URL          the President's video on YouTube (text invitations: params {{1}} name, {{2}} video link, {{3}} personal link)
 *   INVITE_MEDIA_URL   public MP4 for video-header invitations; when set, VIDEO_URL is not needed and params are {{1}} name, {{2}} personal link
 *   SEND_MODE          dry (default) | test | live. "live" is the only setting that lets invitations reach real people.
 *   OTP_MODE           aisensy (default) | test. "test" never calls AiSensy: codes for test rows are written to the TestOTP sheet;
 *                      real rows are refused, so a real person can never be verified in test mode.
 *   OTP_REQUIRED       true (default) | false. False restores v3.0 behaviour (first phone binds the link). Leave true.
 *   DAILY_CAP          people messaged (invitations and reminders together) per rolling 24 hours, default 240 (a new WhatsApp business
 *                      portfolio starts at 250). Raise it to your AiSensy limit less a margin, e.g. 1900 at the 2,000 tier.
 *   REMIND_AFTER_DAYS  calendar days (IST) after the invitation for the first reminder, default 2.
 *   OTP_HOURLY_CAP     OTP messages per clock hour across everyone, default 600 (each link is also capped at 6 codes, so the
 *                      wallet stays protected; 150 was too low for 505 invitations landing at 10:00).
 *
 * Sheets (created on first use):
 *   Responses / Responses_SG   the two registers, unchanged from v3.0. The code column stays blank: the register never carries the link.
 *   Events                     at | cid | event | idx | g   (anonymous open/start/q/sent pings for the drop-off funnel)
 *   Codes                      one row per person: code | name | phone | note | group | sentAt | boundCid | boundAt | usedAt |
 *                              remindedAt | reminded2At | thankedAt | verifiedAt | sessHash | otpCount | otpLastAt | sendStatus | sendError | test
 *   Import                     name | phone | group | test | result | greeting   (paste here, then menu > Import roster)
 *                              greeting: the name a message opens with ("Assalamu Alaikum <greeting>,"); blank = first word of name
 *   SendLog                    at | code | group | mode | campaign | status | detail   (every invitation attempt; the API key is never logged)
 *   TestOTP                    at | code | otp   (OTP_MODE=test only, test rows only)
 *   Status, Dashboard          written by the menu
 *
 * Privacy: names and phones live only in Codes. The registers hold answers without code or phone. The Council view shows
 * names only where a respondent typed one, and the list of links not yet used. Delete the phone column after the survey closes.
 */
const VERSION = '4.2';
var T0 = Date.now();            // when this execution started (global code runs once per execution)
const RUN_LIMIT_MS = 300000;    // stop starting new sends after 5 minutes, inside Apps Script's 6-minute limit (menu dialogs count too)
const CLOSE_AT_DEFAULT = '2026-12-11T18:30:00Z'; // midnight IST at the end of Friday 11 December 2026 (set by the President on 4 Dec; findings to the General Body Meeting on 13 December)
const AISENSY_URL = 'https://backend.aisensy.com/campaign/t1/api/v2';
const EVENTS = 'Events', CODES = 'Codes', IMPORT = 'Import', SENDLOG = 'SendLog', TESTOTP = 'TestOTP';
const GROUPS = {
  ACS: { key: 'ACS', sheet: 'Responses', qids: ['q01','q02','q03','q04','q05','q06','q06b','q07','q08','q09','q10','q11','q12','q13','q14','q15','q16','q17','q18'], multi: { q04:1, q15:1, q16:1, q17:1 }, open: 'q19', openCols: ['q19_keep','q19_change'], tail: ['age','gender','name','cid','code','ua'], years: false, label: 'ACS Members' },
  SG:  { key: 'SG', sheet: 'Responses_SG', qids: ['s01','s02','s03','s04','s05','s06','s07','s08','s09','s10','s11','s12','s13','s14'], multi: { s02:1, s08:1, s10:1, s11:1, s12:1, s13:1, s14:1 }, open: 's15', openCols: ['s15_keep','s15_start'], tail: ['age','gender','years','name','cid','code','ua'], years: true, label: 'Shia Community, Gurgaon' }
};
const EHEADER = ['at','cid','event','idx','g'];
const CHEADER = ['code','name','phone','note','group','sentAt','boundCid','boundAt','usedAt','remindedAt','reminded2At','thankedAt','verifiedAt','sessHash','otpCount','otpLastAt','sendStatus','sendError','test','greeting'];
const IHEADER = ['name','phone','group','test','result','greeting'];
const LHEADER = ['at','code','group','mode','campaign','status','detail'];
const PEND = 'PEND_', BATCH_MIN = 5;  // answers wait in Script properties and join the register in shuffled batches of at least 5
const OTP_TTL_SEC = 600, OTP_COOLDOWN_SEC = 60, OTP_MAX_PER_LINK = 6, OTP_MAX_TRIES = 5;

function header_(G){ return ['submittedAt','durationSec'].concat(G.qids).concat(G.openCols).concat(G.tail); }
function istDate_(d){ return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'); }
function band_(sec){ const n = Number(sec) || 0; return n > 0 ? Math.max(300, Math.round(n / 300) * 300) : ''; }
function grp_(g){ return GROUPS[String(g||'').toUpperCase()] ? String(g).toUpperCase() : 'ACS'; }
function groupOfCode_(code, fallback){ if (/^SG/i.test(code||'')) return 'SG'; if (/^ACS/i.test(code||'')) return 'ACS'; return grp_(fallback); }
function prop_(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function closeAt_(){ const c = prop_('CLOSE_AT'); return c && !isNaN(Date.parse(c)) ? c : CLOSE_AT_DEFAULT; }
function closed_(){ return Date.now() > Date.parse(closeAt_()); }
function otpRequired_(){ return prop_('OTP_REQUIRED').toLowerCase() !== 'false'; }
function truthy_(v){ return v === true || /^(true|yes|y|1|test)$/i.test(String(v||'').trim()); }
function out_(obj){ return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function ss_(){ const id = prop_('SHEET_ID'); return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name, header){
  const ss = ss_(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) { sh.appendRow(header); sh.setFrozenRows(1); } }
  else if (header && sh.getLastColumn() < header.length) { sh.getRange(1,1,1,header.length).setValues([header]); } // extend an older header in place
  return sh;
}
function colIndex_(sh){ const h = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0]; const c = {}; h.forEach((x,i)=>c[x]=i); return c; }
function hex_(bytes){ return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join(''); }
function sha_(s){ return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); }
function randHex_(n){ let s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g,''); return s.slice(0, n); }
function randInt_(max){ return parseInt(randHex_(12), 16) % max; } // uuid-based, not Math.random
function maskPhone_(p){ const d = String(p||'').replace(/\D/g,''); if (d.length < 4) return ''; return '•••• ' + d.slice(-4, -2) + ' ' + d.slice(-2); }
function firstName_(n){ const s = String(n||'').trim().split(/\s+/)[0] || ''; return s || 'Salaam'; }
/** The name a message opens with: the Greeting name from the roster when there is one, else the first word of the name. */
function greet_(r, col){ const g = col.greeting == null ? '' : String(r[col.greeting]||'').trim(); return g || firstName_(r[col.name]); }

/* ---------- Codes: one row per personal link ---------- */
function codesIndex_(){ // { code: {row, r} }
  const sh = sheet_(CODES, CHEADER); const col = colIndex_(sh); const last = sh.getLastRow(); const idx = {};
  if (last < 2) return { sh, col, idx, rows: [] };
  const rows = sh.getRange(2,1,last-1,sh.getLastColumn()).getValues();
  rows.forEach((r,i) => { const c = String(r[col.code]||'').trim().toUpperCase(); if (c) idx[c] = { row: i+2, r }; });
  return { sh, col, idx, rows };
}
function setCell_(sh, col, row, name, value){ if (col[name] == null) return; sh.getRange(row, col[name]+1).setValue(value); }
function cell_(C, hit, name){ return C.col[name] == null ? '' : hit.r[C.col[name]]; }
function sessOk_(C, hit, cid, sess){ return !!sess && !!cid && String(cell_(C, hit, 'boundCid')) === cid && String(cell_(C, hit, 'sessHash')) === sha_(sess + '|' + cid); }

/* ---------- HTTP ---------- */
function doPost(e) {
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (p.action === 'ping') return ping_(p);
    if (p.action === 'otp_send') return out_(otpSend_(p));
    if (p.action === 'otp_verify') return out_(otpVerify_(p));
    return submit_(p);
  } catch (err) { return out_({ ok:false, error:String(err) }); }
}
function doGet(e) {
  const q = (e && e.parameter) || {}; const action = q.action || 'summary'; const g = grp_(q.g);
  if (action === 'summary') {
    const cache = CacheService.getScriptCache(); const key = 'summary:' + g; let s = cache.get(key);
    if (!s) { s = JSON.stringify(summary_(g)); cache.put(key, s, 15); }
    return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'council' || action === 'status') {
    const key = prop_('COUNCIL_KEY');
    if (!key || q.key !== key) return out_({ ok:false, error:'key' });
    return out_(action === 'council' ? council_(g) : { ok:true, launch: launch_(), closeAt: closeAt_(), sendMode: prop_('SEND_MODE') || 'dry', otpMode: prop_('OTP_MODE') || 'aisensy', version: VERSION });
  }
  if (action === 'open') return out_(open_(q));
  return out_({ error:'unknown action' });
}

function ping_(p){
  if (p.test) return out_({ ok:true, test:true });
  const ev = String(p.event || '').slice(0,20); if (!ev) return out_({ ok:false });
  sheet_(EVENTS, EHEADER).appendRow([new Date().toISOString(), String(p.cid||'').slice(0,40), ev, p.idx == null ? '' : Number(p.idx), grp_(p.g)]);
  return out_({ ok:true });
}

/**
 * Called on every open of a personal link. Never reveals the phone number, only its last four digits.
 * v4: a link is no longer refused on a second phone; that phone simply has to verify by OTP, which moves the binding.
 */
function open_(q){
  const code = String(q.code||'').trim().toUpperCase(), cid = String(q.cid||'').slice(0,40), sess = String(q.sess||'');
  if (!code || !cid) return { ok:false, error:'unknown' };
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const C = codesIndex_(); const hit = C.idx[code]; if (!hit) return { ok:false, error:'unknown', closed: closed_() };
    const bound = String(cell_(C, hit, 'boundCid')), used = String(cell_(C, hit, 'usedAt'));
    if (!otpRequired_()) { // v3.0 behaviour
      if (used) return bound === cid ? { ok:true, used:true, closed: closed_() } : { ok:false, error:'used', closed: closed_() };
      if (!bound) { setCell_(C.sh, C.col, hit.row, 'boundCid', cid); setCell_(C.sh, C.col, hit.row, 'boundAt', new Date().toISOString()); return { ok:true, bound:true, closed: closed_() }; }
      return bound === cid ? { ok:true, closed: closed_() } : { ok:false, error:'device', closed: closed_() };
    }
    if (used) return bound === cid ? { ok:true, used:true, closed: closed_() } : { ok:false, error:'used', closed: closed_() };
    if (!String(cell_(C, hit, 'boundAt'))) setCell_(C.sh, C.col, hit.row, 'boundAt', new Date().toISOString()); // first open, for the launch status
    const phone = String(cell_(C, hit, 'phone'));
    return { ok:true, otp:true, verified: sessOk_(C, hit, cid, sess), masked: maskPhone_(phone), nophone: !phone.replace(/\D/g,''), closed: closed_() };
  } finally { lock.releaseLock(); }
}

/* ---------- OTP on WhatsApp ---------- */
function otpSend_(p){
  const code = String(p.code||'').trim().toUpperCase(), cid = String(p.cid||'').slice(0,40);
  if (!code || !cid) return { ok:false, error:'unknown' };
  if (closed_()) return { ok:false, closed:true };
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  let phone, name, isTest, row, C;
  try {
    C = codesIndex_(); const hit = C.idx[code]; if (!hit) return { ok:false, error:'unknown' };
    if (String(cell_(C, hit, 'usedAt'))) return { ok:false, error:'used' };
    phone = String(cell_(C, hit, 'phone')).replace(/\D/g,''); name = String(cell_(C, hit, 'name')); isTest = truthy_(cell_(C, hit, 'test')); row = hit.row;
    if (phone.length < 10) return { ok:false, error:'nophone' };
    if (cache.get('otpcd:' + code)) return { ok:false, error:'wait', wait: OTP_COOLDOWN_SEC };
    const count = Number(cell_(C, hit, 'otpCount')) || 0; if (count >= OTP_MAX_PER_LINK) return { ok:false, error:'limit' };
    const hourKey = 'otphr:' + new Date().toISOString().slice(0,13); const hourN = Number(cache.get(hourKey) || 0);
    if (hourN >= (Number(prop_('OTP_HOURLY_CAP')) || 600)) return { ok:false, error:'busy' };
    const otp = ('000000' + randInt_(1000000)).slice(-6);
    const sent = deliverOtp_(phone, otp, name, code, isTest);
    if (!sent.ok) return { ok:false, error: sent.error || 'send' };
    cache.put('otp:' + code, JSON.stringify({ h: sha_(otp + '|' + code + '|' + cid), cid: cid, tries: 0 }), OTP_TTL_SEC);
    cache.put('otpcd:' + code, '1', OTP_COOLDOWN_SEC);
    cache.put(hourKey, String(hourN + 1), 3600);
    setCell_(C.sh, C.col, row, 'otpCount', count + 1); setCell_(C.sh, C.col, row, 'otpLastAt', new Date().toISOString());
  } finally { lock.releaseLock(); }
  return { ok:true, masked: maskPhone_(phone), ttl: OTP_TTL_SEC, cooldown: OTP_COOLDOWN_SEC };
}

/** Sends the code. OTP_MODE=test writes it to TestOTP for test rows only and refuses real rows. */
function deliverOtp_(phone, otp, name, code, isTest){
  const mode = (prop_('OTP_MODE') || 'aisensy').toLowerCase();
  if (mode === 'test') {
    if (!isTest) return { ok:false, error:'otp_test_mode' };
    sheet_(TESTOTP, ['at','code','otp']).appendRow([new Date().toISOString(), code, otp]);
    return { ok:true };
  }
  const key = prop_('WA_KEY'), campaign = prop_('WA_OTP');
  if (!key || !campaign) return { ok:false, error:'otp_unavailable' };
  // Authentication template: the code goes in the body parameter and in the copy-code button. Check the field names against
  // the "Test Campaign" cURL that AiSensy shows for the WA_OTP campaign; adjust here if AiSensy's sample differs.
  const body = { apiKey: key, campaignName: campaign, destination: phone, userName: firstName_(name), templateParams: [otp],
    buttons: [{ type: 'button', sub_type: 'url', index: 0, parameters: [{ type: 'text', text: otp }] }], source: 'acs-survey-otp' };
  try {
    const r = UrlFetchApp.fetch(AISENSY_URL, { method:'post', contentType:'application/json', payload: JSON.stringify(body), muteHttpExceptions:true });
    return r.getResponseCode() < 300 ? { ok:true } : { ok:false, error:'send' };
  } catch (e) { return { ok:false, error:'send' }; }
}

function otpVerify_(p){
  const code = String(p.code||'').trim().toUpperCase(), cid = String(p.cid||'').slice(0,40), otp = String(p.otp||'').replace(/\D/g,'');
  if (!code || !cid || otp.length !== 6) return { ok:false, error:'otp' };
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const raw = cache.get('otp:' + code); if (!raw) return { ok:false, error:'expired' };
    const st = JSON.parse(raw);
    if (st.cid !== cid) return { ok:false, error:'expired' }; // a code is good only on the phone that asked for it
    if (st.tries >= OTP_MAX_TRIES) { cache.remove('otp:' + code); return { ok:false, error:'expired' }; }
    if (st.h !== sha_(otp + '|' + code + '|' + cid)) { st.tries++; cache.put('otp:' + code, JSON.stringify(st), OTP_TTL_SEC); return { ok:false, error:'otp', left: OTP_MAX_TRIES - st.tries }; }
    cache.remove('otp:' + code);
    const C = codesIndex_(); const hit = C.idx[code]; if (!hit) return { ok:false, error:'unknown' };
    if (String(cell_(C, hit, 'usedAt'))) return { ok:false, error:'used' };
    const sess = randHex_(32); const now = new Date().toISOString();
    setCell_(C.sh, C.col, hit.row, 'boundCid', cid); setCell_(C.sh, C.col, hit.row, 'sessHash', sha_(sess + '|' + cid));
    setCell_(C.sh, C.col, hit.row, 'verifiedAt', now);
    return { ok:true, sess: sess };
  } finally { lock.releaseLock(); }
}

function submit_(p){
  if (p.test) return out_({ ok:true, test:true });            // admin test devices never count
  const cid = String(p.cid || '').slice(0,40), code = String(p.code || '').trim().toUpperCase(), sess = String(p.sess || '');
  const g = groupOfCode_(code, p.g); const G = GROUPS[g];
  const sh = sheet_(G.sheet, header_(G));
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  let phone = '';
  try {
    if (!code) return out_({ ok:false, error:'code' });
    const C = codesIndex_(); const hit = C.idx[code]; if (!hit) return out_({ ok:false, error:'code' });
    const isTest = truthy_(cell_(C, hit, 'test'));
    if (closed_() && !isTest) return out_({ ok:false, closed:true });
    const bound = String(cell_(C, hit, 'boundCid')), used = String(cell_(C, hit, 'usedAt'));
    if (used) return bound === cid ? out_({ ok:true, dup:'cid' }) : out_({ ok:false, dup:'code' });
    if (otpRequired_()) { if (!sessOk_(C, hit, cid, sess)) return out_({ ok:false, error:'verify' }); }
    else if (bound && bound !== cid) return out_({ ok:false, error:'device' });
    const a = p.answers || {};
    // Anonymity (v4.2): the register keeps the date only, the time taken in 5-minute bands, and no device id or browser,
    // so an answer cannot be matched to the invitation register by device, by clock time or by time taken.
    const row = [istDate_(new Date()), band_(p.durationSec)];
    G.qids.forEach(id => { const v = a[id]; row.push(Array.isArray(v) ? v.join(' | ') : (v || '')); });
    const op = a[G.open] || {}; row.push(String(op.keep || '').slice(0,2000), String(op.change || '').slice(0,2000));
    const ab = a.about || {}; row.push(ab.age || '', ab.gender || ''); if (G.years) row.push(ab.years || '');
    row.push(String(ab.name || '').slice(0,80), '', '', '');   // cid, code and browser stay blank: the register never carries the link or the device
    if (isTest) { row[0] = 'TEST ' + row[0]; sh.appendRow(row); } // a test row's answers are kept apart and never counted
    else queueAnswer_(g, row);                                   // real answers wait, then join the register in a shuffled batch
    const now = new Date().toISOString();
    setCell_(C.sh, C.col, hit.row, 'usedAt', now); if (!bound) { setCell_(C.sh, C.col, hit.row, 'boundCid', cid); setCell_(C.sh, C.col, hit.row, 'boundAt', now); }
    phone = isTest ? '' : String(cell_(C, hit, 'phone'));
    if (!isTest) sheet_(EVENTS, EHEADER).appendRow([now, cid, 'sent', '', g]);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('summary:' + g);
  // thank-you on WhatsApp, only once sending is live (never blocks the receipt)
  try { if (phone && liveSends_()) { const C2 = codesIndex_(); const h2 = C2.idx[code]; if (h2 && !String(cell_(C2, h2, 'thankedAt'))) { if (sendWA_(phone, prop_('WA_THANKS'), [greet_(h2.r, C2.col)], null, h2.r[C2.col.name])) setCell_(C2.sh, C2.col, h2.row, 'thankedAt', new Date().toISOString()); } } } catch (e) {}
  return out_({ ok:true, receipt: Utilities.getUuid().slice(0,8) });
}

/* ---------- reading the registers ---------- */
function rows_(G){
  const sh = sheet_(G.sheet, header_(G)); const col = colIndex_(sh);
  const all = sh.getLastRow() > 1 ? sh.getRange(2,1,sh.getLastRow()-1,sh.getLastColumn()).getValues() : [];
  // Sheets turns a date-only answer time into a date cell; read it back as yyyy-MM-dd (IST) so charts by day keep working
  all.forEach(r => { const v = r[col.submittedAt]; if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v)) r[col.submittedAt] = istDate_(v); });
  const rows = all.filter(r => !/^TEST /.test(String(r[col.submittedAt] || '')));  // test rows never count
  const H = header_(G), w = Math.max(sh.getLastColumn(), H.length);
  pendingAnswers_().filter(x => x.g === G.key).forEach(x => { const r = new Array(w).fill(''); H.forEach((h, k) => { if (col[h] != null) r[col[h]] = x.row[k]; }); rows.push(r); });
  return { sh, col, rows };
}

/* ---------- anonymity: answers wait, then join the register in shuffled batches ---------- */
// The sheet's version history records when each row arrived. So real answers are first held in Script properties (no history)
// and moved into the register only when at least BATCH_MIN are waiting for that group (or at the end of the day, or once the
// survey closes), each at a random position. Counts and charts include waiting answers, so the dashboard stays live.
function queueAnswer_(g, row){
  const id = PEND + Utilities.getUuid().replace(/-/g,'').slice(0,16); const s = JSON.stringify({ g, row }); const kv = {};
  for (let i = 0, k = 0; i < s.length; i += 2500, k++) kv[id + '.' + k] = s.slice(i, i + 2500);   // 2,500 characters stay under the 9 KB value limit in any script
  PropertiesService.getScriptProperties().setProperties(kv, false);
}
function pendingAnswers_(){
  const all = PropertiesService.getScriptProperties().getProperties(); const parts = {};
  Object.keys(all).forEach(k => { if (k.indexOf(PEND) !== 0) return; const m = k.match(/^(.*)\.(\d+)$/); if (!m) return; (parts[m[1]] = parts[m[1]] || [])[Number(m[2])] = all[k]; });
  return Object.keys(parts).map(id => { try { const o = JSON.parse(parts[id].join('')); return { id, keys: parts[id].map((_, i) => id + '.' + i), g: grp_(o.g), row: o.row }; } catch (e) { return null; } }).filter(Boolean);
}
function shuffle_(a){ for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
/** Every 2 hours (trigger): moves waiting answers into the register once a group has BATCH_MIN, and everything at day end or after close. */
function flushAnswers(force){
  const lock = LockService.getScriptLock(); lock.waitLock(20000); const out = { ACS: 0, SG: 0 };
  try {
    const hour = Number(Utilities.formatDate(new Date(), 'Asia/Kolkata', 'H'));
    const all = force === true || closed_() || hour >= 22;
    const P = pendingAnswers_(); const props = PropertiesService.getScriptProperties();
    Object.keys(GROUPS).forEach(g => {
      const mine = P.filter(x => x.g === g); if (!mine.length || (!all && mine.length < BATCH_MIN)) return;
      const G = GROUPS[g]; const sh = sheet_(G.sheet, header_(G));
      shuffle_(mine).forEach(x => {
        const last = sh.getLastRow(); const pos = 2 + Math.floor(Math.random() * Math.max(1, last));   // anywhere from row 2 to just after the last row
        if (pos <= last) sh.insertRowBefore(pos); const row = x.row.slice(); row[0] = "'" + row[0];   // apostrophe keeps the date as text
        sh.getRange(pos, 1, 1, row.length).setValues([row]);
        x.keys.forEach(k => props.deleteProperty(k)); out[g]++;
      });
      CacheService.getScriptCache().remove('summary:' + g);
    });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return out;
}
/** Run once (menu): makes answers already in the register unlinkable in the same way: date only, time taken in bands, no device or browser, shuffled. */
function scrubAnswers_(){
  const out = {};
  Object.keys(GROUPS).forEach(g => {
    const G = GROUPS[g]; const sh = sheet_(G.sheet, header_(G)); const col = colIndex_(sh); const last = sh.getLastRow(); out[g] = 0; if (last < 2) return;
    const rows = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
    rows.forEach(r => {
      const s = String(r[col.submittedAt] || ''); const test = /^TEST /.test(s); const t = Date.parse(s.replace(/^TEST /, ''));
      r[col.submittedAt] = (test ? 'TEST ' : '') + (isNaN(t) ? s.replace(/^TEST /, '').slice(0, 10) : istDate_(new Date(t)));
      if (col.durationSec != null) r[col.durationSec] = band_(r[col.durationSec]);
      ['cid', 'code', 'ua'].forEach(k => { if (col[k] != null) r[col[k]] = ''; });
      out[g]++;
    });
    sh.getRange(2, 1, rows.length, rows[0].length).setValues(shuffle_(rows));
    CacheService.getScriptCache().remove('summary:' + g);
  });
  SpreadsheetApp.flush();
  return out;
}
function codeStats_(g){ const C = codesIndex_(); let total = 0, used = 0; const pending = [];
  C.rows.forEach(r => { if (grp_(r[C.col.group]) !== g || !r[C.col.code] || truthy_(r[C.col.test])) return; total++; if (String(r[C.col.usedAt]||'')) used++; else pending.push(String(r[C.col.name] || r[C.col.code])); });
  return { total, used, pending }; }

/** Launch status per group: how far each person has come. Test rows are left out. */
function launch_(){
  const C = codesIndex_(); const out = {};
  Object.keys(GROUPS).forEach(g => out[g] = { total:0, withPhone:0, sent:0, failed:0, opened:0, verified:0, answered:0 });
  const has = (r, k) => C.col[k] != null && String(r[C.col[k]] || '') !== '';
  C.rows.forEach(r => {
    if (!r[C.col.code] || truthy_(r[C.col.test])) return; const s = out[grp_(r[C.col.group])];
    s.total++; if (String(r[C.col.phone]||'').replace(/\D/g,'').length >= 10) s.withPhone++;
    if (has(r,'sentAt')) s.sent++; else if (C.col.sendStatus != null && String(r[C.col.sendStatus]) === 'failed') s.failed++;
    if (has(r,'boundAt')) s.opened++; if (has(r,'verifiedAt')) s.verified++; if (has(r,'usedAt')) s.answered++;
  });
  return out;
}

function summary_(g) {
  g = grp_(g); const G = GROUPS[g]; const { col, rows } = rows_(G);
  const counts = {}; G.qids.forEach(id => counts[id] = {});
  const age = {}, gender = {}, years = {}, dayMap = {}; let comments = 0;
  rows.forEach(r => {
    G.qids.forEach(id => { const v = String(r[col[id]] || ''); if (!v) return; (G.multi[id] ? v.split(' | ') : [v]).forEach(o => { counts[id][o] = (counts[id][o] || 0) + 1; }); });
    const ag = String(r[col.age] || ''); if (ag) age[ag] = (age[ag] || 0) + 1;
    const gd = String(r[col.gender] || ''); if (gd) gender[gd] = (gender[gd] || 0) + 1;
    if (G.years) { const y = String(r[col.years] || ''); if (y) years[y] = (years[y] || 0) + 1; }
    if (String(r[col[G.openCols[0]]] || '') || String(r[col[G.openCols[1]]] || '')) comments++;
    const d = String(r[col.submittedAt] || '').slice(0,10); if (d) dayMap[d] = (dayMap[d] || 0) + 1;
  });
  const dayLabels = Object.keys(dayMap).sort(); const days = dayLabels.map(k => dayMap[k]);
  const ev = sheet_(EVENTS, EHEADER); const erows = ev.getLastRow() > 1 ? ev.getRange(2,1,ev.getLastRow()-1,5).getValues().filter(r => grp_(r[4]) === g) : [];
  const startedSet = {}, sentSet = {}; erows.forEach(r => { if (r[2] === 'start') startedSet[r[1]] = 1; if (r[2] === 'sent') sentSet[r[1]] = 1; });
  const started = Object.keys(startedSet).filter(c => !sentSet[c]).length;
  const stage = { open:{}, start:{}, q5:{}, q10:{}, q15:{}, sent:{} };
  erows.forEach(r => { const e = String(r[2]), cid = String(r[1] || ''); if (!cid) return;
    if (e === 'open') stage.open[cid] = 1; else if (e === 'start') stage.start[cid] = 1; else if (e === 'sent') stage.sent[cid] = 1;
    else if (e === 'q') { const i = Number(r[3]); if (i >= 5) stage.q5[cid] = 1; if (i >= 10) stage.q10[cid] = 1; if (i >= 15) stage.q15[cid] = 1; } });
  const funnel = {}; Object.keys(stage).forEach(k => funnel[k] = Object.keys(stage[k]).length);
  ['open','start','q5','q10','q15'].forEach(k => { funnel[k] = Math.max(funnel[k], funnel.sent); });
  const cs = codeStats_(g);
  return { g, n: rows.length, counts, age, gender, years, days, dayLabels, comments, started, funnel, memberTotal: cs.total, closed: closed_(), closeAt: closeAt_(), updated: new Date().toISOString() };
}

function council_(g) {
  g = grp_(g); const G = GROUPS[g]; const base = summary_(g); const { col, rows } = rows_(G);
  const comments = [], commitments = [], out = [];
  rows.forEach(r => {
    const a = {}; G.qids.forEach(id => { const v = String(r[col[id]] || ''); if (!v) return; a[id] = G.multi[id] ? v.split(' | ') : v; });
    if (out.length < 2000) out.push({ at: String(r[col.submittedAt]), dur: Number(r[col.durationSec]) || 0, age: String(r[col.age] || ''), gender: String(r[col.gender] || ''), years: G.years ? String(r[col.years] || '') : '', a });
    const keep = String(r[col[G.openCols[0]]] || ''), change = String(r[col[G.openCols[1]]] || '');
    if (keep || change) comments.push({ at: String(r[col.submittedAt]).slice(0,10), keep, change });
    const name = String(r[col.name] || '');
    if (name) commitments.push(g === 'SG'
      ? { name, families: '', help: String(r[col.s13] || ''), contribute: String(r[col.s11] || '') }
      : { name, families: String(r[col.q18] || ''), help: String(r[col.q16] || ''), contribute: String(r[col.q17] || '') });
  });
  const cs = codeStats_(g);
  return Object.assign(base, { ok:true, comments, commitments, pending: cs.pending, rows: out, launch: launch_() });
}

/* ---------- WhatsApp Business API via AiSensy ---------- */
function liveSends_(){ return !!prop_('WA_KEY') && (prop_('SEND_MODE') || 'dry').toLowerCase() === 'live'; }
function sendWA_(phone, campaign, params, media, name){
  const key = prop_('WA_KEY'); if (!key || !campaign || !phone) return false;
  const dest = String(phone).replace(/\D/g,''); if (dest.length < 10) return false;
  const body = { apiKey: key, campaignName: campaign, destination: dest, userName: name ? firstName_(name) : 'ACS Gurgaon', templateParams: params || [] };
  if (media) body.media = media;
  try {
    const r = UrlFetchApp.fetch(AISENSY_URL, { method:'post', contentType:'application/json', payload: JSON.stringify(body), muteHttpExceptions:true });
    return r.getResponseCode() < 300;
  } catch (e) { return false; }
}
function link_(code){ const base = prop_('APP_URL') || 'https://sam-husaini.github.io/ACS/'; return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'm=' + encodeURIComponent(code); }

/** People (not test rows) messaged by invitation or reminder in the last 24 hours: what the WhatsApp daily limit counts. */
function recentContacts_(C){
  const dayAgo = Date.now() - 24*3600*1000; let n = 0;
  C.rows.forEach(r => { if (truthy_(r[C.col.test])) return; if (['sentAt','remindedAt','reminded2At'].some(k => { const t = Date.parse(String(r[C.col[k]]||'')); return t && t > dayAgo; })) n++; });
  return n;
}
function dailyCap_(){ return Number(prop_('DAILY_CAP')) || 240; }
function istDay_(t){ return Math.floor((t + 19800000) / 86400000); }

/**
 * Invitations for one group. Rows whose note says "opted out", "STOP" or "do not contact" are never sent to. mode: 'dry' (log what would go, send nothing), 'test' (rows marked test only),
 * 'live' (real rows; refused unless SEND_MODE is "live"). Sends only to rows with a code and phone that have not been sent
 * and have not answered, up to the daily cap. Safe to run again: it carries on where it stopped.
 */
function sendInvites_(g, mode, opts){
  g = grp_(g); mode = String(mode||'dry').toLowerCase(); opts = opts || {};
  const result = { group: g, mode, attempted: 0, sent: 0, failed: 0, skipped: 0, capped: false, remaining: 0, previews: [] };
  if (['dry','test','live'].indexOf(mode) < 0) { result.error = 'mode'; return result; }
  if (mode === 'live' && (prop_('SEND_MODE') || 'dry').toLowerCase() !== 'live') { result.error = 'SEND_MODE is not "live". Set it in Script properties only after the President approves the live send.'; return result; }
  if (mode !== 'dry' && !prop_('WA_KEY')) { result.error = 'WA_KEY is not set.'; return result; }
  const campaign = prop_('WA_INVITE_' + g) || prop_('WA_INVITE'); if (mode !== 'dry' && !campaign) { result.error = 'WA_INVITE_' + g + ' is not set.'; return result; }
  const mediaUrl = prop_('INVITE_MEDIA_URL');
  const video = prop_('VIDEO_URL'); if (!video && !mediaUrl) { result.error = 'Set VIDEO_URL (text invitations) or INVITE_MEDIA_URL (video invitations).'; return result; }
  const C = codesIndex_(); const log = sheet_(SENDLOG, LHEADER); const logRows = [];
  let budget = mode === 'live' ? Math.max(0, dailyCap_() - recentContacts_(C)) : 1e9; const deadline = Math.min(Date.now() + (opts.maxMs || 270000), T0 + RUN_LIMIT_MS);
  // Save as we go: if Apps Script ever stops the run, every message already sent is on the sheet, so a re-run never repeats it.
  const save = () => { if (logRows.length) { log.getRange(log.getLastRow() + 1, 1, logRows.length, LHEADER.length).setValues(logRows); logRows.length = 0; } SpreadsheetApp.flush(); };
  // One invitation per phone: a real phone already invited in either group, or met earlier in this run, is not sent again.
  // Test rows are kept apart (keyed by group) so the President can receive one test of each version.
  const pkey = (r, ph) => (truthy_(r[C.col.test]) ? 'test|' + grp_(r[C.col.group]) + '|' : '') + ph;
  const invited = {}; C.rows.forEach(r => { const ph = String(r[C.col.phone]||'').replace(/\D/g,''); if (ph && String(r[C.col.sentAt]||'')) invited[pkey(r, ph)] = 1; });
  C.rows.forEach((r, i) => {
    const code = String(r[C.col.code]||''); if (!code || grp_(r[C.col.group]) !== g) return;
    const isTest = truthy_(r[C.col.test]);
    if ((mode === 'test') !== isTest) return;  // dry and live: real rows only; test: test rows only
    if (String(r[C.col.sentAt]||'') || String(r[C.col.usedAt]||'')) { result.skipped++; return; }
    if (/opt.?out|stop|do not contact/i.test(String(r[C.col.note]||''))) { result.skipped++; return; } // honour opt-outs written in the note column
    if (opts.optedInOnly && !/opted.?in/i.test(String(r[C.col.note]||''))) return; // Sunday: only those who opted in; the rest wait for the next run
    const phone = String(r[C.col.phone]||'').replace(/\D/g,''); if (phone.length < 10) { result.skipped++; return; }
    if (invited[pkey(r, phone)]) { result.skipped++; result.duplicates = (result.duplicates || 0) + 1; if (mode !== 'dry') { setCell_(C.sh, C.col, i+2, 'sendStatus', 'not sent: phone already invited'); } return; }
    invited[pkey(r, phone)] = 1;
    if (budget <= 0 || Date.now() > deadline) { result.capped = true; result.remaining++; return; }
    const params = mediaUrl ? [greet_(r, C.col), link_(code)] : [greet_(r, C.col), video, link_(code)];
    result.attempted++; budget--;
    if (mode === 'dry') {
      if (result.previews.length < 5) result.previews.push({ code, to: maskPhone_(phone), params });
      logRows.push([new Date().toISOString(), code, g, 'dry', campaign || '(not set)', 'dry-run', params.join(' | ')]);
      return;
    }
    const media = mediaUrl ? { url: mediaUrl, filename: (mediaUrl.split('?')[0].split('/').pop() || 'ACS.mp4') } : null;
    const ok = sendWA_(phone, campaign, params, media, r[C.col.name]);
    const now = new Date().toISOString();
    if (ok) { result.sent++; setCell_(C.sh, C.col, i+2, 'sentAt', now); setCell_(C.sh, C.col, i+2, 'sendStatus', 'sent'); setCell_(C.sh, C.col, i+2, 'sendError', ''); }
    else { result.failed++; setCell_(C.sh, C.col, i+2, 'sendStatus', 'failed'); setCell_(C.sh, C.col, i+2, 'sendError', 'AiSensy refused or unreachable at ' + now); }
    logRows.push([now, code, g, mode, campaign, ok ? 'sent' : 'failed', '']);
    if ((result.sent + result.failed) % 10 === 0) save();
  });
  save();
  return result;
}

/**
 * Daily at 10:00 IST (installTriggers), live mode only. First reminder REMIND_AFTER_DAYS calendar days after the invitation;
 * a last call on the closing day to those reminded once. Shares the daily cap with invitations: anyone it cannot reach today
 * is reached tomorrow. Returns counts.
 */
function dailyReminders(){
  const out = { reminded: 0, lastCall: 0, deferred: 0, more: 0 };
  if (closed_() || !liveSends_()) return out;
  const C = codesIndex_(); const now = Date.now(); const today = istDay_(now);
  const lastCall = today === istDay_(Date.parse(closeAt_()) - 1);  // the closing day, in IST
  const after = Number(prop_('REMIND_AFTER_DAYS')) || 2;
  let budget = Math.max(0, dailyCap_() - recentContacts_(C)); const seenPhone = {};
  C.rows.forEach((r,i) => {
    const code = String(r[C.col.code]||''), phone = String(r[C.col.phone]||''), sent = String(r[C.col.sentAt]||''); if (!code || !phone || !sent || truthy_(r[C.col.test])) return;
    if (String(r[C.col.usedAt]||'') || /opt.?out|stop|do not contact/i.test(String(r[C.col.note]||''))) return;
    const r1 = String(r[C.col.remindedAt]||''), r2 = String(r[C.col.reminded2At]||'');
    const due1 = !r1 && today - istDay_(Date.parse(sent)) >= after;
    const due2 = lastCall && r1 && !r2 && istDay_(Date.parse(r1)) < today;
    if (!due1 && !due2) return;
    const ph = phone.replace(/\D/g,''); if (seenPhone[ph]) return; seenPhone[ph] = 1; // one reminder per phone per day
    if (budget <= 0) { out.deferred++; return; }
    if (Date.now() > T0 + RUN_LIMIT_MS) { out.more++; return; }  // out of time: the follow-up run a minute later picks these up
    if (sendWA_(phone, prop_('WA_REMIND'), [greet_(r, C.col), link_(code)], null, r[C.col.name])) { budget--; setCell_(C.sh, C.col, i+2, due1 ? 'remindedAt' : 'reminded2At', new Date().toISOString()); due1 ? out.reminded++ : out.lastCall++; if ((out.reminded + out.lastCall) % 10 === 0) SpreadsheetApp.flush(); }
  });
  SpreadsheetApp.flush();
  if (out.more) ScriptApp.newTrigger('dailyRemindersMore').timeBased().after(60 * 1000).create();
  return out;
}
/** One-off follow-up when the day's reminders did not fit in one run. Rows already reminded today are skipped, so nobody gets two. */
function dailyRemindersMore(){
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'dailyRemindersMore') ScriptApp.deleteTrigger(t); });
  return dailyReminders();
}
/** Nightly at 21:00 IST: a one-line digest to SAM. */
function nightlyDigest(){
  const to = prop_('DIGEST_TO'); if (!to || !liveSends_()) return;
  const a = summary_('ACS'), s = summary_('SG'); const ca = codeStats_('ACS'), cs = codeStats_('SG');
  const today = new Date().toISOString().slice(0,10); const ta = a.dayLabels.indexOf(today) >= 0 ? a.days[a.dayLabels.indexOf(today)] : 0, ts = s.dayLabels.indexOf(today) >= 0 ? s.days[s.dayLabels.indexOf(today)] : 0;
  sendWA_(to, prop_('WA_DIGEST'), [String(a.n) + ' of ' + ca.total + ' (+' + ta + ' today)', String(s.n) + ' of ' + cs.total + ' (+' + ts + ' today)']);
}
function installTriggers(){
  ScriptApp.getProjectTriggers().forEach(t => { if (['dailyReminders','dailyRemindersMore','nightlyDigest','flushAnswers'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('flushAnswers').timeBased().everyHours(2).create();
  ScriptApp.newTrigger('dailyReminders').timeBased().everyDays(1).atHour(10).inTimezone('Asia/Kolkata').create();
  ScriptApp.newTrigger('nightlyDigest').timeBased().everyDays(1).atHour(21).inTimezone('Asia/Kolkata').create();
}

/* ---------- Roster: import, codes, links ---------- */
/** Puts a phone number in international digits without +. Indian mobiles may come as 10 digits, 0 + 10, 91 + 10 or +91 …. */
function normPhone_(raw){
  let s = String(raw == null ? '' : raw).trim(); if (!s) return { ok:false, why:'no phone' };
  if (/e\+/i.test(s)) s = Number(s).toFixed(0);                // a number Sheets turned into 9.19E+11
  let plus = /^\+/.test(s); let d = s.replace(/\D/g,'');
  if (/^00/.test(d)) { d = d.slice(2); plus = true; }
  if (d.length === 10 && /^[6-9]/.test(d)) return { ok:true, phone: '91' + d };
  if (d.length === 11 && /^0[6-9]/.test(d)) return { ok:true, phone: '91' + d.slice(1) };
  if (d.length === 12 && /^91[6-9]/.test(d)) return { ok:true, phone: d };
  if (plus && !/^91/.test(d) && d.length >= 8 && d.length <= 15) return { ok:true, phone: d, intl: true };
  return { ok:false, why:'not a valid mobile number' };
}
function normGroup_(raw){
  const s = String(raw||'').trim().toLowerCase();
  if (/^(acs|acs members?|members?|acs member)$/.test(s)) return 'ACS';
  if (/^(sg|shia|shia group|shia community|community|attendees?|non-?members?)/.test(s)) return 'SG';
  return '';
}
function newCode_(g){ const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 8; i++) s += al[randInt_(al.length)]; return (g === 'SG' ? 'SG-' : 'ACS-') + s; }

/**
 * Reads the Import sheet (name | phone | group | test) and merges it into Codes.
 * An existing link is kept when the same phone is already in the same group, or when the same name is there without a phone.
 * Anyone on the members' list is taken out of the community list (members get the members' survey only).
 * Two different names on one phone in the same group both get links (families share phones); the result column says so.
 * Writes a result on every Import row and returns the counts.
 */
function importRoster_(){
  const im = sheet_(IMPORT, IHEADER); const last = im.getLastRow(); const res = { added:0, updated:0, unchanged:0, rejected:0, movedToMembers:0, sharedPhone:0 };
  if (last < 2) return res;
  const icol = colIndex_(im); const rows = im.getRange(2,1,last-1,im.getLastColumn()).getValues();
  const C = codesIndex_(); const col = C.col; const seen = {}; Object.keys(C.idx).forEach(k => seen[k] = 1);
  const byPhone = {}, byName = {}; // key: group|phone, group|name  -> sheet row number
  const memberPhones = {}; const known = {}; // sheet row number -> { name, phone, code }, for rows on the sheet and rows added in this run
  C.rows.forEach((r,i) => { const g = grp_(r[col.group]); const ph = String(r[col.phone]||'').replace(/\D/g,''); const nm = String(r[col.name]||'').trim().toLowerCase();
    known[i+2] = { name: nm, phone: ph, code: String(r[col.code]||'') };
    if (ph) { (byPhone[g + '|' + ph] = byPhone[g + '|' + ph] || []).push(i+2); if (g === 'ACS') memberPhones[ph] = 1; }
    if (nm) byName[g + '|' + nm] = i+2; });
  // members' phones in this import count too, whatever the row order
  rows.forEach(r => { if (normGroup_(r[icol.group]) === 'ACS') { const p = normPhone_(r[icol.phone]); if (p.ok) memberPhones[p.phone] = 1; } });
  const results = []; const appends = [];
  rows.forEach(r => {
    const name = String(r[icol.name]||'').trim(); const g = normGroup_(r[icol.group]); const p = normPhone_(r[icol.phone]); const test = truthy_(r[icol.test]); const greeting = icol.greeting == null ? '' : String(r[icol.greeting]||'').trim();
    if (!name && !String(r[icol.phone]||'').trim()) { results.push(['']); return; }
    if (!name) { res.rejected++; results.push(['rejected: no name']); return; }
    if (!g) { res.rejected++; results.push(['rejected: group must be ACS or SG']); return; }
    if (!p.ok) { res.rejected++; results.push(['rejected: ' + p.why]); return; }
    if (g === 'SG' && memberPhones[p.phone] && !test) { res.movedToMembers++; results.push(['skipped: this phone is on the members\' list']); return; }
    const nk = g + '|' + name.toLowerCase(); const pk = g + '|' + p.phone;
    const samePhone = (byPhone[pk] || []).filter(rn => known[rn].name === name.toLowerCase());
    if (samePhone.length) { const rn0 = samePhone[0]; if (rn0 <= C.rows.length + 1 && greeting && col.greeting != null) C.sh.getRange(rn0, col.greeting+1).setValue(greeting);
      res.unchanged++; results.push(['already there: ' + known[rn0].code]); return; }
    const nameRow = byName[nk];
    if (nameRow && nameRow <= C.rows.length + 1 && !known[nameRow].phone) { // an older link held by name only (rows added in this run always have a phone)
      C.sh.getRange(nameRow, col.phone+1).setValue("'" + p.phone); if (greeting && col.greeting != null) C.sh.getRange(nameRow, col.greeting+1).setValue(greeting); if (test) setCell_(C.sh, col, nameRow, 'test', true);
      known[nameRow].phone = p.phone; (byPhone[pk] = byPhone[pk] || []).push(nameRow); res.updated++;
      results.push(['phone added to existing link ' + known[nameRow].code]); return;
    }
    const shared = (byPhone[pk] || []).length > 0; if (shared) res.sharedPhone++;
    let code; do { code = newCode_(g); } while (seen[code]); seen[code] = 1;
    const row = CHEADER.map(h => h === 'code' ? code : h === 'name' ? name : h === 'phone' ? "'" + p.phone : h === 'group' ? g : h === 'test' ? (test ? true : '') : h === 'greeting' ? greeting : h === 'note' ? (p.intl ? 'international number' : '') : '');
    appends.push(row); const rn = C.rows.length + 1 + appends.length; known[rn] = { name: name.toLowerCase(), phone: p.phone, code };
    (byPhone[pk] = byPhone[pk] || []).push(rn); byName[nk] = rn; if (g === 'ACS') memberPhones[p.phone] = 1;
    res.added++; results.push(['added ' + code + (shared ? ' (shares a phone with another person in this group)' : '') + (p.intl ? ' (international number)' : '')]);
  });
  if (appends.length) C.sh.getRange(C.rows.length + 2, 1, appends.length, CHEADER.length).setValues(appends);
  im.getRange(2, icol.result + 1, results.length, 1).setValues(results);
  return res;
}

/**
 * Starts the roster afresh: renames the Codes sheet to "Codes archive <date>" so the next import builds new links from the
 * Import sheet alone. Refuses once any real invitation has been sent, so a live link can never be orphaned.
 */
function archiveCodes_(){
  const ss = ss_(); const sh = ss.getSheetByName(CODES); if (!sh) return { archived: 0 };
  const C = codesIndex_(); const sent = C.rows.filter(r => !truthy_(r[C.col.test]) && String(r[C.col.sentAt]||'')).length;
  if (sent) return { error: sent + ' invitation(s) have already been sent from this sheet, so nothing was archived.' };
  let name = 'Codes archive ' + new Date().toISOString().slice(0,10); let k = 2; while (ss.getSheetByName(name)) name = 'Codes archive ' + new Date().toISOString().slice(0,10) + ' (' + (k++) + ')';
  sh.setName(name); return { archived: C.rows.filter(r => r[C.col.code]).length, name };
}

/** Fills blank codes on the Codes sheet. Group column decides the prefix (blank = ACS). */
function makeCodes() {
  const C = codesIndex_(); const sh = C.sh, col = C.col; const seen = {}; Object.keys(C.idx).forEach(k => seen[k] = 1);
  C.rows.forEach((r,i) => { if (r[col.code] || !(r[col.name] || r[col.phone])) return; let c; do { c = newCode_(grp_(r[col.group])); } while (seen[c]); seen[c] = 1; sh.getRange(i+2, col.code+1).setValue(c); });
}
/** Writes a Links sheet: name, phone, group, personal link, click-to-chat URL (for manual sending if ever needed). */
function writeLinks(){
  const C = codesIndex_(); const ss = ss_(); let d = ss.getSheetByName('Links'); if (!d) d = ss.insertSheet('Links'); d.clear();
  const out = [['name','phone','group','link','whatsapp']];
  C.rows.forEach(r => { const code = String(r[C.col.code]||''); if (!code) return; const ph = String(r[C.col.phone]||'').replace(/\D/g,''); const link = link_(code);
    out.push([r[C.col.name], ph, grp_(r[C.col.group]), link, ph ? 'https://wa.me/' + ph + '?text=' + encodeURIComponent(link) : '']); });
  d.getRange(1,1,out.length,5).setValues(out); d.setFrozenRows(1);
}

/** Writes the Status sheet: launch progress per group, settings in force. */
function refreshStatus(){
  const L = launch_(); const ss = ss_(); let d = ss.getSheetByName('Status'); if (!d) d = ss.insertSheet('Status'); d.clear();
  const out = [['ACS Surveys 2026: launch status', '', ''], ['Refreshed', new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' }), ''],
    ['Closes', closeAt_(), ''], ['Sending mode', prop_('SEND_MODE') || 'dry', ''], ['OTP mode', prop_('OTP_MODE') || 'aisensy', ''], ['', '', ''],
    ['', 'ACS Members', 'Shia Community']];
  [['Invited (rows)','total'],['With a valid phone','withPhone'],['Invitation sent','sent'],['Invitation failed','failed'],['Opened the link','opened'],['Verified by OTP','verified'],['Answered','answered']]
    .forEach(([l,k]) => out.push([l, L.ACS[k], L.SG[k]]));
  out.push(['Response rate', L.ACS.total ? Math.round(L.ACS.answered / L.ACS.total * 100) + '%' : '', L.SG.total ? Math.round(L.SG.answered / L.SG.total * 100) + '%' : '']);
  d.getRange(1,1,out.length,3).setValues(out); d.getRange(1,1).setFontWeight('bold'); d.setColumnWidth(1, 240);
}

/* ---------- menu (wrappers around the functions above; each asks before it does anything that reaches a phone) ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('ACS Survey')
    .addItem('0. Start fresh: archive the old links (before the first import only)', 'menuArchive')
    .addItem('1. Import roster from the Import sheet', 'menuImport')
    .addItem('2. Dry run: preview invitations (sends nothing)', 'menuDryRun')
    .addItem('3. Send invitations to TEST rows only', 'menuSendTest')
    .addItem('4. Send invitations LIVE (needs SEND_MODE=live)', 'menuSendLive')
    .addSeparator()
    .addItem('Refresh launch status', 'refreshStatus')
    .addItem('Refresh dashboard', 'refreshDashboard')
    .addItem('Write Links sheet', 'writeLinks')
    .addItem('Install daily reminders and digest', 'installTriggers')
    .addSeparator()
    .addItem('Make answers already in unlinkable (run once)', 'menuScrub')
    .addToUi();
}
function askGroup_(ui, title){
  const r = ui.prompt(title, 'Type ACS for members or SG for the Shia Community list.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return ''; const g = String(r.getResponseText()).trim().toUpperCase(); return GROUPS[g] ? g : '';
}
function report_(r){ return r.error ? 'Stopped: ' + r.error : (r.mode === 'dry' ? 'Would send ' : 'Sent ') + (r.mode === 'dry' ? r.attempted : r.sent) + ', failed ' + r.failed + ', skipped ' + r.skipped + (r.duplicates ? ' (of which ' + r.duplicates + ' because the phone was already invited)' : '') + (r.capped ? ', left for later (cap or time) ' + r.remaining + '. Run this menu again to send the rest; nobody is sent twice' : '') + '.' + (r.previews.length ? '\n\nFirst message: ' + r.previews[0].to + '\n' + r.previews[0].params.join('\n') : ''); }
function menuArchive(){ const ui = SpreadsheetApp.getUi(); if (ui.alert('Archive the old links?', 'The Codes sheet is renamed to an archive and the next import makes new personal links for everyone on the Import sheet. Do this once, before the first import, and never after invitations have gone out.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return; const r = archiveCodes_(); ui.alert('Archive', r.error ? 'Stopped: ' + r.error : 'Archived ' + r.archived + ' old links as "' + (r.name || 'nothing to archive') + '". Now run 1. Import roster.', ui.ButtonSet.OK); }
function menuImport(){ const ui = SpreadsheetApp.getUi(); const r = importRoster_(); ui.alert('Import done', 'Added ' + r.added + ', phone filled on existing ' + r.updated + ', already there ' + r.unchanged + ', rejected ' + r.rejected + ', members removed from the community list ' + r.movedToMembers + ', shared phones ' + r.sharedPhone + '.\nSee the result column in Import.', ui.ButtonSet.OK); refreshStatus(); }
function menuDryRun(){ const ui = SpreadsheetApp.getUi(); const g = askGroup_(ui, 'Dry run for which group?'); if (!g) return; ui.alert('Dry run, ' + g, report_(sendInvites_(g, 'dry')) + '\n\nEvery message is listed in SendLog.', ui.ButtonSet.OK); }
function menuSendTest(){ const ui = SpreadsheetApp.getUi(); const g = askGroup_(ui, 'Send to TEST rows of which group?'); if (!g) return; ui.alert('Test send, ' + g, report_(sendInvites_(g, 'test')), ui.ButtonSet.OK); refreshStatus(); }
function menuScrub(){ const ui = SpreadsheetApp.getUi(); if (ui.alert('Make answers unlinkable?', 'Every answer row keeps its answers but loses its time of day, device id and browser; time taken is rounded to 5 minutes and the rows are shuffled. This cannot be undone.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return; const r = scrubAnswers_(); ui.alert('Done', 'Members: ' + r.ACS + ' rows. Community: ' + r.SG + ' rows.', ui.ButtonSet.OK); }
function menuSendLive(){
  const ui = SpreadsheetApp.getUi(); const g = askGroup_(ui, 'LIVE send: which group?'); if (!g) return;
  const opts = {};
  if (g === 'SG') { const b = ui.alert('Who in the community list?', 'YES: only rows with "opted in" in the note column.\nNO: everyone not yet invited.', ui.ButtonSet.YES_NO_CANCEL); if (b === ui.Button.CANCEL) return; opts.optedInOnly = b === ui.Button.YES; }
  const dry = sendInvites_(g, 'dry', opts); if (dry.error) { ui.alert(dry.error); return; }
  const r = ui.prompt('LIVE send to real people', 'This sends ' + dry.attempted + ' WhatsApp invitations to the ' + GROUPS[g].label + ' list (up to the daily cap). It cannot be recalled. Type SEND ' + g + ' to go ahead.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || String(r.getResponseText()).trim() !== 'SEND ' + g) { ui.alert('Nothing was sent.'); return; }
  ui.alert('Live send, ' + g, report_(sendInvites_(g, 'live', opts)), ui.ButtonSet.OK); refreshStatus();
}

/** Writes the Dashboard sheet: both groups, counts and shares per question. */
function refreshDashboard() {
  const ss = ss_(); let d = ss.getSheetByName('Dashboard'); if (!d) d = ss.insertSheet('Dashboard'); d.clear();
  const out = [['ACS Surveys 2026: Council dashboard', '', '', ''], ['Refreshed', new Date().toLocaleString('en-GB'), '', ''], ['', '', '', '']];
  ['ACS','SG'].forEach(g => {
    const G = GROUPS[g]; const { col, rows } = rows_(G); const cs = codeStats_(g);
    out.push([G.label, '', '', '']);
    out.push(['Responses', rows.length, cs.total ? 'of ' + cs.total + ' invited' : '', cs.total ? Math.round(rows.length/cs.total*100) + '%' : '']);
    const satKey = g === 'SG' ? 's03' : 'q01'; const SATW = {'Very satisfied':100,'Satisfied':75,'Neither':50,'Dissatisfied':25,'Very dissatisfied':0};
    let sat = 0, satN = 0; rows.forEach(r => { const w = SATW[String(r[col[satKey]])]; if (w != null) { sat += w; satN++; } });
    out.push(['Satisfaction index (0 to 100)', satN ? Math.round(sat/satN) : '', '', '']);
    out.push(['', '', '', '']);
    G.qids.forEach(id => {
      const counts = {}; let answered = 0;
      rows.forEach(r => { const v = String(r[col[id]] || ''); if (!v) return; answered++; (G.multi[id] ? v.split(' | ') : [v]).forEach(o => counts[o] = (counts[o] || 0) + 1); });
      out.push([id, 'Count', G.multi[id] ? 'Share of all responses' : 'Share of those who answered', '']);
      const denom = G.multi[id] ? Math.max(1, rows.length) : Math.max(1, answered);
      Object.keys(counts).sort((a,b) => counts[b] - counts[a]).forEach(o => out.push([o, counts[o], Math.round(counts[o]/denom*100) + '%', '']));
      out.push(['', '', '', '']);
    });
    out.push(['', '', '', '']);
  });
  d.getRange(1,1,out.length,4).setValues(out);
  d.getRange(1,1).setFontSize(14).setFontWeight('bold'); d.setColumnWidth(1, 320); d.setFrozenRows(1);
}
