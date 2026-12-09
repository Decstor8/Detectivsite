/* =========================================================
   ПОИСК АФИШИ, ГОДА И ССЫЛКИ НА ФИЛЬМ
   Берём из Википедии: у неё открытый API без ключей и регистрации.
   Сначала ищем в русской Википедии, если не нашли — в английской.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;

  const FILM_RE = /фильм|мультфильм|мультсериал|аниме|сериал|кинокартин|film|movie|series|animated|anime/i;
  const NOT_FILM_RE = /персонаж|актёр|актриса|режисс[её]р[^а-я]|роман |писател|список|альбом|саундтрек|франшиз|character|actor|actress|novel|album|soundtrack|list of|franchise|disambiguation|значения/i;
  const YEAR_RE = /\b(18[89]\d|19\d\d|20\d\d)\b/;

  const cache = new Map();

  async function searchWiki(lang, query, signal) {
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      origin: '*',
      generator: 'search',
      gsrsearch: query,
      gsrlimit: '8',
      gsrnamespace: '0',
      prop: 'pageimages|description|info|extracts',
      piprop: 'thumbnail',
      pithumbsize: '500',
      pilicense: 'any',
      inprop: 'url',
      exintro: '1',
      explaintext: '1',
      exsentences: '2',
      exlimit: 'max',
      redirects: '1'
    });
    const res = await fetch('https://' + lang + '.wikipedia.org/w/api.php?' + params, { signal });
    if (!res.ok) throw new Error('Wikipedia ' + res.status);
    const json = await res.json();
    const pages = Object.values((json.query && json.query.pages) || {});
    return pages.sort((a, b) => a.index - b.index);
  }

  function toCandidate(page) {
    const description = page.description || '';
    const extract = (page.extract || '').slice(0, 220);
    const about = description || extract;
    if (!FILM_RE.test(about) || NOT_FILM_RE.test(description + ' ' + page.title)) return null;

    const yearMatch = description.match(YEAR_RE) || page.title.match(YEAR_RE) || extract.match(YEAR_RE);
    return {
      title: page.title,
      year: yearMatch ? Number(yearMatch[1]) : null,
      poster: page.thumbnail ? page.thumbnail.source : null,
      url: page.fullurl || null
    };
  }

  // Возвращает до 5 подходящих вариантов (лучший первым)
  async function search(title) {
    const key = KD.normalizeTitle(title);
    if (cache.has(key)) return cache.get(key);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    const promise = (async () => {
      const found = [];
      const seen = new Set();
      const collect = (pages) => pages.forEach((p) => {
        const cand = toCandidate(p);
        if (cand && !seen.has(cand.url)) {
          seen.add(cand.url);
          found.push(cand);
        }
      });

      try {
        collect(await searchWiki('ru', title + ' фильм', controller.signal));
        if (!found.length) collect(await searchWiki('en', title + ' film', controller.signal));
      } catch (e) {
        console.warn('Поиск фильма не удался', e);
      } finally {
        clearTimeout(timer);
      }
      return found.slice(0, 5);
    })();

    cache.set(key, promise);
    promise.then((list) => { if (!list.length) cache.delete(key); });
    return promise;
  }

  KD.movieInfo = {
    search,
    kinopoiskUrl: (title) => 'https://www.kinopoisk.ru/index.php?kp_query=' + encodeURIComponent(title)
  };
})();
