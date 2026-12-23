'use strict';
/* The Council page: how much of what is promised can be relied on, and whom to call next. */
const CFG = window.MARKAZ, C = Object.assign({ land: 14, rise: 0, ijaza: false, foreign: false, rates: {} }, store.get('markaz-council'));
let KEY = store.get('markaz-key') || '', D = null, now = 0, Q = '', busy = false;
const H = 42, cr = n => n >= CR ? '₹' + (n / CR).toFixed(2) + ' Cr' : rs(n), mm = k => mName(ym(k)), add = q => q.reduce((t, x) => t + x.a, 0);

// start: opening assumption. For own gifts it gives way to the community's record as first dates pass.
const R = [
  { k: 'paid', g: 'Own gift', t: 'Paid', s: 'Money in the account', r: 100, fix: 1 },
  { k: 'token', g: 'Own gift', t: 'First payment made', s: 'The rest of a gift that has started to arrive', r: 85 },
  { k: 'certain', g: 'Own gift', t: 'Certain', s: 'Said they are certain', r: 65 },
  { k: 'likely', g: 'Own gift', t: 'Expects to', s: 'Said they expect to', r: 45 },
  { k: 'hope', g: 'Own gift', t: 'Hopes to', s: 'Depends on other things', r: 20 },
  { k: 'late', g: 'Own gift', t: 'Late', s: 'The month has passed and it has not come', r: 15 },
  { k: 'agreed', g: 'Through others', t: 'They have agreed', s: 'Told to us second-hand', r: 35 },
  { k: 'spoken', g: 'Through others', t: 'Spoken to', s: 'No answer yet', r: 15 },
  { k: 'idea', g: 'Through others', t: 'Not asked yet', s: 'Someone in mind', r: 5 }];
const NEXT = { late: 'likely', token: 'paid', certain: 'token', likely: 'certain', hope: 'likely', agreed: 'certain', spoken: 'agreed', idea: 'spoken' };
const ACT = { late: 'Ask gently whether the date should move', token: 'Thank them and confirm the next date', certain: 'Invite the first payment', likely: 'President calls to firm up the date', hope: 'Ask what it depends on', agreed: 'Treasurer confirms with the donor', spoken: 'Offer to join the conversation', idea: 'Agree who will ask, and when' };
const STAGE = { 'They have agreed': 'agreed', 'I have spoken to them': 'spoken', 'I have not asked yet': 'idea' };

/** Splits every pledge into money received, promises still open (each with the months it is expected in), and money that is late. */
let P = [], cash = 0;
const hold = (kind, foreign) => [kind === 'khums' ? 'khums' : '', foreign ? 'foreign' : ''].filter(Boolean);
const counts = x => !(x.held.includes('khums') && !C.ijaza) && !(x.held.includes('foreign') && !C.foreign);
function read() {
  P = []; cash = D.cash; const seen = { certain: [0, 0], likely: [0, 0], hope: [0, 0], token: [0, 0] }, tell = (k, v) => { seen[k][0]++; seen[k][1] += v; };
  for (const p of D.pledges) {
    if (p.check) continue; const held = hold(p.kind, p.foreign); if (p.paid && !counts({ held })) cash -= p.paid;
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
    for (const s of p.srcs) { const a = s.a - Math.min(s.a, came); came -= s.a - a; if (a) P.push({ p, src: s, k: STAGE[s.stage], a, months: [[Math.max(now + 1, mk(s.by)), a]], held: hold('', /Foreign|not sure/.test(s.passport)) }); }
  }
  // twenty pledges' worth of opening assumption, then the record takes over
  for (const r of R) { const s = seen[r.k], base = C.rates[r.k] == null ? r.r : C.rates[r.k]; r.now = s && s[0] ? Math.round((20 * base / 100 + s[1]) / (20 + s[0]) * 100) : base; r.seen = s ? s[0] : 0; }
}
const rate = k => R.find(r => r.k === k).now / 100;
const need = () => 5 * CR * Math.pow(1 + C.rise / 100, C.land / 12) * 1.07 + 50000;   // land at the price on the day, 7% stamp duty, registration fee

/** 1,000 seeded outcomes. Each promise is kept or not; one shared swing moves them all, because a bad year hits everyone. */
function calc() {
  let seed = 99; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, norm = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const open = P.filter(x => x.k !== 'paid' && counts(x)), prom = Array(H).fill(0), exp = Array(H).fill(0), have = FUND + cash, end = now + C.land;
  for (const x of open) for (const [m, a] of x.months) { const i = Math.min(H - 1, m - now); prom[i] += a; exp[i] += a * rate(x.k); }
  const cum = a => { let t = have; return a.map(v => t += v); }, at = [], all = [], by = open.map(x => x.months.reduce((t, [m, a]) => t + (m <= end ? a : 0), 0));
  for (let s = 0; s < 1000; s++) { const z = Math.exp(norm() * .5); let a = have, b = have; open.forEach((x, i) => { const q = rate(x.k), o = q / (1 - q || 1e-9) * z; if (rnd() < o / (1 + o)) { a += by[i]; b += x.a; } }); at.push(a); all.push(b); }
  const low = v => v.sort((x, y) => x - y)[200]; return { cp: cum(prom), ce: cum(exp), safe: low(at), safeAll: low(all), have };
}

const wa = (p, t) => `https://wa.me/${p.mobile}?text=${encodeURIComponent(t)}`, first = p => String(p.name || '').trim().split(' ')[0];
const who = p => esc(p.name), row = (a, b) => `<div class="row"><div>${a}</div><div class="do">${b || ''}</div></div>`;
const list = (q, f, none) => q.length ? q.map(f).join('') : `<p class="none">${none}</p>`;
const month = (from, n, cur) => Array.from({ length: n }, (_, i) => `<option value="${from + i}" ${from + i === cur ? 'selected' : ''}>${mm(now + from + i)}</option>`).join('');

function draw() {
  read(); const r = calc(), N = need(), go = r.safe >= N, own = D.pledges.filter(p => !p.check && p.a), held = P.filter(x => !counts(x)), lateSum = add(P.filter(x => x.k === 'late' && counts(x))), kh = add(P.filter(x => x.k !== 'paid' && x.held.includes('khums'))), fo = add(P.filter(x => x.k !== 'paid' && x.held.includes('foreign'))), loans = add(own.filter(p => p.kind === 'loan'));
  const calls = P.filter(x => x.k !== 'paid' && counts(x)).map(x => ({ x, up: x.a * (rate(NEXT[x.k]) - rate(x.k)) })).filter(c => c.up > 0).sort((a, b) => b.up - a.up).slice(0, 6);
  const conf = D.pledges.filter(p => p.check || p.confirm), thank = D.pledges.filter(p => !p.check && !p.thanked), soon = P.filter(x => !x.src && x.k !== 'late' && x.months.length && x.months[0][0] <= now + 2 );
  const big = [[100 * L, 1], [50 * L, 4], [25 * L, 10], [10 * L, 20], [5 * L, 30], [2 * L, 50]], links = Object.create(null); D.pledges.forEach(p => { const l = links[p.link || 'No group link'] = links[p.link || 'No group link'] || { n: 0, a: 0 }; l.n++; l.a += p.check ? 0 : p.a; });
  const act = document.activeElement && document.activeElement.id;
  $('#page').innerHTML = `<header class="top"><div class="in"><b>Markaz register</b><span>${D.mode === 'live' ? 'Live' : D.mode === 'test' ? 'Test mode: these pledges will not count' : 'Closed to new pledges'}. Updated ${new Date(D.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</span><button data-act="reload">Refresh</button><button data-act="out">Sign out</button></div></header>
<nav aria-label="Sections"><div class="in"><a href="#waiting">Waiting</a><a href="#money">Money</a><a href="#rates">Promises</a><a href="#due">Due</a><a href="#all">People</a></div></nav><main><section class="band verdict"><div class="in"><h1>${go ? 'Safe' : 'Not yet safe'} to sign for land in ${mm(now + C.land)}</h1><p>In 8 of 10 simulated outcomes ACS would hold at least ${cr(r.safe)} by then. The land needs ${cr(N)}, including 7% stamp duty and registration. ${go ? `That is ${cr(r.safe - N)} to spare.` : `That is ${cr(N - r.safe)} short.`}</p>
<div class="nums"><div><b>${cr(add(own))}</b><span>promised by ${own.length} of ${D.goal} people${loans ? `, ${cr(loans)} of it as loans to be returned` : ''}</span></div><div><b>${cr(r.ce[H - 1])}</b><span>likely in total: cash, the ${cr(FUND)} Building Fund, and each promise weighed</span></div><div><b>${cr(r.safeAll)}</b><span>safe to plan on: 8 of 10 outcomes do better</span></div><div><b>${cr(cash)}</b><span>received so far${lateSum ? `. ${cr(lateSum)} is late` : ''}</span></div></div></div></section>
<section class="band" id="waiting"><div class="in">${D.strayPayments.length ? `<p class="warn">Please check these in the Payments sheet, because they could not be matched to a pledge or read as an amount: ${D.strayPayments.map(esc).join(', ')}. Pledges since withdrawn appear here too.</p>` : ''}${D.mailLeft < 100 ? `<p class="warn">Only ${D.mailLeft} emails are left today. New pledgers may not get their code until tomorrow.</p>` : ''}
<div class="cols"><div><h2>${D.office ? 'Waiting for you' : 'Waiting for the President or the Treasurer'}</h2><p>A large or doubtful pledge does not count in public until someone has spoken to the person.</p><div style="margin-top:16px">${list(conf.slice(0, 20), p => row(`<b>${who(p)}</b>, ${p.a ? cr(p.a) : 'no money of their own'}<small>${p.check ? 'This mobile number or email is on another pledge. Confirm if it is right; a pledge under the same number is then replaced.' : p.kind === 'unsure' ? 'Asked for guidance about what kind of money to give.' : 'Large pledge, or a large sum through others.'} ${p.id}</small>`, D.office ? `<a class="b" href="tel:+${p.mobile}">Call</a><button class="b f" data-mark="confirm" data-id="${p.id}">Confirm</button><button class="b r" data-mark="remove" data-id="${p.id}">Remove</button>` : ''), 'Nothing is waiting.')}</div></div>
<div><h2>Six calls that would help most</h2><p>Ranked by how much certainty one conversation could add.</p><div style="margin-top:16px">${list(calls, c => row(`<b>${ACT[c.x.k]}</b><small>${who(c.x.p)}${c.x.src ? ', about ' + esc(c.x.src.who.toLowerCase()) : ''}. ${cr(c.x.a)}, ${R.find(q => q.k === c.x.k).t.toLowerCase()}, from ${mm(c.x.months[0][0])}</small>`, `<b style="color:var(--navy)">+${cr(c.up)}</b>${D.office ? `<a class="b" href="tel:+${c.x.p.mobile}">Call</a>` : ''}`), 'The calls appear as pledges come in.')}</div></div></div></div></section>
<section class="band cream" id="money"><div class="in"><h2>Money in, against money needed</h2><p>Move the land date and the price rise to see what waiting costs.</p><div class="set"><label>Pay for the land in<select id="land">${month(2, 34, C.land)}</select></label><label>If land prices rise each year by<select id="rise">${[0, 5, 10, 15, 20, 25].map(v => `<option value="${v}" ${v === C.rise ? 'selected' : ''}>${v}%</option>`).join('')}</select></label><label class="tick"><input type="checkbox" id="ijaza" ${C.ijaza ? 'checked' : ''}><span>Written Khums ijaza received (${cr(kh)})</span></label><label class="tick"><input type="checkbox" id="foreign" ${C.foreign ? 'checked' : ''}><span>CA has cleared foreign gifts (${cr(fo)})</span></label></div><svg id="chart" role="img" aria-label="Money promised and money likely, against the cost of land and building, by month"></svg>${held.length ? `<p style="font-size:14.5px;color:var(--ink2)">${cr(add(held))} is left out of these sums until the boxes above are ticked.</p>` : ''}</div></section>
<section class="band" id="rates"><div class="in cols"><div><h2>What each kind of promise is worth</h2><p>These opening rates are assumptions. As first dates pass, the rate for people's own gifts moves towards what your community has really paid.</p>${['Own gift', 'Through others'].map(g => `<div class="grp">${g}</div>` + R.filter(x => x.g === g).map(x => { const q = P.filter(y => y.k === x.k); return `<div class="rung"><span>${x.t}<small>${x.s}. ${q.length}${x.seen ? `, ${x.seen} past their first date` : ''}</small></span><input type="range" id="r-${x.k}" min="0" max="100" step="5" value="${C.rates[x.k] == null ? x.r : C.rates[x.k]}" aria-label="${x.t}: opening share expected to be paid" ${x.fix ? 'disabled' : ''}><b>${x.now}%</b><b>${cr(add(q))}</b></div>`; }).join('')).join('')}</div>
<div><h2>The gifts it takes to reach ₹10 crore</h2><p>One workable mix, for planning. The dark part of each bar is what has been promised at that size.</p><div style="margin-top:16px">${big.map(([a, n], i) => { const got = own.filter(p => p.a >= a && (i === 0 || p.a < big[i - 1][0])).length; return `<div class="gift"><span>${n} of ${rs(a)}</span><i style="--v:${Math.min(100, got / n * 100)}"></i><b>${got} so far</b></div>`; }).join('')}</div>
<h2 style="margin-top:40px">Where pledges came from</h2><p>One link for each WhatsApp group shows which groups to thank and which to nudge.</p><div style="margin-top:12px">${list(Object.entries(links).sort((a, b) => b[1].a - a[1].a), ([k, v]) => row(`<b>${esc(k)}</b><small>${v.n} pledge${v.n > 1 ? 's' : ''}</small>`, `<b>${cr(v.a)}</b>`), 'No pledges yet.')}</div></div></div></section>
<section class="band cream" id="due"><div class="in cols"><div><h2>First payments due soon</h2><p>The Treasurer writes before the first date. Record money received in the Payments sheet, against the pledge number.</p><div style="margin-top:14px">${list(soon.sort((a, b) => a.months[0][0] - b.months[0][0]).slice(0, 12), x => row(`<b>${who(x.p)}</b><small>${inr(x.months[0][1])} in ${mm(x.months[0][0])}. ${x.p.id}${counts(x) ? '' : '. Do not collect yet: ' + x.held.map(h => h === 'khums' ? 'Khums' : 'foreign passport').join(' and ')}</small>`, D.office && counts(x) ? `<a class="b" target="_blank" rel="noopener" href="${wa(x.p, `Assalamu Alaikum ${first(x.p)}. This is about your Markaz pledge, ${x.p.id}. Your next date is ${mm(x.months[0][0])}. `)}">WhatsApp</a>` : ''), 'Nothing falls due in the next two months.')}</div></div>
<div><h2>Still to be thanked</h2><p>${thank.length} people.${D.office ? ' Your message opens in WhatsApp, ready to edit.' : ''}</p><div style="margin-top:14px">${list(thank.slice(0, 12), p => row(`<b>${who(p)}</b><small>${p.a ? cr(p.a) : 'Offered help'}. ${p.id}</small>`, D.office ? `<button class="b" data-thank="${p.id}">Thank on WhatsApp</button>` : ''), 'Everyone has been thanked.')}</div></div></div></section>
<section class="band" id="all"><div class="in">${`<h2>Everyone on the register</h2><p>For the ACS Governing Council only. Please do not share or forward anything from this page.${D.office ? '' : ' Mobile numbers and emails are with the President and the Treasurer.'}</p><div class="set"><label>Find a person, skill or group<input type="search" id="q" value="${esc(Q)}"></label>${D.office ? '<button class="b" data-act="csv">Download as a spreadsheet</button>' : ''}</div><div class="scroll" id="people"></div>`}
${D.office ? `<h2 style="margin-top:44px">Started, but not confirmed</h2><p>${D.pendingCount} asked for a code and have not typed it. One short call may help them finish. These are deleted after two weeks.</p><div style="margin-top:14px">${list(D.pending.slice(0, 30), p => row(`<b>${esc(p.name)}</b><small>${p.a ? cr(p.a) : 'No money'}. ${esc(p.state)}</small>`, `<a class="b" href="tel:+${p.mobile}">Call</a>`), 'Nobody is waiting.')}</div>` : ''}
<h2 style="margin-top:44px">Skills offered</h2><div style="margin-top:14px">${list(Object.entries(D.pledges.reduce((o, p) => (p.help.forEach(h => o[h] = (o[h] || 0) + 1), o), {})), ([k, n]) => row(`<b>${esc(k)}</b>`, String(n)), 'None yet.')}</div></div></section></main>`;
  chart(r, N); people(); if (act && $('#' + act)) $('#' + act).focus({ preventScroll: true });
}
function people() {
  const t = $('#people'); if (!t) return; const q = Q.toLowerCase(), SURE = { certain: 'Certain', likely: 'Expects to', hope: 'Hopes to' }, KIND = { gift: 'Gift', khums: 'Khums', loan: 'Loan', unsure: 'Wants guidance' };
  const l = D.pledges.filter(p => !q || [p.id, p.name, p.mobile, p.email, p.area, p.job, p.link, p.help.join(' ')].join(' ').toLowerCase().includes(q)).sort((a, b) => b.a - a.a);
  t.innerHTML = l.length ? `<table><thead><tr><th>Number</th><th>Person</th><th>Gift</th><th>When</th><th>How sure</th><th>Through others</th><th>Help</th></tr></thead><tbody>${l.slice(0, 40).map(p => `<tr><td>${p.id}${p.check ? '<br>To check' : ''}</td><td><b>${esc(p.name)}</b>${p.mobile ? `<br>+${p.mobile}<br>${esc(p.email)}` : ''}<br>${esc([p.age, p.gender, p.job, p.area].filter(Boolean).join(', '))}</td><td>${p.a ? inr(p.a) : 'None'}${p.paid ? `<br>${inr(p.paid)} paid` : ''}</td><td>${p.a ? mName(p.start) + (p.n > 1 ? `<br>over ${p.n} months` : '') : ''}</td><td>${p.a ? SURE[p.sure] + '<br>' + KIND[p.kind] : ''}${p.foreign ? '<br>Foreign or OCI' : ''}</td><td>${p.srcs.map(s => `${esc(s.who)}, ${rs(s.a)}, ${mName(s.by)}`).join('<br>')}</td><td>${p.help.map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table>${l.length > 40 ? `<p class="none">Showing the 40 largest of ${l.length}. Search to find anyone else, or download the full list.</p>` : ''}` : '<p class="none">Nobody matches that search.</p>';
}
function chart(r, N) {
  const el = $('#chart'), W = el.clientWidth, Ht = 340, l = 54, b = 30, t = 16, rt = W < 600 ? 12 : 90, e = H - 1; if (!W) return;
  const want = Array.from({ length: H }, (_, i) => i < C.land ? 0 : N + Math.min(1, Math.max(0, (i - C.land - 5) / 18)) * 5 * CR), max = Math.max(11 * CR, ...r.cp, ...want) * 1.02;
  const x = i => l + (W - l - rt) * i / e, y = v => Ht - b - (Ht - b - t) * v / max, line = a => a.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
  const step = want.map((v, i) => (i ? `L${x(i).toFixed(1)} ${y(want[i - 1]).toFixed(1)}L` : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(''); let g = '';
  for (let c = 0; c <= max / CR; c += 2.5) g += `<line x1="${l}" x2="${W - rt}" y1="${y(c * CR)}" y2="${y(c * CR)}" stroke="#E0D4BC"/><text x="0" y="${y(c * CR) + 4}">₹${c} Cr</text>`;
  for (let i = 0; i < H; i += W < 600 ? 14 : 6) g += `<text x="${x(i)}" y="${Ht - 6}" text-anchor="${i ? 'middle' : 'start'}">${mm(now + i)}</text>`;
  const ends = [[want, 'Needed', '#8A3A2C'], [r.cp, 'Promised', '#7B6334'], [r.ce, 'Likely', '#124B7C']].map(([a, n, c]) => ({ n, c, y: y(a[e]) + 4 })).sort((a, b) => a.y - b.y); for (let i = 1; i < 3; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 17);
  el.innerHTML = g + `<path d="${step}" fill="none" stroke="#8A3A2C" stroke-width="2.5" stroke-dasharray="6 4"/><path d="${line(r.cp)}" fill="none" stroke="#B0935A" stroke-width="2.5"/><path d="${line(r.ce)}" fill="none" stroke="#124B7C" stroke-width="4"/>` + ends.map((o, i) => W < 600 ? `<text x="${l + 6 + i * 74}" y="12" style="fill:${o.c}">${o.n}</text>` : `<text x="${W - rt + 8}" y="${o.y}" style="fill:${o.c}">${o.n}</text>`).join('');
}
function csv() {
  const f = v => { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const rows = [['Number', 'Name', 'Mobile', 'Email', 'Age', 'Gender', 'Occupation', 'Area', 'Gift', 'Paid', 'First payment', 'Months', 'How sure', 'Kind', 'Foreign passport', 'Through others', 'Help', 'Group link', 'To check']].concat(D.pledges.map(p => [p.id, p.name, p.mobile, p.email, p.age, p.gender, p.job, p.area, p.a, p.paid, p.start, p.n, p.sure, p.kind, p.foreign ? 'Yes' : 'No', p.srcs.map(s => `${s.who} ${s.a} by ${s.by} (${s.stage})`).join('; '), p.help.join('; '), p.link, p.check ? 'Yes' : '']));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(f).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'Markaz register, private.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
let tt = 0; const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 5000); };
const door = t => { $('#page').hidden = true; $('#page').innerHTML = ''; $('#key').hidden = false; $('#ke').textContent = t || ''; $('#k').focus(); };
async function load() {
  if (!CFG.endpoint) return door('The register is not connected yet.'); if (!KEY) return door();
  const r = await call({ action: 'council', key: KEY });
  if (!r.ok) { if (r.error === 'key') { KEY = ''; store.set('markaz-key', null); return door('That key was not accepted.'); } return D ? toast('The figures could not be refreshed. Please check your connection.') : door('We could not reach the register. Please try again.'); }
  D = r; now = mk(r.now); store.set('markaz-key', KEY); $('#key').hidden = true; $('#page').hidden = false; draw();
}
async function mark(b, id, what) { const p = D.pledges.find(x => x.id === id); if (busy) return; busy = true; if (b) b.disabled = true; const r = await call({ action: 'mark', key: KEY, id, what, u: p.u }); busy = false; if (!r.ok) { if (b) b.disabled = false; return toast(r.error === 'changed' ? 'This pledge was changed a moment ago. Refresh and look again.' : 'That was not saved. Please try again.'); } toast(what === 'confirm' ? 'Confirmed. It joins the public total with the next few pledges.' : what === 'remove' ? 'Removed from the register.' : 'Marked as thanked.'); load(); }

$('#kf').addEventListener('submit', e => { e.preventDefault(); KEY = $('#k').value.trim(); $('#k').value = ''; load(); });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.act === 'reload') return void load(); if (d.act === 'out') { KEY = ''; D = null; store.set('markaz-key', null); return door(); } if (d.act === 'csv') return csv();
  if (d.thank) { const p = D.pledges.find(x => x.id === d.thank); window.open(wa(p, `Assalamu Alaikum ${first(p)}. JazakAllah Khair for your ${p.a ? 'pledge' : 'offer of help'} towards our Markaz. May Allah (SWT) accept it from you and your family.`), '_blank', 'noopener'); return void mark(b, d.thank, 'thanked'); }
  if (d.mark) { if (d.mark === 'remove' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to remove'; b.classList.add('f'); return; } mark(b, d.id, d.mark); }
});
document.addEventListener('change', e => { const t = e.target; if (['land', 'rise'].includes(t.id)) C[t.id] = +t.value; else if (['ijaza', 'foreign'].includes(t.id)) C[t.id] = t.checked; else if (t.type === 'range') C.rates[t.id.slice(2)] = +t.value; else return; store.set('markaz-council', C); draw(); });
document.addEventListener('input', e => { if (e.target.id === 'q') { Q = e.target.value; people(); } });
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => D && chart(calc(), need()), 150); });
load();
