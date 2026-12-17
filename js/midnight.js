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
  // true — комната открыта всегда (для проверки). Сейчас: только в полночь;
  // автору цветка (Ватсону) днём доступна кнопка «Посмотреть заранее».
  const ALWAYS_OPEN = false;
  const AUTHOR = 'watson';      // кто «написал» цветок — Ватсон, для Шерлока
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
    quote: $('#midQuote'),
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
    el.preview.hidden = KD.app.role !== AUTHOR;
    el.preview.textContent = 'Посмотреть заранее — эта кнопка видна только ' + KD.roleDative(AUTHOR);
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
    el.quote.classList.remove('is-on');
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
    el.quote.classList.toggle('is-on', t > 27.5);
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

  /* =================== 3D-цветок =================== */
  // Цветок из настоящих полупрозрачных лепестков, на которых лежат
  // тысячи фраз. Форма лепестка считается в шейдере (одна формула
  // для лепестка и для слов на нём), поэтому слова «едут» вместе
  // с лепестками, когда бутон раскрывается. Лист с крупными фразами
  // нарисован текстурой — так «I Love You» и «Я тебя люблю» чёткие
  // даже вплотную.

  const PETAL_GLSL = `
    const float PI = 3.14159265;
    // P: x — слой (0 внутри … 1 снаружи), y — угол, z — полуширина, w — длина
    vec3 petalPoint(vec4 P, vec2 uv, float open) {
      float f = P.x, th0 = P.y, hw = P.z, ls = P.w;
      float u = uv.x, v = uv.y;
      // лепесток-капля: узкий у основания, широкий и круглый к концу
      float wv = u < 0.55 ? 0.28 + 0.72 * sin(PI * 0.5 * u / 0.55) : sqrt(max(0.0, 1.0 - pow((u - 0.55) / 0.45, 2.0)));
      float th = th0 + v * hw * wv;
      float rb = mix(0.02 + 0.05 * f, 0.06 + 0.22 * f, open);
      float len = mix(1.75 + 0.35 * f, 0.85 + 1.85 * f, open) * ls;
      float a0 = mix(0.55 + 0.15 * f, mix(0.3, 1.28, pow(f, 1.2)), open);
      float al = mix(-(1.25 + 0.35 * f), mix(-0.5, 0.12, f), open);
      float k = al / len;
      float s = u * len;
      float r, y;
      if (abs(k) < 0.001) { r = rb + sin(a0) * s; y = cos(a0) * s; }
      else { r = rb + (cos(a0) - cos(a0 + k * s)) / k; y = (sin(a0 + k * s) - sin(a0)) / k; }
      float cup = mix(0.07, 0.2, open) * len;
      r -= cup * v * v * (1.0 - 0.5 * open * f);
      y += open * cup * 0.9 * v * v * u;
      float ruffle = open * (0.02 + 0.03 * f) * len * u * u * sin(v * 3.0 + th0 * 5.0 + u * 3.0);
      y += ruffle;
      r += ruffle * 0.5;
      y -= open * f * f * 0.08 * len * u * u * u;
      return vec3(cos(th) * r, y + mix(-0.05, -0.1 * f, open) - 0.9, sin(th) * r);
    }
  `;

  async function build() {
    const THREE = await import('./vendor/three.module.min.js');

    const host = el.canvas;
    const small = window.innerWidth < 760 || window.matchMedia('(pointer: coarse)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x050409, 1);
    host.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.03, 200);
    const root = new THREE.Group(); // его крутит пальцем зритель
    scene.add(root);

    const rnd = KD.seededRandom(20250907);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
    const uniforms = { uTime: { value: 0 }, uOpen: { value: 0 }, uAtlas: { value: null } };

    /* ---- Атлас фраз для слов на лепестках ---- */
    // Крупный атлас: буквы остаются чёткими даже вблизи
    const ATLAS_W = 4096;
    const CELL_H = 92;
    const FONT = '600 66px Georgia, "Times New Roman", "Noto Serif", serif';
    const meas = document.createElement('canvas').getContext('2d');
    meas.font = FONT;
    const cells = [];
    let cx = 0, cy = 0;
    LOVE.forEach(([, text]) => {
      const w = Math.ceil(meas.measureText(text).width) + 24;
      if (cx + w > ATLAS_W) { cx = 0; cy += CELL_H; }
      cells.push({ x: cx, y: cy, w });
      cx += w;
    });
    const ATLAS_H = Math.pow(2, Math.ceil(Math.log2(cy + CELL_H)));
    const atlas = document.createElement('canvas');
    atlas.width = ATLAS_W;
    atlas.height = ATLAS_H;
    const actx = atlas.getContext('2d');
    actx.font = FONT;
    actx.fillStyle = '#fff';
    actx.textBaseline = 'middle';
    LOVE.forEach(([, text], i) => actx.fillText(text, cells[i].x + 12, cells[i].y + CELL_H / 2 + 3));
    const atlasTex = new THREE.CanvasTexture(atlas);
    atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
    atlasTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    uniforms.uAtlas.value = atlasTex;

    /* ---- Лепестки ---- */
    const LAYERS = [3, 5, 6, 7, 8, 9, 11];
    const petals = [];
    LAYERS.forEach((n, k) => {
      const f = k / (LAYERS.length - 1);
      for (let j = 0; j < n; j++) {
        petals.push({
          f,
          th: j * (Math.PI * 2 / n) + k * 2.399,
          hw: (Math.PI / n) * (1.45 + 0.2 * rnd()),
          ls: 0.88 + rnd() * 0.24,
          delay: 1.6 + f * 4.2 + rnd() * 0.8
        });
      }
    });

    const GU = 18, GV = 14; // сетка лепестка
    const petalGeo = new THREE.BufferGeometry();
    {
      const pet = [], uvs = [], delays = [], idx = [];
      let base = 0;
      petals.forEach((p) => {
        for (let a = 0; a <= GU; a++) {
          for (let b = 0; b <= GV; b++) {
            pet.push(p.f, p.th, p.hw, p.ls);
            uvs.push(a / GU, (b / GV) * 2 - 1);
            delays.push(p.delay);
          }
        }
        for (let a = 0; a < GU; a++) {
          for (let b = 0; b < GV; b++) {
            const i0 = base + a * (GV + 1) + b;
            const i1 = i0 + GV + 1;
            idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
          }
        }
        base += (GU + 1) * (GV + 1);
      });
      petalGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(pet.length / 4 * 3), 3));
      petalGeo.setAttribute('aPet', new THREE.Float32BufferAttribute(pet, 4));
      petalGeo.setAttribute('aUVp', new THREE.Float32BufferAttribute(uvs, 2));
      petalGeo.setAttribute('aDelay', new THREE.Float32BufferAttribute(delays, 1));
      petalGeo.setIndex(idx);
    }

    const petalVS = PETAL_GLSL + `
      attribute vec4 aPet;
      attribute vec2 aUVp;
      attribute float aDelay;
      uniform float uTime, uOpen;
      varying vec3 vN, vW;
      varying vec2 vUv;
      varying float vA;
      void main() {
        vec3 p = petalPoint(aPet, aUVp, uOpen);
        vec3 du = petalPoint(aPet, aUVp + vec2(0.02, 0.0), uOpen) - p;
        vec3 dv = petalPoint(aPet, aUVp + vec2(0.0, 0.04), uOpen) - p;
        vN = normalize(mat3(modelMatrix) * normalize(cross(du, dv)));
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        vUv = aUVp;
        vA = smoothstep(aDelay + 1.2, aDelay + 3.4, uTime);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `;
    const petalMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 2,
      side: THREE.DoubleSide,
      vertexShader: petalVS,
      fragmentShader: `
        varying vec3 vN, vW;
        varying vec2 vUv;
        varying float vA;
        void main() {
          vec3 N = normalize(vN);
          vec3 V = normalize(cameraPosition - vW);
          float ndv = abs(dot(N, V));
          vec3 deep = vec3(0.07, 0.01, 0.03);
          vec3 light = vec3(0.24, 0.04, 0.11);
          vec3 col = mix(deep, light, 0.2 + 0.8 * smoothstep(0.0, 1.0, vUv.x));
          float lambert = 0.8 + 0.2 * abs(dot(N, normalize(vec3(0.4, 1.0, 0.6))));
          float rim = pow(1.0 - ndv, 2.5);
          col = col * lambert + rim * vec3(0.3, 0.08, 0.17);
          if (vA < 0.02) discard;
          gl_FragColor = vec4(col, (0.55 + 0.2 * rim) * vA);
        }
      `
    });
    const petalMesh = new THREE.Mesh(petalGeo, petalMat);
    petalMesh.frustumCulled = false;
    petalMesh.renderOrder = 1;
    // Цветок только из слов: поверхность лепестков не рисуем, она лишь задаёт форму
    petalMesh.visible = false;
    root.add(petalMesh);

    // Светлая кромка лепестков
    const edgeGeo = new THREE.BufferGeometry();
    {
      const pet = [], uvs = [], delays = [];
      const seg = (p, a, b) => { pet.push(p.f, p.th, p.hw, p.ls, p.f, p.th, p.hw, p.ls); uvs.push(a[0], a[1], b[0], b[1]); delays.push(p.delay, p.delay); };
      petals.forEach((p) => {
        const N = 24;
        for (let i = 0; i < N; i++) {
          const t0 = i / N, t1 = (i + 1) / N;
          seg(p, [t0, -1], [t1, -1]);
          seg(p, [t0, 1], [t1, 1]);
          seg(p, [1, t0 * 2 - 1], [1, t1 * 2 - 1]);
        }
      });
      edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(pet.length / 4 * 3), 3));
      edgeGeo.setAttribute('aPet', new THREE.Float32BufferAttribute(pet, 4));
      edgeGeo.setAttribute('aUVp', new THREE.Float32BufferAttribute(uvs, 2));
      edgeGeo.setAttribute('aDelay', new THREE.Float32BufferAttribute(delays, 1));
    }
    const edgeMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: petalVS,
      fragmentShader: `
        varying float vA;
        varying vec2 vUv;
        void main() { gl_FragColor = vec4(1.0, 0.7, 0.85, 0.22 * vA * vUv.x); }
      `
    });
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.frustumCulled = false;
    edges.renderOrder = 2;
    edges.visible = false;
    root.add(edges);

    /* ---- Стебель ---- */
    const STEM_TOP = -0.9;
    const STEM_BOT = -8.4;
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, STEM_BOT, 0.02),
      new THREE.Vector3(-0.12, -6.2, 0.08),
      new THREE.Vector3(0.1, -4.2, -0.05),
      new THREE.Vector3(-0.06, -2.4, 0.04),
      new THREE.Vector3(0, STEM_TOP, 0)
    ]);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0x0f6b45, transparent: true, opacity: 0, depthWrite: true });
    const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 80, 0.075, 10), stemMat);
    stem.renderOrder = 0;
    stem.visible = false; // стебель тоже только из слов
    root.add(stem);

    // Чашелистики под цветком и зелёная серединка
    const centerGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(THREE, 'rgba(90,255,170,1)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    centerGlow.position.set(0, STEM_TOP + 0.15, 0);
    centerGlow.scale.set(0.5, 0.5, 1);
    root.add(centerGlow);

    /* ---- Листья с фразами (текстура) ---- */
    function leafTexture(rows, opts) {
      // Лист из одного текста, как в оригинале: без заливки, только строки
      const W = opts.res || 2048, H = W / 2, k = W / 2048;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      const outline = () => {
        g.beginPath();
        g.moveTo(40 * k, H / 2);
        g.bezierCurveTo(500 * k, 40 * k, 1500 * k, 60 * k, 2010 * k, H / 2);
        g.bezierCurveTo(1500 * k, H - 60 * k, 500 * k, H - 40 * k, 40 * k, H / 2);
        g.closePath();
      };
      outline();
      g.save();
      g.clip();
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      const marks = {};
      const rowH = H / rows.length;
      const size = (opts.size || 96) * k;
      g.font = size + 'px Georgia, "Times New Roman", "Noto Serif", serif';
      g.shadowColor = 'rgba(60, 255, 160, 0.35)';
      g.shadowBlur = 10 * k;
      rows.forEach((row, r) => {
        const y = rowH * (r + 0.5);
        const gap = 60 * k;
        const total = row.reduce((a2, t) => a2 + g.measureText(t).width + gap, -gap);
        let x = W / 2 - total / 2;
        row.forEach((t) => {
          const w = g.measureText(t).width;
          const isHero = opts.hero && opts.hero.includes(t);
          g.fillStyle = isHero ? '#E6FFF1' : 'rgba(128, 232, 178, 0.95)';
          g.fillText(t, x + w / 2, y);
          if (isHero) marks[t] = { u: (x + w / 2) / W, v: 1 - y / H, w: w / W };
          x += w + gap;
        });
      });
      g.restore();
      g.shadowBlur = 0;
      outline();
      g.strokeStyle = 'rgba(140, 240, 190, 0.45)';
      g.lineWidth = 3 * k;
      g.stroke();
      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      return { tex, marks };
    }

    const pick = (names) => names.map((n) => (LOVE.find((l) => l[0] === n) || ['', n])[1]);
    const HERO_EN = 'I Love You';
    const HERO_RU = 'Я тебя люблю';
    const heroRows = [
      pick(['Hebrew', 'Greek', 'Polish']),
      pick(['Bengali', 'Armenian']),
      ['Mi amas vin', 'Ich liebe dich', 'Te amo'],
      [pick(['Uzbek'])[0], HERO_EN, 'Eu te amo'],
      pick(['Hindi', 'Basque', 'Kyrgyz']),
      ['Volim te', HERO_RU, "T'estimo"],
      pick(['Korean', 'Swahili', 'Turkish']),
      ['Aloha au iā ʻoe', 'Mahal kita', 'Je t’aime'],
      pick(['Thai', 'Welsh', 'Latvian'])
    ];
    const hero = leafTexture(heroRows, { size: 84, res: small ? 2048 : 4096, hero: [HERO_EN, HERO_RU] });
    const plainRows = [];
    for (let r = 0; r < 14; r++) plainRows.push([0, 1, 2, 3, 4].map(() => LOVE[Math.floor(rnd() * LOVE.length)][1]));
    const plain = leafTexture(plainRows, { size: 44, res: 2048 });

    function leafMesh(tex, w, h, bend) {
      const geo = new THREE.PlaneGeometry(w, h, 24, 8);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        pos.setZ(i, -bend * Math.pow(x / (w / 2), 2) - bend * 0.4 * Math.pow(y / (h / 2), 2));
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: true, alphaTest: 0.04 });
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 0;
      return m;
    }

    // Лист держится за стебель черенком; плоскость листа смотрит наружу
    function attachLeaf(mesh, s, az, tilt, w) {
      const p = stemCurve.getPoint(s);
      const holder = new THREE.Group();
      holder.position.copy(p);
      holder.rotation.y = az;
      mesh.position.set(w / 2 + 0.05, 0.15, 0);
      mesh.rotation.z = tilt;
      holder.add(mesh);
      root.add(holder);
      return holder;
    }

    const HERO_W = 4.6, HERO_H = 2.3;
    const heroLeaf = leafMesh(hero.tex, HERO_W, HERO_H, 0.18);
    attachLeaf(heroLeaf, 0.38, -2.2, 0.32, HERO_W);
    const leafB = leafMesh(plain.tex, 3.0, 1.4, 0.12);
    attachLeaf(leafB, 0.62, 0.9, 0.45, 3.0);
    const leafC = leafMesh(plain.tex, 2.0, 0.95, 0.1);
    attachLeaf(leafC, 0.18, 2.6, 0.2, 2.0);
    const sepals = [];
    for (let i = 0; i < 5; i++) {
      const sm = leafMesh(plain.tex, 0.9, 0.42, 0.05);
      const g = attachLeaf(sm, 0.985, i * 1.2566 + 0.3, -0.65, 0.9);
      sepals.push(sm);
      g.position.y -= 0.02;
    }
    const leafMeshes = [heroLeaf, leafB, leafC].concat(sepals);

    // Где на листе нужные фразы — в мировых координатах (для камеры)
    scene.updateMatrixWorld(true);
    function heroSpot(name) {
      const m = hero.marks[name];
      const lx = (m.u - 0.5) * HERO_W;
      const ly = (m.v - 0.5) * HERO_H;
      const lz = -0.18 * Math.pow(lx / (HERO_W / 2), 2) - 0.18 * 0.4 * Math.pow(ly / (HERO_H / 2), 2);
      const pt = heroLeaf.localToWorld(new THREE.Vector3(lx, ly, lz));
      const nrm = new THREE.Vector3(0, 0, 1).transformDirection(heroLeaf.matrixWorld);
      return { pt, nrm, width: m.w * HERO_W };
    }
    const spotEN = heroSpot(HERO_EN);
    const spotRU = heroSpot(HERO_RU);

    /* ---- Слова: летят и ложатся на лепестки и стебель ---- */
    const N = small ? 17000 : 28000;
    const geo = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    geo.index = plane.index;
    geo.setAttribute('position', plane.getAttribute('position'));
    geo.setAttribute('uv', plane.getAttribute('uv'));
    geo.instanceCount = N;

    const F = (n) => new Float32Array(N * n);
    const aStart = F(3), aPet = F(4), aUVw = F(2), aPos = F(3), aR = F(3), aU = F(3), aColor = F(3);
    const aCell = F(4), aParams = F(4), aMisc = F(4);
    const delays = new Float32Array(N);

    function startPos() {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(lerp(-1, 0.7, rnd()));
      const r = 20 + rnd() * 14;
      return [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) - 5, r * Math.sin(ph) * Math.sin(th)];
    }
    function set3(a, i, v) { a[i * 3] = v[0]; a[i * 3 + 1] = v[1]; a[i * 3 + 2] = v[2]; }
    const pink = [new THREE.Color(0xFF86B4), new THREE.Color(0xFFC6DC), new THREE.Color(0xE05A92)];
    const deepRose = new THREE.Color(0x8E1E4E);
    const mint = [new THREE.Color(0x7DFFC0), new THREE.Color(0xC2FFE0)];
    const tmp = new THREE.Color();

    function setWord(i, langIdx, size, delay, swirl, colorA, colorB, mixT) {
      const c = cells[langIdx];
      aCell[i * 4] = c.x / ATLAS_W;
      aCell[i * 4 + 1] = 1 - (c.y + CELL_H) / ATLAS_H;
      aCell[i * 4 + 2] = c.w / ATLAS_W;
      aCell[i * 4 + 3] = CELL_H / ATLAS_H;
      aParams[i * 4] = delay;
      aParams[i * 4 + 1] = size;
      aParams[i * 4 + 2] = c.w / CELL_H;
      aMisc[i * 4] = swirl;
      aMisc[i * 4 + 1] = rnd() * 6.283;
      aMisc[i * 4 + 3] = 1; // яркость слова
      tmp.copy(colorA).lerp(colorB, mixT);
      set3(aColor, i, [tmp.r, tmp.g, tmp.b]);
      delays[i] = delay;
    }
    const lang = () => Math.floor(rnd() * LOVE.length);

    const nStem = Math.round(N * 0.1);
    const nDust = Math.round(N * 0.04);
    const nPetal = N - nStem - nDust;
    let i = 0;

    // слова на стебле: бегут вдоль него
    for (let n = 0; n < nStem; n++, i++) {
      const s = rnd();
      const p = stemCurve.getPoint(s);
      const t = stemCurve.getTangent(s);
      const th = rnd() * Math.PI * 2;
      const off = new THREE.Vector3(Math.cos(th), 0, Math.sin(th)).multiplyScalar(0.03 + rnd() * 0.06);
      set3(aStart, i, startPos());
      aPet[i * 4] = -1;
      set3(aPos, i, [p.x + off.x, p.y, p.z + off.z]);
      set3(aR, i, [t.x, t.y, t.z]);
      set3(aU, i, [-Math.sin(th), 0, Math.cos(th)]);
      aParams[i * 4 + 3] = 1;
      setWord(i, lang(), 0.045 + rnd() * 0.015, 0.3 + s * 3.2 + rnd() * 0.7, 2 + rnd() * 3, mint[0], mint[1], rnd() * 0.5);
    }

    // слова на лепестках, по площади лепестка
    const weights = petals.map((p) => p.ls * p.ls * (0.6 + 2.4 * p.f) * p.hw);
    const wsum = weights.reduce((a, b) => a + b, 0);
    for (let n = 0; n < nPetal; n++, i++) {
      let r = rnd() * wsum, k = 0;
      while (k < petals.length - 1 && r > weights[k]) { r -= weights[k]; k++; }
      const p = petals[k];
      set3(aStart, i, startPos());
      aPet[i * 4] = p.f; aPet[i * 4 + 1] = p.th; aPet[i * 4 + 2] = p.hw; aPet[i * 4 + 3] = p.ls;
      // слова идут строками поперёк лепестка, как в оригинале
      const ROWS = 20 + Math.round(p.f * 24);
      const u = Math.min(0.99, 0.05 + (Math.floor(Math.pow(rnd(), 0.8) * ROWS) + 0.5 + (rnd() - 0.5) * 0.5) / ROWS * 0.94);
      aUVw[i * 2] = u;
      const vv = (rnd() * 2 - 1) * 0.96;
      aUVw[i * 2 + 1] = vv;
      aParams[i * 4 + 3] = 1;
      const pc = rnd();
      setWord(i, lang(), 0.04 + rnd() * 0.014 + p.f * 0.02, p.delay - 1.2 + rnd() * 2.2 + u * 0.6, 2.5 + rnd() * 3.5,
        deepRose, pink[1], Math.min(1, Math.pow(u, 0.9) * 0.8 + (Math.abs(vv) > 0.82 ? 0.35 : 0) + (pc - 0.5) * 0.2));
      // у основания слова тусклее, у края лепестка ярче — так видна форма
      aMisc[i * 4 + 3] = 0.45 + 0.4 * u + (Math.abs(vv) > 0.82 ? 0.3 : 0);
    }

    // редкие слова-звёзды вокруг
    for (let n = 0; n < nDust; n++, i++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 2 - 1), r = 7 + rnd() * 10;
      const p = [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.7 - 2.5, r * Math.sin(ph) * Math.sin(th)];
      set3(aStart, i, [p[0] * 1.8, p[1] * 1.8, p[2] * 1.8]);
      aPet[i * 4] = -1;
      set3(aPos, i, p);
      aParams[i * 4 + 3] = 0;
      setWord(i, lang(), 0.05 + rnd() * 0.03, rnd() * 8, 1 + rnd(), rnd() < 0.5 ? pink[2] : mint[0], new THREE.Color(0x221830), 0.55);
    }

    const IA = (a, n) => new THREE.InstancedBufferAttribute(a, n);
    geo.setAttribute('aStart', IA(aStart, 3));
    geo.setAttribute('aPet', IA(aPet, 4));
    geo.setAttribute('aUVw', IA(aUVw, 2));
    geo.setAttribute('aPos', IA(aPos, 3));
    geo.setAttribute('aR', IA(aR, 3));
    geo.setAttribute('aU', IA(aU, 3));
    geo.setAttribute('aColor', IA(aColor, 3));
    geo.setAttribute('aCell', IA(aCell, 4));
    geo.setAttribute('aParams', IA(aParams, 4));
    geo.setAttribute('aMisc', IA(aMisc, 4));

    const wordMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: PETAL_GLSL + `
        attribute vec3 aStart, aPos, aR, aU, aColor;
        attribute vec4 aPet, aCell, aParams, aMisc;
        attribute vec2 aUVw;
        uniform float uTime, uOpen;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        float easeIO(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
        vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
        void main() {
          float delay = aParams.x, size = aParams.y, aspect = aParams.z, orient = aParams.w;
          float t = clamp((uTime - delay) / 2.6, 0.0, 1.0);
          float e = easeIO(t);
          vec3 base, right, up;
          if (aPet.x >= 0.0) {
            base = petalPoint(aPet, aUVw, uOpen);
            vec3 du = petalPoint(aPet, aUVw + vec2(0.01, 0.0), uOpen) - base;
            vec3 dv = petalPoint(aPet, aUVw + vec2(0.0, 0.02), uOpen) - base;
            right = normalize(dv);
            up = normalize(du);
            // слово лежит на той стороне лепестка, что видна камере
            vec3 nrm = normalize(cross(du, dv));
            vec3 wb = (modelMatrix * vec4(base, 1.0)).xyz;
            if (dot(mat3(modelMatrix) * nrm, cameraPosition - wb) < 0.0) nrm = -nrm;
            base += nrm * 0.018;
          } else {
            base = aPos; right = aR; up = aU;
          }
          vec3 wBase = (modelMatrix * vec4(base, 1.0)).xyz;
          vec3 wStart = aStart;
          vec3 p = rotY(mix(wStart, wBase, e), (1.0 - e) * aMisc.x);
          vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 wR = normalize(mat3(modelMatrix) * right);
          vec3 wU = normalize(mat3(modelMatrix) * up);
          float k = e * orient;
          vec3 R = normalize(mix(camR, wR, k));
          vec3 U = normalize(mix(camU, wU, k));
          // текст всегда читается, а не зеркально, с какой стороны ни смотри
          if (dot(R, camR) < 0.0) R = -R;
          if (dot(U, camU) < -0.2) U = -U;
          float sz = size * mix(1.3, 1.0, e);
          vec3 world = p + R * position.x * sz * aspect + U * position.y * sz;
          vUv = aCell.xy + uv * aCell.zw;
          vec3 fly = vec3(1.0, 0.45, 0.8);
          vColor = mix(fly, aColor, e);
          float a = smoothstep(0.0, 0.15, t);
          a *= smoothstep(0.25, 1.2, distance(world, cameraPosition));
          vAlpha = a * mix(1.0, aMisc.w, e) * mix(0.95, 0.85, e * orient) * (0.85 + 0.15 * sin(uTime * 2.0 + aMisc.y * 3.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float a = texture2D(uAtlas, vUv).a * vAlpha;
          if (a < 0.02) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `
    });
    const words = new THREE.Mesh(geo, wordMat);
    words.frustumCulled = false;
    words.renderOrder = 3;
    root.add(words);

    /* ---- Звёзды ---- */
    const SN = 900;
    const sp = new Float32Array(SN * 3);
    for (let s = 0; s < SN; s++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 2 - 1), r = 45 + rnd() * 40;
      sp[s * 3] = r * Math.sin(ph) * Math.cos(th);
      sp[s * 3 + 1] = r * Math.cos(ph);
      sp[s * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, transparent: true, opacity: 0.5, depthWrite: false }));
    scene.add(stars);

    /* ---- Камера: пролёт как в фильме ---- */
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const cyl = (az, r, h) => V(Math.cos(az) * r, h, Math.sin(az) * r);
    let KEYS = [];

    function closeUp(spot, aspect, fill) {
      // расстояние, чтобы фраза заняла ~fill ширины кадра
      const vfov = camera.fov * Math.PI / 180;
      const viewW = (d) => 2 * d * Math.tan(vfov / 2) * aspect;
      const d = Math.max(0.35, spot.width / (fill * viewW(1)));
      return { pos: spot.pt.clone().addScaledVector(spot.nrm, d), target: spot.pt.clone() };
    }

    function makeKeys(aspect) {
      const en = closeUp(spotEN, aspect, 0.62);
      const ru = closeUp(spotRU, aspect, 0.62);
      const enPre = en.pos.clone().addScaledVector(spotEN.nrm, 2.5).add(V(0, 0.6, 0));
      const top = V(0, STEM_TOP, 0);
      KEYS = [
        { t: 0, pos: cyl(0.6, 16, -3), target: V(0, -3, 0) },
        { t: 4.5, pos: cyl(1.2, 8.5, -1.4), target: V(0, -1.6, 0) },
        { t: 8, pos: cyl(1.7, 3.4, 0.5), target: V(0, 0.05, 0) },
        { t: 11, pos: cyl(2.1, 4.6, 4.2), target: top.clone().add(V(0, 0.1, 0)) },
        { t: 12.6, pos: enPre, target: spotEN.pt.clone().add(V(0, 0.2, 0)) },
        { t: 13.8, pos: en.pos, target: en.target },
        { t: 15.0, pos: en.pos.clone().lerp(ru.pos, 0.15), target: en.target.clone().lerp(ru.target, 0.15) },
        { t: 16.4, pos: ru.pos, target: ru.target },
        { t: 17.6, pos: ru.pos.clone().lerp(ru.pos.clone().addScaledVector(spotRU.nrm, 0.6), 1), target: ru.target },
        { t: 19.0, pos: V(0.9, -5.8, 0.9), target: V(0, -1.4, 0) },
        { t: 20.6, pos: V(0.55, -1.9, 0.55), target: V(0, STEM_TOP + 0.3, 0) },
        { t: 23, pos: cyl(0.9, 6.5, 0.6), target: V(0, -0.6, 0) },
        { t: 26, pos: cyl(1.9, 7.5, 2.2), target: V(0, -0.8, 0) },
        { t: 30, pos: cyl(2.8, 12.5, -1.6), target: V(0, -3.6, 0) }
      ];
    }

    function catmull(p0, p1, p2, p3, t) {
      const t2 = t * t, t3 = t2 * t;
      return p1.clone().multiplyScalar(2)
        .add(p2.clone().sub(p0).multiplyScalar(t))
        .add(p0.clone().multiplyScalar(2).sub(p1.clone().multiplyScalar(5)).add(p2.clone().multiplyScalar(4)).sub(p3).multiplyScalar(t2))
        .add(p1.clone().multiplyScalar(3).sub(p0).sub(p2.clone().multiplyScalar(3)).add(p3).multiplyScalar(t3))
        .multiplyScalar(0.5);
    }

    function camAt(t) {
      const n = KEYS.length;
      if (t >= KEYS[n - 1].t) return { pos: KEYS[n - 1].pos, target: KEYS[n - 1].target, end: true };
      let a = 0;
      while (a < n - 2 && t > KEYS[a + 1].t) a++;
      const k0 = KEYS[Math.max(0, a - 1)], k1 = KEYS[a], k2 = KEYS[a + 1], k3 = KEYS[Math.min(n - 1, a + 2)];
      const f = smooth((t - k1.t) / (k2.t - k1.t));
      return { pos: catmull(k0.pos, k1.pos, k2.pos, k3.pos, f), target: catmull(k0.target, k1.target, k2.target, k3.target, f) };
    }

    function resize() {
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 600;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = camera.aspect < 0.8 ? 58 : 45;
      camera.updateProjectionMatrix();
      makeKeys(camera.aspect);
    }
    resize();
    new ResizeObserver(resize).observe(host);

    /* ---- Можно крутить пальцем ---- */
    let yaw = 0, pitch = 0, zoom = 1, velYaw = 0, drag = null;
    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag = { x: e.clientX, y: e.clientY };
      velYaw = dx * 0.006;
      yaw += velYaw;
      pitch = Math.max(-0.9, Math.min(0.9, pitch + dy * 0.006));
    });
    const endDrag = () => { drag = null; };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom = Math.max(0.5, Math.min(1.8, zoom * (1 + e.deltaY * 0.001)));
    }, { passive: false });

    const sortedDelays = Float32Array.from(delays).sort();
    function arrivedAt(t) {
      const limit = t - 2.6;
      let lo = 0, hi = sortedDelays.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedDelays[mid] <= limit) lo = mid + 1; else hi = mid; }
      return lo;
    }

    let lastT = 0;
    const tmpPos = new THREE.Vector3();
    function frame(t) {
      const dt = Math.max(0, Math.min(0.1, t - lastT));
      lastT = t;
      uniforms.uTime.value = t;
      uniforms.uOpen.value = smooth((t - 8.2) / 4.2);
      // Листья проявляются, пока строится стебель
      const leafA = smooth((t - 2.5) / 3) * 0.95;
      leafMeshes.forEach((m) => { m.material.opacity = leafA; });
      stemMat.opacity = smooth((t - 1) / 3) * 0.7;
      centerGlow.material.opacity = smooth((t - 9) / 3) * 0.8;

      // Пока идёт фильм, поворот пальцем мягко возвращается
      const scripted = t < 30;
      if (!drag) {
        yaw += velYaw; velYaw *= 0.92;
        if (scripted) { yaw *= 0.94; pitch *= 0.94; zoom += (1 - zoom) * 0.06; }
      }
      root.rotation.y = yaw + (scripted ? 0 : (t - 30) * 0.06);

      const c = camAt(t);
      tmpPos.copy(c.pos).sub(c.target).multiplyScalar(zoom);
      tmpPos.y += pitch * tmpPos.length() * 0.5;
      camera.position.copy(c.target).add(tmpPos);
      camera.lookAt(c.target);
      stars.rotation.y += dt * 0.01;
      renderer.render(scene, camera);
    }

    function reset() {
      yaw = 0; pitch = 0; zoom = 1; velYaw = 0; lastT = 0;
    }

    return { count: N, frame, arrivedAt, reset };
  }

  function glowTexture(THREE, inner) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, inner);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // Для проверки: показать нужный момент фильма (используется в автотестах)
  const debug = {
    frameAt(t) {
      if (!scene3d) return false;
      playing = false;
      cancelAnimationFrame(raf);
      scene3d.frame(t);
      el.sentences.textContent = fmt(scene3d.arrivedAt(t));
      el.langs.textContent = String(Math.min(LOVE.length, Math.round(LOVE.length * Math.min(1, t / 15))));
      typing.at(t);
      el.quote.classList.toggle('is-on', t > 27.5);
      return true;
    }
  };

  KD.midnight = { start, stop, enter, leave, update, isOpen, isNight, msToMidnight, countdownText, ALWAYS_OPEN, debug };
})();
