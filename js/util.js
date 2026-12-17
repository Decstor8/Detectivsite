/* =========================================================
   ОБЩИЕ ПОМОЩНИКИ
   Всё складывается в один объект window.KD, чтобы разделы
   сайта (киноколесо, тайный уголок, для нас) могли ими пользоваться.
   ========================================================= */

(function () {
  'use strict';

  const KD = (window.KD = window.KD || {});

  KD.$ = (selector, root) => (root || document).querySelector(selector);
  KD.$$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  // Наши роли. id хранится в базе, name показывается на сайте.
  KD.ROLES = {
    sherlock: { id: 'sherlock', name: 'Шерлок', dative: 'Шерлоку', initial: 'Ш' },
    watson: { id: 'watson', name: 'Ватсон', dative: 'Ватсону', initial: 'В' }
  };
  KD.ROLE_IDS = ['sherlock', 'watson'];
  KD.otherRole = (id) => (id === 'sherlock' ? 'watson' : 'sherlock');
  KD.roleName = (id) => (KD.ROLES[id] ? KD.ROLES[id].name : id || '');
  KD.roleDative = (id) => (KD.ROLES[id] ? KD.ROLES[id].dative : id || '');
  KD.roleGenitive = (id) => ({ sherlock: 'Шерлока', watson: 'Ватсона' }[id] || id || '');

  KD.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // localStorage может быть недоступен — тогда просто ничего не запоминаем
  KD.saved = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ничего */ } },
    remove(k) { try { localStorage.removeItem(k); } catch (e) { /* ничего */ } }
  };

  // Создать элемент. textContent защищает от вставки чужого HTML.
  KD.make = function (tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  KD.plural = function (n, forms) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return forms[0];
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
    return forms[2];
  };

  KD.points = (n) => n + ' ' + KD.plural(n, ['очко', 'очка', 'очков']);

  KD.joinNames = function (names) {
    if (names.length < 2) return names.join('');
    return names.slice(0, -1).join(', ') + ' и ' + names[names.length - 1];
  };

  KD.cleanText = (value) => String(value || '').replace(/\s+/g, ' ').trim();

  // «Дюна: Часть 2» и «дюна часть 2» считаем одним фильмом
  KD.normalizeTitle = (title) =>
    String(title).toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /* ---------- Даты ---------- */

  const pad = (n) => String(n).padStart(2, '0');

  KD.formatDay = (date) => date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  KD.formatDayWeekday = (date) =>
    date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });

  KD.isToday = (date) => Boolean(date) && date.toDateString() === new Date().toDateString();

  // 'YYYY-MM-DD' по местному времени
  KD.dateKey = (date) => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());

  KD.parseDateKey = function (key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  // Понедельник недели, в которую входит дата
  KD.weekStart = function (date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  };

  KD.formatWeek = function (monday) {
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);
    if (monday.getMonth() === sunday.getMonth()) {
      return monday.getDate() + '–' + KD.formatDay(sunday);
    }
    return KD.formatDay(monday) + ' – ' + KD.formatDay(sunday);
  };

  KD.timeAgo = function (date) {
    const diff = Date.now() - date.getTime();
    const min = Math.round(diff / 60000);
    if (min < 1) return 'только что';
    if (min < 60) return min + ' мин назад';
    const hours = Math.round(min / 60);
    if (hours < 24) return hours + ' ч назад';
    const days = Math.round(hours / 24);
    if (days === 1) return 'вчера';
    if (days < 7) return days + ' ' + KD.plural(days, ['день', 'дня', 'дней']) + ' назад';
    return KD.formatDay(date);
  };

  /* ---------- Случайность ---------- */

  KD.randomIndex = function (n) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  };

  KD.makeRoomCode = function () {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    const buf = new Uint32Array(12);
    crypto.getRandomValues(buf);
    let code = 'kino-';
    buf.forEach((x, i) => {
      code += abc[x % abc.length];
      if (i === 5) code += '-';
    });
    return code;
  };

  // Повторяемая «случайность»: одинаковая у вас обоих для одной недели
  KD.hashString = function (str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  KD.seededRandom = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ---------- Сообщения и ошибки ---------- */

  KD.errorText = function (err) {
    const code = (err && err.code) || '';
    const message = (err && err.message) || String(err);
    if (code.includes('permission-denied')) return 'База не пускает. Обновите правила Firestore (README, раздел «Правила»).';
    if (code.includes('not-found')) return 'Запись не найдена: возможно, её уже удалили.';
    if (code.includes('unavailable')) return 'Нет связи с базой. Проверьте интернет.';
    if (code.includes('resource-exhausted')) return 'Бесплатный лимит базы на сегодня исчерпан. Завтра всё заработает снова.';
    if (code === 'quota') return 'В демо-режиме в браузере кончилось место. Подключите Firebase.';
    if (/import|fetch/i.test(message)) return 'Не удалось загрузить Firebase. Проверьте интернет.';
    return 'Что-то пошло не так: ' + message;
  };

  let toastTimer = null;

  KD.hideToast = function () {
    clearTimeout(toastTimer);
    const box = document.getElementById('toast');
    if (box) box.hidden = true;
  };

  KD.toast = function (message, action) {
    const box = document.getElementById('toast');
    if (!box) return;
    clearTimeout(toastTimer);
    box.replaceChildren(KD.make('span', null, message));
    if (action) {
      const btn = KD.make('button', 'toast-action', action.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        KD.hideToast();
        action.run();
      });
      box.append(btn);
    }
    box.hidden = false;
    toastTimer = setTimeout(KD.hideToast, action ? 7000 : 3800);
  };

  KD.run = async function (promise, successMessage) {
    try {
      const result = await promise;
      if (successMessage) KD.toast(successMessage);
      return result;
    } catch (err) {
      console.error(err);
      KD.toast(KD.errorText(err));
      return undefined;
    }
  };

  // Кнопка с подтверждением вторым нажатием (для удаления и покупок)
  KD.armButton = function (btn, confirmLabel, action) {
    btn.addEventListener('click', () => {
      if (btn.dataset.armed === '1') {
        clearTimeout(btn._armTimer);
        btn.dataset.armed = '';
        btn.textContent = btn.dataset.label;
        btn.classList.remove('is-armed');
        action();
        return;
      }
      btn.dataset.label = btn.textContent;
      btn.dataset.armed = '1';
      btn.textContent = confirmLabel;
      btn.classList.add('is-armed');
      btn._armTimer = setTimeout(() => {
        btn.dataset.armed = '';
        btn.textContent = btn.dataset.label;
        btn.classList.remove('is-armed');
      }, 4000);
    });
  };

  // Закрытие окна по клику на затемнённый фон
  KD.closeOnBackdrop = function (dialog) {
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dialog.close();
    });
  };

  /* ---------- Звук щелчка колеса ---------- */

  let audio = null;
  let lastTick = 0;

  KD.sound = {
    enabled: KD.saved.get('kinokoleso:sound') !== 'off',
    // На телефонах звук включается только после нажатия — вызываем при клике
    unlock() {
      if (!this.enabled) return;
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        if (audio.state === 'suspended') audio.resume();
      } catch (e) { audio = null; }
    },
    tick() {
      if (!KD.sound.enabled || !audio) return;
      const now = performance.now();
      if (now - lastTick < 40) return;
      lastTick = now;
      try {
        const t = audio.currentTime;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1500, t);
        osc.frequency.exponentialRampToValueAtTime(700, t + 0.03);
        gain.gain.setValueAtTime(0.05, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.06);
      } catch (e) { /* без звука */ }
    }
  };
})();

/* Объёмный наклон карточек за курсором — только на компьютере с мышью */
(function () {
  'use strict';
  const KD = window.KD;
  if (KD.reduceMotion || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const SEL = '.env3d, .task, .case, .score, .add-card, .tcard:not(.night-card)';
  let current = null;

  function reset(card) {
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    card.classList.remove('is-tilting');
  }

  document.addEventListener('pointermove', (e) => {
    const card = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (current && current !== card) reset(current);
    current = card;
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    card.style.setProperty('--rx', (-y * 8).toFixed(2) + 'deg');
    card.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
    card.classList.add('is-tilting');
  }, { passive: true });

  document.addEventListener('pointerleave', () => { if (current) reset(current); current = null; });
})();
