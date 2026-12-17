/* =========================================================
   НАСТОЯЩИЙ 3D НА ВХОДЕ (Three.js)
   Золотая «улика» — гранёный камень, который медленно
   вращается и парит. Грузится только на компьютере; на
   телефоне и при «уменьшить движение» остаётся SVG-эмблема.
   Three.js лежит в самом проекте (js/vendor), не с чужого CDN.
   ========================================================= */

(function () {
  'use strict';

  const box = document.getElementById('hero3d');
  const medal = document.querySelector('.medal-big');
  if (!box) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desktop = window.matchMedia('(hover: hover) and (pointer: fine)').matches && window.innerWidth >= 760;
  if (reduce || !desktop) return; // на телефоне оставляем лёгкую SVG-эмблему

  import('./vendor/three.module.min.js').then((THREE) => {
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch (e) { return; } // нет WebGL — остаётся SVG

    const size = 150;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.domElement.style.display = 'block';
    box.appendChild(renderer.domElement);
    box.hidden = false;
    if (medal) medal.style.display = 'none';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0, 5);

    // Гранёный камень цвета латуни. Металл без карты окружения
    // выглядит чёрным, поэтому metalness умеренный + своё свечение.
    const geo = new THREE.IcosahedronGeometry(1.35, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xE9B562, metalness: 0.35, roughness: 0.35, flatShading: true,
      emissive: 0x4a3410, emissiveIntensity: 0.55
    });
    const gem = new THREE.Mesh(geo, mat);
    scene.add(gem);

    // Тонкая светящаяся оправа-проволока
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xFFE9A3, transparent: true, opacity: 0.55 })
    );
    gem.add(wire);

    scene.add(new THREE.HemisphereLight(0xfff0cf, 0x2a2140, 1.1));
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const key = new THREE.PointLight(0xffd9a0, 3.2, 60);
    key.position.set(3, 4, 5);
    scene.add(key);
    const rim = new THREE.PointLight(0xe0566f, 2.0, 60);
    rim.position.set(-4, -2, 3);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xbfc6ff, 0.8);
    fill.position.set(-2, 3, 4);
    scene.add(fill);

    const setupScreen = document.getElementById('setup');
    let t = 0;
    let running = true;
    let velY = 0;      // вращение от «кручения» пальцем/мышью
    let velX = 0;
    let pulse = 0;     // вспышка-отклик на клик

    // Камень можно крутить пальцем/мышью и щёлкать по нему
    const cv = renderer.domElement;
    cv.style.cursor = 'grab';
    cv.style.touchAction = 'none';
    let dragging = false, moved = 0, lastX = 0, lastY = 0;

    cv.addEventListener('pointerdown', (e) => {
      dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
      cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing';
    });
    cv.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      velY += dx * 0.0008; velX += dy * 0.0008;
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false; cv.style.cursor = 'grab';
      if (moved < 6) { pulse = 1; velY += 0.35; } // это клик — отклик
    }
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);

    function frame() {
      if (!running) return;
      requestAnimationFrame(frame);
      if (setupScreen && setupScreen.hidden) return;
      t += 0.01;
      velY *= 0.95; velX *= 0.95;
      gem.rotation.y += 0.012 + velY;
      gem.rotation.x += velX;
      if (!dragging) gem.rotation.x += Math.sin(t) * 0.004;
      gem.position.y = Math.sin(t * 1.3) * 0.12;
      // отклик на клик: вспышка свечения и лёгкое увеличение
      pulse *= 0.9;
      const s = 1 + pulse * 0.18;
      gem.scale.set(s, s, s);
      mat.emissiveIntensity = 0.55 + pulse * 1.2;
      renderer.render(scene, camera);
    }
    frame();

    // Останавливаем после входа, чтобы не крутить впустую
    window.addEventListener('hashchange', () => {
      if (setupScreen && setupScreen.hidden) { running = false; renderer.dispose(); }
    });
  }).catch(() => { /* не загрузилось — SVG-эмблема остаётся */ });
})();
