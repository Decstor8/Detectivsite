/* =========================================================
   РАЗДЕЛ «КАДР ДНЯ»
   Селфи прямо с камеры (с разрешения), подпись и 3D-галерея
   в виде киноплёнки, по дням. За первый кадр дня — баллы.
   Камера включается только по кнопке и выключается сразу после.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;
  const SERVER = () => window.Store.SERVER_TIME;
  const POINTS = 15; // за первый кадр дня у каждого

  const el = {
    openBtn: $('#selfieOpenBtn'),
    statusLine: $('#frameStatus'),
    reel: $('#reel'),
    reelEmpty: $('#reelEmpty'),

    camDialog: $('#camDialog'),
    camStage: $('#camStage'),
    video: $('#camVideo'),
    canvas: $('#camCanvas'),
    preview: $('#camPreview'),
    shutter: $('#shutterBtn'),
    retake: $('#retakeBtn'),
    saveBtn: $('#camSaveBtn'),
    flip: $('#flipBtn'),
    camCaption: $('#camCaption'),
    camError: $('#camError'),
    camClose: $('#camClose'),
    fileFallback: $('#selfieFallback'),

    bigDialog: $('#selfieDialog'),
    bigImg: $('#selfieBig'),
    bigCaption: $('#selfieCaption'),
    bigMeta: $('#selfieMeta'),
    bigDelete: $('#selfieDelete'),
    bigClose: $('#selfieClose')
  };

  let store = null;
  let unsub = null;
  const st = { list: [], visible: false, current: null };
  const cam = { stream: null, shot: null, facing: 'user' };

  const me = () => KD.app.role;
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  function dayTitle(date) {
    const wd = date.toLocaleDateString('ru-RU', { weekday: 'long' });
    return date.getDate() + ' ' + MONTHS[date.getMonth()] + ', ' + wd;
  }

  /* =================== Подключение =================== */

  function start(s) {
    stop();
    store = s;
    unsub = store.watch('selfies', (list) => {
      st.list = list;
      render();
      pushSummary();
    }, KD.app.onStoreError, { orderBy: 'at', desc: true, limit: 200 });
  }

  function stop() {
    if (unsub) unsub();
    unsub = null;
    st.list = [];
    closeCamera();
  }

  function enter() {
    st.visible = true;
    maybeRemind();
  }

  function leave() {
    st.visible = false;
    closeCamera();
    if (el.camDialog.open) el.camDialog.close();
  }

  function doneToday(role) {
    const today = KD.dateKey(new Date());
    return st.list.some((p) => p.by === role && p.day === today);
  }

  // Передаём в «Тайный уголок» баллы за кадры дня и отметки «сделано сегодня»
  function pushSummary() {
    const earned = { sherlock: 0, watson: 0 };
    const entries = [];
    const today = KD.dateKey(new Date());
    const seen = {};
    // первый кадр каждого дня у каждого человека приносит баллы
    [...st.list].sort((a, b) => (a.at || 0) - (b.at || 0)).forEach((p) => {
      const key = p.by + '|' + p.day;
      if (seen[key] || !(p.by in earned)) return;
      seen[key] = true;
      earned[p.by] += POINTS;
      entries.push({ points: POINTS, text: 'Кадр дня', by: p.by, at: p.at });
    });
    const todayByRole = { sherlock: doneToday('sherlock'), watson: doneToday('watson') };
    if (KD.corner && KD.corner.onSelfieSummary) {
      KD.corner.onSelfieSummary({ earned, entries, todayByRole, points: POINTS });
    }
  }

  /* =================== Напоминание о кадре дня =================== */

  function maybeRemind() {
    if (!store || doneToday(me())) return;
    const key = 'kinokoleso:selfieReminded';
    const today = KD.dateKey(new Date());
    if (KD.saved.get(key) === today) return;
    KD.saved.set(key, today);
    KD.toast('Пора сделать кадр дня! +' + POINTS + ' очков', {
      label: 'Снять',
      run: openCamera
    });
    if ('Notification' in window && Notification.permission === 'granted' && KD.saved.get('kinokoleso:notify') === 'on') {
      try { new Notification('Шерлок + Ватсон', { body: 'Пора сделать кадр дня 📸' }); } catch (e) { /* ignore */ }
    }
  }

  /* =================== Галерея-плёнка =================== */

  function render() {
    el.reelEmpty.hidden = st.list.length > 0;

    // группируем по дню
    const byDay = new Map();
    st.list.forEach((p) => {
      if (!byDay.has(p.day)) byDay.set(p.day, []);
      byDay.get(p.day).push(p);
    });

    const days = [...byDay.keys()].sort((a, b) => (a < b ? 1 : -1));
    const frag = document.createDocumentFragment();

    days.forEach((day) => {
      const shots = byDay.get(day).sort((a, b) => (a.at || 0) - (b.at || 0));
      const section = make('div', 'reel-day');
      const date = KD.parseDateKey(day);

      const head = make('div', 'reel-date');
      head.append(make('span', 'reel-date-num', String(date.getDate())));
      const dm = make('span', 'reel-date-rest');
      dm.append(make('b', null, MONTHS[date.getMonth()]), make('span', null, date.toLocaleDateString('ru-RU', { weekday: 'long' })));
      head.append(dm);
      head.append(make('span', 'reel-count', shots.length + ' ' + KD.plural(shots.length, ['кадр', 'кадра', 'кадров'])));
      section.append(head);

      // Контактный лист: кадры уходят вниз сеткой, все видны прокруткой
      const sheet = make('div', 'contact-sheet');
      const grid = make('div', 'sheet-grid');
      shots.forEach((p, i) => grid.append(frameCard(p, i + 1)));
      sheet.append(grid);
      section.append(sheet);
      frag.append(section);
    });

    el.reel.replaceChildren(frag);
  }

  function frameCard(p, number) {
    const card = make('button', 'frame-card');
    card.type = 'button';
    card.setAttribute('aria-label', 'Открыть кадр' + (p.caption ? ': ' + p.caption : ''));

    const shot = make('span', 'frame-shot');
    const img = make('img');
    img.src = p.data;
    img.alt = 'Кадр: ' + (p.caption || KD.roleName(p.by));
    img.loading = 'lazy';
    img.decoding = 'async';
    shot.append(img);

    // Номер кадра, как на настоящем контактном листе
    if (number) shot.append(make('span', 'frame-num', String(number)));

    const tag = make('span', 'frame-tag');
    tag.append(make('span', 'frame-by', KD.ROLES[p.by] ? KD.ROLES[p.by].initial : '?'));
    if (p.caption) tag.append(make('span', 'frame-cap', p.caption));
    shot.append(tag);

    card.append(shot);
    card.addEventListener('click', () => openBig(p));
    return card;
  }

  /* =================== Просмотр кадра =================== */

  function openBig(p) {
    st.current = p;
    el.bigImg.src = p.data;
    el.bigCaption.value = p.caption || '';
    el.bigMeta.textContent = 'Снял(а) ' + KD.roleName(p.by) + (p.at ? ', ' + KD.formatDay(p.at) : '');
    el.bigDialog.showModal();
  }

  el.bigCaption.addEventListener('change', () => {
    const p = st.current;
    if (!p) return;
    const caption = KD.cleanText(el.bigCaption.value).slice(0, 80);
    if (caption === (p.caption || '')) return;
    KD.run(store.update('selfies', p.id, { caption }));
  });

  KD.armButton(el.bigDelete, 'Точно удалить?', () => {
    const p = st.current;
    el.bigDialog.close();
    if (p) KD.run(store.remove('selfies', p.id), 'Кадр удалён');
  });

  el.bigClose.addEventListener('click', () => el.bigDialog.close());
  KD.closeOnBackdrop(el.bigDialog);

  /* =================== Камера =================== */

  async function openCamera() {
    cam.shot = null;
    el.camError.hidden = true;
    el.camCaption.value = '';
    el.preview.hidden = true;
    el.video.hidden = false;
    el.shutter.hidden = false;
    el.retake.hidden = true;
    el.saveBtn.hidden = true;
    el.camStage.classList.remove('has-shot');
    if (!el.camDialog.open) el.camDialog.showModal();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCamError('Этот браузер не умеет снимать с камеры. Снимите обычное фото кнопкой ниже.');
      return;
    }

    try {
      await startStream();
    } catch (err) {
      console.warn(err);
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      showCamError(denied
        ? 'Доступ к камере не разрешён. Нажмите на замочек в адресной строке и разрешите камеру, либо снимите фото кнопкой ниже.'
        : 'Камера недоступна. Снимите обычное фото кнопкой ниже.');
    }
  }

  async function startStream() {
    stopStream();
    cam.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: cam.facing, width: { ideal: 1280 }, height: { ideal: 1280 } },
      audio: false
    });
    el.video.srcObject = cam.stream;
    el.video.setAttribute('playsinline', '');
    el.video.muted = true;
    await el.video.play().catch(() => {});
    // Фронтальную камеру показываем зеркально, как в телефоне
    el.video.classList.toggle('mirror', cam.facing === 'user');
    el.camStage.classList.toggle('mirror', cam.facing === 'user');
  }

  function stopStream() {
    if (cam.stream) {
      cam.stream.getTracks().forEach((t) => t.stop());
      cam.stream = null;
    }
    el.video.srcObject = null;
  }

  function closeCamera() {
    stopStream();
  }

  function showCamError(msg) {
    el.camError.textContent = msg;
    el.camError.hidden = false;
    el.video.hidden = true;
    el.shutter.hidden = true;
  }

  el.flip.addEventListener('click', async () => {
    cam.facing = cam.facing === 'user' ? 'environment' : 'user';
    try { await startStream(); } catch (e) { cam.facing = 'user'; showCamError('Вторая камера недоступна.'); }
  });

  el.shutter.addEventListener('click', () => {
    const v = el.video;
    const w = v.videoWidth;
    const h = v.videoHeight;
    if (!w || !h) return;
    // квадратный кадр из центра
    const side = Math.min(w, h);
    const canvas = el.canvas;
    canvas.width = Math.min(side, 1080);
    canvas.height = canvas.width;
    const ctx = canvas.getContext('2d');
    if (cam.facing === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, (w - side) / 2, (h - side) / 2, side, side, 0, 0, canvas.width, canvas.height);

    cam.shot = canvas.toDataURL('image/jpeg', 0.82);
    el.preview.src = cam.shot;
    el.preview.hidden = false;
    el.video.hidden = true;
    el.camStage.classList.add('has-shot');
    el.shutter.hidden = true;
    el.retake.hidden = false;
    el.saveBtn.hidden = false;
    stopStream();
    el.camCaption.focus();
  });

  el.retake.addEventListener('click', () => openCamera());

  el.saveBtn.addEventListener('click', async () => {
    if (!cam.shot || !store) return;
    el.saveBtn.disabled = true;
    const first = !doneToday(me());
    try {
      await store.add('selfies', {
        data: cam.shot,
        by: me(),
        at: SERVER(),
        day: KD.dateKey(new Date()),
        caption: KD.cleanText(el.camCaption.value).slice(0, 80)
      });
      el.camDialog.close();
      closeCamera();
      KD.toast(first ? 'Кадр дня снят! +' + POINTS + ' очков' : 'Ещё один кадр сохранён');
    } catch (err) {
      showCamError(err.code ? KD.errorText(err) : 'Не удалось сохранить кадр.');
    } finally {
      el.saveBtn.disabled = false;
    }
  });

  // Запасной путь: обычный выбор фото/съёмка системной камерой
  el.fileFallback.addEventListener('change', async () => {
    const file = el.fileFallback.files && el.fileFallback.files[0];
    el.fileFallback.value = '';
    if (!file || !store) return;
    const first = !doneToday(me());
    try {
      const data = await compressFile(file);
      await store.add('selfies', {
        data,
        by: me(),
        at: SERVER(),
        day: KD.dateKey(new Date()),
        caption: KD.cleanText(el.camCaption.value).slice(0, 80)
      });
      if (el.camDialog.open) el.camDialog.close();
      closeCamera();
      KD.toast(first ? 'Кадр дня снят! +' + POINTS + ' очков' : 'Ещё один кадр сохранён');
    } catch (err) {
      showCamError(err.code ? KD.errorText(err) : 'Не удалось обработать фото.');
    }
  });

  function compressFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(side, 1080);
        canvas.height = canvas.width;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
        let quality = 0.82;
        let data = canvas.toDataURL('image/jpeg', quality);
        while (data.length > 750000 && quality > 0.5) { quality -= 0.08; data = canvas.toDataURL('image/jpeg', quality); }
        resolve(data);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
      img.src = url;
    });
  }

  el.openBtn.addEventListener('click', openCamera);
  el.camClose.addEventListener('click', () => { el.camDialog.close(); closeCamera(); });
  el.camDialog.addEventListener('close', closeCamera);

  KD.frame = { start, stop, enter, leave };
})();
