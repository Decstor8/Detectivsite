/* =========================================================
   МИНИ-ИГРА «ОХОТА ЗА УЛИКАМИ» (настоящий 3D, Three.js)
   Среди золотых улик прячется рубиновое сердечко — его нужно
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
    const geo = new THREE.IcosahedronGeometry(0.33, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xE9B562, metalness: 0.4, roughness: 0.35, emissive: 0x3a2a0a, emissiveIntensity: 0.4, flatShading: true });
    return new THREE.Mesh(geo, mat);
  }
  function makeHeart() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xE0566F, metalness: 0.3, roughness: 0.25, emissive: 0x6a0f22, emissiveIntensity: 0.7 });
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
    } catch (e) { el.msg.textContent = 'Не удалось загрузить 3D'; return false; }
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

    scene.add(new THREE.HemisphereLight(0xfff0cf, 0x241a33, 1.1));
    const key = new THREE.PointLight(0xffd9a0, 2.4, 60); key.position.set(4, 5, 6); scene.add(key);
    const rim = new THREE.PointLight(0x46c79a, 1.4, 60); rim.position.set(-5, -3, 3); scene.add(rim);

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
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0; lastTs = ts;
    timeAcc += dt;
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
    if (location.hash !== '#/corner' && running) { running = false; el.start.textContent = 'Играть'; el.overlay.hidden = false; el.msg.textContent = 'Найдите сердечко среди улик'; }
  });

  const best = Number(KD.saved.get(BEST_KEY)) || 0;
  if (best) el.best.textContent = 'Рекорд: ' + best;
})();
