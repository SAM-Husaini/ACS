'use strict';
/* The Council page: when the land can be paid for, how sure that is, and whom to call next. Built for a phone, one question to a screen. */
const CFG = window.MARKAZ, C = Object.assign({ land: 14, rise: 0, ijaza: false, foreign: false, rates: {} }, store.get('markaz-council')); C.land = Math.min(24, C.land);
let KEY = store.get('markaz-key') || '', D = null, now = 0, Q = '', busy = false, tab = 'forecast', part = {}, F = null, WHAT = null;
const H = 31, cr = n => n >= CR ? '₹' + trim(n / CR, 2) + ' Cr' : n >= L ? '₹' + trim(n / L, 1) + ' L' : inr(n), mm = k => mName(ym(k)), add = q => q.reduce((t, x) => t + x.a, 0), plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + 's'}`;

// start: opening assumption. For own gifts it gives way to the community's record as first dates pass.
const R = [
  { k: 'paid', g: 'Primary Pledge: they contribute', t: 'Paid', s: 'In the account', r: 100, fix: 1 },
  { k: 'token', g: 'Primary Pledge: they contribute', t: 'First payment made', s: 'The rest of a gift that has started to arrive', r: 85 },
  { k: 'certain', g: 'Primary Pledge: they contribute', t: 'Certain', s: 'Said they are certain', r: 65 },
  { k: 'likely', g: 'Primary Pledge: they contribute', t: 'Expects to', s: 'Said they expect to', r: 45 },
  { k: 'hope', g: 'Primary Pledge: they contribute', t: 'Hopes to', s: 'Depends on other things', r: 20 },
  { k: 'late', g: 'Primary Pledge: they contribute', t: 'Late', s: 'The month has passed and it has not come', r: 15 },
  { k: 'agreed', g: 'Secondary Pledge: they bring in', t: 'They have agreed', s: 'Told to us second-hand', r: 35 },
  { k: 'spoken', g: 'Secondary Pledge: they bring in', t: 'Spoken to', s: 'No answer yet', r: 15 },
  { k: 'idea', g: 'Secondary Pledge: they bring in', t: 'Not asked yet', s: 'Someone in mind', r: 5 }];
const NEXT = { late: 'likely', token: 'paid', certain: 'token', likely: 'certain', hope: 'likely', agreed: 'certain', spoken: 'agreed', idea: 'spoken' };
const ACT = { late: 'Ask gently whether the date should move', token: 'Thank them and confirm the next date', certain: 'Invite the first payment', likely: 'President calls to firm up the date', hope: 'Ask what it depends on', agreed: 'Secretary confirms with the donor', spoken: 'Offer to join the conversation', idea: 'Agree who will ask, and when' };
const STAGE = { 'They have agreed': 'agreed', 'I have spoken to them': 'spoken', 'I have not asked yet': 'idea' };

/** Splits every pledge into money received, promises still open (each with the months it is expected in), and money that is late. */
let P = [], cash = 0;
const hold = (kind, foreign) => [kind === 'khums' ? 'khums' : '', foreign ? 'foreign' : ''].filter(Boolean);
const counts = x => !(x.held.includes('khums') && !C.ijaza) && !(x.held.includes('foreign') && !C.foreign);
function read() {
  P = []; cash = D.cash; const seen = { certain: [0, 0], likely: [0, 0], hope: [0, 0], token: [0, 0] }, tell = (k, v) => { seen[k][0]++; seen[k][1] += v; };
  for (const p of D.pledges) {
    if (p.check || p.ask) continue; const held = hold(p.kind, p.foreign); if (p.paid && !counts({ held })) cash -= p.paid;
    if (p.a) {
      const each = p.a / p.n, first = mk(p.start), months = [], late = []; let left = p.paid;
      for (let j = 0; j < p.n; j++) { const got = Math.min(each, left); left -= got; if (each - got > .5) (first + j < now ? late : months).push([first + j < now ? now + 6 : Math.max(now + 1, first + j), each - got]); }
      const due = Math.min(p.n, Math.max(0, now - first)) * each;                 // whole months already past
      if (due && !held.length) { tell(p.sure, Math.min(1, p.paid / due)); if (p.paid && due > each) tell('token', Math.min(1, p.paid / due)); }
      const put = (k, m) => m.length && P.push({ p, k, a: m.reduce((t, x) => t + x[1], 0), months: m, held });
      if (p.paid) P.push({ p, k: 'paid', a: Math.min(p.paid, p.a), months: [], held });
      put(p.paid ? 'token' : p.sure, months); put('late', late);
    }
    let came = p.via;                                                              // money that others have already sent is taken off what they are still expected to send
    for (const s of p.srcs) { const a = s.a - Math.min(s.a, came); came -= s.a - a; if (a) P.push({ p, src: s, k: STAGE[s.stage], a, months: [[Math.max(now + 1, mk(s.by)), a]], held: hold('', /Foreign|not sure|abroad/.test(s.passport)) }); }
  }
  // the opening guess counts as much as 12 people's record (8 for what we hear second-hand); after that the community's own record decides
  for (const r of R) { const s = seen[r.k]; r.b = Forecast.belief((C.rates[r.k] == null ? r.r : C.rates[r.k]) / 100, r.g === 'Primary Pledge: they contribute' ? 12 : 8, s ? s[0] : 0, s ? s[1] : 0); r.now = Math.round(r.b.mean * 100); r.seen = s ? s[0] : 0; }
}
const rate = k => k === 'paid' ? 1 : R.find(r => r.k === k).b.mean;
const price = i => 5 * CR * Math.pow(1 + C.rise / 100, i / 12) * 1.07 + 50000;   // land at the price in that month, 7% stamp duty, registration fee

/** A thousand futures. `twist` changes the question: other beliefs, later money, or some gifts not counted. Nobody is ever taken off the list, so that every future stays comparable. */
function futures(twist = {}) {
  const count = twist.counts || counts, shift = twist.shift || 0, lost = twist.lost || new Set(), beliefs = {};
  for (const r of R) if (r.k !== 'paid') beliefs[r.k] = twist.points && r.k !== 'late' ? Forecast.belief(rate(r.k) + twist.points, 1e4) : twist.points === 0 ? Forecast.belief(rate(r.k), 1e4) : r.b;
  const open = P.filter(x => x.k !== 'paid').map((x, i) => { const on = count(x) && !lost.has(x); return { who: x.src ? 's' + i : x.p.id, k: x.k, a: on ? x.a : 0, months: x.months.map(([m, a]) => [m + shift, on ? a : 0]) }; });
  return Forecast.run({ open, beliefs, have: FUND + cash + (twist.cash || 0), now, H });
}
const when = f => { for (let i = 1; i < H; i++) if (f.chance(i, price(i)) >= .8) return i; return -1; };
const pct = v => v > .985 ? '&gt;98%' : v < .015 ? '&lt;2%' : Math.round(v * 100) + '%';

const wa = (p, t) => `https://wa.me/${p.mobile}?text=${encodeURIComponent(t)}`, first = p => String(p.name || '').trim().split(' ')[0];
const who = p => esc(p.name), row = (a, b, wide) => `<div class="row${wide ? ' wide' : ''}"><div>${a}</div>${b ? `<div class="do">${b}</div>` : ''}</div>`;
const list = (q, f, none) => q.length ? q.map(f).join('') : `<p class="none">${none}</p>`;

/* ---------- the four tabs ---------- */
const TABS = { forecast: ['Forecast', 'M4 19h16M5 15l4.500-4.500 3.500 3L19.500 7M15 7h4.500v4.500'], calls: ['Calls', 'M7 4h3l1.500 4-2 1.500a10 10 0 0 0 5 5l1.500-2 4 1.500v3a2 2 0 0 1-2 2A14.500 14.500 0 0 1 5 6a2 2 0 0 1 2-2z'], due: ['Due', 'M5 6.500h14V20H5zM5 10.500h14M9 4v4M15 4v4'], people: ['People', 'M9 11a3.300 3.300 0 1 0 0-6.600A3.300 3.300 0 0 0 9 11zM3 20q0-6 6-6t6 6M16 5q3 .5 3 3t-3 3M17.500 14.500q3.500 1 3.500 5.500'] };
const LINES = [[100 * L, 1], [50 * L, 4], [25 * L, 10], [10 * L, 20], [5 * L, 30], [2 * L, 50]];
const own = () => D.pledges.filter(p => !p.check && !p.ask && p.a), toCheck = () => D.pledges.filter(p => p.ask || p.check || p.confirm).sort((a, b) => !!b.ask - !!a.ask || !!b.from - !!a.from), unthanked = () => D.pledges.filter(p => !p.check && !p.thanked), late = () => P.filter(x => x.k === 'late' && counts(x)), soon = () => P.filter(x => !x.src && x.k !== 'late' && x.months.length && x.months[0][0] <= now + 2).sort((a, b) => a.months[0][0] - b.months[0][0]);
/** What a person has pledged, in a few words. Someone may make only Secondary Pledge. */
const brings = p => p.srcs.reduce((a, x) => a + x.a, 0), pledged = (p, none) => p.a ? cr(p.a) : brings(p) ? cr(brings(p)) + ' to bring in' : none;
const tell = p => D.office ? p : '';
const WHY = ['Money is tight', 'Needs more time', 'Wants to give more', 'Entered by mistake', 'Has a concern about the project', 'Would rather not say'];
const day = s => { const d = new Date(Date.parse(s) + 19800000); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; }, waited = p => { const n = p.since ? Math.floor((Date.parse(D.at) - Date.parse(p.since)) / 86400000) : 0; return n > 0 ? ` Waiting ${plural(n, 'day')}.` : ''; };
let ASKING = null;   // the request whose call has just ended, and what was decided
/** Why a pledge is waiting, and the two ways the call can end. */
const WAITS = p => p.ask ? ['Asks to withdraw. Call first. If they still wish to, withdraw it: we may not refuse. Until then it stays in the public total, and out of this forecast.', 'Withdraw it', 'keep', 'They will stay']
  : p.from ? [`Asks to change ${p.from.id}, which now says ${p.from.a ? rs(p.from.a) : 'no money of their own'}. It changes only when you confirm.`, 'Make the change', 'remove', 'Keep the old one']
    : [p.check ? 'This email is already on several pledges. Check that this is a different person.' : p.kind === 'unsure' ? 'Asked for guidance on what kind of money to give.' : 'A large Primary or Secondary Pledge.', 'Confirm', 'remove', 'Remove'];

/** A link's name as people say it: "ladies-wing-4c81e" is the Ladies wing. */
const group = k => { const t = k.replace(/-[0-9a-f]{5}$/, '').replace(/-/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const VIEWS = {
  forecast: [['In all', () => { const a = F.all, top = Math.max(10 * CR, a.high), p = add(own()), loans = add(own().filter(x => x.kind === 'loan')), out = add(P.filter(x => !counts(x))), big = own().filter(x => x.confirm); const b = (t, v, s, c = '') => `<div class="lad ${c}"><span>${t}<b>${cr(v)}</b></span><i style="--v:${Math.min(100, v / top * 100)}"></i>${s ? `<small>${s}</small>` : ''}</div>`;
      return `<h2>Of ₹10 crore, expect ${cr(a.low)} to ${cr(a.high)}</h2>${b('Primary Pledge: they contribute', p + FUND, `${plural(own().length, 'person', 'people')}${loans ? `, ${cr(loans)} of it Qarz-e-Hasana` : ''}, and the Building Fund`, 'pale')}${b('Secondary Pledge: they bring in', add(P.filter(x => x.src)), 'From family, friends and others they will ask', 'pale')}${b('Likely', a.mid, 'As likely to be more as less')}${b('Safe to plan on', a.safe, '8 in 10 futures do better', 'gold')}${b('In hand', FUND + cash, `${cr(FUND)} Building Fund, ${cr(cash)} received${late().length ? `. ${cr(add(late()))} is late` : ''}`, 'dark')}${out ? `<p class="fine">${cr(out)} is left out: Khums awaiting the ijaza, or foreign gifts awaiting the CA.</p>` : ''}${big.length ? `<p class="fine">The public page shows ${cr(add(big))} less. ${big.length > 1 ? `${big.length} pledges join` : 'One pledge joins'} it only after your call, under Calls, To confirm.</p>` : ''}<table class="t"><caption>In hand by</caption><thead><tr><th>Month</th><th>Low</th><th>Likely</th><th>High</th></tr></thead><tbody>${[6, 12, 18, 24].map(i => `<tr><th>${mm(now + i)}</th><td>${cr(F.at[i].low)}</td><td><b>${cr(F.at[i].mid)}</b></td><td>${cr(F.at[i].high)}</td></tr>`).join('')}</tbody></table>`; }],
    ['The land', () => `<div id="land-says">${landSays()}</div><svg id="chart" role="img" aria-label="Money in hand by month, as a low, likely and high figure, against the price of the land"></svg><label class="slide"><span>Pay for the land in <b id="land-m">${mm(now + C.land)}</b></span><input type="range" id="land" min="2" max="24" value="${C.land}"></label><div class="chips" role="group" aria-label="If land prices rise each year by"><span>Prices rise each year by</span>${[0, 10, 20].map(v => `<button data-rise="${v}" aria-pressed="${v === C.rise}">${v}%</button>`).join('')}</div>`],
    ['What if', () => { const w = whatIf(), top = Math.max(1, ...w.map(x => Math.abs(x.d))); return `<h2>What moves the date most</h2><p>Change in the likely sum by ${mm(now + C.land)}, and the new chance of the land money. Now ${pct(F.chance(C.land, price(C.land)))}.</p>${w.map(x => `<div class="tor"><span>${x.t}</span><i class="${x.d < 0 ? 'down' : ''}" style="--v:${Math.abs(x.d) / top * 50}"></i><b>${Math.abs(x.d) < 1000 ? 'No change' : (x.d < 0 ? '−' : '+') + cr(Math.abs(x.d))}</b><b>${pct(x.c)}</b></div>`).join('')}<label class="tick"><input type="checkbox" id="ijaza" ${C.ijaza ? 'checked' : ''}><span>The Khums ijaza is in writing</span></label><label class="tick"><input type="checkbox" id="foreign" ${C.foreign ? 'checked' : ''}><span>The CA has cleared foreign gifts</span></label>`; }],
    ['Rates', () => `<h2>What a promise is worth</h2><p>Opening guesses, until first dates pass. Then our own record takes over.</p>${['Primary Pledge: they contribute', 'Secondary Pledge: they bring in'].map(g => `<h3>${g}</h3>` + R.filter(x => x.g === g && !x.fix).map(x => { const q = P.filter(y => y.k === x.k); return `<div class="rung"><span>${x.t}<small>${cr(add(q))}${x.seen ? `, ${x.seen} on record` : ''}</small></span><input type="range" id="r-${x.k}" min="0" max="100" step="5" value="${C.rates[x.k] == null ? x.r : C.rates[x.k]}" aria-label="${x.t}: opening share expected to be paid"><b>${x.now}%</b></div>`; }).join('')).join('')}<details class="why"><summary>Why these guesses</summary><p>In one field study of real giving, 55% said they would give when it cost nothing to say so, and 26% gave when it was real (Champ and Bishop). Asking how sure people are brings the answer much closer to what they do. That is why each pledge carries “certain”, “expects to” or “hopes to”.</p><p>The three rates are our judgement, not a measurement of this community. A guess counts as much as 12 people’s record, so by the time 40 have passed their first date, the record leads.</p></details>${Object.keys(C.rates).length ? '<button class="b" data-act="rates">Return to the opening guesses</button>' : ''}`]],
  calls: [['Six calls', () => { const l = P.filter(x => x.k !== 'paid' && counts(x)).map(x => ({ x, up: x.a * (rate(NEXT[x.k]) - rate(x.k)) })).filter(c => c.up > 0).sort((a, b) => b.up - a.up).slice(0, 6); return `<h2>Six calls that help most</h2><p>Ranked by how much one conversation could add.</p>${list(l, c => row(`<b>${who(c.x.p)}</b> <em>+${cr(c.up)}</em><small>${ACT[c.x.k]}${c.x.src ? ', about ' + esc(c.x.src.who.toLowerCase() + (c.x.src.place ? ' in ' + c.x.src.place.replace(/^(The|Elsewhere|Another)/, m => m.toLowerCase()) : '')) : ''}. ${cr(c.x.a)} from ${mm(c.x.months[0][0])}</small>`, tell(`<a class="b" href="tel:+${c.x.p.mobile}">Call</a>`)), 'The calls appear as pledges come in.')}`; }],
    ['To confirm', () => `<h2>${D.office ? 'Waiting for you' : 'Waiting for the President or the Secretary'}</h2><p>Changes, withdrawals and large pledges. Each needs a personal call.</p>${list(toCheck().slice(0, 30), p => row(`<b>${who(p)}</b> <em>${pledged(p, 'No money')}</em><small>${WAITS(p)[0]}${waited(p)} ${p.id}</small>`, D.office && ASKING && ASKING.id === p.id ? `<fieldset class="why2"><legend>${ASKING.what === 'confirm' ? WAITS(p)[1] : WAITS(p)[3]}. What did they tell you?</legend>${WHY.map(w => `<button class="b" data-why="${w}">${w}</button>`).join('')}<button class="b r" data-why="">Go back</button></fieldset>` : D.office ? `<a class="b" href="tel:+${p.mobile}">Call</a><button class="b f" data-mark="confirm" data-id="${p.id}">${WAITS(p)[1]}</button><button class="b r" data-mark="${WAITS(p)[2]}" data-id="${p.id}">${WAITS(p)[3]}</button>` : '', 1), 'Nothing is waiting.')}`],
    ['Settled', () => `<h2>What was decided</h2><p>${D.office ? 'The last 40 requests, who settled each, and what the person said.' : 'Only the President and the Secretary see this list.'}</p>${D.office ? list(D.settled || [], x => row(`<b>${esc(x.name)}</b> <em>${{ changed: 'Changed', withdrawn: 'Withdrawn', stayed: 'Stayed', declined: 'Kept as it was' }[x.what]}</em><small>${esc(x.why)}. ${x.detail ? esc(x.detail) + '. ' : ''}${x.id}. The ${esc(x.by)}, ${day(x.at)}</small>`), 'Nothing has been settled yet.') : ''}`],
    ['Unfinished', () => `<h2>Started, not finished</h2><p>${D.office ? D.pendingCount ? `${plural(D.pendingCount, 'person', 'people')} asked for a code and did not type it. One short call may help. Deleted after two weeks.` : 'If someone asks for a code and does not type it, their name comes here for two weeks. One short call may help.' : 'Only the President and the Secretary see this list.'}</p>${D.office ? list(D.pending.slice(0, 30), p => row(`<b>${esc(p.name)}</b> <em>${p.a ? cr(p.a) : 'No money'}</em><small>${esc(p.state)}</small>`, `<a class="b" href="tel:+${p.mobile}">Call</a>`), 'Nobody is waiting.') : ''}`]],
  due: [['Soon', () => `<h2>First payments due soon</h2><p>Record what comes in on the Payments sheet, against the pledge number.</p>${list(soon().slice(0, 20), x => row(`<b>${who(x.p)}</b> <em>${inr(x.months[0][1])}</em><small>${mm(x.months[0][0])}. ${x.p.id}${counts(x) ? '' : '. Do not collect yet: ' + x.held.map(h => h === 'khums' ? 'Khums' : 'foreign passport').join(' and ')}</small>`, tell(counts(x) ? `<a class="b" target="_blank" rel="noopener" href="${wa(x.p, `Assalamu Alaikum ${first(x.p)}. This is about your Markaz pledge, ${x.p.id}. Your next date is ${mm(x.months[0][0])}. `)}">WhatsApp</a>` : '')), 'Nothing falls due in the next two months.')}`],
    ['Late', () => `<h2>The month has passed</h2><p>Ask how they are before you ask about the date.</p>${list(late().sort((a, b) => b.a - a.a).slice(0, 20), x => row(`<b>${who(x.p)}</b> <em>${cr(x.a)}</em><small>${x.p.paid ? `${cr(x.p.paid)} has come. ` : ''}${x.p.id}</small>`, tell(`<a class="b" href="tel:+${x.p.mobile}">Call</a>`)), 'Nothing is late.')}`],
    ['To thank', () => `<h2>Still to be thanked</h2><p>${plural(unthanked().length, 'person', 'people')}.${tell(' Your message opens in WhatsApp, ready to edit.')}</p>${list(unthanked().slice(0, 20), p => row(`<b>${who(p)}</b> <em>${pledged(p, 'Khidmat')}</em><small>${p.id}</small>`, tell(`<button class="b" data-thank="${p.id}">Thank</button>`)), 'Everyone has been thanked.')}`]],
  people: [['Everyone', () => `<label class="find">Find a person, skill or group<input type="search" id="q" value="${esc(Q)}"></label><div id="people"></div>${D.office ? '<button class="b" data-act="csv">Download as a spreadsheet</button>' : ''}<p class="fine">For the ACS Governing Council only. Please do not forward anything from this page.${D.office ? '' : ' Mobile numbers and emails are with the President and the Secretary.'}</p>`],
    ['Gift sizes', () => `<h2>The gifts it takes</h2><p>One workable mix that reaches ₹10 crore, and how far we are.</p>${LINES.map(([a, n], i) => { const got = own().filter(p => p.a >= a && (i === 0 || p.a < LINES[i - 1][0])).length; return `<div class="lad"><span>${n} of ${rs(a)}<b>${got}</b></span><i style="--v:${Math.min(100, got / n * 100)}"></i></div>`; }).join('')}`],
    ['Links', () => { const l = D.links || [], n = k => D.pledges.filter(p => p.link === k && !p.check).length; return !D.office ? '<h2>Who can open the register</h2><p>The President and the Secretary give out the links.</p>' : `<h2>Who can open the register</h2><p>${l.length ? 'Only people with a link that is on. Give each group its own, and switch one off if it travels too far. Those who have pledged keep their page.' : '<b>No links yet, so anyone can open it.</b> Make one for each group. After the first, the register opens only from your links.'}</p>${list(l, x => row(`<b>${esc(group(x.k))}</b> <em>${x.on ? 'On' : 'Off'}</em><small>${plural(n(x.k), 'pledge')}</small>`, `${x.on ? `<button class="b f" data-copy="${esc(x.k)}">Copy</button>` : ''}<button class="b${x.on ? ' r' : ''}" data-link="${x.on ? 'off' : 'on'}" data-g="${esc(x.k)}">${x.on ? 'Switch off' : 'Switch on'}</button>`, 1), '')}<label class="find">Name of the group<input type="text" id="g" maxlength="18" placeholder="Ladies Wing" autocomplete="off"></label><button class="b f" data-link="new">Make a link</button>`; }],
    ['Groups', () => { const l = Object.create(null); D.pledges.forEach(p => { const g = l[p.link || 'No group link'] = l[p.link || 'No group link'] || { n: 0, a: 0 }; if (p.check) return; g.n++; g.a += p.a; }); const s = D.pledges.reduce((o, p) => (p.help.forEach(h => o[h] = (o[h] || 0) + 1), o), {}); return `<h2>Which groups to thank, and which to nudge</h2>${list(Object.entries(l).sort((a, b) => b[1].a - a[1].a), ([k, v]) => row(`<b>${esc(group(k))}</b> <em>${cr(v.a)}</em><small>${plural(v.n, 'pledge')}</small>`), 'No pledges yet.')}<h3>Where Secondary Pledge may come from</h3>${list(Object.entries(P.filter(x => x.src).reduce((o, x) => (o[x.src.place] = (o[x.src.place] || 0) + x.a, o), {})).sort((a, b) => b[1] - a[1]), ([k, v]) => `<div class="pair"><span>${esc(k)}</span><b>${cr(v)}</b></div>`, 'Nothing yet.')}<h3>Khidmat offered</h3>${list(Object.entries(s).sort((a, b) => b[1] - a[1]), ([k, n]) => `<div class="pair"><span>${esc(k)}</span><b>${n}</b></div>`, 'None yet.')}`; }]] };

/** The answer in words: the chance, whether to sign, and what would make it safe. */
function landSays() {
  const i = C.land, N = price(i), c = F.chance(i, N), s = F.at[i].safe, first = when(F), o = rate('certain'), bad = (o / (1 - o)) * .66, poor = bad / (1 + bad), more = (N - s) / poor;
  return `<h1>${c >= .8 ? 'Safe to sign' : 'Not yet safe to sign'}</h1><p class="big"><b>${pct(c)}</b><span>chance of having the ${cr(N)} for the land, stamp duty included, by ${mm(now + i)}</span></p><p>${c >= .8 ? `8 in 10 futures leave ${cr(s - N)} or more to spare.` : `It is safe at 80%. That needs about ${cr(more)} more in certain promises, or ${plural(Math.ceil(more / (2 * L)), 'family', 'families')} at ₹2 lakh.${first > 0 && first !== i ? ` On today’s pledges, the first safe month is ${mm(now + first)}.` : first < 0 ? ' On today’s pledges, no month in the next two years is safe.' : ''}`}</p>`;
}
/** Each question asked of the same thousand futures. */
function whatIf() {
  if (WHAT) return WHAT; const i = C.land, N = price(i), base = futures(), flat = futures({ points: 0 }), top = new Set(P.filter(x => x.k !== 'paid' && counts(x)).sort((a, b) => b.a - a.a).slice(0, 3)), kh = x => !(x.held.includes('foreign') && !C.foreign), fo = x => !(x.held.includes('khums') && !C.ijaza);
  const paid = f => add(P.filter(x => x.k === 'paid' && f(x) && !counts(x)));
  const q = [['Promises kept 15 points more', futures({ points: .15 }), flat], ['Promises kept 15 points less', futures({ points: -.15 }), flat], ['Everyone pays 6 months later', futures({ shift: 6 }), base], ['The 3 largest gifts fall away', futures({ lost: top }), base]];
  if (!C.ijaza) q.push(['The Khums ijaza comes', futures({ counts: kh, cash: paid(kh) }), base]); if (!C.foreign) q.push(['Foreign gifts are cleared', futures({ counts: fo, cash: paid(fo) }), base]);
  return WHAT = q.map(([t, f, b]) => ({ t, d: f.at[i].mid - b.at[i].mid, c: f.chance(i, N) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
}

function draw(turn) {
  read(); F = futures(); WHAT = null; const act = document.activeElement && document.activeElement.id, badge = { calls: toCheck().length, due: late().length };
  $('#top').innerHTML = `<b>Markaz register</b><span>${D.mode === 'live' ? 'Live' : D.mode === 'test' ? 'Test' : 'Closed'}, ${new Date(D.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</span><button data-act="reload">Refresh</button><button data-act="out">Sign out</button>`;
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, [t, d]]) => `<button data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${badge[k] ? `<i>${badge[k]}</i>` : ''}</span>${t}</button>`).join(''); $('#tabs').style.setProperty('--at', Object.keys(TABS).indexOf(tab));
  show(turn); if (act && $('#' + act)) $('#' + act).focus({ preventScroll: true });
}
/** Fills the page from the tab and the part of it that are open. */
function show(turn) {
  const v = VIEWS[tab], k = part[tab] || 0, m = $('main'), y = m.scrollTop, warn = tab === 'calls' || tab === 'due' ? [D.strayPayments.length && `Check these on the Payments sheet. They match no pledge, or the amount cannot be read: ${D.strayPayments.map(esc).join(', ')}.`, D.office && !D.reminders && 'Reminder emails are not set up. Add the two addresses in the script properties.', D.mailLeft < 100 && `Only ${D.mailLeft} emails are left today. New people may not get a code until tomorrow.`].filter(Boolean) : [];
  m.innerHTML = `<div class="parts" role="group" aria-label="Parts of this page" style="--n:${v.length};--at:${k}">${v.map(([t], i) => `<button data-part="${i}" aria-pressed="${i === k}">${t}</button>`).join('')}</div>${warn.map(w => `<p class="warn">${w}</p>`).join('')}<div class="part">${v[k][1]()}</div>`;
  m.scrollTop = turn ? 0 : y; if (turn) { const p = $('.part'); p.classList.add('swap'); } if ($('#chart')) chart(turn); if ($('#people')) people();
}
function people() {
  const t = $('#people'); if (!t) return; const q = Q.toLowerCase(), SURE = { certain: 'certain', likely: 'expects to', hope: 'hopes to' }, KIND = { gift: 'Hadiya', khums: 'Khums', loan: 'Qarz-e-Hasana', unsure: 'Wants guidance' };
  const l = D.pledges.filter(p => !q || [p.id, p.name, p.mobile, p.email, p.area, p.job, p.link, p.help.join(' ')].join(' ').toLowerCase().includes(q)).sort((a, b) => b.a - a.a);
  t.innerHTML = l.length ? l.slice(0, 40).map(p => `<details class="man"><summary><b>${who(p)}</b><em>${pledged(p, 'Khidmat')}</em><small>${p.id}${p.ask ? ', asks to withdraw' : p.from ? ', asks to change' : p.check ? ', to check' : ''}${p.a ? `. ${mName(p.start)}${p.n > 1 ? `, over ${p.n} months` : ''}, ${SURE[p.sure]}` : ''}</small></summary><dl>${[['Kind', p.a && KIND[p.kind] + (p.foreign ? ', foreign or OCI' : '')], ['Paid', p.paid && inr(p.paid)], ['Others', p.srcs.map(s => `${esc(s.who)}, ${esc(s.place)}: ${rs(s.a)} by ${mName(s.by)}`).join('<br>')], ['Khidmat', p.help.map(esc).join('<br>')], ['About', esc([p.age, p.gender, p.job, p.area].filter(Boolean).join(', '))], ['Mobile', p.mobile && `<a href="tel:+${p.mobile}">+${p.mobile}</a>`], ['Email', esc(p.email)]].filter(x => x[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></details>`).join('') + (l.length > 40 ? `<p class="fine">The 40 largest of ${l.length}. Search to find anyone else.</p>` : '') : '<p class="none">Nobody matches that search.</p>';
}
/** Money in hand, month by month: the band holds 8 futures in 10, the line is the likely one, and the dashed line is the price of the land. */
function chart(fresh) {
  const el = $('#chart'), W = el.clientWidth, Ht = el.clientHeight, l = 34, b = 22, t = 14, rt = 10, e = H - 1; if (!W) return;
  const max = Math.max(price(e), F.at[e].high) * 1.06, x = i => +(l + (W - l - rt) * i / e).toFixed(1), y = v => +(Ht - b - (Ht - b - t) * v / max).toFixed(1), path = f => F.at.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(f(v, i))}`).join(''), step = max > 12 * CR ? 5 : max > 5 * CR ? 2 : 1; let g = '';
  for (let c = 0; c * CR <= max; c += step) g += `<line class="gr" x1="${l}" x2="${W - rt}" y1="${y(c * CR)}" y2="${y(c * CR)}"/><text x="0" y="${y(c * CR) + 4}">${c ? c + ' Cr' : '0'}</text>`;
  for (let i = 6; i <= 24; i += 6) g += `<text x="${x(i)}" y="${Ht - 4}" text-anchor="${i ? 'middle' : 'start'}">${mm(now + i)}</text>`;
  const i = C.land, N = price(i), ok = F.chance(i, N) >= .8, band = path(v => v.high) + F.at.map((v, j) => { const k = e - j; return `L${x(k)} ${y(F.at[k].low)}`; }).join('') + 'Z', lab = (v, s, c) => `<text class="tag ${c}" x="${W - rt}" y="${v}" text-anchor="end">${s}</text>`;
  el.innerHTML = g + `<g class="${fresh ? 'grow' : ''}"><path class="band" d="${band}"/><path class="mid" pathLength="1" d="${path(v => v.mid)}"/></g><path class="need" d="${path((v, k) => price(k))}"/><line class="at" x1="${x(i)}" x2="${x(i)}" y1="${t}" y2="${Ht - b}"/><circle class="dot" cx="${x(i)}" cy="${y(F.at[i].mid)}" r="5"/><circle class="dot n ${ok ? 'ok' : ''}" cx="${x(i)}" cy="${y(N)}" r="5"/>` + lab(y(price(e)) - 7, 'Price of the land', 'n') + lab(y(F.at[e].mid) + 16, 'Likely', 'm');
}
function csv() {
  const f = v => { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const rows = [['Number', 'Name', 'Mobile', 'Email', 'Age', 'Gender', 'Occupation', 'Area', 'Primary Pledge, rupees', 'Paid', 'First payment', 'Months', 'How sure', 'Kind', 'Foreign passport', 'Secondary Pledge, rupees', 'Secondary Pledge, from whom', 'Help', 'Group link', 'To check']].concat(D.pledges.map(p => [p.id, p.name, p.mobile, p.email, p.age, p.gender, p.job, p.area, p.a, p.paid, p.start, p.n, p.sure, p.kind, p.foreign ? 'Yes' : 'No', p.srcs.reduce((a, s) => a + s.a, 0), p.srcs.map(s => `${s.who}, ${s.place}: ${s.a} by ${s.by} (${s.stage})`).join('; '), p.help.join('; '), p.link, p.ask ? 'Asks to withdraw' : p.from ? 'Asks to change ' + p.from.id : p.check ? 'Yes' : '']));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(f).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'Markaz register, private.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
let tt = 0; const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 5000); };
const door = t => { $('#page').hidden = true; $('#top').innerHTML = $('main').innerHTML = $('#tabs').innerHTML = ''; $('#key').hidden = false; $('#ke').textContent = t || ''; $('#k').focus(); };
async function load() {
  if (!CFG.endpoint) return door('The register is not connected yet.'); if (!KEY) return door();
  const r = await call({ action: 'council', key: KEY });
  if (!r.ok) { if (r.error === 'key') { KEY = ''; store.set('markaz-key', null); return door('That key was not accepted.'); } return D ? toast('The figures could not be refreshed. Please check your connection.') : door('We could not reach the register. Please try again.'); }
  D = r; ASKING = null; now = mk(r.now); store.set('markaz-key', KEY); $('#key').hidden = true; $('#page').hidden = false; draw(true);
}
async function mark(b, id, what, why) { const p = D.pledges.find(x => x.id === id); if (busy) return; busy = true; if (b) b.disabled = true; const r = await call({ action: 'mark', key: KEY, id, what, u: p.u, why }); busy = false; if (!r.ok) { if (b) b.disabled = false; return toast(r.error === 'changed' ? 'This pledge was changed a moment ago. Refresh and look again.' : 'That was not saved. Please try again.'); } toast(what === 'confirm' ? p.ask ? 'Withdrawn. We have told them by email.' : p.from ? 'Changed. A new copy goes to them by email.' : 'Confirmed. It joins the public total with the next few pledges.' : what === 'keep' || p.from && what === 'remove' ? 'Their earlier pledge stands.' : what === 'remove' ? 'Removed from the register.' : 'Marked as thanked.'); load(); }

async function link(b, what, g) { if (busy) return; busy = b.disabled = true; const r = await call({ action: 'link', key: KEY, what, link: g }); busy = b.disabled = false; if (!r.ok) return toast(r.error === 'name' ? 'Please type the name of the group in English letters.' : 'That was not saved. Please try again.'); toast(what === 'new' ? 'Made. Tap Copy to share it.' : what === 'on' ? 'Switched on.' : 'Switched off. New people cannot use it.'); load(); }

$('#kf').addEventListener('submit', e => { e.preventDefault(); KEY = $('#k').value.trim(); $('#k').value = ''; load(); });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) { tab = d.tab; return draw(true); } if (d.part) { part[tab] = +d.part; return show(true); } if (d.rise) { C.rise = +d.rise; store.set('markaz-council', C); return draw(); } if (d.act === 'rates') { C.rates = {}; store.set('markaz-council', C); return draw(); }
  if (d.act === 'reload') return void load(); if (d.act === 'out') { KEY = ''; D = null; store.set('markaz-key', null); return door(); } if (d.act === 'csv') return csv();
  if (d.thank) { const p = D.pledges.find(x => x.id === d.thank); window.open(wa(p, `Assalamu Alaikum ${first(p)}. JazakAllah Khair for your ${p.a || p.srcs.length ? 'pledge' : 'offer of help'} towards our Markaz. May Allah (SWT) accept it from you and your family.`), '_blank', 'noopener'); return void mark(b, d.thank, 'thanked'); }
  if (d.copy) { const u = CFG.url + '?g=' + d.copy; return void (navigator.clipboard ? navigator.clipboard.writeText(u).then(() => toast('Copied. Paste it into the group.'), () => toast(u)) : toast(u)); }
  if (d.link) return void link(b, d.link, d.link === 'new' ? $('#g').value.trim().replace(/\s+/g, '-') : d.g);
  if ('why' in d) { const a = ASKING; if (!d.why) { ASKING = null; return show(); } return void mark(b, a.id, a.what, d.why); }
  if (d.mark) { const p = D.pledges.find(x => x.id === d.id); if (p.ask || p.from) { ASKING = { id: p.id, what: d.mark }; show(); return $('.why2 button').focus(); } if (d.mark === 'remove' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to be sure'; b.classList.add('f'); return; } mark(b, d.id, d.mark); }
});
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'q') { Q = t.value; return people(); }
  if (t.id === 'land') { C.land = +t.value; WHAT = null; $('#land-m').textContent = mm(now + C.land); $('#land-says').innerHTML = landSays(); chart(); store.set('markaz-council', C); }
});
document.addEventListener('change', e => { const t = e.target; if (['ijaza', 'foreign'].includes(t.id)) C[t.id] = t.checked; else if (/^r-/.test(t.id)) C.rates[t.id.slice(2)] = +t.value; else return; store.set('markaz-council', C); draw(); });
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => $('#chart') && chart(), 150); });
load();
