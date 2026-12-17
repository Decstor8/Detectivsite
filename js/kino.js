/* =========================================================
   РАЗДЕЛ «КИНОКОЛЕСО»
   Картотека скрытых фильмов, колесо, афиша выбранного фильма,
   раскрытые дела с оценками.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;

  const el = {
    wheel: $('#wheel'),
    spinBtn: $('#spinBtn'),
    count: $('#poolCount'),
    today: $('#today'),
    addForm: $('#addForm'),
    titleInput: $('#titleInput'),
    addBtn: $('#addBtn'),
    watchedList: $('#watchedList'),
    watchedCount: $('#watchedCount'),

    resultDialog: $('#resultDialog'),
    resultPoster: $('#resultPoster'),
    resultPosterEmpty: $('#resultPosterEmpty'),
    resultTitle: $('#resultTitle'),
    resultCaseNo: $('#resultCaseNo'),
    resultYear: $('#resultYear'),
    resultFound: $('#resultFound'),
    resultMeta: $('#resultMeta'),
    resultWiki: $('#resultWiki'),
    resultKp: $('#resultKp'),
    resultOther: $('#resultOther'),
    acceptBtn: $('#acceptBtn'),
    respinBtn: $('#respinBtn'),

    peekBox: $('#peekBox'),
    poolList: $('#poolList')
  };

  const wheel = new KD.Wheel(el.wheel);
  wheel.onTick = () => KD.sound.tick();

  const st = {
    movies: [],
    loading: true,
    spinning: false,
    picked: null,
    candidates: [],
    candIndex: 0
  };

  let store = null;
  let unsub = null;

  const FILMS = ['фильм', 'фильма', 'фильмов'];

  function getPool() {
    return st.movies
      .filter((m) => m.status === 'pool')
      .sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1));
  }

  function getWatched() {
    return st.movies
      .filter((m) => m.status === 'watched')
      .sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0));
  }

  /* ---------- Подключение ---------- */

  function start(s) {
    stop();
    store = s;
    st.movies = [];
    st.loading = true;
    render();
    unsub = store.watch('movies', (list) => {
      st.movies = list;
      st.loading = false;
      render();
    }, KD.app.onStoreError);
  }

  function stop() {
    if (unsub) unsub();
    unsub = null;
  }

  /* ---------- Отрисовка ---------- */

  function render() {
    const pool = getPool();

    if (!st.spinning) wheel.setCount(pool.length);
    el.wheel.setAttribute('aria-label', 'Колесо: ' + pool.length + ' ' + KD.plural(pool.length, FILMS));

    if (st.loading) {
      el.count.textContent = 'Открываем картотеку…';
    } else if (pool.length) {
      el.count.textContent = 'В картотеке ' + pool.length + ' ' + KD.plural(pool.length, FILMS);
    } else {
      el.count.textContent = 'Картотека пуста. Спрячьте первый фильм ниже.';
    }

    el.spinBtn.disabled = st.loading || st.spinning || pool.length === 0;
    el.spinBtn.textContent = st.spinning ? 'Крутится…' : 'Крутить колесо';

    const todayNames = [...new Set(st.movies.filter((m) => KD.isToday(m.addedAt)).map((m) => m.addedBy))];
    if (st.loading) el.today.textContent = '';
    else if (todayNames.length) el.today.textContent = 'Сегодня фильм спрятали: ' + KD.joinNames(todayNames);
    else el.today.textContent = 'Сегодня ещё никто не прятал фильм';

    renderWatched(getWatched());
    if (el.peekBox.open) renderPeek();
  }

  function renderWatched(list) {
    el.watchedCount.textContent = list.length ? String(list.length) : '';
    const frag = document.createDocumentFragment();
    if (!list.length) {
      frag.append(make('li', 'empty-note', 'Здесь появятся фильмы, которые выбрало колесо. После просмотра их можно оценить.'));
    }
    list.forEach((m) => frag.append(caseCard(m)));
    el.watchedList.replaceChildren(frag);
  }

  function posterNode(info, title) {
    const box = make('div', 'case-poster');
    if (info && info.poster) {
      const img = make('img');
      img.src = info.poster;
      img.alt = 'Афиша фильма «' + title + '»';
      img.loading = 'lazy';
      img.addEventListener('error', () => box.replaceChildren(make('span', 'case-poster-empty', '?')));
      box.append(img);
    } else {
      box.append(make('span', 'case-poster-empty', '?'));
    }
    return box;
  }

  function caseCard(m) {
    const li = make('li', 'case');
    const body = make('div', 'case-body');

    const title = make('h3', 'case-title', m.title);
    if (m.info && m.info.year) title.append(' ', make('span', 'case-year', String(m.info.year)));

    const when = m.watchedAt ? 'Посмотрели ' + KD.formatDay(m.watchedAt) + '. ' : '';
    body.append(title, make('p', 'case-meta', when + 'Спрятал(а) ' + m.addedBy), ratingsBlock(m));

    const actions = make('div', 'case-actions');
    if (m.info && m.info.url) {
      const wiki = make('a', 'text-link', 'Википедия');
      wiki.href = m.info.url;
      wiki.target = '_blank';
      wiki.rel = 'noopener';
      actions.append(wiki);
    }
    const back = make('button', 'text-link', 'Вернуть в картотеку');
    back.type = 'button';
    back.addEventListener('click', () =>
      KD.run(store.update('movies', m.id, { status: 'pool', watchedAt: null }), 'Фильм снова в картотеке'));
    actions.append(back);
    body.append(actions);

    li.append(posterNode(m.info, m.title), body);
    return li;
  }

  function ratingsBlock(m) {
    const box = make('div', 'ratings');
    KD.ROLE_IDS.forEach((rid) => {
      const row = make('div', 'rating-row');
      const value = (m.ratings && m.ratings[rid]) || 0;
      const mine = rid === KD.app.role;
      const stars = make('div', 'stars');

      if (mine) {
        stars.setAttribute('role', 'group');
        stars.setAttribute('aria-label', 'Твоя оценка');
        for (let n = 1; n <= 5; n++) {
          const b = make('button', 'star' + (n <= value ? ' is-on' : ''), '★');
          b.type = 'button';
          b.setAttribute('aria-label', 'Оценка ' + n + ' из 5');
          b.setAttribute('aria-pressed', String(n === value));
          b.addEventListener('click', () => KD.run(store.update('movies', m.id, { ['ratings.' + rid]: n })));
          stars.append(b);
        }
      } else if (value) {
        stars.setAttribute('aria-label', 'Оценка ' + value + ' из 5');
        for (let n = 1; n <= 5; n++) stars.append(make('span', 'star' + (n <= value ? ' is-on' : ''), '★'));
      } else {
        stars.append(make('span', 'rating-none', 'ещё не оценил(а)'));
      }

      row.append(make('span', 'rating-name', KD.roleName(rid) + (mine ? ' (ты)' : '')), stars);
      box.append(row);
    });
    return box;
  }

  function renderPeek() {
    const pool = getPool();
    const frag = document.createDocumentFragment();
    if (!pool.length) frag.append(make('li', 'empty-note', 'Картотека пуста.'));
    pool.forEach((m) => {
      const item = make('li', 'list-item');
      const text = make('div');
      text.append(
        make('div', 'list-title', m.title),
        make('div', 'list-meta', 'Спрятал(а) ' + m.addedBy + ', ' + KD.formatDay(m.addedAt))
      );
      const del = make('button', 'small-btn', 'Удалить');
      del.type = 'button';
      KD.armButton(del, 'Точно удалить?', () => KD.run(store.remove('movies', m.id), 'Фильм удалён'));
      item.append(text, del);
      frag.append(item);
    });
    el.poolList.replaceChildren(frag);
  }

  /* ---------- Добавление фильма ---------- */

  el.addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!store) return;

    const title = KD.cleanText(el.titleInput.value);
    if (!title) {
      el.titleInput.focus();
      return;
    }

    const key = KD.normalizeTitle(title);
    const twin = st.movies.find((m) => KD.normalizeTitle(m.title) === key);
    if (twin) {
      KD.toast(twin.status === 'pool' ? 'Такой фильм уже лежит в картотеке' : 'Этот фильм вы уже смотрели');
      return;
    }

    el.addBtn.disabled = true;
    try {
      const id = await store.add('movies', {
        title,
        addedBy: KD.roleName(KD.app.role),
        addedAt: window.Store.SERVER_TIME,
        status: 'pool'
      });
      el.titleInput.value = '';
      KD.toast('Фильм спрятан в картотеку', {
        label: 'Отменить',
        run: () => KD.run(store.remove('movies', id), 'Отменили')
      });
    } catch (err) {
      KD.toast(KD.errorText(err));
    } finally {
      el.addBtn.disabled = false;
    }
  });

  /* ---------- Колесо и результат ---------- */

  async function spin() {
    const pool = getPool();
    if (st.spinning || st.loading || !pool.length) return;

    KD.sound.unlock();
    st.spinning = true;
    render();
    wheel.setCount(pool.length);

    const index = KD.randomIndex(pool.length);
    const chosen = pool[index];
    // Ищем афишу, пока колесо крутится
    const infoPromise = chosen.info ? Promise.resolve([chosen.info]) : KD.movieInfo.search(chosen.title);

    await wheel.spin(index, KD.reduceMotion ? 1200 : 5200 + Math.random() * 800);

    st.spinning = false;
    st.picked = chosen;
    render();
    showResult(chosen, infoPromise);
  }

  function showResult(movie, infoPromise) {
    st.candidates = [];
    st.candIndex = 0;

    el.resultCaseNo.textContent = 'Фильм № ' + (getWatched().length + 1);
    el.resultTitle.textContent = movie.title;
    el.resultMeta.textContent = 'Спрятал(а) ' + movie.addedBy + ', ' + KD.formatDay(movie.addedAt);
    el.resultKp.href = KD.movieInfo.kinopoiskUrl(movie.title);
    el.resultYear.textContent = '';
    el.resultFound.textContent = '';
    el.resultWiki.hidden = true;
    el.resultOther.hidden = true;
    el.resultPoster.hidden = true;
    el.resultPosterEmpty.hidden = false;
    el.resultPosterEmpty.textContent = 'Ищем афишу…';
    el.resultPosterEmpty.classList.add('is-loading');

    el.resultDialog.showModal();
    el.acceptBtn.focus();

    infoPromise.then((list) => {
      if (st.picked !== movie) return;
      st.candidates = list || [];
      st.candIndex = 0;
      showCandidate();
    });
  }

  function showCandidate() {
    const c = st.candidates[st.candIndex];
    el.resultPosterEmpty.classList.remove('is-loading');

    if (!c) {
      el.resultPoster.hidden = true;
      el.resultPosterEmpty.hidden = false;
      el.resultPosterEmpty.textContent = 'Афишу найти не удалось';
      el.resultYear.textContent = '';
      el.resultFound.textContent = 'Поищите фильм на Кинопоиске по ссылке ниже.';
      el.resultWiki.hidden = true;
      el.resultOther.hidden = true;
      return;
    }

    if (c.poster) {
      el.resultPoster.hidden = false;
      el.resultPosterEmpty.hidden = true;
      el.resultPoster.src = c.poster;
      el.resultPoster.alt = 'Афиша: ' + c.title;
    } else {
      el.resultPoster.hidden = true;
      el.resultPosterEmpty.hidden = false;
      el.resultPosterEmpty.textContent = 'Без афиши';
    }

    el.resultYear.textContent = c.year ? c.year + ' год' : 'Год не указан';
    el.resultFound.textContent = 'Нашли: ' + c.title;
    el.resultWiki.hidden = !c.url;
    if (c.url) el.resultWiki.href = c.url;

    el.resultOther.hidden = st.candidates.length < 2;
    el.resultOther.textContent = 'Не тот фильм? Показать другой (' + (st.candIndex + 1) + ' из ' + st.candidates.length + ')';
  }

  el.resultPoster.addEventListener('error', () => {
    el.resultPoster.hidden = true;
    el.resultPosterEmpty.hidden = false;
    el.resultPosterEmpty.textContent = 'Афиша не загрузилась';
  });

  el.resultOther.addEventListener('click', () => {
    if (st.candidates.length < 2) return;
    st.candIndex = (st.candIndex + 1) % st.candidates.length;
    showCandidate();
  });

  el.spinBtn.addEventListener('click', spin);

  el.acceptBtn.addEventListener('click', () => {
    const movie = st.picked;
    el.resultDialog.close();
    if (!movie) return;
    const patch = { status: 'watched', watchedAt: window.Store.SERVER_TIME };
    const c = st.candidates[st.candIndex];
    if (c && !movie.info) {
      patch.info = { title: c.title, year: c.year || null, poster: c.poster || null, url: c.url || null };
    }
    KD.run(store.update('movies', movie.id, patch), 'Отличный выбор! Фильм в списке «Уже посмотрели»');
  });

  el.respinBtn.addEventListener('click', () => {
    el.resultDialog.close();
    spin();
  });

  KD.closeOnBackdrop(el.resultDialog);

  el.peekBox.addEventListener('toggle', () => {
    if (el.peekBox.open) renderPeek();
  });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => wheel.draw());

  KD.kino = {
    start,
    stop,
    render,
    resize: () => wheel.resize()
  };
})();
