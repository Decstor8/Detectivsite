/* =========================================================
   ПОЛНОЧЬ — комната, которая открывается в 00:00 по Бишкеку
   и ждёт до 01:00. Внутри — роза, собранная из тысяч фраз
   «я тебя люблю» на разных языках: слова слетаются, строят
   стебель и бутон, потом роза раскрывается. Внизу печатается
   код, играет музыка (audio/midnight.mp3).

   3D: Three.js (js/vendor). Каждое слово — плоскость с текстом
   из общей текстуры-атласа; все слова рисуются одним вызовом
   (instancing), их полёт считает видеокарта в шейдере.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make } = KD;

  // ---- Настройки комнаты ----
  const TZ_OFFSET_H = 6;        // Бишкек: UTC+6 круглый год
  const OPEN_HOURS = 1;         // открыто с 00:00 до 01:00
  // ТЕСТ: комната открыта всегда. Чтобы снова открывалась только в полночь,
  // поставьте false.
  const ALWAYS_OPEN = true;
  const AUTHOR = 'sherlock';    // кто «написал» розу
  const LOVE = KD.LOVE || [['Russian', 'Я тебя люблю']];

  const el = {
    lock: $('#midLock'),
    room: $('#midRoom'),
    countdown: $('#midCountdown'),
    preview: $('#midPreview'),
    stage: $('#midStage'),
    canvas: $('#midCanvas'),
    start: $('#midStart'),
    startBtn: $('#midStartBtn'),
    sentences: $('#midSentences'),
    sentencesOf: $('#midSentencesOf'),
    langs: $('#midLangs'),
    langsOf: $('#midLangsOf'),
    caption: $('#midCaption'),
    code: $('#midCode'),
    cursor: $('#midCursor'),
    replay: $('#midReplay'),
    mute: $('#midMute'),
    full: $('#midFull'),
    audio: $('#midAudio'),
    moon: document.querySelector('.nav-moon')
  };

  let timer = null;
  let previewing = false;
  let wasOpen = null;
  let wasNight = null;
  let active = false; // раздел открыт на экране

  /* =================== Время Бишкека =================== */

  function bishkekMs(now) {
    const d = new Date((now || new Date()).getTime() + TZ_OFFSET_H * 3600000);
    return ((d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds()) * 1000 + d.getUTCMilliseconds();
  }

  // Настоящая полночь по Бишкеку (00:00–01:00)
  function isNight(now) {
    return bishkekMs(now) < OPEN_HOURS * 3600000;
  }

  function isOpen(now) {
    return ALWAYS_OPEN || isNight(now);
  }

  function msToMidnight(now) {
    return 86400000 - bishkekMs(now);
  }

  function countdownText(now) {
    const s = Math.ceil(msToMidnight(now) / 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return pad(Math.floor(s / 3600) % 24) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }

  /* =================== Раздел =================== */

  function start() {
    stop();
    update();
    timer = setInterval(onTick, 1000);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    previewing = false;
    wasOpen = null;
    pauseShow();
  }

  function onTick() {
    const open = isOpen();
    const night = isNight();
    if (el.moon) el.moon.classList.toggle('is-awake', open);
    if (wasNight === false && night) {
      // Наступила полночь, пока сайт открыт
      if (!active) {
        KD.toast('Полночь. Открылась особая комната', { label: 'Открыть', run: () => { location.hash = '#/midnight'; } });
      }
    }
    if (wasOpen !== open && active) update();
    wasOpen = open;
    wasNight = night;
    if (!el.lock.hidden) el.countdown.textContent = countdownText();
  }

  function update() {
    const open = isOpen() || previewing;
    el.lock.hidden = open;
    el.room.hidden = !open;
    el.countdown.textContent = countdownText();
    el.preview.hidden = KD.app.role !== 'sherlock';
    if (el.moon) el.moon.classList.toggle('is-awake', isOpen());
    if (!open) pauseShow();
  }

  function enter() {
    active = true;
    update();
    if (!el.room.hidden) showStartOverlay();
  }

  function leave() {
    active = false;
    pauseShow();
  }

  el.preview.addEventListener('click', () => {
    previewing = true;
    update();
    showStartOverlay();
  });

  /* =================== Шоу =================== */

  let scene3d = null;   // создаётся один раз
  let loading = null;
  let playing = false;
  let t0 = 0;
  let raf = 0;
  let muted = false;

  function showStartOverlay() {
    el.start.hidden = false;
    playing = false;
    cancelAnimationFrame(raf);
    el.code.replaceChildren();
    el.sentences.textContent = '0';
    el.langs.textContent = '0';
    el.caption.textContent = '';
  }

  function pauseShow() {
    playing = false;
    document.body.classList.remove('mid-immersive');
    cancelAnimationFrame(raf);
    try { el.audio.pause(); } catch (e) { /* ничего */ }
    if (document.fullscreenElement === el.stage) document.exitFullscreen().catch(() => {});
  }

  async function begin() {
    el.startBtn.disabled = true;
    try {
      el.audio.currentTime = 0;
      el.audio.muted = muted;
      const p = el.audio.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* без музыки */ }

    try {
      if (!scene3d) {
        loading = loading || build();
        scene3d = await loading;
      }
    } catch (err) {
      console.error(err);
      loading = null;
      el.startBtn.disabled = false;
      el.startBtn.lastChild.textContent = location.protocol === 'file:'
        ? 'Роза работает только на опубликованном сайте'
        : 'Этот браузер не умеет 3D. Попробуйте другой';
      return;
    }
    el.startBtn.disabled = false;
    el.start.hidden = true;
    playing = true;
    document.body.classList.add('mid-immersive');
    const top = el.room.getBoundingClientRect().top + window.scrollY - 8;
    window.scrollTo({ top, behavior: KD.reduceMotion ? 'auto' : 'smooth' });
    t0 = performance.now();
    typing.reset();
    scene3d.reset();
    const N = scene3d.count;
    el.sentencesOf.textContent = '/ ' + fmt(N);
    el.langsOf.textContent = '/ ' + LOVE.length;
    el.caption.textContent = 'Я написал «я тебя люблю» ' + fmt(N) + ' раз на ' + LOVE.length + ' ' +
      KD.plural(LOVE.length, ['языке', 'языках', 'языках']) + '. Всё это — для тебя, ' + KD.roleName(KD.otherRole(AUTHOR)) + '.';
    loop();
  }

  el.startBtn.addEventListener('click', begin);

  // Во время показа док прячется, чтобы не закрывать код; появляется от движения
  let peekTimer = null;
  function peekDock() {
    if (!document.body.classList.contains('mid-immersive')) return;
    document.body.classList.add('dock-peek');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => document.body.classList.remove('dock-peek'), 2600);
  }
  window.addEventListener('pointermove', (e) => { if (e.clientY > window.innerHeight - 140) peekDock(); }, { passive: true });
  window.addEventListener('touchstart', peekDock, { passive: true });
  el.replay.addEventListener('click', () => { if (scene3d) begin(); });

  el.mute.addEventListener('click', () => {
    muted = !muted;
    el.audio.muted = muted;
    el.mute.classList.toggle('is-off', muted);
    el.mute.setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
  });

  el.full.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (el.stage.requestFullscreen) el.stage.requestFullscreen().catch(() => {});
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) { try { el.audio.pause(); } catch (e) { /* */ } }
    else if (!document.hidden && playing && !muted) { el.audio.play().catch(() => {}); }
  });

  const fmt = (n) => Math.round(n).toLocaleString('ru-RU');

  function loop() {
    if (!playing) return;
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const t = (performance.now() - t0) / 1000;
    scene3d.frame(t);
    const arrived = scene3d.arrivedAt(t);
    el.sentences.textContent = fmt(arrived);
    el.langs.textContent = String(Math.min(LOVE.length, Math.round(LOVE.length * Math.min(1, t / 15))));
    typing.at(t);
  }

  /* =================== Код, который пишется =================== */

  const typing = (() => {
    const lines = ['['];
    LOVE.forEach(([lang, text], i) => {
      lines.push('  { "lang": "' + lang + '", "text": "' + text + '" }' + (i < LOVE.length - 1 ? ',' : ''));
    });
    lines.push(']');
    lines.push('');
    lines.push('// ' + LOVE.length + ' языков → ' + '{N}' + ' фраз → одна роза');
    const TOTAL_S = 21; // всё допечатается к 21-й секунде
    let shown = -1;
    let fullText = null;
    let totalChars = 0;

    function prepare() {
      const n = scene3d ? fmt(scene3d.count) : '';
      fullText = lines.map((l) => l.replace('{N}', n));
      totalChars = fullText.reduce((a, l) => a + l.length + 1, 0);
    }

    function esc(s) {
      return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function highlight(line) {
      if (line.startsWith('//')) return '<span class="c">' + esc(line) + '</span>';
      return esc(line)
        .replace(/(&quot;|")(lang|text)(")/g, '<span class="k">"$2"</span>')
        .replace(/: "([^"]*)"/g, ': <span class="s">"$1"</span>')
        .replace(/([{}\[\],])/g, '<span class="p">$1</span>');
    }

    function at(t) {
      if (!fullText) prepare();
      const chars = Math.floor(Math.min(1, t / TOTAL_S) * totalChars);
      if (chars === shown) return;
      shown = chars;
      let left = chars;
      const done = [];
      let partial = null;
      for (let i = 0; i < fullText.length; i++) {
        const len = fullText[i].length + 1;
        if (left >= len) { done.push(fullText[i]); left -= len; }
        else { partial = fullText[i].slice(0, left); break; }
      }
      const all = partial === null ? done : done.concat([partial]);
      const VISIBLE = 9;
      const from = Math.max(0, all.length - VISIBLE);
      let html = '';
      for (let i = from; i < all.length; i++) {
        const isLast = i === all.length - 1;
        html += '<span class="ln">' + (i + 1) + '</span>' + highlight(all[i]) + (isLast ? '<span class="cursor"></span>' : '') + '\n';
      }
      el.code.innerHTML = html;
      const last = all[all.length - 1] || '';
      el.cursor.textContent = 'Ln ' + all.length + ', Col ' + (last.length + 1);
    }

    return { at, reset() { shown = -1; fullText = null; } };
  })();

  /* =================== 3D-роза =================== */

  async function build() {
    const THREE = await import('./vendor/three.module.min.js');

    const host = el.canvas;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    const small = window.innerWidth < 760 || window.matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setClearColor(0x050409, 1);
    host.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050409, 0.018);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);

    function resize() {
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 600;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    resize();
    new ResizeObserver(resize).observe(host);

    /* ---- Атлас фраз ---- */
    const ATLAS_W = 2048;
    const CELL_H = 52;
    const FONT = '600 36px Georgia, "Times New Roman", "Noto Serif", serif';
    const meas = document.createElement('canvas').getContext('2d');
    meas.font = FONT;
    const cells = [];
    let x = 0, y = 0;
    LOVE.forEach(([, text]) => {
      const w = Math.ceil(meas.measureText(text).width) + 16;
      if (x + w > ATLAS_W) { x = 0; y += CELL_H; }
      cells.push({ x, y, w, text });
      x += w;
    });
    const ATLAS_H = Math.pow(2, Math.ceil(Math.log2(y + CELL_H)));
    const atlas = document.createElement('canvas');
    atlas.width = ATLAS_W;
    atlas.height = ATLAS_H;
    const actx = atlas.getContext('2d');
    actx.font = FONT;
    actx.fillStyle = '#fff';
    actx.textBaseline = 'middle';
    cells.forEach((c) => actx.fillText(c.text, c.x + 8, c.y + CELL_H / 2 + 2));
    const tex = new THREE.CanvasTexture(atlas);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 4;

    /* ---- Слова ---- */
    const N = small ? 6500 : 12000;
    const geo = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    geo.index = plane.index;
    geo.setAttribute('position', plane.getAttribute('position'));
    geo.setAttribute('uv', plane.getAttribute('uv'));
    geo.instanceCount = N;

    const A = (n) => new Float32Array(N * n);
    const aStart = A(3), aBud = A(3), aBloom = A(3), aRB = A(3), aRBl = A(3), aUB = A(3), aUBl = A(3), aColor = A(3);
    const aCell = A(4), aParams = A(4), aMisc = A(4);
    const delays = new Float32Array(N);

    const rnd = KD.seededRandom(20250907);
    const lerp = (a, b, t) => a + (b - a) * t;
    const col = (hex) => new THREE.Color(hex);
    const pink1 = col(0xFF2E93), pink2 = col(0xFF8CC6), pinkTip = col(0xFFD3EA);
    const green1 = col(0x2FE58C), green2 = col(0x8BFFC6);
    const tmpC = new THREE.Color();

    function put(arr, i, v) { arr[i * 3] = v[0]; arr[i * 3 + 1] = v[1]; arr[i * 3 + 2] = v[2]; }
    function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

    function startPos() {
      // Слова прилетают из большой сферы вокруг, больше снизу и сбоку
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(lerp(-1, 0.6, rnd()));
      const r = 24 + rnd() * 14;
      return [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) - 6, r * Math.sin(ph) * Math.sin(th)];
    }

    function cellFor(i, langIdx) {
      const c = cells[langIdx];
      aCell[i * 4] = c.x / ATLAS_W;
      aCell[i * 4 + 1] = 1 - (c.y + CELL_H) / ATLAS_H;
      aCell[i * 4 + 2] = c.w / ATLAS_W;
      aCell[i * 4 + 3] = CELL_H / ATLAS_H;
      return c.w / CELL_H; // соотношение сторон
    }

    const STEM_TOP = -0.9;
    const STEM_BOT = -8;
    function stemPoint(s) {
      const yy = lerp(STEM_BOT, STEM_TOP, s);
      return [0.22 * Math.sin(s * 3.2 + 0.4) - 0.1, yy, 0.12 * Math.cos(s * 2.3)];
    }

    // Лепесток: дуга постоянной кривизны в плоскости (радиус, высота)
    function petalArc(rb, len, a0, alpha, u) {
      const k = alpha / len;
      const s = u * len;
      if (Math.abs(k) < 1e-4) return { r: rb + Math.sin(a0) * s, y: Math.cos(a0) * s, a: a0 };
      return {
        r: rb + (Math.cos(a0) - Math.cos(a0 + k * s)) / k,
        y: (Math.sin(a0 + k * s) - Math.sin(a0)) / k,
        a: a0 + k * s
      };
    }

    const K = 8; // слоёв лепестков
    const petalsIn = (k) => 3 + k;

    const counts = {
      stem: Math.round(N * 0.12),
      leaf: Math.round(N * 0.08),
      big: Math.min(48, Math.round(N * 0.004)),
      dust: Math.round(N * 0.12)
    };
    counts.petal = N - counts.stem - counts.leaf - counts.big - counts.dust;

    let i = 0;
    function common(langIdx, size, delay, orient, swirl, isBloom, big) {
      const aspect = cellFor(i, langIdx);
      aParams[i * 4] = delay;
      aParams[i * 4 + 1] = size;
      aParams[i * 4 + 2] = aspect;
      aParams[i * 4 + 3] = orient;
      aMisc[i * 4] = swirl;
      aMisc[i * 4 + 1] = rnd() * 6.283;
      aMisc[i * 4 + 2] = isBloom;
      aMisc[i * 4 + 3] = big;
      delays[i] = delay;
    }
    const pickLang = () => Math.floor(rnd() * LOVE.length);

    // Стебель: слова бегут вдоль стебля снизу вверх
    for (let n = 0; n < counts.stem; n++, i++) {
      const s = rnd();
      const c = stemPoint(s);
      const th = rnd() * Math.PI * 2;
      const rr = 0.07 + rnd() * 0.06;
      const p = [c[0] + Math.cos(th) * rr, c[1], c[2] + Math.sin(th) * rr];
      const c2 = stemPoint(Math.min(1, s + 0.01));
      const up = norm([c2[0] - c[0], c2[1] - c[1], c2[2] - c[2]]);
      const right = [-Math.sin(th), 0, Math.cos(th)];
      put(aStart, i, startPos()); put(aBud, i, p); put(aBloom, i, p);
      // Текст идёт вдоль стебля: «право» слова = вверх по стеблю
      put(aRB, i, up); put(aRBl, i, up); put(aUB, i, right); put(aUBl, i, right);
      tmpC.copy(green1).lerp(green2, rnd() * 0.6); put(aColor, i, [tmpC.r, tmpC.g, tmpC.b]);
      common(pickLang(), 0.075 + rnd() * 0.03, 0.4 + s * 4 + rnd() * 0.8, 1, 2 + rnd() * 3, 0, 0);
    }

    // Листья
    const leaves = [
      { s: 0.32, dir: norm([0.9, 0.55, 0.3]), len: 2.4 },
      { s: 0.56, dir: norm([-0.85, 0.6, -0.25]), len: 2.1 },
      { s: 0.75, dir: norm([0.4, 0.45, -0.9]), len: 1.6 }
    ];
    for (let n = 0; n < counts.leaf; n++, i++) {
      const L = leaves[n % leaves.length];
      const base = stemPoint(L.s);
      const u = Math.sqrt(rnd());
      const v = rnd() * 2 - 1;
      const side = norm([L.dir[2], 0, -L.dir[0]]);
      const w = 0.6 * Math.pow(Math.sin(Math.PI * u), 0.9) * L.len / 2.4;
      const p = [
        base[0] + L.dir[0] * u * L.len + side[0] * v * w,
        base[1] + L.dir[1] * u * L.len - 0.35 * u * u + Math.abs(v) * 0.08,
        base[2] + L.dir[2] * u * L.len + side[2] * v * w
      ];
      put(aStart, i, startPos()); put(aBud, i, p); put(aBloom, i, p);
      put(aRB, i, L.dir); put(aRBl, i, L.dir); put(aUB, i, side); put(aUBl, i, side);
      tmpC.copy(green1).lerp(col(0x0FA868), rnd() * 0.7); put(aColor, i, [tmpC.r, tmpC.g, tmpC.b]);
      common(pickLang(), 0.07 + rnd() * 0.02, 2.8 + rnd() * 2.4, 1, 2 + rnd() * 2, 0, 0);
    }

    // Лепестки: бутон → раскрытая роза
    const layerW = [];
    let wsum = 0;
    for (let k = 0; k < K; k++) { const w = petalsIn(k) * (0.6 + k * 0.25); layerW.push(w); wsum += w; }
    for (let n = 0; n < counts.petal; n++, i++) {
      let r = rnd() * wsum, k = 0;
      while (k < K - 1 && r > layerW[k]) { r -= layerW[k]; k++; }
      const f = k / (K - 1);
      const np = petalsIn(k);
      const j = Math.floor(rnd() * np);
      const u = Math.pow(rnd(), 0.8);
      const v = rnd() * 2 - 1;
      const halfW = Math.min((Math.PI / np) * 0.92, 0.95);
      const pr = KD.seededRandom(k * 31 + j * 7 + 1)(); // у каждого лепестка свой оттенок и длина
      const th = j * (Math.PI * 2 / np) + k * 2.399 + v * halfW;
      const radial = [Math.cos(th), 0, Math.sin(th)];
      const right = [-Math.sin(th), 0, Math.cos(th)];

      // бутон: лепестки обнимают центр, кончики сходятся
      const bud = petalArc(0.03 + 0.06 * f, 1.35 + 0.65 * f, 0.62 + 0.25 * f, -(1.15 + 0.45 * f), u);
      const budR = bud.r - 0.06 * (1.35 + 0.65 * f) * v * v;
      const budY = STEM_TOP + 0.05 + bud.y - 0.05 * f;
      const pBud = [radial[0] * budR, budY, radial[2] * budR];
      const upBud = norm([radial[0] * Math.sin(bud.a), Math.cos(bud.a), radial[2] * Math.sin(bud.a)]);

      // цветение: внешние лепестки раскрываются и закручиваются наружу
      // внутренние лепестки остаются тугой серединкой, внешние раскрываются чашей
      const len = (0.95 + 1.9 * f) * (0.9 + pr * 0.2);
      const op = petalArc(0.05 + 0.32 * f, len, 0.12 + 0.95 * f, 0.2 + 1.05 * Math.pow(f, 1.4), u);
      const opR = op.r - 0.1 * len * v * v * (1 - f * 0.5);
      const opY = STEM_TOP + 0.05 + op.y + 0.2 * len * v * v * u - 0.12 * f;
      const pBloom = [radial[0] * opR, opY, radial[2] * opR];
      const upBloom = norm([radial[0] * Math.sin(op.a), Math.cos(op.a), radial[2] * Math.sin(op.a)]);

      put(aStart, i, startPos()); put(aBud, i, pBud); put(aBloom, i, pBloom);
      put(aRB, i, right); put(aRBl, i, right); put(aUB, i, upBud); put(aUBl, i, upBloom);
      tmpC.copy(pink1).lerp(pink2, f * 0.7 + pr * 0.3).lerp(pinkTip, Math.pow(u, 3) * 0.6 + Math.pow(Math.abs(v), 6) * 0.35);
      put(aColor, i, [tmpC.r, tmpC.g, tmpC.b]);
      common(pickLang(), 0.055 + rnd() * 0.035 + f * 0.015, 4.2 + rnd() * 4.6 + f * 1.4, 1, 3 + rnd() * 4, 1, 0);
    }

    // Крупные фразы на орбите вокруг розы
    for (let n = 0; n < counts.big; n++, i++) {
      const orbit = [5.5 + rnd() * 4, -5 + rnd() * 6.5, (rnd() < 0.5 ? -1 : 1) * (0.03 + rnd() * 0.05)];
      put(aStart, i, startPos()); put(aBud, i, orbit); put(aBloom, i, orbit);
      put(aRB, i, [1, 0, 0]); put(aRBl, i, [1, 0, 0]); put(aUB, i, [0, 1, 0]); put(aUBl, i, [0, 1, 0]);
      const g = rnd() < 0.35;
      tmpC.copy(g ? green2 : pink2).lerp(col(0xffffff), 0.3); put(aColor, i, [tmpC.r, tmpC.g, tmpC.b]);
      common(n < 8 ? n : pickLang(), 0.24 + rnd() * 0.22, 8 + rnd() * 10, 0, 0, 0, 1);
    }

    // Звёздная пыль из слов далеко вокруг
    for (let n = 0; n < counts.dust; n++, i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(rnd() * 2 - 1);
      const r = 6 + rnd() * 12;
      const p = [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.6 - 2, r * Math.sin(ph) * Math.sin(th)];
      put(aStart, i, [p[0] * 1.8, p[1] * 1.8, p[2] * 1.8]); put(aBud, i, p); put(aBloom, i, p);
      put(aRB, i, [1, 0, 0]); put(aRBl, i, [1, 0, 0]); put(aUB, i, [0, 1, 0]); put(aUBl, i, [0, 1, 0]);
      const g = rnd();
      tmpC.copy(g < 0.4 ? green1 : g < 0.8 ? pink1 : col(0xffffff)).multiplyScalar(0.45); put(aColor, i, [tmpC.r, tmpC.g, tmpC.b]);
      common(pickLang(), 0.05 + rnd() * 0.04, rnd() * 9, 0, 1 + rnd(), 0, 0);
    }

    const IA = (arr, n) => new THREE.InstancedBufferAttribute(arr, n);
    geo.setAttribute('aStart', IA(aStart, 3));
    geo.setAttribute('aBud', IA(aBud, 3));
    geo.setAttribute('aBloom', IA(aBloom, 3));
    geo.setAttribute('aRB', IA(aRB, 3));
    geo.setAttribute('aRBl', IA(aRBl, 3));
    geo.setAttribute('aUB', IA(aUB, 3));
    geo.setAttribute('aUBl', IA(aUBl, 3));
    geo.setAttribute('aColor', IA(aColor, 3));
    geo.setAttribute('aCell', IA(aCell, 4));
    geo.setAttribute('aParams', IA(aParams, 4));
    geo.setAttribute('aMisc', IA(aMisc, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -2, 0), 40);

    const uniforms = {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uAtlas: { value: tex }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aStart, aBud, aBloom, aRB, aRBl, aUB, aUBl, aColor;
        attribute vec4 aCell, aParams, aMisc;
        uniform float uTime, uOpen;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;

        float easeIO(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
        vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }

        void main() {
          float delay = aParams.x, size = aParams.y, aspect = aParams.z, orient = aParams.w;
          float swirl = aMisc.x, phase = aMisc.y, isBloom = aMisc.z, big = aMisc.w;
          float t = clamp((uTime - delay) / 2.4, 0.0, 1.0);
          float e = easeIO(t);
          float op = uOpen * isBloom;

          vec3 target = mix(aBud, aBloom, op);
          target += 0.025 * sin(uTime * 1.2 + phase) * normalize(target + vec3(0.0, 1.0, 0.0));
          vec3 p = rotY(mix(aStart, target, e), (1.0 - e) * swirl);

          vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 rO = normalize(mix(aRB, aRBl, op));
          vec3 uO = normalize(mix(aUB, aUBl, op));
          float k = e * orient;
          vec3 right = normalize(mix(camR, rO, k));
          vec3 up = normalize(mix(camU, uO, k));

          float alpha = smoothstep(0.0, 0.2, t);
          if (big > 0.5) {
            float a = phase + uTime * aBloom.z;
            p = vec3(cos(a) * aBloom.x, aBloom.y + 0.4 * sin(uTime * 0.5 + phase), sin(a) * aBloom.x);
            right = camR; up = camU;
            alpha = smoothstep(delay, delay + 2.5, uTime) * 0.8;
          }

          vec3 world = p + right * position.x * size * aspect + up * position.y * size;
          alpha *= smoothstep(0.9, 2.6, distance(p, cameraPosition));
          vUv = aCell.xy + uv * aCell.zw;
          vColor = aColor;
          vAlpha = alpha * (0.78 + 0.22 * sin(uTime * 2.3 + phase * 3.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float a = texture2D(uAtlas, vUv).a;
          if (a < 0.03) discard;
          gl_FragColor = vec4(vColor * (0.55 + 0.75 * a) * a * vAlpha, 1.0);
        }
      `
    });

    const words = new THREE.Mesh(geo, mat);
    words.frustumCulled = false;
    scene.add(words);

    /* ---- Свечение и звёзды ---- */
    function glowTexture(inner, outer) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, inner);
      grd.addColorStop(1, outer);
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }
    const glowMat = (inner) => new THREE.SpriteMaterial({ map: glowTexture(inner, 'rgba(0,0,0,0)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 });
    const roseGlow = new THREE.Sprite(glowMat('rgba(255,60,150,0.55)'));
    roseGlow.position.set(0, 0, 0);
    roseGlow.scale.set(7, 7, 1);
    const stemGlow = new THREE.Sprite(glowMat('rgba(40,230,140,0.35)'));
    stemGlow.position.set(0, -4.5, 0);
    stemGlow.scale.set(3, 9, 1);
    scene.add(roseGlow, stemGlow);

    const starGeo = new THREE.BufferGeometry();
    const SN = 900;
    const sp = new Float32Array(SN * 3);
    for (let s = 0; s < SN; s++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 2 - 1), r = 40 + rnd() * 40;
      sp[s * 3] = r * Math.sin(ph) * Math.cos(th);
      sp[s * 3 + 1] = r * Math.cos(ph);
      sp[s * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, transparent: true, opacity: 0.55, depthWrite: false }));
    scene.add(stars);

    /* ---- Камера: заранее поставленный полёт + можно крутить ---- */
    // [время, радиус, высота камеры, куда смотрит по высоте]
    const KEYS = [
      [0, 17, -3.5, -3.5],
      [6, 13, -1.5, -2.6],
      [11, 9.5, 1.5, -1.2],
      [16, 7, 5.2, -0.2],
      [20, 3.4, 1.2, 0.1],
      [24, 4.2, 3.6, -0.1],
      [28, 7.5, 7.5, -0.6],
      [34, 11, 3.5, -1.8]
    ];
    const smooth = (x) => x * x * (3 - 2 * x);
    function camAt(t) {
      if (t >= KEYS[KEYS.length - 1][0]) return KEYS[KEYS.length - 1];
      let a = 0;
      while (a < KEYS.length - 2 && t > KEYS[a + 1][0]) a++;
      const A0 = KEYS[a], B0 = KEYS[a + 1];
      const f = smooth(Math.min(1, Math.max(0, (t - A0[0]) / (B0[0] - A0[0]))));
      return [t, lerp(A0[1], B0[1], f), lerp(A0[2], B0[2], f), lerp(A0[3], B0[3], f)];
    }

    let yaw = 0, pitch = 0, zoom = 1, velYaw = 0;
    let drag = null;
    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag = { x: e.clientX, y: e.clientY };
      velYaw = -dx * 0.006;
      yaw += velYaw;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.01));
    });
    const endDrag = () => { drag = null; };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom = Math.max(0.45, Math.min(1.8, zoom * (1 + e.deltaY * 0.001)));
    }, { passive: false });

    // Отсортированные задержки — для счётчика прилетевших фраз
    const sorted = Float32Array.from(delays).sort();

    function arrivedAt(t) {
      const limit = t - 2.4;
      let lo = 0, hi = sorted.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= limit) lo = mid + 1; else hi = mid; }
      return lo;
    }

    function frame(t) {
      uniforms.uTime.value = t;
      uniforms.uOpen.value = smooth(Math.min(1, Math.max(0, (t - 10.5) / 6.5)));
      const k = camAt(t);
      if (!drag) { yaw += velYaw; velYaw *= 0.94; }
      const az = 0.7 + t * 0.11 + yaw;
      const radius = k[1] * zoom;
      const h = k[2] + pitch * radius * 0.6;
      camera.position.set(Math.cos(az) * radius, h, Math.sin(az) * radius);
      camera.lookAt(0, k[3], 0);
      const bloom = uniforms.uOpen.value;
      roseGlow.material.opacity = Math.min(1, t / 9) * (0.35 + 0.65 * bloom);
      roseGlow.scale.setScalar(5 + bloom * 4);
      stemGlow.material.opacity = Math.min(1, t / 5) * 0.7;
      stars.rotation.y = t * 0.01;
      renderer.render(scene, camera);
    }

    function reset() {
      yaw = 0; pitch = 0; zoom = 1; velYaw = 0;
    }

    return { count: N, frame, arrivedAt, reset };
  }

  KD.midnight = { start, stop, enter, leave, update, isOpen, isNight, msToMidnight, countdownText, ALWAYS_OPEN };
})();
