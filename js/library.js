/* =========================================================
   ИЗБРАННОЕ И ИСТОРИЯ для «Кинотеатра» и «Музыки»
   Всё, что вы включали, попадает в общую историю пары.
   Звёздочка добавляет в избранное, крестик удаляет из истории.
   В базе: cinemaLib / musicLib — один документ на ролик/песню:
     { title, sub, thumb, play: {...что включить}, by, at, fav }
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { make } = KD;
  const SERVER = () => window.Store.SERVER_TIME;
  const HISTORY_LIMIT = 60;

  // id документа из ссылки: без «/» и прочих запрещённых символов
  KD.libKey = function (kind, src) {
    if (kind === 'youtube') return 'yt_' + String(src).replace(/[^A-Za-z0-9_-]/g, '');
    return 'u_' + KD.hashString(kind + ':' + src).toString(36);
  };

  KD.ytThumb = (id) => 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/mqdefault.jpg';

  /**
   * opts.col      — раздел в базе
   * opts.host     — куда рисовать
   * opts.favBtn   — кнопка «в избранное» для текущего
   * opts.onPlay   — (item) => включить
   * opts.icon     — значок, если нет обложки
   */
  KD.makeLibrary = function (opts) {
    let store = null;
    let unsub = null;
    let items = [];
    let tab = 'fav';
    let currentKey = '';
    let currentItem = null;

    // Каркас
    const root = make('div', 'lib');
    const tabs = make('div', 'lib-tabs');
    tabs.setAttribute('role', 'tablist');
    const tabFav = make('button', 'lib-tab');
    const tabHist = make('button', 'lib-tab');
    [tabFav, tabHist].forEach((b) => { b.type = 'button'; b.setAttribute('role', 'tab'); });
    const clearBtn = make('button', 'text-link lib-clear', 'Очистить историю');
    clearBtn.type = 'button';
    tabs.append(tabFav, tabHist, clearBtn);
    const list = make('ul', 'lib-list');
    root.append(tabs, list);
    opts.host.replaceChildren(root);

    tabFav.addEventListener('click', () => { tab = 'fav'; render(); });
    tabHist.addEventListener('click', () => { tab = 'hist'; render(); });

    KD.armButton(clearBtn, 'Точно очистить?', async () => {
      // Избранное не трогаем: удаляем только то, что не отмечено звёздочкой
      const gone = items.filter((i) => !i.fav);
      await KD.run(Promise.all(gone.map((i) => store.remove(opts.col, i.id))), 'История очищена, избранное осталось');
    });

    if (opts.favBtn) {
      opts.favBtn.addEventListener('click', () => {
        if (!currentItem) return;
        const doc = items.find((i) => i.id === currentKey);
        const fav = !(doc && doc.fav);
        save(currentItem, { fav }).then(() => KD.toast(fav ? 'Добавлено в избранное' : 'Убрано из избранного'));
      });
    }

    function save(item, extra) {
      if (!store) return Promise.resolve();
      const data = Object.assign({
        title: item.title || '',
        sub: item.sub || '',
        thumb: item.thumb || '',
        play: item.play,
        by: KD.app.role,
        at: SERVER()
      }, extra || {});
      return KD.run(store.set(opts.col, item.key, data, true));
    }

    // Запомнить включённое (в историю), не снимая звёздочку
    function remember(item) {
      currentItem = item;
      currentKey = item.key;
      save(item);
      renderFavBtn();
    }

    // Обновить текущее (например, пришло настоящее название) — без записи «включил»
    function setCurrent(item) {
      currentItem = item;
      currentKey = item ? item.key : '';
      renderFavBtn();
    }

    function updateTitle(key, title, sub) {
      const doc = items.find((i) => i.id === key);
      if (!doc || !store) return;
      if (doc.title === title && (sub == null || doc.sub === sub)) return;
      const patch = { title };
      if (sub != null) patch.sub = sub;
      store.update(opts.col, key, patch).catch(() => {});
    }

    function start(s) {
      stop();
      store = s;
      unsub = store.watch(opts.col, (list2) => { items = list2; render(); renderFavBtn(); }, KD.app.onStoreError);
    }

    function stop() {
      if (unsub) unsub();
      unsub = null;
      store = null;
      items = [];
    }

    function renderFavBtn() {
      if (!opts.favBtn) return;
      const doc = items.find((i) => i.id === currentKey);
      const on = Boolean(doc && doc.fav);
      opts.favBtn.hidden = !currentItem;
      opts.favBtn.classList.toggle('is-on', on);
      opts.favBtn.setAttribute('aria-pressed', String(on));
      opts.favBtn.lastChild.textContent = on ? 'В избранном' : 'В избранное';
    }

    function render() {
      const time = (i) => (i.at instanceof Date ? i.at.getTime() : 0);
      const favs = items.filter((i) => i.fav).sort((a, b) => time(b) - time(a));
      const hist = items.slice().sort((a, b) => time(b) - time(a)).slice(0, HISTORY_LIMIT);

      tabFav.replaceChildren(document.createTextNode('★ Избранное '), make('span', 'fold-count', favs.length ? String(favs.length) : ''));
      tabHist.replaceChildren(document.createTextNode('История '), make('span', 'fold-count', items.length ? String(items.length) : ''));
      tabFav.classList.toggle('is-on', tab === 'fav');
      tabHist.classList.toggle('is-on', tab === 'hist');
      tabFav.setAttribute('aria-selected', String(tab === 'fav'));
      tabHist.setAttribute('aria-selected', String(tab === 'hist'));
      clearBtn.hidden = tab !== 'hist' || !items.some((i) => !i.fav);

      const shown = tab === 'fav' ? favs : hist;
      const frag = document.createDocumentFragment();
      if (!shown.length) {
        frag.append(make('li', 'empty-note', tab === 'fav'
          ? 'Пока пусто. Нажмите звёздочку у того, что понравилось.'
          : 'Здесь появится всё, что вы включали.'));
      }
      shown.forEach((i) => frag.append(row(i)));
      list.replaceChildren(frag);
    }

    function row(i) {
      const li = make('li', 'lib-item' + (i.id === currentKey ? ' is-current' : ''));
      const play = make('button', 'lib-play');
      play.type = 'button';
      play.title = 'Включить';
      const pic = make('span', 'lib-thumb');
      if (i.thumb) pic.style.backgroundImage = 'url("' + i.thumb + '")';
      else pic.textContent = opts.icon || '♪';
      const text = make('span', 'lib-text');
      const when = i.at instanceof Date ? KD.timeAgo(i.at) : '';
      text.append(
        make('span', 'lib-title', i.title || 'Без названия'),
        make('span', 'lib-sub', [i.sub, (KD.ROLES[i.by] ? 'включал(а) ' + KD.roleName(i.by) : ''), when].filter(Boolean).join(', '))
      );
      play.append(pic, text);
      play.addEventListener('click', () => {
        if (!i.play) return;
        opts.onPlay(i);
      });

      const star = make('button', 'lib-star' + (i.fav ? ' is-on' : ''), i.fav ? '★' : '☆');
      star.type = 'button';
      star.setAttribute('aria-label', i.fav ? 'Убрать из избранного' : 'В избранное');
      star.setAttribute('aria-pressed', String(Boolean(i.fav)));
      star.addEventListener('click', () => {
        KD.run(store.update(opts.col, i.id, { fav: !i.fav }), i.fav ? 'Убрано из избранного' : 'Добавлено в избранное');
      });

      const del = make('button', 'lib-del', '✕');
      del.type = 'button';
      del.setAttribute('aria-label', 'Удалить из истории');
      KD.armButton(del, 'Удалить?', () => KD.run(store.remove(opts.col, i.id), 'Удалено'));

      li.append(play, star, del);
      return li;
    }

    render();
    return { start, stop, remember, setCurrent, updateTitle };
  };
})();
