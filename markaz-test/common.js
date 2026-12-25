// Shared by the register and the Council page: money, months, calls to the backend, and the plot itself.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const L = 1e5, CR = 1e7, YARD = L, FUND = 4707702;   // ₹10 Cr over 1,000 sq yd is ₹1 lakh a square; the fund is the audited figure at 31 March 2026
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const trim = (n, d) => String(+n.toFixed(d));
const rs = n => n >= CR ? '₹' + trim(n / CR, 2) + ' crore' : n >= L ? '₹' + trim(n / L, 2) + ' lakh' : inr(n);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ym = k => Math.floor(k / 12) + '-' + String(k % 12 + 1).padStart(2, '0'), mk = s => +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1;   // months as "2027-03" and as a running count
const mName = s => MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4);
const nowK = () => { const d = new Date(Date.now() + 19800000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const store = { get(k) { try { return JSON.parse(localStorage.getItem('test-' + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('test-' + k) : localStorage.setItem('test-' + k, JSON.stringify(v)); } catch (e) {} } };
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

/** Plain-text POST and simple GET, so Apps Script needs no preflight. Always resolves; {error:'net'} when nothing came back. */
async function call(body, link = '') {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 40000);
  try {
    const r = await fetch(window.MARKAZ.endpoint + (link ? '?g=' + link : ''), body ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: c.signal } : { signal: c.signal });
    return await r.json();
  } catch (e) { return { ok: false, error: 'net' }; } finally { clearTimeout(t); }
}

/**
 * The plot: 1,000 tiles, 40 by 25, laid from the near edge like a floor. Up close each tile carries an eight-pointed star.
 * set({fund, theirs, mine, close, room, over}) in rupees; room widens the close view; at lays mine from that tile instead of the next free one; over is how long the laying takes. Tiles that are no longer there are lifted, last first. With close, the camera moves in until the person's own tiles can be seen.
 */
function Plot(cv) {
  const C = 40, R = 25, g = cv.getContext('2d'), dark = cv.dataset.on === 'dark';
  const ink = dark ? { bare: '#12304D', edge: 'rgba(201,175,123,.16)', fund: '#3F7FB5', theirs: '#C9AF7B', mine: '#F0C869', star: 'rgba(7,31,54,.34)' } : { bare: '#FBF8F2', edge: '#E3D8C2', fund: '#124B7C', theirs: '#C9AF7B', mine: '#D09A31', star: 'rgba(255,255,255,.5)' };
  let s = { fund: 0, theirs: 0, mine: 0 }, cam = { x: C / 2, y: R / 2, w: C + 1.2 }, to = cam, from = cam, t0 = 0, was = 0, raf = 0, total = 0, over = 900;
  const ease = t => 1 - Math.pow(1 - t, 4), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function star(cx, cy, r) { g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + Math.PI / 8, q = i % 2 ? r : r * .7; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.closePath(); }
  function paint(now) {
    const W = cv.clientWidth, H = cv.clientHeight; if (!W) { raf = 0; return; }
    const d = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const el = calm() ? 1e9 : now - t0, e = ease(clamp(el / 900, 0, 1)); cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e };
    const z = W / cam.w, F = Math.round(s.fund / YARD), T = F + Math.round(s.theirs / YARD), M = s.mine / YARD, A = s.at || T, span = Math.max(1, Math.abs(total - was)), step = Math.min(70, over / span);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    for (let k = 0; k < C * R; k++) {
      const x = W / 2 + (k % C - cam.x) * z, y = H / 2 + (R - 1 - Math.floor(k / C) - cam.y) * z; if (x > W || y > H || x < -z || y < -z) continue;
      const p = z * .07, b = z - 2 * p, r = Math.min(5, z * .13);
      g.fillStyle = ink.bare; g.beginPath(); g.roundRect(x + p, y + p, b, b, r); g.fill(); if (z > 9) { g.strokeStyle = ink.edge; g.lineWidth = 1; g.stroke(); }
      const gone = k >= total && k < was, fill = gone || k < T ? 1 : k >= A ? clamp(A + M - k, 0, 1) : 0; if (!fill) continue;
      const a = gone ? 1 - ease(clamp((el - (was - k) * step) / 420, 0, 1)) : k < was ? 1 : ease(clamp((el - 150 - (k - was) * step) / 420, 0, 1)); if (!a) continue;
      const lift = (1 - a) * z * .5, h = b * fill; g.save(); g.globalAlpha = a; g.translate(0, -lift);
      g.beginPath(); g.roundRect(x + p, y + p, b, b, r); g.clip(); g.fillStyle = k < F ? ink.fund : gone || k < T ? ink.theirs : ink.mine; g.fillRect(x + p, y + p + b - h, b, h);
      if (z > 15) { g.strokeStyle = ink.star; g.lineWidth = Math.max(1, z * .035); star(x + z / 2, y + z / 2, z * .3); g.stroke(); star(x + z / 2, y + z / 2, z * .13); g.stroke(); }
      g.restore();
    }
    raf = el < over + 1400 ? requestAnimationFrame(paint) : 0;
  }
  const go = () => { if (!raf) raf = requestAnimationFrame(paint); };
  new ResizeObserver(go).observe(cv);
  return {
    set(n) {
      const old = total; s = { fund: n.fund || 0, theirs: n.theirs || 0, mine: n.mine || 0, at: n.at };
      const T = Math.round(s.fund / YARD) + Math.round(s.theirs / YARD), m = Math.ceil(s.mine / YARD); A = n.at || T; total = Math.min(C * R, A + m); was = n.fresh ? 0 : n.at || old; over = n.over || 900;
      from = cam; to = { x: C / 2, y: R / 2, w: C + 1.2 };
      if (n.close && m && m < 27) { const a = A % C, row = R - 1 - Math.floor(A / C); if (a + m <= C) { const w = Math.max(s.mine < YARD ? 5 : 9, m + 6 - (s.mine < YARD ? 2 : 0)) * (n.room || 1), h = w * cv.clientHeight / (cv.clientWidth || 1); to = { w, x: clamp(a + m / 2, w / 2 - .4, C + .4 - w / 2), y: clamp(row + .5, h / 2 - .4, R + .4 - h / 2) }; } }
      t0 = performance.now(); go();
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `A plot of 1,000 squares. ${T} are laid${s.mine ? `, and ${yards(s.mine)} would be yours` : ''}.`);
    }
  };
}
const yards = a => { const y = a / YARD, part = { .1: 'a tenth', .2: 'a fifth', .25: 'a quarter', .5: 'half', .75: 'three quarters' }[y]; return y >= 1 ? trim(y, 2) + (y === 1 ? ' square yard' : ' square yards') : part ? part + ' of a square yard' : y < .1 ? 'a part of the floor' : trim(y, 2) + ' of a square yard'; };
