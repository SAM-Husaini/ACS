'use strict';
/* The opening. The voice needs one tap on every phone, so the first screen asks for it. Then each line brings its caption and moves the floor. */
const Opening = (() => {
  // seconds into story.mp3, Roman Urdu, English. Times are the starts of the spoken lines.
  const LINES = [
    [0, 'Assalamu Alaikum.', 'Peace be upon you.'],
    [2.7, 'Har Muharram, hum farsh-e-aza bichhate hain.', 'Every Muharram, we lay the floor of mourning.'],
    [6.9, 'Majlis barpa hoti hai. Aansu bahte hain.', 'The majlis is held. Tears flow.'],
    [11.5, 'Aur phir, farsh lapet diya jaata hai.', 'And then the floor is rolled up.'],
    [15.9, 'Kyunke hamare paas apni koi mustaqil jagah nahin.', 'Because we have no permanent place of our own.'],
    [20.8, 'Humne poocha: sab se pehli zaroorat kya hai?', 'We asked: what is the first need?'],
    [25.4, 'Sab se oopar aaya: ek mustaqil Markaz. Apna Markaz.', 'One answer came first: a permanent Markaz. Our own.'],
    [31.7, 'Jahan majlis ke liye jagah dhoondni na pade.', 'Where no one has to search for a place to hold a majlis.'],
    [35.1, 'Bachche seekhein, buzurg baithein, gham ki ghadi mein darwaza khula mile.', 'Where children learn, elders gather, and the door is open in grief.'],
    [41.6, 'Is Markaz aur Imambargah ke liye, hazaar gaz zameen chahiye.', 'This Markaz and Imambargah needs a thousand square yards of land.'],
    [47.2, 'Zameen aur taameer mila kar, ek gaz, taqreeban ek lakh rupaye.', 'Land and building together, one square yard is about ₹1 lakh.'],
    [53.2, 'Koi das gaz bichhayega, koi ek kona.', 'Some will lay ten square yards, some a corner of one.'],
    [56.9, 'Magar farsh sab ka hoga.', "The floor will be everyone's."],
    [60.3, 'Abhi koi raqam nahin deni. Sirf apna irada likhiye.', 'There is nothing to pay now. Only write what you intend.'],
    [65.3, 'Aap ka naam sirf Sadar aur Khazaanchi dekhenge.', 'Only the President and the Treasurer will see your name.'],
    [69.9, 'Aaiye, woh farsh bichhayein, jise phir kabhi lapetna na pade.', 'Come, let us lay the floor that never has to be rolled up again.']];
  // what the picture does, at the word that calls for it
  const all = 1000 * YARD, ACTS = [
    [0, () => floor({})], [4.3, () => floor({ theirs: all, over: 2600 })], [13.2, () => floor({ over: 1700 })],
    [27, () => home(true)], [41.6, () => { home(false); floor({}); }], [44.7, () => sum('1,000 square yards')], [47.2, () => sum('')],
    [49.4, () => floor({ mine: YARD, at: 499, close: true, room: 1.2 })], [51.2, () => sum('About ₹1 lakh')], [53.2, () => { sum(''); floor({ mine: 10 * YARD, at: 495, close: true, room: 1.7 }); }], [56.9, () => floor({ theirs: all, over: 2600, fresh: true })],
    [69.9, () => home(true)]];
  const box = $('#open'), PLAY = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 1.5v15l13-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
  let au = null, plot = null, line = -1, act = -1, raf = 0;
  const floor = n => plot.set(n), home = v => box.classList.toggle('home', v), sum = t => { if (t) $('#sum').textContent = t; $('#sum').classList.toggle('on', !!t); };
  const at = (list, t) => { let i = -1; while (i + 1 < list.length && list[i + 1][0] <= t) i++; return i; };
  function frame() {
    const t = au.currentTime, i = at(LINES, t), a = at(ACTS, t);
    if (i !== line) { line = i; $('#cap').innerHTML = `<b lang="ur-Latn">${LINES[i][1]}</b><span>${LINES[i][2]}</span>`; }
    while (act < a) ACTS[++act][1]();
    $('#prog').style.setProperty('--p', au.duration ? t / au.duration : 0);
    raf = au.paused ? 0 : requestAnimationFrame(frame);
  }
  const face = () => { const p = au.paused; $('#pp').innerHTML = p ? PLAY : PAUSE; $('#pp').setAttribute('aria-label', p ? 'Play' : 'Pause'); if (!p && !raf) raf = requestAnimationFrame(frame); };
  function reset() { line = act = -1; box.classList.remove('told', 'home', 'end', 'out'); sum(''); $('#cap').innerHTML = ''; }
  const api = {
    on: false,
    show() {
      if (!au) { au = new Audio('story.mp3'); au.preload = 'auto'; au.onplay = au.onpause = face; au.onended = () => { box.classList.add('end'); store.set('markaz-heard', 1); $('[data-from]').focus({ preventScroll: true }); }; plot = Plot($('#oplot')); }
      reset(); api.on = true; box.hidden = false; $('#site').inert = true; document.body.style.overflow = 'hidden'; $('[data-play]').focus({ preventScroll: true });
    },
    play() { au.currentTime = 0; au.play().then(() => { box.classList.add('told'); $('#pp').focus({ preventScroll: true }); }, () => { $('.gate p').textContent = 'The sound did not start. Please check your connection and tap again, or continue without it.'; }); },
    toggle() { au.paused ? au.play() : au.pause(); },
    shut() { if (!api.on) return; api.on = false; au.pause(); store.set('markaz-heard', 1); box.classList.add('out'); $('#site').inert = false; document.body.style.overflow = ''; setTimeout(() => { if (!api.on) box.hidden = true; }, 600); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && api.on && au && !au.paused) au.pause(); });
  return api;
})();
