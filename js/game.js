/* =========================================================
   МИНИ-ИГРА «ОХОТА ЗА УЛИКАМИ» (настоящий 3D, Three.js)
   Среди перламутровых фигур прячется коралловое сердечко — его нужно
   поймать за отведённое время. Сцену можно крутить пальцем.
   Three.js грузится только при первом запуске игры.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const $ = KD.$;
  const el = {
    canvas: $('#game3d'),
    score: $('#gameScore'),
    timer: $('#gameTimer'),
    best: $('#gameBest'),
    overlay: $('#gameOverlay'),
    msg: $('#gameMsg'),
    start: $('#gameStart')
  };
  if (!el.canvas || !el.start) return;

  const BEST_KEY = 'kinokoleso:gameBest';
  const ROUND = 30; // секунд

  let THREE = null, renderer, scene, camera, group, raycaster, pointer;
  let items = [];       // { mesh, vel, isTarget }
  let running = false, loaded = false;
  let score = 0, timeLeft = ROUND, lastTs = 0, timeAcc = 0;
  let dragging = false, moved = 0, lastX = 0, lastY = 0;

  function buildHeartGeo() {
    const s = new THREE.Shape();
    s.moveTo(0.25, 0.25);
    s.bezierCurveTo(0.25, 0.25, 0.20, 0, 0, 0);
    s.bezierCurveTo(-0.30, 0, -0.30, 0.35, -0.30, 0.35);
    s.bezierCurveTo(-0.30, 0.55, -0.10, 0.77, 0.25, 0.95);
    s.bezierCurveTo(0.60, 0.77, 0.80, 0.55, 0.80, 0.35);
    s.bezierCurveTo(0.80, 0.35, 0.80, 0, 0.50, 0);
    s.bezierCurveTo(0.35, 0, 0.25, 0.25, 0.25, 0.25);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    geo.center();
    geo.rotateZ(Math.PI); // остриём вниз
    geo.scale(0.9, 0.9, 0.9);
    return geo;
  }

  const B = { x: 2.3, y: 1.45, z: 1.1 }; // границы облёта

  function randPos() {
    return new THREE.Vector3((Math.random() * 2 - 1) * B.x, (Math.random() * 2 - 1) * B.y, (Math.random() * 2 - 1) * B.z);
  }
  function randVel(speed) {
    return new THREE.Vector3((Math.random() * 2 - 1), (Math.random() * 2 - 1), (Math.random() * 2 - 1)).normalize().multiplyScalar(speed);
  }

  function makeDecoy() {
    // Перламутровые фигуры-обманки: разные формы и пастельные цвета
    const shapes = [
      () => new THREE.IcosahedronGeometry(0.33, 0),
      () => new THREE.TorusGeometry(0.24, 0.1, 12, 24),
      () => new THREE.OctahedronGeometry(0.34, 0),
      () => new THREE.CapsuleGeometry(0.14, 0.3, 4, 10)
    ];
    const colors = [0xB9A6FF, 0x9FE7D0, 0xFFE08A, 0xCFC4FF, 0xFFD0BD];
    const geo = shapes[Math.floor(Math.random() * shapes.length)]();
    const mat = new THREE.MeshStandardMaterial({ color: colors[Math.floor(Math.random() * colors.length)], metalness: 0.15, roughness: 0.3, emissive: 0x2a2050, emissiveIntensity: 0.12, flatShading: true });
    return new THREE.Mesh(geo, mat);
  }
  function makeHeart() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xFF5A7A, metalness: 0.2, roughness: 0.22, emissive: 0x8a1030, emissiveIntensity: 0.55 });
    return new THREE.Mesh(buildHeartGeo(), mat);
  }

  function spawn(count) {
    items.forEach((it) => group.remove(it.mesh));
    items = [];
    const speed = 0.6 + score * 0.04;
    for (let i = 0; i < count; i++) {
      const mesh = makeDecoy();
      mesh.position.copy(randPos());
      group.add(mesh);
      items.push({ mesh, vel: randVel(speed), spin: randVel(1.5), isTarget: false });
    }
    const heart = makeHeart();
    heart.position.copy(randPos());
    group.add(heart);
    items.push({ mesh: heart, vel: randVel(speed), spin: randVel(1.2), isTarget: true });
  }

  async function ensureScene() {
    if (loaded) return true;
    try {
      THREE = await import('./vendor/three.module.min.js');
    } catch (e) { el.msg.textContent = location.protocol === 'file:' ? '3D-игра работает только на опубликованном сайте (по ссылке github.io), а не при открытии файла с компьютера.' : 'Не удалось загрузить 3D. Обновите страницу.'; return false; }
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch (e) { el.msg.textContent = 'Ваш браузер не поддерживает 3D'; return false; }

    const w = el.canvas.clientWidth || 320, h = el.canvas.clientHeight || 260;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    el.canvas.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 100);
    camera.position.set(0, 0, 6.2);
    group = new THREE.Group();
    scene.add(group);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xC9BCFF, 1.6));
    const key = new THREE.PointLight(0xffffff, 2.6, 60); key.position.set(4, 5, 6); scene.add(key);
    const rim = new THREE.PointLight(0xFFB79C, 1.6, 60); rim.position.set(-5, -3, 3); scene.add(rim);

    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();

    const cv = renderer.domElement;
    cv.style.touchAction = 'none';
    cv.style.cursor = 'crosshair';
    cv.addEventListener('pointerdown', (e) => { dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      group.rotation.y += dx * 0.005; group.rotation.x += dy * 0.005;
    });
    cv.addEventListener('pointerup', (e) => {
      dragging = false;
      if (moved < 8) tap(e);
    });

    window.addEventListener('resize', onResize);
    loaded = true;
    return true;
  }

  function onResize() {
    if (!renderer) return;
    const w = el.canvas.clientWidth || 320, h = el.canvas.clientHeight || 260;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function tap(e) {
    if (!running) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(items.map((it) => it.mesh));
    if (!hits.length) return;
    const hit = items.find((it) => it.mesh === hits[0].object);
    if (!hit) return;
    if (hit.isTarget) {
      score++;
      el.score.textContent = String(score);
      flash(hit.mesh, 0x9affd0);
      spawn(Math.min(7 + score, 16));
    } else {
      flash(hit.mesh, 0xff6b6b);
      timeAcc -= 0.8; // лёгкий штраф: минус почти секунда
    }
  }

  function flash(mesh, color) {
    const m = mesh.material;
    const old = m.emissive.getHex();
    m.emissive.setHex(color); m.emissiveIntensity = 1.4;
    setTimeout(() => { if (m) { m.emissive.setHex(old); m.emissiveIntensity = mesh.geometry.type === 'ExtrudeGeometry' ? 0.7 : 0.4; } }, 180);
  }

  function step(ts) {
    if (!running) return;
    requestAnimationFrame(step);
    const real = lastTs ? (ts - lastTs) / 1000 : 0; lastTs = ts;
    const dt = Math.min(0.05, real);
    timeAcc += Math.min(real, 0.5); // таймер идёт по настоящему времени, даже если кадров мало
    timeLeft = Math.max(0, ROUND - Math.floor(timeAcc));
    el.timer.textContent = String(timeLeft);
    items.forEach((it) => {
      it.mesh.position.addScaledVector(it.vel, dt);
      ['x', 'y', 'z'].forEach((ax) => {
        const lim = B[ax];
        if (it.mesh.position[ax] > lim) { it.mesh.position[ax] = lim; it.vel[ax] *= -1; }
        if (it.mesh.position[ax] < -lim) { it.mesh.position[ax] = -lim; it.vel[ax] *= -1; }
      });
      it.mesh.rotation.x += it.spin.x * dt;
      it.mesh.rotation.y += it.spin.y * dt;
    });
    if (!dragging) group.rotation.y += 0.0015;
    renderer.render(scene, camera);
    if (timeLeft <= 0) endRound();
  }

  async function startRound() {
    el.overlay.hidden = true;
    const ok = await ensureScene();
    if (!ok) { el.overlay.hidden = false; return; }
    score = 0; timeAcc = 0; lastTs = 0; timeLeft = ROUND;
    el.score.textContent = '0'; el.timer.textContent = String(ROUND);
    spawn(7);
    running = true;
    requestAnimationFrame(step);
  }

  function endRound() {
    running = false;
    const best = Math.max(score, Number(KD.saved.get(BEST_KEY)) || 0);
    KD.saved.set(BEST_KEY, String(best));
    el.best.textContent = 'Рекорд: ' + best;
    el.msg.textContent = 'Поймано сердечек: ' + score + (score >= best && score > 0 ? ' — новый рекорд!' : '');
    el.start.textContent = 'Ещё раз';
    el.overlay.hidden = false;
  }

  el.start.addEventListener('click', startRound);

  // Остановить игру при уходе со страницы (экономим батарею)
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#/corner' && running) { running = false; el.start.textContent = 'Играть'; el.overlay.hidden = false; el.msg.textContent = 'Найди сердечко среди фигур'; }
  });

  const best = Number(KD.saved.get(BEST_KEY)) || 0;
  if (best) el.best.textContent = 'Рекорд: ' + best;
})();
