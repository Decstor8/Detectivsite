/* =========================================================
   РАЗДЕЛ «ТАЙНЫЙ УГОЛОК»
   Летающие фотографии, задания недели, очки, тайные награды
   и календарь.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;
  const SERVER = () => window.Store.SERVER_TIME;

  const el = {
    photoInput: $('#photoInput'),
    photoStatus: $('#photoStatus'),
    photoField: $('#photoField'),
    photoEmpty: $('#photoEmpty'),
    photoDialog: $('#photoDialog'),
    photoBig: $('#photoBig'),
    photoCaption: $('#photoCaption'),
    photoMeta: $('#photoMeta'),
    photoDelete: $('#photoDelete'),
    photoClose: $('#photoClose'),

    weekLabel: $('#weekLabel'),
    weekTasks: $('#weekTasks'),
    scoreBoard: $('#scoreBoard'),
    doneList: $('#doneList'),
    doneCount: $('#doneCount'),
    ideaHistory: $('#ideaHistory'),
    ideaHistoryCount: $('#ideaHistoryCount'),

    ideaGrid: $('#ideaGrid'),
    ideaForm: $('#ideaForm'),
    ideaText: $('#ideaText'),
    ideaPrice: $('#ideaPrice'),

    calTitle: $('#calTitle'),
    calPrev: $('#calPrev'),
    calNext: $('#calNext'),
    calGrid: $('#calGrid'),
    dayTitle: $('#dayTitle'),
    dayEvents: $('#dayEvents'),
    eventForm: $('#eventForm'),
    eventTitle: $('#eventTitle'),
    eventTime: $('#eventTime'),
    eventNote: $('#eventNote'),
    upcomingList: $('#upcomingList'),
    selfieCard: $('#selfieDailyCard')
  };

  let store = null;
  const unsubs = [];

  const ph = { list: [], cards: new Map(), unsub: null, visible: false, raf: 0, current: null };
  const tk = { list: [], byId: new Map() };
  const ideas = { list: [] };
  const today = new Date();
  const cal = { list: [], year: today.getFullYear(), month: today.getMonth(), selected: KD.dateKey(today) };

  const me = () => KD.app.role;

  /* =================== Подключение =================== */

  function start(s) {
    stop();
    store = s;
    unsubs.push(store.watch('tasks', (list) => {
      tk.list = list;
      tk.byId = new Map(list.map((t) => [t.id, t]));
      renderTasks();
      renderScore();
      renderIdeas();
    }, KD.app.onStoreError));
    unsubs.push(store.watch('ideas', (list) => {
      ideas.list = list;
      renderScore();
      renderIdeas();
    }, KD.app.onStoreError));
    unsubs.push(store.watch('events', (list) => {
      cal.list = list;
      renderCalendar();
    }, KD.app.onStoreError));
    renderTasks();
    renderSelfieCard();
    renderScore();
    renderIdeas();
    renderCalendar();
    if (ph.visible) subscribePhotos();
  }

  function stop() {
    unsubs.splice(0).forEach((u) => u());
    if (ph.unsub) ph.unsub();
    ph.unsub = null;
    ph.list = [];
    ph.cards.clear();
    el.photoField.replaceChildren();
    tk.list = [];
    tk.byId = new Map();
    ideas.list = [];
    cal.list = [];
  }

  function enter() {
    ph.visible = true;
    if (store && !ph.unsub) subscribePhotos();
    renderTasks(); // новая неделя могла начаться, пока сайт был открыт
    requestParallax();
  }

  function leave() {
    ph.visible = false;
  }

  /* =================== Фотографии =================== */

  function subscribePhotos() {
    ph.unsub = store.watch('photos', (list) => {
      ph.list = list;
      renderPhotos();
    }, KD.app.onStoreError, { orderBy: 'at', desc: true, limit: 120 });
  }

  const flyObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          flyObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 })
    : null;

  function createCard(photo) {
    // У каждой фотографии свой наклон, скорость и покачивание
    const rnd = KD.seededRandom(KD.hashString(photo.id));
    const card = {
      rot: rnd() * 12 - 6,
      speed: (0.05 + rnd() * 0.13) * (rnd() > 0.5 ? 1 : -1),
      slot: make('li', 'photo-slot'),
      btn: make('button', 'polaroid'),
      img: make('img'),
      caption: make('span', 'photo-caption'),
      photo
    };
    const fly = make('span', 'photo-fly');
    const sway = make('span', 'photo-sway');

    card.btn.type = 'button';
    card.btn.style.setProperty('--rot', card.rot.toFixed(1) + 'deg');
    fly.style.setProperty('--from-x', ((rnd() > 0.5 ? 1 : -1) * (50 + rnd() * 70)).toFixed(0) + 'px');
    fly.style.setProperty('--from-rot', ((rnd() > 0.5 ? 1 : -1) * (10 + rnd() * 14)).toFixed(0) + 'deg');
    sway.style.setProperty('--sway-dur', (5 + rnd() * 4).toFixed(1) + 's');
    sway.style.setProperty('--sway-delay', (-rnd() * 6).toFixed(1) + 's');

    card.img.alt = 'Наша фотография';
    card.img.decoding = 'async';
    card.img.loading = 'lazy';
    card.img.src = photo.data;

    sway.append(make('span', 'pin'), card.img, card.caption);
    fly.append(sway);
    card.btn.append(fly);
    card.slot.append(card.btn);
    card.btn.addEventListener('click', () => openPhoto(card.photo));

    if (flyObserver && !KD.reduceMotion) flyObserver.observe(card.slot);
    else card.slot.classList.add('is-in');
    return card;
  }

  function renderPhotos() {
    el.photoEmpty.hidden = ph.list.length > 0;
    const ids = new Set(ph.list.map((p) => p.id));

    ph.cards.forEach((card, id) => {
      if (!ids.has(id)) {
        card.slot.remove();
        ph.cards.delete(id);
      }
    });

    ph.list.forEach((photo, i) => {
      let card = ph.cards.get(photo.id);
      if (!card) {
        card = createCard(photo);
        ph.cards.set(photo.id, card);
      }
      card.photo = photo;
      card.caption.textContent = photo.caption || (photo.at ? KD.formatDay(photo.at) : '');
      card.btn.setAttribute('aria-label', 'Открыть фото' + (photo.caption ? ': ' + photo.caption : ''));
      const at = el.photoField.children[i];
      if (at !== card.slot) el.photoField.insertBefore(card.slot, at || null);
    });

    requestParallax();
  }

  // Фото плывут с разной скоростью при прокрутке и чуть поворачиваются
  function requestParallax() {
    if (!ph.visible || KD.reduceMotion || ph.raf) return;
    ph.raf = requestAnimationFrame(applyParallax);
  }

  function applyParallax() {
    ph.raf = 0;
    const vh = window.innerHeight;
    ph.cards.forEach((card) => {
      const r = card.slot.getBoundingClientRect();
      if (r.bottom < -300 || r.top > vh + 300) return;
      const offset = r.top + r.height / 2 - vh / 2;
      const y = offset * card.speed;
      const tilt = card.rot + offset * card.speed * 0.035;
      card.btn.style.transform = 'translate3d(0,' + y.toFixed(1) + 'px,0) rotate(' + tilt.toFixed(2) + 'deg)';
    });
  }

  window.addEventListener('scroll', requestParallax, { passive: true });
  window.addEventListener('resize', requestParallax);

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось прочитать фото')); };
      img.src = url;
    });
  }

  // Сжимаем фото, чтобы оно поместилось в одну запись базы (до 1 МБ)
  async function compress(file) {
    const img = await loadImage(file);
    let max = 1100;
    let quality = 0.8;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= 750000) return { data, w, h };
      max = Math.round(max * 0.8);
      quality = Math.max(0.55, quality - 0.08);
    }
    throw new Error('Фото слишком большое');
  }

  el.photoInput.addEventListener('change', async () => {
    const files = Array.from(el.photoInput.files || []);
    el.photoInput.value = '';
    if (!files.length || !store) return;

    let added = 0;
    for (let i = 0; i < files.length; i++) {
      el.photoStatus.textContent = files.length > 1
        ? 'Загружаем ' + (i + 1) + ' из ' + files.length + '…'
        : 'Загружаем фото…';
      try {
        const { data, w, h } = await compress(files[i]);
        await store.add('photos', { data, w, h, by: me(), at: SERVER(), caption: '' });
        added++;
      } catch (err) {
        console.error(err);
        KD.toast(err.code ? KD.errorText(err) : 'Не получилось загрузить «' + files[i].name + '»');
      }
    }
    el.photoStatus.textContent = '';
    if (added) KD.toast(added === 1 ? 'Фото добавлено' : 'Добавлено фото: ' + added);
  });

  function openPhoto(photo) {
    ph.current = photo;
    el.photoBig.src = photo.data;
    el.photoCaption.value = photo.caption || '';
    el.photoMeta.textContent = 'Добавил(а) ' + KD.roleName(photo.by) + (photo.at ? ', ' + KD.formatDay(photo.at) : '');
    el.photoDialog.showModal();
  }

  el.photoCaption.addEventListener('change', () => {
    const photo = ph.current;
    if (!photo) return;
    const caption = KD.cleanText(el.photoCaption.value).slice(0, 80);
    if (caption === (photo.caption || '')) return;
    KD.run(store.update('photos', photo.id, { caption }));
  });

  KD.armButton(el.photoDelete, 'Точно удалить?', () => {
    const photo = ph.current;
    el.photoDialog.close();
    if (photo) KD.run(store.remove('photos', photo.id), 'Фото удалено');
  });

  el.photoClose.addEventListener('click', () => el.photoDialog.close());
  KD.closeOnBackdrop(el.photoDialog);

  /* =================== Задания недели =================== */

  function weekPicks() {
    const monday = KD.weekStart(new Date());
    const week = KD.dateKey(monday);
    const rnd = KD.seededRandom(KD.hashString((KD.app.room || '') + '|' + week));
    const used = {};
    const picks = KD.WEEK_PLAN.map((tier) => {
      const pool = KD.TASKS[tier].list;
      used[tier] = used[tier] || new Set();
      let idx = Math.floor(rnd() * pool.length);
      let guard = 0;
      while (used[tier].has(idx) && guard++ < pool.length) idx = (idx + 1) % pool.length;
      used[tier].add(idx);
      return { id: week + '_' + tier.charAt(0) + idx, week, text: pool[idx], points: KD.TASKS[tier].points, tier };
    });
    return { monday, picks };
  }

  function renderTasks() {
    const { monday, picks } = weekPicks();
    el.weekLabel.textContent = 'Неделя ' + KD.formatWeek(monday);

    const frag = document.createDocumentFragment();
    picks.forEach((pick) => {
      const doc = tk.byId.get(pick.id);
      const li = make('li', 'task task-' + pick.tier + (doc && doc.doneAt ? ' is-done' : '') + (doc && !doc.doneAt ? ' is-taken' : ''));
      const head = make('div', 'task-head');
      head.append(make('span', 'task-points', '+' + pick.points), make('p', 'task-text', pick.text));
      li.append(head);

      const foot = make('div', 'task-foot');
      if (!doc) {
        const take = make('button', 'btn btn-small btn-ink', 'Беру');
        take.type = 'button';
        take.addEventListener('click', () => takeTask(pick, take));
        foot.append(make('span', 'task-state', 'Свободно'), take);
      } else if (!doc.doneAt) {
        if (doc.takenBy === me()) {
          const done = make('button', 'btn btn-small btn-ink', 'Выполнено');
          done.type = 'button';
          done.addEventListener('click', () => KD.run(
            store.update('tasks', pick.id, { doneAt: SERVER() }),
            '+' + pick.points + ' ' + KD.plural(pick.points, ['очко', 'очка', 'очков']) + ' ' + KD.roleDative(me())
          ));
          const drop = make('button', 'text-link', 'Отказаться');
          drop.type = 'button';
          KD.armButton(drop, 'Точно?', () => KD.run(store.remove('tasks', pick.id)));
          foot.append(make('span', 'task-state', 'Взято тобой'), drop, done);
        } else {
          foot.append(make('span', 'task-state', 'Взял(а) ' + KD.roleName(doc.takenBy) + '. Ждём выполнения'));
        }
      } else {
        li.append(make('span', 'stamp', 'Выполнено'));
        foot.append(make('span', 'task-state', '+' + pick.points + ' ' + KD.roleDative(doc.takenBy)));
      }
      li.append(foot);
      frag.append(li);
    });
    el.weekTasks.replaceChildren(frag);
  }

  async function takeTask(pick, btn) {
    btn.disabled = true;
    try {
      await store.createIfAbsent('tasks', pick.id, {
        week: pick.week,
        text: pick.text,
        points: pick.points,
        takenBy: me(),
        takenAt: SERVER(),
        doneAt: null
      });
      KD.toast('Задание твоё. Удачи, ' + KD.roleName(me()) + '!');
    } catch (err) {
      btn.disabled = false;
      if (err.code === 'already-exists') KD.toast('Это задание уже взял(а) ' + KD.roleName(KD.otherRole(me())));
      else KD.toast(KD.errorText(err));
    }
  }

  /* =================== Очки =================== */

  // Данные о кадрах дня приходят из раздела «Кадр дня» (js/frame.js)
  let selfie = { earned: { sherlock: 0, watson: 0 }, entries: [], todayByRole: {}, points: 15 };

  function scores() {
    const s = {};
    KD.ROLE_IDS.forEach((r) => { s[r] = { earned: 0, spent: 0 }; });
    tk.list.forEach((t) => {
      if (t.doneAt && s[t.takenBy]) s[t.takenBy].earned += Number(t.points) || 0;
    });
    KD.ROLE_IDS.forEach((r) => { s[r].earned += Number(selfie.earned[r]) || 0; });
    ideas.list.forEach((i) => {
      if (i.boughtBy && s[i.boughtBy]) s[i.boughtBy].spent += Number(i.price) || 0;
    });
    KD.ROLE_IDS.forEach((r) => { s[r].balance = s[r].earned - s[r].spent; });
    return s;
  }

  function renderScore() {
    const s = scores();
    const frag = document.createDocumentFragment();
    KD.ROLE_IDS.forEach((r) => {
      const card = make('div', 'score' + (r === me() ? ' is-me' : ''));
      card.append(
        make('span', 'score-name', KD.roleName(r) + (r === me() ? ' (ты)' : '')),
        make('span', 'score-value', String(s[r].balance)),
        make('span', 'score-label', KD.plural(s[r].balance, ['очко', 'очка', 'очков']) + ' на счету'),
        make('span', 'score-total', 'Всего заработано: ' + s[r].earned)
      );
      frag.append(card);
    });
    el.scoreBoard.replaceChildren(frag);

    // Выполненные задания недели вместе с кадрами дня, новые сверху
    const done = tk.list
      .filter((t) => t.doneAt)
      .map((t) => ({ points: t.points, text: t.text, by: t.takenBy, at: t.doneAt }))
      .concat(selfie.entries || [])
      .sort((a, b) => (b.at || 0) - (a.at || 0));
    const list = document.createDocumentFragment();
    if (!done.length) list.append(make('li', 'empty-note', 'Пока ничего не выполнено. Возьмите задание недели выше или снимите кадр дня.'));
    done.forEach((t) => {
      const li = make('li', 'done-item');
      li.append(
        make('span', 'done-points', '+' + t.points),
        make('span', 'done-text', t.text),
        make('span', 'done-meta', KD.roleName(t.by) + (t.at ? ', ' + KD.formatDay(t.at) : ''))
      );
      list.append(li);
    });
    el.doneList.replaceChildren(list);
    if (el.doneCount) el.doneCount.textContent = done.length ? String(done.length) : '';
  }

  // Карточка «Кадр дня» над заданиями недели: кто сегодня снял, кто ещё нет
  function renderSelfieCard() {
    if (!el.selfieCard) return;
    const card = make('div', 'selfie-task');
    const head = make('div', 'task-head');
    head.append(make('span', 'task-points', '+' + selfie.points), make('p', 'task-text', 'Кадр дня — сделайте общее селфи'));
    card.append(head);

    const row = make('div', 'selfie-task-status');
    KD.ROLE_IDS.forEach((r) => {
      const ok = selfie.todayByRole && selfie.todayByRole[r];
      const chip = make('span', 'selfie-chip' + (ok ? ' is-done' : ''));
      chip.append(make('span', 'selfie-chip-dot', ok ? '✓' : '•'),
        make('span', null, KD.roleName(r) + (r === me() ? ' (ты)' : '') + (ok ? ': снято' : ': ещё нет')));
      row.append(chip);
    });
    card.append(row);

    const go = make('button', 'btn btn-small btn-ink', (selfie.todayByRole && selfie.todayByRole[me()]) ? 'Снять ещё' : 'Снять кадр дня');
    go.type = 'button';
    go.addEventListener('click', () => { location.hash = '#/frame'; });
    const foot = make('div', 'task-foot');
    foot.append(go);
    card.append(foot);

    el.selfieCard.replaceChildren(card);
  }

  /* =================== Тайные награды =================== */

  function renderIdeas() {
    const balance = scores()[me()] ? scores()[me()].balance : 0;
    const closed = ideas.list.filter((i) => !i.boughtBy).sort((a, b) => a.price - b.price);
    const opened = ideas.list.filter((i) => i.boughtBy).sort((a, b) => (b.boughtAt || 0) - (a.boughtAt || 0));

    const frag = document.createDocumentFragment();
    if (!ideas.list.length) {
      frag.append(make('li', 'empty-note', 'Тайных наград пока нет. Спрячьте первую ниже: её текст никто не увидит до покупки.'));
    } else if (!closed.length) {
      frag.append(make('li', 'empty-note', 'Все награды уже куплены — загляните в «Историю наград» ниже.'));
    }

    const tones = ['coral', 'violet', 'gold', 'mint'];
    closed.forEach((idea, i) => {
      const li = make('li', 'idea');
      const env = KD.fx.envelope({
        tone: tones[KD.hashString(idea.id || String(i)) % tones.length],
        seal: '♥',
        title: KD.points(idea.price),
        sub: 'спрятал(а) ' + KD.roleName(idea.by),
        letter: ''
      });
      const meta = make('span', 'idea-meta', 'Тайная награда');
      const actions = make('div', 'idea-actions');
      const buy = make('button', 'btn btn-small btn-ink');
      buy.type = 'button';
      if (balance >= idea.price) {
        buy.textContent = 'Купить за ' + idea.price;
        KD.armButton(buy, 'Точно купить?', async () => {
          buy.disabled = true;
          await env.open(idea.text);
          await KD.run(
            store.update('ideas', idea.id, { boughtBy: me(), boughtAt: SERVER() }),
            'Конверт открыт: ' + idea.text
          );
        });
      } else {
        buy.textContent = 'Нужно ещё ' + (idea.price - balance);
        buy.disabled = true;
      }
      actions.append(buy);
      if (idea.by === me()) {
        const del = make('button', 'text-link', 'Убрать');
        del.type = 'button';
        KD.armButton(del, 'Точно убрать?', () => KD.run(store.remove('ideas', idea.id)));
        actions.append(del);
      }
      li.append(env, meta, actions);
      frag.append(li);
    });

    el.ideaGrid.replaceChildren(frag);

    // Купленные награды — в сворачиваемой «Истории наград», а не длинным списком
    const hist = document.createDocumentFragment();
    if (!opened.length) hist.append(make('li', 'empty-note', 'Пока ничего не куплено.'));
    opened.forEach((idea) => {
      const li = make('li', 'envelope is-open' + (idea.doneAt ? ' is-done' : ''));
      const body = make('div', 'envelope-body');
      body.append(
        make('span', 'envelope-letter', idea.text),
        make('span', 'envelope-meta', 'Купил(а) ' + KD.roleName(idea.boughtBy) + (idea.boughtAt ? ', ' + KD.formatDay(idea.boughtAt) : '') + ' за ' + KD.points(idea.price))
      );
      if (idea.doneAt) {
        li.append(make('span', 'stamp', 'Исполнено'));
      } else {
        const done = make('button', 'btn btn-small btn-ink', 'Исполнено');
        done.type = 'button';
        done.addEventListener('click', () => KD.run(store.update('ideas', idea.id, { doneAt: SERVER() }), 'Награда исполнена'));
        const actions = make('div', 'envelope-actions');
        actions.append(done);
        body.append(actions);
      }
      li.append(body);
      hist.append(li);
    });
    if (el.ideaHistory) el.ideaHistory.replaceChildren(hist);
    if (el.ideaHistoryCount) el.ideaHistoryCount.textContent = opened.length ? String(opened.length) : '';
  }

  el.ideaForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = KD.cleanText(el.ideaText.value).slice(0, 300);
    const price = Math.round(Number(el.ideaPrice.value));
    if (!text) { el.ideaText.focus(); return; }
    if (!price || price < 1 || price > 10000) {
      KD.toast('Цена — от 1 до 10 000 очков');
      el.ideaPrice.focus();
      return;
    }
    const ok = await KD.run(
      store.add('ideas', { text, price, by: me(), at: SERVER(), boughtBy: null, boughtAt: null, doneAt: null }),
      'Награда спрятана в конверт'
    );
    if (ok !== undefined) el.ideaText.value = '';
  });

  /* =================== Календарь =================== */

  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  function eventsByDate() {
    const map = new Map();
    cal.list.forEach((ev) => {
      if (!map.has(ev.date)) map.set(ev.date, []);
      map.get(ev.date).push(ev);
    });
    map.forEach((list) => list.sort((a, b) => (a.time || '99') < (b.time || '99') ? -1 : 1));
    return map;
  }

  function renderCalendar() {
    const byDate = eventsByDate();
    el.calTitle.textContent = MONTHS[cal.month] + ' ' + cal.year;

    const frag = document.createDocumentFragment();
    WEEKDAYS.forEach((d) => frag.append(make('span', 'cal-weekday', d)));

    const first = new Date(cal.year, cal.month, 1);
    const startDay = KD.weekStart(first);
    const todayKey = KD.dateKey(new Date());

    for (let i = 0; i < 42; i++) {
      const day = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
      if (i === 35 && day.getMonth() !== cal.month) break; // шестая неделя не нужна
      const key = KD.dateKey(day);
      const events = byDate.get(key) || [];
      const btn = make('button', 'cal-day');
      btn.type = 'button';
      if (day.getMonth() !== cal.month) btn.classList.add('is-other');
      if (key === todayKey) btn.classList.add('is-today');
      if (key === cal.selected) btn.classList.add('is-selected');
      btn.setAttribute('aria-pressed', String(key === cal.selected));
      btn.setAttribute('aria-label', KD.formatDayWeekday(day) + (events.length ? ', событий: ' + events.length : ''));
      btn.append(make('span', 'cal-num', String(day.getDate())));
      if (events.length) {
        const dots = make('span', 'cal-dots');
        events.slice(0, 3).forEach(() => dots.append(make('span', 'cal-dot')));
        btn.append(dots);
      }
      btn.addEventListener('click', () => {
        cal.selected = key;
        if (day.getMonth() !== cal.month) {
          cal.year = day.getFullYear();
          cal.month = day.getMonth();
        }
        renderCalendar();
      });
      frag.append(btn);
    }
    el.calGrid.replaceChildren(frag);

    renderDay(byDate);
    renderUpcoming();
  }

  function renderDay(byDate) {
    const date = KD.parseDateKey(cal.selected);
    el.dayTitle.textContent = KD.formatDayWeekday(date);
    const events = byDate.get(cal.selected) || [];
    const frag = document.createDocumentFragment();
    if (!events.length) frag.append(make('li', 'empty-note', 'На этот день ничего не запланировано.'));
    events.forEach((ev) => {
      const li = make('li', 'event');
      li.append(make('span', 'event-time', ev.time || 'весь день'));
      const body = make('div', 'event-body');
      body.append(make('span', 'event-title', ev.title));
      if (ev.note) body.append(make('span', 'event-note', ev.note));
      body.append(make('span', 'event-meta', 'Добавил(а) ' + KD.roleName(ev.by)));
      const del = make('button', 'text-link', 'Удалить');
      del.type = 'button';
      KD.armButton(del, 'Точно?', () => KD.run(store.remove('events', ev.id), 'Удалено из календаря'));
      li.append(body, del);
      frag.append(li);
    });
    el.dayEvents.replaceChildren(frag);
  }

  function renderUpcoming() {
    const todayKey = KD.dateKey(new Date());
    const next = cal.list
      .filter((ev) => ev.date >= todayKey)
      .sort((a, b) => (a.date + (a.time || '99')) < (b.date + (b.time || '99')) ? -1 : 1)
      .slice(0, 5);
    const frag = document.createDocumentFragment();
    if (!next.length) frag.append(make('li', 'empty-note', 'Ближайших планов пока нет.'));
    next.forEach((ev) => {
      const li = make('li');
      const btn = make('button', 'upcoming');
      btn.type = 'button';
      btn.append(
        make('span', 'upcoming-date', KD.formatDay(KD.parseDateKey(ev.date)) + (ev.time ? ', ' + ev.time : '')),
        make('span', 'upcoming-title', ev.title)
      );
      btn.addEventListener('click', () => {
        const d = KD.parseDateKey(ev.date);
        cal.selected = ev.date;
        cal.year = d.getFullYear();
        cal.month = d.getMonth();
        renderCalendar();
        el.dayTitle.scrollIntoView({ behavior: KD.reduceMotion ? 'auto' : 'smooth', block: 'center' });
      });
      li.append(btn);
      frag.append(li);
    });
    el.upcomingList.replaceChildren(frag);
  }

  el.calPrev.addEventListener('click', () => {
    cal.month -= 1;
    if (cal.month < 0) { cal.month = 11; cal.year -= 1; }
    renderCalendar();
  });

  el.calNext.addEventListener('click', () => {
    cal.month += 1;
    if (cal.month > 11) { cal.month = 0; cal.year += 1; }
    renderCalendar();
  });

  el.eventForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = KD.cleanText(el.eventTitle.value).slice(0, 80);
    if (!title) { el.eventTitle.focus(); return; }
    const ok = await KD.run(store.add('events', {
      date: cal.selected,
      time: el.eventTime.value || '',
      title,
      note: KD.cleanText(el.eventNote.value).slice(0, 300),
      by: me(),
      at: SERVER()
    }), 'Добавлено в календарь');
    if (ok !== undefined) {
      el.eventTitle.value = '';
      el.eventTime.value = '';
      el.eventNote.value = '';
    }
  });

  // Вызывается из раздела «Кадр дня», когда меняются селфи
  function onSelfieSummary(summary) {
    selfie = summary;
    renderSelfieCard();
    renderScore();
    renderIdeas(); // чтобы «нужно ещё N» считалось от того же баланса, что и на табло
  }

  KD.corner = {
    start,
    stop,
    enter,
    leave,
    onSelfieSummary,
    renderAll() {
      renderTasks();
      renderSelfieCard();
      renderScore();
      renderIdeas();
      renderCalendar();
    }
  };
})();
