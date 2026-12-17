/* =========================================================
   YOUTUBE
   Загрузка плеера (IFrame API) и поиск по названию (Data API).
   Поиск работает, только если в config.js задан YOUTUBE_API_KEY.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  let apiPromise = null;

  // Грузим IFrame API один раз; резолвимся, когда window.YT готов
  function ready() {
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      if (window.YT && window.YT.Player) { resolve(window.YT); return; }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === 'function') { try { prev(); } catch (e) { /* ignore */ } }
        resolve(window.YT);
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => reject(new Error('Не удалось загрузить плеер YouTube'));
      document.head.appendChild(tag);
      setTimeout(() => { if (!(window.YT && window.YT.Player)) reject(new Error('Плеер YouTube не ответил')); }, 12000);
    });
    apiPromise.catch(() => { apiPromise = null; });
    return apiPromise;
  }

  const hasKey = () => Boolean(window.YOUTUBE_API_KEY);

  // Достаём id ролика из любой ссылки YouTube
  function parseId(input) {
    if (!input) return null;
    const s = String(input).trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    try {
      const u = new URL(s);
      const host = u.hostname.replace(/^(www|m|music)\./, '');
      if (host === 'youtu.be') {
        const id = u.pathname.slice(1, 12);
        return /^[\w-]{11}$/.test(id) ? id : null;
      }
      if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
        const v = u.searchParams.get('v');
        if (v && /^[\w-]{11}$/.test(v.slice(0, 11))) return v.slice(0, 11);
        const m = u.pathname.match(/\/(embed|shorts|live|v|e)\/([\w-]{11})/);
        if (m) return m[2];
      }
    } catch (e) { /* не ссылка */ }
    return null;
  }

  async function search(query, kind) {
    if (!hasKey()) {
      const err = new Error('Поиск по названию выключен: нет ключа YouTube API.');
      err.code = 'no-key';
      throw err;
    }
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      maxResults: '12',
      q: query + (kind === 'music' ? ' музыка' : ''),
      videoEmbeddable: 'true',
      key: window.YOUTUBE_API_KEY
    });
    if (kind === 'music') params.set('videoCategoryId', '10');
    const res = await fetch('https://www.googleapis.com/youtube/v3/search?' + params);
    if (!res.ok) {
      const err = new Error('YouTube вернул ошибку ' + res.status);
      err.code = res.status === 403 ? 'quota' : 'http';
      throw err;
    }
    const json = await res.json();
    return (json.items || []).filter((it) => it.id && it.id.videoId).map((it) => ({
      id: it.id.videoId,
      title: it.snippet.title,
      channel: it.snippet.channelTitle,
      thumb: it.snippet.thumbnails && it.snippet.thumbnails.medium ? it.snippet.thumbnails.medium.url : ''
    }));
  }

  // Создаём плеер на своём iframe — так мы задаём referrerpolicy и origin,
  // иначе YouTube отдаёт «Ошибка 153: конфигурация видеопроигрывателя».
  let seq = 0;
  async function createPlayer(container, videoId, events) {
    const YT = await ready();
    container.replaceChildren();
    const iframe = document.createElement('iframe');
    iframe.id = 'yt-frame-' + (++seq);
    iframe.width = '100%';
    iframe.height = '100%';
    iframe.style.border = '0';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.setAttribute('allowfullscreen', '');
    // ЭТО и чинит ошибку 153 — YouTube должен получить origin:
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    const params = new URLSearchParams({
      enablejsapi: '1',
      origin: location.origin,
      playsinline: '1',
      rel: '0',
      modestbranding: '1'
    });
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoId) + '?' + params.toString();
    container.appendChild(iframe);
    return new YT.Player(iframe, { events: events || {} });
  }

  KD.youtube = { ready, search, parseId, hasKey, createPlayer };
})();
