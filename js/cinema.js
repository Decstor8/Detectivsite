/* =========================================================
   ОКНО «КИНОТЕАТР» — синхронный просмотр вдвоём
   • YouTube и прямые видео (.mp4/.webm/.m3u8) играют прямо тут,
     пауза и перемотка синхронны у обоих через Firebase;
   • любую другую ссылку открываем режимом «смотрим синхронно»:
     ссылка открывается у каждого, а окно держит вас в такте.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;
  const SERVER = () => window.Store.SERVER_TIME;

  const el = {
    input: $('#cinemaInput'),
    setBtn: $('#cinemaSetBtn'),
    results: $('#cinemaResults'),
    stage: $('#cinemaStage'),
    player: $('#cinemaPlayer'),
    video: $('#cinemaVideo'),
    external: $('#cinemaExternal'),
    placeholder: $('#cinemaPlaceholder'),
    loading: $('#cinemaLoading'),
    loadingText: $('#cinemaLoadingText'),
    fail: $('#cinemaFail'),
    nowTitle: $('#cinemaNowTitle'),
    hint: $('#cinemaHint'),
    chatList: $('#cinemaChatList'),
    chatForm: $('#cinemaChatForm'),
    chatInput: $('#cinemaChatInput'),
    voiceBtn: $('#cinemaVoiceBtn'),
    voiceStatus: $('#cinemaVoiceStatus'),
    voiceAudio: $('#cinemaVoiceAudio')
  };

  let store = null;
  let unsub = null;
  let ytPlayer = null;
  let applyingRemote = false;
  let current = null;         // текущее состояние из базы
  let heartbeat = null;
  const me = () => KD.app.role;

  const chat = KD.makeChat({ list: el.chatList, form: el.chatForm, input: el.chatInput }, 'cinemaChat');
  const voice = KD.makeVoice('cinema', { btn: el.voiceBtn, status: el.voiceStatus, audio: el.voiceAudio });

  // Избранное и история
  const lib = KD.makeLibrary({
    col: 'cinemaLib',
    host: $('#cinemaLib'),
    favBtn: $('#cinemaFavBtn'),
    icon: '▶',
    onPlay: (i) => { setVideo(i.play); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  function libItem(info) {
    const kind = info.kind;
    const src = info.src;
    return {
      key: KD.libKey(kind, src),
      title: info.title || (kind === 'youtube' ? 'Ролик YouTube' : kind === 'video' ? 'Видео' : hostOf(src)),
      sub: kind === 'youtube' ? 'YouTube' : kind === 'video' ? 'видео по ссылке' : hostOf(src),
      thumb: kind === 'youtube' ? KD.ytThumb(src) : '',
      play: { kind, src, title: info.title || '' }
    };
  }

  /* ---------- Что за ссылка ---------- */

  function classify(raw) {
    const s = KD.cleanText(raw);
    if (!s) return null;
    const ytId = KD.youtube.parseId(s);
    if (ytId) return { kind: 'youtube', src: ytId, title: '' };
    if (/^https?:\/\//i.test(s)) {
      if (/\.(mp4|webm|ogg|ogv|m3u8)(\?|#|$)/i.test(s)) return { kind: 'video', src: s, title: 'Видео' };
      return { kind: 'external', src: s, title: hostOf(s) };
    }
    return { query: s };
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return 'ссылка'; }
  }

  /* ---------- Запись состояния в базу ---------- */

  function broadcast(patch) {
    if (!store) return;
    KD.run(store.set('cinema', 'now', Object.assign({ by: me(), updatedAt: SERVER() }, patch), true));
  }

  function setVideo(info) {
    broadcast({ kind: info.kind, src: info.src, title: info.title || '', state: 'paused', time: 0 });
    lib.remember(libItem(info));
  }

  /* ---------- Приём состояния ---------- */

  function start(s) {
    stop();
    store = s;
    chat.start(s);
    voice.attach(s);
    lib.start(s);
    unsub = store.watch('cinema', (list) => {
      const now = list.find((d) => d.id === 'now');
      if (now) applyRemote(now);
    }, KD.app.onStoreError);
  }

  function stop() {
    if (unsub) unsub();
    unsub = null;
    chat.stop();
    voice.stop();
    lib.stop();
    clearInterval(heartbeat);
    heartbeat = null;
    disarmWatchdog();
    clearTimeout(videoWatchdog);
    if (hls) { try { hls.destroy(); } catch (e) { /* */ } hls = null; }
    destroyYt();
    hideLoading();
    hideFail();
    current = null;
  }

  function leave() {
    // Не рвём чат/базу, но глушим локальное видео, чтобы не играло в фоне
    if (ytPlayer && ytPlayer.pauseVideo) try { ytPlayer.pauseVideo(); } catch (e) {}
    if (!el.video.paused) el.video.pause();
    voice.stop();
    if (store) voice.attach(store);
  }

  function targetTime(now) {
    let t = Number(now.time) || 0;
    if (now.state === 'playing' && now.updatedAt instanceof Date) {
      t += Math.max(0, (Date.now() - now.updatedAt.getTime()) / 1000);
    }
    return t;
  }

  function applyRemote(now) {
    const changedSrc = !current || current.kind !== now.kind || current.src !== now.src;
    current = now;
    if (changedSrc) {
      hideFail();
      if (now.kind === 'youtube') showLoading('Загружаем YouTube…');
      else if (now.kind === 'video') showLoading('Загружаем видео…');
      else hideLoading();
    }

    el.nowTitle.textContent = now.title || (now.kind === 'youtube' ? 'Ролик YouTube' : now.kind === 'video' ? 'Видео' : now.src || '');
    showMode(now.kind);
    if (now.kind && now.src) lib.setCurrent(libItem(now));

    if (now.kind === 'youtube') {
      applyYouTube(now, changedSrc);
    } else if (now.kind === 'video') {
      applyVideo(now, changedSrc);
    } else if (now.kind === 'external') {
      applyExternal(now, changedSrc);
    }
  }

  function showMode(kind) {
    if (kind === 'external') { hideLoading(); hideFail(); }
    el.placeholder.hidden = Boolean(kind);
    el.player.hidden = kind !== 'youtube';
    el.video.hidden = kind !== 'video';
    el.external.hidden = kind !== 'external';
    el.hint.textContent = kind === 'external'
      ? 'Эту страницу встроить нельзя, поэтому смотрим синхронно: откройте её у себя и жмите «Смотрим» вместе.'
      : (kind ? 'Пауза и перемотка синхронны у вас обоих.' : '');
  }

  /* ---------- YouTube ---------- */

  let ytCreating = false;

  let ytReady = false;
  let ytWatchdog = null;

  async function applyYouTube(now, changedSrc) {
    try {
      if (ytCreating) return;
      if (!ytPlayer) {
        ytCreating = true;
        ytReady = false;
        armWatchdog('YouTube не ответил за 30 секунд. Возможно, медленный интернет или YouTube недоступен в этой сети.');
        ytPlayer = await KD.youtube.createPlayer(el.player, now.src, {
          onReady: () => {
            ytCreating = false;
            ytReady = true;
            disarmWatchdog();
            hideLoading();
            syncYt(current && current.kind === 'youtube' ? current : now);
            fillYtTitle();
          },
          onStateChange: onYtState,
          onError: onYtError
        });
        return;
      }
      if (!ytReady) return;
      if (changedSrc) {
        applyingRemote = true;
        ytPlayer.loadVideoById(now.src);
        fillYtTitle();
        // у YouTube свой экран загрузки — наш прячем чуть позже
        setTimeout(hideLoading, 1500);
      }
      syncYt(now);
    } catch (e) {
      ytCreating = false;
      disarmWatchdog();
      destroyYt();
      showFail(KD.errorText(e) + ' Проверьте интернет и попробуйте ещё раз.', now);
    }
  }

  function armWatchdog(message) {
    disarmWatchdog();
    const snap = current;
    ytWatchdog = setTimeout(() => {
      if (!current || current !== snap) return;
      if (current.kind === 'youtube' && !ytReady) {
        ytCreating = false;
        destroyYt();
        showFail(message, current);
      }
    }, 30000);
  }

  function disarmWatchdog() { clearTimeout(ytWatchdog); ytWatchdog = null; }

  // Ссылка без названия: берём настоящее название ролика у плеера
  function fillYtTitle() {
    const src = current && current.kind === 'youtube' && !current.title ? current.src : null;
    if (!src) return;
    setTimeout(() => {
      const d = ytPlayer && ytPlayer.getVideoData ? ytPlayer.getVideoData() : null;
      if (!d || !d.title || (d.video_id && d.video_id !== src)) return;
      lib.updateTitle(KD.libKey('youtube', src), d.title, d.author ? 'YouTube, ' + d.author : null);
      if (current && current.kind === 'youtube' && current.src === src && !current.title) {
        el.nowTitle.textContent = d.title;
        if (current.by === me()) broadcast({ title: d.title });
      }
    }, 800);
  }

  // Некоторые ролики запрещено встраивать — честно предлагаем смотреть по ссылке
  function onYtError(e) {
    const code = e && e.data;
    hideLoading();
    const why = code === 101 || code === 150 || code === 152
      ? 'Автор запретил показывать этот ролик на других сайтах.'
      : code === 100 ? 'Ролик не найден: его удалили или сделали скрытым.'
      : code === 2 ? 'Ссылка на ролик повреждена — проверьте её.'
      : code === 153 ? 'YouTube не принял запрос плеера. Откройте сайт по ссылке github.io, а не файлом.'
      : 'YouTube не смог проиграть этот ролик здесь.';
    showFail(why, current);
  }

  function syncYt(now) {
    if (!ytPlayer || !ytReady || !ytPlayer.getCurrentTime) return;
    applyingRemote = true;
    const target = targetTime(now);
    if (Math.abs(ytPlayer.getCurrentTime() - target) > 1.5) ytPlayer.seekTo(target, true);
    if (now.state === 'playing') ytPlayer.playVideo(); else ytPlayer.pauseVideo();
    setTimeout(() => { applyingRemote = false; }, 600);
    manageHeartbeat(now);
  }

  function onYtState(e) {
    if (e && e.data !== -1) hideLoading();
    if (applyingRemote || !current) return;
    const YT = window.YT;
    if (e.data === YT.PlayerState.PLAYING) broadcast({ state: 'playing', time: ytPlayer.getCurrentTime() });
    else if (e.data === YT.PlayerState.PAUSED) broadcast({ state: 'paused', time: ytPlayer.getCurrentTime() });
  }

  function destroyYt() {
    if (ytPlayer && ytPlayer.destroy) { try { ytPlayer.destroy(); } catch (e) {} }
    ytPlayer = null;
    ytReady = false;
    el.player.replaceChildren();
  }

  /* ---------- Прямое видео ---------- */

  let hls = null;
  let videoWatchdog = null;

  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = 'js/vendor/hls.light.min.js';
      tag.onload = () => (window.Hls ? resolve(window.Hls) : reject(new Error('hls')));
      tag.onerror = () => reject(new Error('Не удалось загрузить проигрыватель потокового видео'));
      document.head.appendChild(tag);
    });
  }

  function videoFailText() {
    return 'Видео по этой ссылке не загружается. Обычно так бывает, когда сайт запрещает показывать своё видео на других сайтах, или ссылка временная и уже устарела.';
  }

  async function setVideoSource(src) {
    if (hls) { try { hls.destroy(); } catch (e) { /* */ } hls = null; }
    clearTimeout(videoWatchdog);
    const snap = current;
    videoWatchdog = setTimeout(() => {
      if (current === snap && current && current.kind === 'video' && el.video.readyState < 2) showFail(videoFailText(), current);
    }, 15000);

    const isHls = /\.m3u8(\?|#|$)/i.test(src);
    if (isHls && !el.video.canPlayType('application/vnd.apple.mpegurl')) {
      try {
        const Hls = await loadHls();
        if (!Hls.isSupported()) throw new Error('Этот браузер не умеет потоковое видео');
        hls = new Hls();
        hls.on(Hls.Events.ERROR, (ev, data) => {
          if (data && data.fatal) showFail(videoFailText(), current);
        });
        hls.loadSource(src);
        hls.attachMedia(el.video);
      } catch (e) {
        showFail(KD.errorText(e), current);
      }
    } else {
      el.video.src = src;
    }
  }

  el.video.addEventListener('loadeddata', () => { clearTimeout(videoWatchdog); hideLoading(); });
  el.video.addEventListener('error', () => {
    if (current && current.kind === 'video' && !hls) showFail(videoFailText(), current);
  });

  function applyVideo(now, changedSrc) {
    if (changedSrc) setVideoSource(now.src);
    applyingRemote = true;
    const target = targetTime(now);
    if (el.video.readyState >= 1 && Math.abs(el.video.currentTime - target) > 1.5 && isFinite(target)) el.video.currentTime = target;
    if (now.state === 'playing') el.video.play().catch(() => {}); else el.video.pause();
    setTimeout(() => { applyingRemote = false; }, 600);
    manageHeartbeat(now);
  }

  /* ---------- Экран загрузки и ошибки ---------- */

  let slowTimer = null;

  function showLoading(text) {
    el.loadingText.textContent = text || 'Загружаем…';
    el.loading.querySelectorAll('.slow-actions').forEach((n) => n.remove());
    el.loading.hidden = false;
    clearTimeout(slowTimer);
    const snap = current;
    // Если грузится долго — сразу даём запасные кнопки, не заставляя ждать
    slowTimer = setTimeout(() => {
      if (el.loading.hidden || current !== snap || !current) return;
      const link = originalLink(current);
      if (!link) return;
      el.loadingText.textContent = 'Долго грузится? Можно так:';
      const row = make('div', 'slow-actions');
      const open = make('a', 'btn btn-ghost btn-small', current.kind === 'youtube' ? 'Открыть на YouTube' : 'Открыть ссылку');
      open.href = link; open.target = '_blank'; open.rel = 'noopener';
      const sync = make('button', 'btn btn-primary btn-small', 'Смотреть синхронно по ссылке');
      sync.type = 'button';
      sync.addEventListener('click', () => broadcast({ kind: 'external', src: link, title: current.title || hostOf(link), state: 'paused', time: 0 }));
      row.append(sync, open);
      el.loading.append(row);
    }, 7000);
  }

  function hideLoading() {
    clearTimeout(slowTimer);
    el.loading.hidden = true;
    el.loading.querySelectorAll('.slow-actions').forEach((n) => n.remove());
  }

  function hideFail() { el.fail.hidden = true; el.fail.replaceChildren(); }

  function originalLink(now) {
    if (!now) return '';
    return now.kind === 'youtube' ? 'https://www.youtube.com/watch?v=' + now.src : now.src;
  }

  function showFail(message, now) {
    hideLoading();
    clearTimeout(videoWatchdog);
    el.fail.replaceChildren();
    const box = make('div', 'fail-card');
    box.append(make('p', 'fail-title', 'Не получилось показать здесь'), make('p', 'fail-text', message));
    const row = make('div', 'fail-actions');
    const link = originalLink(now);
    if (link) {
      const sync = make('button', 'btn btn-primary btn-small', 'Смотреть синхронно по ссылке');
      sync.type = 'button';
      sync.addEventListener('click', () => broadcast({ kind: 'external', src: link, title: (now && now.title) || hostOf(link), state: 'paused', time: 0 }));
      const open = make('a', 'btn btn-ghost btn-small', 'Открыть ссылку');
      open.href = link; open.target = '_blank'; open.rel = 'noopener';
      row.append(sync, open);
    }
    const retry = make('button', 'btn btn-ghost btn-small', 'Попробовать ещё раз');
    retry.type = 'button';
    retry.addEventListener('click', () => {
      const snap = current;
      current = null;
      if (snap && snap.kind === 'youtube') destroyYt();
      if (snap) applyRemote(snap);
    });
    row.append(retry);
    box.append(row);
    el.fail.append(box);
    el.fail.hidden = false;
  }

  ['play', 'pause', 'seeked'].forEach((ev) => {
    el.video.addEventListener(ev, () => {
      if (applyingRemote || !current || current.kind !== 'video') return;
      broadcast({ state: el.video.paused ? 'paused' : 'playing', time: el.video.currentTime });
    });
  });

  /* ---------- Внешняя ссылка: «смотрим синхронно» ---------- */

  let extTimer = null;

  function applyExternal(now, changedSrc) {
    clearInterval(extTimer);
    el.external.replaceChildren();

    const card = make('div', 'ext-card');
    card.append(make('p', 'ext-host', now.src));
    const openRow = make('div', 'ext-actions');
    const open = make('a', 'btn btn-primary', 'Открыть у себя');
    open.href = now.src; open.target = '_blank'; open.rel = 'noopener';
    openRow.append(open);
    card.append(openRow);

    const status = make('p', 'ext-status');
    const timer = make('p', 'ext-timer');
    card.append(status, timer);

    const controls = make('div', 'ext-controls');
    const go = make('button', 'btn btn-ink', 'Смотрим! (отсчёт 3-2-1)');
    go.type = 'button';
    go.addEventListener('click', () => broadcast({ state: 'countdown', time: 0, startAt: Date.now() + 3200 }));
    const pause = make('button', 'btn btn-ghost-ink', 'Пауза у обоих');
    pause.type = 'button';
    pause.addEventListener('click', () => broadcast({ state: 'paused', time: liveElapsed(now) }));
    controls.append(go, pause);
    card.append(controls);
    el.external.append(card);

    const tick = () => {
      if (now.state === 'countdown') {
        const left = Math.ceil(((now.startAt || 0) - Date.now()) / 1000);
        if (left > 0) { status.textContent = 'Начинаем вместе через…'; timer.textContent = String(left); return; }
        status.textContent = 'Идёт просмотр'; timer.textContent = fmt(liveElapsed(now));
      } else if (now.state === 'playing') {
        status.textContent = 'Идёт просмотр'; timer.textContent = fmt(liveElapsed(now));
      } else {
        status.textContent = 'На паузе'; timer.textContent = fmt(Number(now.time) || 0);
      }
    };
    tick();
    extTimer = setInterval(tick, 500);
  }

  function liveElapsed(now) {
    if (now.state === 'countdown' && now.startAt) return Math.max(0, (Date.now() - now.startAt) / 1000);
    if (now.state === 'playing' && now.updatedAt instanceof Date) return (Number(now.time) || 0) + (Date.now() - now.updatedAt.getTime()) / 1000;
    return Number(now.time) || 0;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return (h ? h + ':' : '') + pad(m) + ':' + pad(s);
  }

  /* ---------- Heartbeat для коррекции дрейфа ---------- */

  function manageHeartbeat(now) {
    clearInterval(heartbeat);
    heartbeat = null;
    if (now.state !== 'playing' || now.by !== me()) return;
    heartbeat = setInterval(() => {
      if (!current || current.kind === 'external') return;
      const t = current.kind === 'youtube'
        ? (ytPlayer && ytPlayer.getCurrentTime ? ytPlayer.getCurrentTime() : null)
        : el.video.currentTime;
      if (t != null) broadcast({ state: 'playing', time: t });
    }, 4000);
  }

  /* ---------- Ввод и поиск ---------- */

  async function handleInput() {
    const info = classify(el.input.value);
    el.results.hidden = true;
    el.results.replaceChildren();
    if (!info) return;
    if (info.query) {
      if (!KD.youtube.hasKey()) {
        KD.toast('Поиск по названию выключен. Вставьте ссылку YouTube или добавьте ключ API (README).');
        return;
      }
      el.setBtn.disabled = true;
      try {
        const items = await KD.youtube.search(info.query, 'video');
        showResults(items);
      } catch (e) {
        KD.toast(KD.errorText(e));
      } finally {
        el.setBtn.disabled = false;
      }
      return;
    }
    setVideo(info);
    el.input.value = '';
  }

  function showResults(items) {
    if (!items.length) { KD.toast('Ничего не нашлось'); return; }
    const frag = document.createDocumentFragment();
    items.forEach((it) => {
      const b = make('button', 'yt-result');
      b.type = 'button';
      const img = make('img'); img.src = it.thumb; img.alt = ''; img.loading = 'lazy';
      const t = make('div', 'yt-result-text');
      t.append(make('span', 'yt-result-title', it.title), make('span', 'yt-result-ch', it.channel));
      b.append(img, t);
      b.addEventListener('click', () => {
        setVideo({ kind: 'youtube', src: it.id, title: it.title });
        el.results.hidden = true;
        el.input.value = '';
      });
      frag.append(b);
    });
    el.results.replaceChildren(frag);
    el.results.hidden = false;
  }

  el.setBtn.addEventListener('click', handleInput);
  el.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleInput(); } });

  KD.cinema = { start, stop, leave, enter() {} };
})();
