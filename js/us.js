/* =========================================================
   РАЗДЕЛ «ДЛЯ НАС»
   Бегущие слова на фоне и сердце. Если вы оба коснётесь сердца
   в течение минуты, оно загорится и забьётся сильнее
   (у обоих, где бы вы ни были).
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;

  const FIRE_WINDOW = 60 * 1000; // касания обоих должны уложиться в минуту
  const FIRE_HOLD = 90 * 1000;   // сколько сердце горит после второго касания

  const el = {
    page: $('#page-us'),
    bg: $('#loveBg'),
    heartBtn: $('#heartBtn'),
    status: $('#heartStatus'),
    embers: $('#embers'),
    wrap: $('.heart-wrap'),
    counter: $('#togetherSeconds'),
    counterDays: $('#togetherDays')
  };

  // День знакомства: 7 сентября 2025 года, полночь по местному времени
  const MET = new Date(2025, 8, 7, 0, 0, 0);

  function updateCounter() {
    const seconds = Math.max(0, Math.floor((Date.now() - MET.getTime()) / 1000));
    el.counter.textContent = seconds.toLocaleString('ru-RU');
    const days = Math.floor(seconds / 86400);
    el.counterDays.textContent = KD.plural(seconds, ['секунда', 'секунды', 'секунд']) +
      ' с нашего знакомства 7 сентября 2025 года. Это ' + days.toLocaleString('ru-RU') + ' ' +
      KD.plural(days, ['день', 'дня', 'дней']) + '.';
  }

  /* ---------- Фразы поддержки из сердца ---------- */

  let lastPhrase = -1;

  function releasePhrase() {
    const list = KD.SUPPORT_PHRASES || [];
    if (!list.length) return;
    let i = KD.randomIndex(list.length);
    if (i === lastPhrase && list.length > 1) i = (i + 1) % list.length;
    lastPhrase = i;

    const old = el.wrap.querySelectorAll('.heart-phrase');
    if (old.length >= 3) old[0].remove();

    const bubble = make('span', 'heart-phrase', list[i]);
    bubble.style.setProperty('--drift', ((Math.random() - 0.5) * 120).toFixed(0) + 'px');
    bubble.style.setProperty('--tilt', ((Math.random() - 0.5) * 10).toFixed(1) + 'deg');
    bubble.setAttribute('role', 'status');
    el.wrap.append(bubble);
    setTimeout(() => bubble.remove(), 5200);
  }

  let store = null;
  let unsub = null;
  let timer = null;
  let visible = false;
  const taps = { sherlock: null, watson: null };

  /* ---------- Бегущие слова ---------- */

  function buildBackground() {
    const rnd = KD.seededRandom(7);
    const rows = 10;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < rows; i++) {
      const words = KD.LOVE_WORDS.slice().sort(() => rnd() - 0.5).slice(0, 9);
      const line = words.join('   ✦   ') + '   ✦   ';
      const row = make('div', 'love-row' + (i % 2 ? ' is-reverse' : ''));
      row.style.setProperty('--dur', (50 + rnd() * 40).toFixed(0) + 's');
      row.style.setProperty('--size', (1.1 + rnd() * 1.6).toFixed(2) + 'rem');
      row.style.setProperty('--alpha', (0.07 + rnd() * 0.1).toFixed(2));
      const track = make('div', 'love-track');
      track.append(make('span', null, line), make('span', null, line));
      row.append(track);
      frag.append(row);
    }
    el.bg.replaceChildren(frag);

    const embers = document.createDocumentFragment();
    for (let i = 0; i < 18; i++) {
      const e = make('span', 'ember');
      e.style.setProperty('--x', (rnd() * 100).toFixed(1) + '%');
      e.style.setProperty('--d', (2.4 + rnd() * 2.6).toFixed(2) + 's');
      e.style.setProperty('--delay', (-rnd() * 4).toFixed(2) + 's');
      e.style.setProperty('--drift', ((rnd() - 0.5) * 80).toFixed(0) + 'px');
      embers.append(e);
    }
    el.embers.replaceChildren(embers);
  }

  /* ---------- Сердце ---------- */

  function start(s) {
    stop();
    store = s;
    unsub = store.watch('state', (list) => {
      const heart = list.find((d) => d.id === 'heart') || {};
      KD.ROLE_IDS.forEach((r) => { taps[r] = heart[r] instanceof Date ? heart[r] : null; });
      update();
    }, KD.app.onStoreError);
  }

  function stop() {
    if (unsub) unsub();
    unsub = null;
    taps.sherlock = null;
    taps.watson = null;
  }

  function isFresh(date, now, ms) {
    return Boolean(date) && now - date.getTime() <= ms;
  }

  function update() {
    updateCounter();
    const now = Date.now();
    const mine = taps[KD.app.role];
    const other = taps[KD.otherRole(KD.app.role)];
    const otherName = KD.roleName(KD.otherRole(KD.app.role));

    const both = mine && other && Math.abs(mine - other) <= FIRE_WINDOW;
    const fire = both && now - Math.max(mine, other) <= FIRE_HOLD;

    el.page.classList.toggle('is-fire', Boolean(fire));
    el.heartBtn.setAttribute('aria-pressed', String(Boolean(fire)));

    if (fire) {
      el.status.textContent = 'Сердце горит: вы коснулись его вместе';
    } else if (isFresh(mine, now, FIRE_WINDOW)) {
      const left = Math.ceil((FIRE_WINDOW - (now - mine.getTime())) / 1000);
      el.status.textContent = 'Твоё касание есть. Ждём, когда коснётся ' + otherName + ': ещё ' + left + ' с';
    } else if (isFresh(other, now, FIRE_WINDOW)) {
      const left = Math.ceil((FIRE_WINDOW - (now - other.getTime())) / 1000);
      el.status.textContent = otherName + ' коснулся(лась) сердца. Коснись и ты в течение ' + left + ' с';
    } else {
      el.status.textContent = 'Коснитесь сердца вдвоём в течение минуты, и оно загорится';
    }
  }

  function tap() {
    if (!store) return;
    el.heartBtn.classList.remove('is-tapped');
    void el.heartBtn.offsetWidth; // перезапуск анимации
    el.heartBtn.classList.add('is-tapped');
    if (navigator.vibrate) navigator.vibrate(30);
    taps[KD.app.role] = new Date();
    releasePhrase();
    update();
    KD.run(store.set('state', 'heart', { [KD.app.role]: window.Store.SERVER_TIME }, true));
  }

  el.heartBtn.addEventListener('click', tap);

  function enter() {
    visible = true;
    update();
    clearInterval(timer);
    timer = setInterval(update, 1000);
  }

  function leave() {
    visible = false;
    clearInterval(timer);
    timer = null;
  }

  buildBackground();

  KD.us = { start, stop, enter, leave, update, isVisible: () => visible };
})();
