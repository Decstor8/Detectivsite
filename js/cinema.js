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
    destroyYt();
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

  async function applyYouTube(now, changedSrc) {
    try {
      if (ytCreating) return;
      if (!ytPlayer) {
        ytCreating = true;
        ytPlayer = await KD.youtube.createPlayer(el.player, now.src, {
          onReady: () => { ytCreating = false; syncYt(now); fillYtTitle(); },
          onStateChange: onYtState,
          onError: onYtError
        });
        return;
      }
      if (changedSrc) { applyingRemote = true; ytPlayer.loadVideoById(now.src); fillYtTitle(); }
      syncYt(now);
    } catch (e) {
      ytCreating = false;
      el.hint.textContent = KD.errorText(e);
    }
  }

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
    const id = current && current.src;
    el.hint.replaceChildren();
    const msg = make('span', null, 'Этот ролик нельзя проиграть встроенным плеером. ');
    const link = make('a', 'text-link', 'Открыть на YouTube');
    link.href = 'https://www.youtube.com/watch?v=' + id;
    link.target = '_blank'; link.rel = 'noopener';
    const toSync = make('button', 'text-link', 'Смотреть синхронно по ссылке');
    toSync.type = 'button';
    toSync.style.marginLeft = '10px';
    toSync.addEventListener('click', () => broadcast({ kind: 'external', src: 'https://www.youtube.com/watch?v=' + id, title: 'YouTube', state: 'paused', time: 0 }));
    el.hint.append(msg, link, toSync);
  }

  function syncYt(now) {
    if (!ytPlayer || !ytPlayer.getCurrentTime) return;
    applyingRemote = true;
    const target = targetTime(now);
    if (Math.abs(ytPlayer.getCurrentTime() - target) > 1.5) ytPlayer.seekTo(target, true);
    if (now.state === 'playing') ytPlayer.playVideo(); else ytPlayer.pauseVideo();
    setTimeout(() => { applyingRemote = false; }, 600);
    manageHeartbeat(now);
  }

  function onYtState(e) {
    if (applyingRemote || !current) return;
    const YT = window.YT;
    if (e.data === YT.PlayerState.PLAYING) broadcast({ state: 'playing', time: ytPlayer.getCurrentTime() });
    else if (e.data === YT.PlayerState.PAUSED) broadcast({ state: 'paused', time: ytPlayer.getCurrentTime() });
  }

  function destroyYt() {
    if (ytPlayer && ytPlayer.destroy) { try { ytPlayer.destroy(); } catch (e) {} }
    ytPlayer = null;
  }

  /* ---------- Прямое видео ---------- */

  function applyVideo(now, changedSrc) {
    if (changedSrc) { el.video.src = now.src; }
    applyingRemote = true;
    const target = targetTime(now);
    if (Math.abs(el.video.currentTime - target) > 1.5 && isFinite(target)) el.video.currentTime = target;
    if (now.state === 'playing') el.video.play().catch(() => {}); else el.video.pause();
    setTimeout(() => { applyingRemote = false; }, 600);
    manageHeartbeat(now);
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
