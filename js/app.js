/* =========================================================
   КАРКАС САЙТА
   Вход (кто ты и код пары), меню и разделы, кто в сети,
   настройки, фон. Запускается последним.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, $$, make, saved } = KD;

  const KEYS = {
    role: 'kinokoleso:role',
    room: 'kinokoleso:room',
    sound: 'kinokoleso:sound',
    legacyName: 'kinokoleso:name', // имя из первой версии сайта
    intro: 'kinokoleso:intro'
  };
  const ROOM_RE = /^[A-Za-z0-9_-]{12,64}$/;
  const ONLINE_MS = 150 * 1000; // «в сети», если заходил(а) последние 2,5 минуты

  const app = (KD.app = {
    role: saved.get(KEYS.role) || '',
    room: saved.get(KEYS.room) || '',
    store: null,
    members: {},
    route: null,
    onStoreError(err) {
      console.error(err);
      el.errorBanner.textContent = KD.errorText(err);
      el.errorBanner.hidden = false;
    }
  });

  if (!KD.ROLES[app.role]) app.role = '';

  const el = {
    setup: $('#setup'),
    setupForm: $('#setupForm'),
    roomInput: $('#roomInput'),
    genRoomBtn: $('#genRoomBtn'),
    setupError: $('#setupError'),

    app: $('#app'),
    presence: $('#presence'),
    settingsBtn: $('#settingsBtn'),
    demoBanner: $('#demoBanner'),
    errorBanner: $('#errorBanner'),
    pages: $$('.page'),
    navLinks: $$('.nav-link'),

    settingsDialog: $('#settingsDialog'),
    settingsForm: $('#settingsForm'),
    settingsRoom: $('#settingsRoom'),
    copyLinkBtn: $('#copyLinkBtn'),
    soundToggle: $('#soundToggle'),
    notifyToggle: $('#notifyToggle'),
    peekBox: $('#peekBox'),
    leaveBtn: $('#leaveBtn'),
    introToggle: $('#introToggle'),
    intro: $('#intro'),
    introSkip: $('#introSkip'),
    introSub: $('#introSub'),

    dust: $('#dust')
  };

  /* =================== Вход =================== */

  function showSetup(prefillRoom) {
    el.app.hidden = true;
    el.setup.hidden = false;
    el.setupError.hidden = true;
    $$('input[name="role"]', el.setupForm).forEach((r) => { r.checked = r.value === app.role; });
    el.roomInput.value = prefillRoom || app.room;
  }

  function setupError(message, field) {
    el.setupError.textContent = message;
    el.setupError.hidden = false;
    if (field) field.focus();
  }

  el.genRoomBtn.addEventListener('click', () => {
    el.roomInput.value = KD.makeRoomCode();
    el.roomInput.focus();
  });

  el.setupForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const picked = $('input[name="role"]:checked', el.setupForm);
    const room = el.roomInput.value.trim();
    if (!picked) {
      setupError('Выберите, кто вы: Шерлок или Ватсон.', $('input[name="role"]', el.setupForm));
      return;
    }
    if (!ROOM_RE.test(room)) {
      setupError('Код должен быть от 12 до 64 символов: латинские буквы, цифры, дефис или подчёркивание.', el.roomInput);
      return;
    }
    app.role = picked.value;
    app.room = room;
    saved.set(KEYS.role, app.role);
    saved.set(KEYS.room, app.room);
    enter();
  });

  async function enter() {
    el.setup.hidden = true;
    el.app.hidden = false;
    playIntro();
    el.errorBanner.hidden = true;

    if (window.Store.configMissing) {
      el.demoBanner.textContent = 'Не найден файл js/config.js с настройками Firebase. Скопируйте его из прошлой версии сайта. Пока фильмы сохраняются только в этом браузере.';
      el.demoBanner.hidden = false;
    } else {
      el.demoBanner.hidden = window.Store.hasFirebase;
    }

    stopAll();
    app.store = window.Store.open(app.room);
    app.route = null;
    applyRoute();
    renderPresence();

    try {
      await app.store.connect();
    } catch (err) {
      app.onStoreError(err);
      return;
    }

    KD.kino.start(app.store);
    KD.corner.start(app.store);
    KD.us.start(app.store);
    KD.frame.start(app.store);
    KD.cinema.start(app.store);
    KD.music.start(app.store);
    KD.home.start(app.store);
    KD.midnight.start(app.store);
    startPresence();
    checkBackupReminder();
  }

  function stopAll() {
    stopPresence();
    KD.kino.stop();
    KD.corner.stop();
    KD.us.stop();
    KD.frame.stop();
    KD.cinema.stop();
    KD.music.stop();
    KD.home.stop();
    KD.midnight.stop();
    if (app.store) app.store.disconnect();
    app.store = null;
  }

  /* =================== Меню и разделы =================== */

  const ROUTES = ['kino', 'corner', 'us', 'frame', 'cinema', 'music', 'midnight'];

  function routeFromHash() {
    const name = location.hash.replace(/^#\/?/, '');
    return ROUTES.includes(name) ? name : 'home';
  }

  function applyRoute() {
    if (el.app.hidden) return;
    const name = routeFromHash();
    if (name === app.route) return;
    const prev = app.route;
    app.route = name;

    el.pages.forEach((p) => { p.hidden = p.dataset.page !== name; });
    document.body.dataset.route = name;
    el.navLinks.forEach((a) => {
      if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    if (prev && KD[prev] && KD[prev].leave) KD[prev].leave();
    if (KD[name] && KD[name].enter) KD[name].enter();
    if (name === 'kino') KD.kino.resize();
    if (prev) window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', applyRoute);

  /* =================== Кто в сети =================== */

  let presenceUnsub = null;
  let presenceTimer = null;

  function ping() {
    if (!app.store || !app.role) return;
    app.store
      .set('members', app.role, { name: KD.roleName(app.role), lastSeen: window.Store.SERVER_TIME }, true)
      .catch((err) => console.warn('Не удалось отметиться в сети', err));
  }

  function startPresence() {
    stopPresence();
    presenceUnsub = app.store.watch('members', (list) => {
      app.members = {};
      list.forEach((m) => { app.members[m.id] = m; });
      renderPresence();
    }, app.onStoreError);
    ping();
    presenceTimer = setInterval(() => {
      if (document.visibilityState === 'visible') ping();
      renderPresence();
    }, 60 * 1000);
  }

  function stopPresence() {
    if (presenceUnsub) presenceUnsub();
    presenceUnsub = null;
    clearInterval(presenceTimer);
    presenceTimer = null;
    app.members = {};
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.store) {
      ping();
      renderPresence();
    }
  });

  function renderPresence() {
    const frag = document.createDocumentFragment();
    // Сначала второй человек, потом ты
    [KD.otherRole(app.role), app.role].forEach((r) => {
      if (!KD.ROLES[r]) return;
      const isMe = r === app.role;
      const member = app.members[r];
      const seen = member && member.lastSeen instanceof Date ? member.lastSeen : null;
      const online = isMe || (seen && Date.now() - seen.getTime() < ONLINE_MS);
      const status = isMe ? 'это ты' : online ? 'в сети' : seen ? 'был(а) ' + KD.timeAgo(seen) : 'не заходил(а)';

      const item = make('span', 'presence-item' + (online ? ' is-online' : '') + (isMe ? ' is-me' : ''));
      item.title = KD.roleName(r) + ': ' + status;
      const avatar = make('span', 'avatar', KD.ROLES[r].initial);
      avatar.append(make('span', 'presence-dot'));
      item.append(avatar);
      if (!isMe) {
        const text = make('span', 'presence-text');
        text.append(make('span', 'presence-name', KD.roleName(r)), make('span', 'presence-when', status));
        item.append(text);
      }
      frag.append(item);
    });
    el.presence.replaceChildren(frag);
    el.settingsBtn.setAttribute('aria-label', 'Настройки. Ты — ' + KD.roleName(app.role));
  }

  /* =================== Настройки =================== */

  function shareLink() {
    return location.href.split('#')[0] + '#room=' + encodeURIComponent(app.room);
  }

  el.settingsBtn.addEventListener('click', () => {
    $$('input[name="settingsRole"]', el.settingsForm).forEach((r) => { r.checked = r.value === app.role; });
    el.settingsRoom.textContent = app.room;
    el.soundToggle.checked = KD.sound.enabled;
    el.notifyToggle.checked = 'Notification' in window && Notification.permission === 'granted' && saved.get('kinokoleso:notify') === 'on';
    el.notifyToggle.disabled = !('Notification' in window) || Notification.permission === 'denied';
    el.peekBox.open = false;
    el.introToggle.checked = saved.get(KEYS.intro) !== 'off';
    el.copyLinkBtn.textContent = 'Скопировать ссылку для второго';
    bk.info.textContent = backupInfoText();
    bk.status.textContent = '';
    el.settingsDialog.showModal();
  });

  el.copyLinkBtn.addEventListener('click', async () => {
    const link = shareLink();
    try {
      await navigator.clipboard.writeText(link);
      el.copyLinkBtn.textContent = 'Ссылка скопирована';
    } catch (e) {
      window.prompt('Скопируйте ссылку:', link);
    }
  });

  el.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const picked = $('input[name="settingsRole"]:checked', el.settingsForm);
    KD.sound.enabled = el.soundToggle.checked;
    saved.set(KEYS.intro, el.introToggle.checked ? 'on' : 'off');
    saved.set(KEYS.sound, KD.sound.enabled ? 'on' : 'off');

    if (el.notifyToggle.checked && 'Notification' in window) {
      saved.set('kinokoleso:notify', 'on');
      if (Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    } else {
      saved.set('kinokoleso:notify', 'off');
    }

    if (picked && picked.value !== app.role) {
      app.role = picked.value;
      saved.set(KEYS.role, app.role);
      ping();
      renderPresence();
      KD.kino.render();
      KD.corner.renderAll();
      KD.us.update();
      KD.home.render();
      KD.midnight.update();
    }
    el.settingsDialog.close();
  });

  el.leaveBtn.addEventListener('click', () => {
    stopAll();
    app.room = '';
    saved.remove(KEYS.room);
    el.settingsDialog.close();
    showSetup('');
  });

  KD.closeOnBackdrop(el.settingsDialog);

  /* =================== Резервная копия =================== */

  const bk = {
    banner: $('#backupBanner'),
    nowBtn: $('#backupNowBtn'),
    laterBtn: $('#backupLaterBtn'),
    btn: $('#backupBtn'),
    restore: $('#restoreInput'),
    info: $('#backupInfo'),
    status: $('#backupStatus')
  };
  const BACKUP_EVERY = 14 * 24 * 3600 * 1000;

  function backupInfoText() {
    const last = KD.backup.lastBackup();
    return (last
      ? 'Последняя копия с этого устройства: ' + KD.formatDay(last) + '. '
      : 'С этого устройства копию ещё не сохраняли. ') +
      'Файл хранит фильмы, оценки, фото, задания, награды и календарь. Держите его в облаке или в Telegram.';
  }

  async function doBackup(statusEl) {
    bk.btn.disabled = true;
    try {
      const counts = await KD.backup.exportAll((t) => { if (statusEl) statusEl.textContent = t; });
      const msg = 'Копия сохранена: фильмов ' + counts.movies + ', фото ' + counts.photos + '.';
      if (statusEl) statusEl.textContent = msg;
      KD.toast(msg);
      bk.banner.hidden = true;
      bk.info.textContent = backupInfoText();
    } catch (err) {
      console.error(err);
      const msg = err.code ? KD.errorText(err) : 'Не удалось сохранить копию: ' + err.message;
      if (statusEl) statusEl.textContent = msg;
      KD.toast(msg);
    } finally {
      bk.btn.disabled = false;
    }
  }

  // Мягкое напоминание раз в две недели
  function checkBackupReminder() {
    if (!window.Store.hasFirebase) return;
    const now = Date.now();
    let first = Number(saved.get('kinokoleso:firstSeen'));
    if (!first) { first = now; saved.set('kinokoleso:firstSeen', String(now)); }
    const snooze = Number(saved.get('kinokoleso:backupSnooze')) || 0;
    const last = KD.backup.lastBackup();
    const due = last ? now - last.getTime() > BACKUP_EVERY : now - first > BACKUP_EVERY / 2;
    bk.banner.hidden = !(due && now > snooze);
  }

  bk.btn.addEventListener('click', () => doBackup(bk.status));
  bk.nowBtn.addEventListener('click', () => doBackup(null));
  bk.laterBtn.addEventListener('click', () => {
    saved.set('kinokoleso:backupSnooze', String(Date.now() + 3 * 24 * 3600 * 1000));
    bk.banner.hidden = true;
  });

  bk.restore.addEventListener('change', async () => {
    const file = bk.restore.files && bk.restore.files[0];
    bk.restore.value = '';
    if (!file) return;
    try {
      const res = await KD.backup.importFile(file, (t) => { bk.status.textContent = t; });
      bk.status.textContent = 'Готово. Вернули записей: ' + res.added + '. Уже были на месте: ' + res.skipped + '.';
    } catch (err) {
      console.error(err);
      bk.status.textContent = err.code ? KD.errorText(err) : err.message;
    }
  });


  /* =================== 3D-заставка при входе =================== */
  // Показывается один раз за сеанс (и не показывается, если выключена
  // в настройках или в системе включено «уменьшить движение»).
  // Саму 3D-сцену рисует js/intro.js; если он не загрузится, заставка
  // всё равно аккуратно покажет надпись и исчезнет.

  const INTRO_MS = 5600;
  let introTimers = [];

  function playIntro() {
    let seen = false;
    try { seen = sessionStorage.getItem('kd:introSeen') === '1'; } catch (e) { /* нет хранилища */ }
    if (seen || KD.reduceMotion || saved.get(KEYS.intro) === 'off') return;
    try { sessionStorage.setItem('kd:introSeen', '1'); } catch (e) { /* ничего */ }

    const other = KD.otherRole(app.role);
    el.introSub.textContent = 'и ' + KD.roleName(other) + ' рядом';
    el.intro.hidden = false;
    el.intro.classList.remove('is-leaving', 'show-title');
    KD.introRun = true;
    if (KD.intro3d) KD.intro3d.start();
    else import('./intro.js?v=5.5').catch(() => {});

    introTimers.push(setTimeout(() => el.intro.classList.add('show-title'), 2600));
    introTimers.push(setTimeout(finishIntro, INTRO_MS));
  }

  function finishIntro() {
    introTimers.forEach(clearTimeout);
    introTimers = [];
    if (el.intro.hidden) return;
    el.intro.classList.add('is-leaving');
    setTimeout(() => {
      el.intro.hidden = true;
      KD.introRun = false;
      if (KD.intro3d) KD.intro3d.stop();
    }, 900);
  }

  KD.finishIntro = finishIntro;
  el.introSkip.addEventListener('click', finishIntro);
  el.intro.addEventListener('click', (e) => { if (e.target !== el.introSkip) finishIntro(); });

  /* =================== Фон: пылинки в свете фонаря =================== */

  function buildDust() {
    if (KD.reduceMotion) return;
    const rnd = KD.seededRandom(221);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 22; i++) {
      const s = make('span');
      s.style.setProperty('--x', (rnd() * 100).toFixed(1) + '%');
      s.style.setProperty('--s', (1.5 + rnd() * 3).toFixed(1) + 'px');
      s.style.setProperty('--d', (14 + rnd() * 18).toFixed(1) + 's');
      s.style.setProperty('--delay', (-rnd() * 30).toFixed(1) + 's');
      s.style.setProperty('--drift', ((rnd() - 0.5) * 120).toFixed(0) + 'px');
      frag.append(s);
    }
    el.dust.append(frag);
  }

  /* =================== Запуск =================== */

  buildDust();

  // Ссылка вида сайт/#room=КОД сразу подставляет код пары
  const hashRoom = location.hash.startsWith('#room=')
    ? new URLSearchParams(location.hash.slice(1)).get('room')
    : null;
  if (hashRoom !== null) history.replaceState(null, '', location.pathname + location.search);

  // Первая версия сайта хранила имя, а не роль
  if (!app.role) {
    const legacy = saved.get(KEYS.legacyName);
    if (legacy === 'Шерлок') app.role = 'sherlock';
    if (legacy === 'Ватсон') app.role = 'watson';
  }

  if (hashRoom && ROOM_RE.test(hashRoom) && hashRoom !== app.room) {
    showSetup(hashRoom);
  } else if (app.role && app.room) {
    enter();
  } else {
    showSetup('');
  }
})();
