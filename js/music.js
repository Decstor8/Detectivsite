/* =========================================================
   ОКНО «МУЗЫКА ВМЕСТЕ»
   Один включает песню — второму приходит уведомление и
   запускается та же песня синхронно (через YouTube + Firebase).
   Поиск по названию, общий чат и голос.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;
  const SERVER = () => window.Store.SERVER_TIME;

  const el = {
    input: $('#musicInput'),
    searchBtn: $('#musicSearchBtn'),
    results: $('#musicResults'),
    player: $('#musicPlayer'),
    disc: $('#musicDisc'),
    cover: $('#musicCover'),
    title: $('#musicTitle'),
    channel: $('#musicChannel'),
    playBtn: $('#musicPlayBtn'),
    by: $('#musicBy'),
    tapStart: $('#musicTapStart'),
    chatList: $('#musicChatList'),
    chatForm: $('#musicChatForm'),
    chatInput: $('#musicChatInput'),
    voiceBtn: $('#musicVoiceBtn'),
    voiceStatus: $('#musicVoiceStatus'),
    voiceAudio: $('#musicVoiceAudio')
  };

  let store = null;
  let unsub = null;
  let ytPlayer = null;
  let ready = false;
  let creating = false;
  let applyingRemote = false;
  let current = null;
  let heartbeat = null;
  let notified = false;
  let visible = false;
  const me = () => KD.app.role;

  const chat = KD.makeChat({ list: el.chatList, form: el.chatForm, input: el.chatInput }, 'musicChat');
  const voice = KD.makeVoice('music', { btn: el.voiceBtn, status: el.voiceStatus, audio: el.voiceAudio });

  // Избранное и история
  const PLACEHOLDER = 'Трек YouTube';
  const lib = KD.makeLibrary({
    col: 'musicLib',
    host: $('#musicLib'),
    favBtn: $('#musicFavBtn'),
    icon: '♪',
    onPlay: (i) => setTrack(i.play)
  });

  function libItem(it) {
    return {
      key: KD.libKey('youtube', it.id),
      title: it.title || PLACEHOLDER,
      sub: it.channel || '',
      thumb: it.thumb || KD.ytThumb(it.id),
      play: { id: it.id, title: it.title || PLACEHOLDER, channel: it.channel || '', thumb: it.thumb || '' }
    };
  }

  function start(s) {
    stop();
    store = s;
    chat.start(s);
    voice.attach(s);
    lib.start(s);
    unsub = store.watch('music', (list) => {
      const now = list.find((d) => d.id === 'now');
      if (now) { applyRemote(now); maybeNotify(now); }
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
    if (ytPlayer && ytPlayer.destroy) { try { ytPlayer.destroy(); } catch (e) {} }
    ytPlayer = null;
    ready = false;
    current = null;
  }

  function enter() { visible = true; }

  function leave() {
    visible = false;
    if (ytPlayer && ytPlayer.pauseVideo) try { ytPlayer.pauseVideo(); } catch (e) {}
    voice.stop();
    if (store) voice.attach(store);
  }

  // Уведомление «кто-то слушает музыку» при заходе на сайт
  function maybeNotify(now) {
    if (notified || visible) return;
    const fresh = now.updatedAt instanceof Date && (Date.now() - now.updatedAt.getTime() < 5 * 60 * 1000);
    if (now.state === 'playing' && now.by && now.by !== me() && fresh) {
      notified = true;
      KD.toast(KD.roleName(now.by) + ' сейчас слушает музыку', {
        label: 'Слушать вместе',
        run: () => { location.hash = '#/music'; }
      });
    }
  }

  function broadcast(patch) {
    if (!store) return;
    KD.run(store.set('music', 'now', Object.assign({ by: me(), updatedAt: SERVER() }, patch), true));
  }

  function setTrack(it) {
    broadcast({ videoId: it.id, title: it.title, channel: it.channel || '', cover: it.thumb || '', state: 'playing', time: 0 });
    lib.remember(libItem(it));
  }

  function targetTime(now) {
    let t = Number(now.time) || 0;
    if (now.state === 'playing' && now.updatedAt instanceof Date) t += Math.max(0, (Date.now() - now.updatedAt.getTime()) / 1000);
    return t;
  }

  async function applyRemote(now) {
    const changed = !current || current.videoId !== now.videoId;
    current = now;

    el.title.textContent = now.title || 'Музыка';
    el.channel.textContent = now.channel || '';
    el.by.textContent = now.by ? 'Включил(а) ' + KD.roleName(now.by) : '';
    if (now.cover) { el.cover.style.backgroundImage = 'url("' + now.cover + '")'; }
    el.disc.classList.toggle('is-spinning', now.state === 'playing');
    el.playBtn.textContent = now.state === 'playing' ? '❚❚' : '►';
    el.playBtn.setAttribute('aria-label', now.state === 'playing' ? 'Пауза' : 'Играть');

    if (!now.videoId) return;
    lib.setCurrent(libItem({ id: now.videoId, title: now.title, channel: now.channel, thumb: now.cover }));
    try {
      if (creating) return;
      if (!ytPlayer) {
        creating = true;
        ytPlayer = await KD.youtube.createPlayer(el.player, now.videoId, {
          onReady: () => { ready = true; creating = false; sync(now); fillTitle(); },
          onStateChange: onState,
          onError: onErr
        });
        return;
      }
      if (!ready) return;
      if (changed) { applyingRemote = true; ytPlayer.loadVideoById(now.videoId); fillTitle(); }
      sync(now);
    } catch (e) {
      creating = false;
      el.channel.textContent = KD.errorText(e);
    }
  }

  // Вставили ссылку — название песни узнаём у плеера
  function fillTitle() {
    const id = current && current.title === PLACEHOLDER ? current.videoId : null;
    if (!id) return;
    setTimeout(() => {
      const d = ytPlayer && ytPlayer.getVideoData ? ytPlayer.getVideoData() : null;
      if (!d || !d.title || (d.video_id && d.video_id !== id)) return;
      lib.updateTitle(KD.libKey('youtube', id), d.title, d.author || '');
      if (current && current.videoId === id && current.title === PLACEHOLDER) {
        el.title.textContent = d.title;
        el.channel.textContent = d.author || '';
        if (current.by === me()) broadcast({ title: d.title, channel: d.author || '' });
      }
    }, 800);
  }

  function onErr() {
    el.channel.replaceChildren();
    const msg = make('span', null, 'Этот трек нельзя проиграть встроенным плеером. ');
    const link = make('a', 'text-link', 'Открыть на YouTube');
    link.href = 'https://www.youtube.com/watch?v=' + (current && current.videoId);
    link.target = '_blank'; link.rel = 'noopener';
    el.channel.append(msg, link);
  }

  function sync(now) {
    if (!ytPlayer || !ytPlayer.getCurrentTime) return;
    applyingRemote = true;
    const target = targetTime(now);
    if (Math.abs(ytPlayer.getCurrentTime() - target) > 1.8) ytPlayer.seekTo(target, true);
    if (now.state === 'playing') {
      const p = ytPlayer.playVideo();
      // автозапуск со звуком может быть заблокирован — предложим нажать
      setTimeout(() => {
        if (visible && current && current.state === 'playing' && ytPlayer.getPlayerState && ytPlayer.getPlayerState() !== 1) {
          el.tapStart.hidden = false;
        }
      }, 1200);
    } else {
      ytPlayer.pauseVideo();
    }
    setTimeout(() => { applyingRemote = false; }, 700);
    manageHeartbeat(now);
  }

  function onState(e) {
    if (applyingRemote || !current) return;
    const YT = window.YT;
    if (e.data === YT.PlayerState.PLAYING) { el.tapStart.hidden = true; broadcast({ state: 'playing', time: ytPlayer.getCurrentTime() }); }
    else if (e.data === YT.PlayerState.PAUSED) broadcast({ state: 'paused', time: ytPlayer.getCurrentTime() });
  }

  function manageHeartbeat(now) {
    clearInterval(heartbeat);
    heartbeat = null;
    if (now.state !== 'playing' || now.by !== me()) return;
    heartbeat = setInterval(() => {
      if (ytPlayer && ytPlayer.getCurrentTime) broadcast({ state: 'playing', time: ytPlayer.getCurrentTime() });
    }, 4000);
  }

  el.playBtn.addEventListener('click', () => {
    if (!current || !current.videoId) return;
    broadcast({ state: current.state === 'playing' ? 'paused' : 'playing', time: ytPlayer && ytPlayer.getCurrentTime ? ytPlayer.getCurrentTime() : (current.time || 0) });
  });

  el.tapStart.addEventListener('click', () => {
    el.tapStart.hidden = true;
    if (ytPlayer && ytPlayer.playVideo) ytPlayer.playVideo();
  });

  /* ---------- Поиск / ссылка ---------- */

  async function handleInput() {
    const raw = KD.cleanText(el.input.value);
    if (!raw) return;
    el.results.hidden = true;
    el.results.replaceChildren();

    const id = KD.youtube.parseId(raw);
    if (id) {
      setTrack({ id, title: PLACEHOLDER, channel: '', thumb: '' });
      el.input.value = '';
      return;
    }
    if (!KD.youtube.hasKey()) {
      KD.toast('Поиск выключен. Вставьте ссылку YouTube или добавьте ключ API (README).');
      return;
    }
    el.searchBtn.disabled = true;
    try {
      const items = await KD.youtube.search(raw, 'music');
      showResults(items);
    } catch (e) {
      KD.toast(KD.errorText(e));
    } finally {
      el.searchBtn.disabled = false;
    }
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
      b.addEventListener('click', () => { setTrack(it); el.results.hidden = true; el.input.value = ''; });
      frag.append(b);
    });
    el.results.replaceChildren(frag);
    el.results.hidden = false;
  }

  el.searchBtn.addEventListener('click', handleInput);
  el.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleInput(); } });

  KD.music = { start, stop, enter, leave };
})();
