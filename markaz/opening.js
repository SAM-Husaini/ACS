'use strict';
/* The opening. The voice needs one tap on every phone, so the first screen asks for it. Then each line brings its caption and moves the floor. */
const Opening = (() => {
  // seconds into story.mp3, Roman Urdu, English. Times are the starts of the spoken lines.
  const LINES = [
    [0.00, 'Bismillah-ir-Rahman-ir-Raheem.', 'In the name of Allah, the Beneficent, the Merciful.'],
    [3.12, 'Gurgaon ke bhaiyo aur behno, Assalamu Alaikum.', 'Brothers and sisters of Gurgaon, peace be upon you.'],
    [6.55, 'ACS Survey mein hamari community ne apni baat saaf keh di.', 'In the ACS Survey, our community made itself clear.'],
    [10.20, 'Apna Markaz, hamari sab se pehli tarjeeh hai.', 'Our own Markaz is our first priority.'],
    [13.43, 'Baat ho chuki. Ab amal ka waqt hai.', 'We have talked. Now is the time to act.'],
    [16.18, 'Zameen khareedne se pehle, hamein ek baat jaanni hai.', 'Before we buy land, we need to know one thing.'],
    [19.21, 'Hum sab mil kar, kitni raqam jama kar sakte hain?', 'All of us together, how much can we raise?'],
    [22.20, 'Hamein hazaar gaz zameen chahiye.', 'We need 1,000 square yards of land.'],
    [24.32, 'Hamari community barh rahi hai,', 'Our community is growing,'],
    [26.19, 'aur Markaz aisa ho jo kal bhi chhota na pade.', 'and the Markaz must not be too small tomorrow.'],
    [29.36, 'Zameen par taqreeban paanch karor lagenge.', 'The land will cost about ₹5 crore.'],
    [31.82, 'Phir taameer par, taqreeban paanch karor aur.', 'Then construction, about ₹5 crore more.'],
    [34.87, 'Is liye aap se do sawaal hain.', 'So we have two questions for you.'],
    [36.88, 'Aap khud kitna de sakte hain?', 'How much can you give yourself?'],
    [38.57, 'Aur Gurgaon ke baahar se, apne azeezon aur doston se,', 'And outside Gurgaon, from family and friends,'],
    [42.06, 'kitna jama karne ka zimma le sakte hain?', 'how much will you undertake to bring?'],
    [44.30, 'Kitni raqam, aur kab tak, yeh aap tay karein.', 'How much, and by when, is yours to decide.'],
    [47.40, 'Abhi kuch dena nahin hai, sirf apna pledge likhna hai.', 'Nothing to pay now. Only write your pledge.'],
    [51.00, 'Ahl-e-Bait, alaihimus-salaam, ki mohabbat hamare dilon mein hai,', 'Love of the Ahl al-Bayt (AS) is in our hearts,'],
    [54.79, 'hamare aansuon mein hai.', 'and in our tears.'],
    [56.37, 'Aaiye, isi mohabbat ko apne Markaz ki shakl dein.', 'Come, let us give that love the shape of our Markaz.'],
    [60.10, 'Ya Allah, jo log apni zarooraton se bacha kar yeh pledge kar rahe hain,', 'O Allah, those who set this aside from their own needs,'],
    [64.58, 'un ki qurbani qabool farma.', 'accept their sacrifice.'],
    [66.63, 'Un ke rizq mein barkat ata farma, un ke gharon ko salaamat rakh,', 'Bless their livelihood, keep their homes safe,'],
    [70.78, 'aur hum sab ko apne Markaz mein, ek saath,', 'and grant us all, together, in our own Markaz,'],
    [74.05, 'namaz aur azadari naseeb farma.', 'namaz and azadari.'],
    [76.82, 'Ilahi Aameen.', 'Ilahi Aameen.']];
  // what the picture does: the line it belongs to, seconds after that line begins, and the act
  const all = 1000 * YARD, ACTS = [
    [0, 0, () => scene('bism')], [1, 0, () => scene('homes')], [2, 0, () => scene('nine')], [3, 0, () => scene('nine b')],
    [4, 0, () => { scene(''); floor({}); }], [4, 1.3, () => floor({ mine: YARD, at: 499, close: true, room: 1.2 })],
    [5, 0, () => scene('lot')], [6, 0, () => { scene(''); floor({ theirs: 160 * YARD, over: 1800, fresh: true }); sum('How much?'); }],
    [7, 0, () => { floor({}); count(1000, ' square yards'); }], [8, 0, () => { sum(''); scene('grow'); }],
    [10, 0, () => scene('crore')], [11, 0, () => scene('crore b')], [12, 0, () => scene('asks')], [14, 0, () => scene('asks b')], [14, 1.6, () => scene('reach')],
    [16, 0, () => scene('choose')], [17, 0, () => scene('write')], [18, 0, () => scene('love')], [19, 0, () => scene('love a')], [20, 0, () => scene('love b')],
    [21, 0, () => scene('dua')], [24, 0, () => scene('pray')], [26, 0, () => home(true)]].map(([i, d, f]) => [LINES[i][0] + d, f]);
  const box = $('#open'), PLAY = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 1.5v15l13-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
  let au = null, plot = null, line = -1, act = -1, raf = 0;
  /** Stands in for the audio when someone wants the story without sound. */
  function Clock(len) { let t = 0, from = 0, end = 0; const c = { duration: len, paused: true, get currentTime() { return c.paused ? t : Math.min(len, t + (performance.now() - from) / 1000); }, set currentTime(v) { t = v; from = performance.now(); },
    play() { from = performance.now(); c.paused = false; end = setTimeout(() => { t = len; c.paused = true; c.onended(); }, (len - t) * 1000); c.onplay(); return Promise.resolve(); }, pause() { if (c.paused) return; t = c.currentTime; c.paused = true; clearTimeout(end); c.onpause(); } }; return c; }
  let sound = null, still = null;
  const floor = n => plot.set(n), home = v => box.classList.toggle('home', v), sum = (t, live) => { const e = $('#sum'); if (t) { e.textContent = t; e.classList.toggle('live', !!live); } e.classList.toggle('on', !!t); };
  /** Shows a drawn scene in place of the floor. An empty name brings the floor back. */
  let drawn = '';
  const scene = n => { box.classList.toggle('drawn', !!n); $('#scn').classList.toggle('on', !!n); const w = n.split(' ')[0]; if (n) { if (w !== drawn) $('#scn').innerHTML = Scenes.draw(w); $('#scn').dataset.on = n; } drawn = w; };
  const count = (n, unit) => { const t0 = performance.now(), me = act, step = () => { const k = calm() ? 1 : Math.min(1, (performance.now() - t0) / 1300); if (act !== me) return; sum(Math.round(n * (1 - Math.pow(1 - k, 3))).toLocaleString('en-IN') + unit); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); };
  const at = (list, t) => { let i = -1; while (i + 1 < list.length && list[i + 1][0] <= t) i++; return i; };
  function frame() {
    const t = au.currentTime, i = at(LINES, t), a = at(ACTS, t);
    if (i !== line) { line = i; $('#cap').innerHTML = `<b lang="ur-Latn">${LINES[i][1]}</b><span>${LINES[i][2]}</span>`; }
    while (act < a) ACTS[++act][1]();
    $('#prog').style.setProperty('--p', au.duration ? t / au.duration : 0);
    raf = au.paused ? 0 : requestAnimationFrame(frame);
  }
  const face = () => { const p = au.paused; box.classList.toggle('hold', p && !box.classList.contains('end')); $('#pp').innerHTML = p ? PLAY : PAUSE; $('#pp').setAttribute('aria-label', p ? 'Play' : 'Pause'); if (!p && !raf) raf = requestAnimationFrame(frame); };
  function reset() { line = act = -1; box.classList.remove('told', 'home', 'end', 'out', 'hold'); sum(''); scene(''); $('#cap').innerHTML = ''; }
  const api = {
    on: false,
    show() {
      if (!sound) { sound = new Audio('story.mp3'); sound.preload = 'auto'; still = Clock(LINES[LINES.length - 1][0] + 5); for (const x of [sound, still]) { x.onplay = x.onpause = face; x.onended = () => { box.classList.add('end'); store.set('markaz-heard', 1); $('[data-from]').focus({ preventScroll: true }); }; } plot = Plot($('#oplot')); }
      au = sound; reset(); api.on = true; box.hidden = false; $('#site').inert = true; document.body.style.overflow = 'hidden'; $('[data-play]').focus({ preventScroll: true });
    },
    play(silent) { au = silent ? still : sound; au.currentTime = 0; au.play().then(() => { box.classList.add('told'); $('#pp').focus({ preventScroll: true }); }, () => { $('#gm').textContent = 'The sound did not start. Please check your connection and tap again, or read the story without sound.'; }); },
    toggle() { au.paused ? au.play() : au.pause(); },
    shut() { if (!api.on) return; api.on = false; au.pause(); box.classList.add('out'); $('#site').inert = false; document.body.style.overflow = ''; setTimeout(() => { if (!api.on) box.hidden = true; }, 600); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && api.on && au && !au.paused) au.pause(); });
  return api;
})();
