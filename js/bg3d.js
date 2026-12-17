/* =========================================================
   3D-ФИГУРЫ НА ФОНЕ
   Глянцевые перламутровые фигуры парят за стеклянными
   панелями: тор, сердце, звезда, капсула, шар, узел.
   Двигаются за курсором и прокруткой; нажатие на фигуру
   (в пустом месте страницы) закручивает её.
   Рисуются ~30 кадров в секунду и замирают, когда вкладка
   скрыта, идёт заставка или открыт тёмный раздел.
   ========================================================= */

const host = document.getElementById('bg3d');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function create() {
  const THREE = await import('./vendor/three.module.min.js');
  const small = window.innerWidth < 760;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 16);

  /* ---- Окружение для глянца: мягкая студия из цветных панелей ---- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0xEFEAFB, side: THREE.BackSide })
  );
  studio.add(room);
  const panel = (color, x, y, z, w, h, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  panel(0xffffff, 0, 12, 4, 14, 6, 3.2);
  panel(0xFFC7D2, -12, 2, 6, 6, 10, 1.6);
  panel(0xC9BCFF, 12, -2, 4, 6, 10, 1.8);
  panel(0xC6F3E5, 0, -12, 2, 12, 5, 1.2);
  scene.environment = pmrem.fromScene(studio, 0.04).texture;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xD9D0F5, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(4, 8, 10);
  scene.add(sun);

  /* ---- Фигуры ---- */
  function heartShape() {
    const s = new THREE.Shape();
    s.moveTo(0, 0.35);
    s.bezierCurveTo(0, 0.6, -0.45, 0.8, -0.75, 0.55);
    s.bezierCurveTo(-1.1, 0.25, -0.85, -0.25, 0, -0.85);
    s.bezierCurveTo(0.85, -0.25, 1.1, 0.25, 0.75, 0.55);
    s.bezierCurveTo(0.45, 0.8, 0, 0.6, 0, 0.35);
    return s;
  }
  function starShape(points, outer, inner) {
    const s = new THREE.Shape();
    for (let i = 0; i <= points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    return s;
  }
  const extrude = (shape, depth) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.14, bevelSegments: 8, curveSegments: 24 });
    g.center();
    return g;
  };

  const glossy = (color, extra) => new THREE.MeshPhysicalMaterial(Object.assign({
    color,
    roughness: 0.18,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    iridescence: 0.6,
    iridescenceIOR: 1.4,
    envMapIntensity: 1.25
  }, extra || {}));

  const defs = [
    { geo: new THREE.TorusGeometry(0.85, 0.34, 32, 72), mat: glossy(0xB8A6FF, { iridescence: 1 }), pos: [-0.92, 0.62], scale: 0.9 },
    { geo: extrude(heartShape(), 0.35), mat: glossy(0xFF6B87), pos: [0.93, 0.45], scale: 1.05 },
    { geo: extrude(starShape(5, 0.95, 0.45), 0.3), mat: glossy(0xFFD46B, { iridescence: 0.3 }), pos: [0.9, -0.55], scale: 0.9 },
    { geo: new THREE.CapsuleGeometry(0.42, 0.9, 12, 32), mat: glossy(0x7FE3C2), pos: [-0.9, -0.5], scale: 0.9 },
    { geo: new THREE.SphereGeometry(0.6, 48, 32), mat: glossy(0x8A6CFF, { iridescence: 0.9 }), pos: [-0.97, 0.08], scale: 0.6 },
    { geo: new THREE.TorusKnotGeometry(0.5, 0.17, 140, 20), mat: glossy(0xF4EFFF, { iridescence: 1, roughness: 0.12 }), pos: [0.7, 0.98], scale: 0.6 },
    { geo: new THREE.IcosahedronGeometry(0.6, 0), mat: glossy(0xFFB79C, { flatShading: true }), pos: [0.98, 0.05], scale: 0.55 }
  ];

  const shapes = (small ? defs.slice(0, 4) : defs).map((d, i) => {
    const mesh = new THREE.Mesh(d.geo, d.mat);
    mesh.userData = {
      base: d.pos,
      scale: d.scale,
      phase: i * 1.7,
      spin: new THREE.Vector3(0.12 + i * 0.03, 0.18 + i * 0.02, 0.05),
      kick: 0,
      bounce: 0,
      depth: -1.5 - (i % 3) * 1.2
    };
    mesh.rotation.set(i, i * 0.7, 0);
    scene.add(mesh);
    return mesh;
  });

  let halfW = 6, halfH = 4;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    halfH = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    halfW = halfH * camera.aspect;
  }
  resize();
  window.addEventListener('resize', resize);

  /* ---- Курсор, прокрутка, нажатия ---- */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const INTERACTIVE = 'a, button, input, textarea, select, label, summary, dialog, .glass, .tcard, .task, .case, .score, .env3d, .chat-list, .wheel-wrap, .game-wrap, .photo-field, .reel, .cinema-stage, .music-deck, .calendar, .dock';
  window.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest(INTERACTIVE)) return;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(shapes, false)[0];
    if (hit) {
      hit.object.userData.kick = 9;
      hit.object.userData.bounce = 1;
    }
  });

  /* ---- Цикл ---- */
  let last = 0;
  let acc = 0;
  let raf = 0;
  const clock = { t: 0 };

  function paused() {
    const route = document.body.dataset.route;
    return document.hidden || route === 'midnight' || route === 'us' ||
      (document.getElementById('intro') && !document.getElementById('intro').hidden);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    if (paused()) return;
    acc += dt;
    if (acc < 1 / 32) return; // ~30 кадров в секунду — бережём батарею
    const step = acc;
    acc = 0;
    clock.t += step;
    const t = clock.t;

    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;
    const scroll = window.scrollY || 0;

    shapes.forEach((m) => {
      const u = m.userData;
      const bx = u.base[0] * halfW * 0.92;
      const by = u.base[1] * halfH * 0.9;
      m.position.x = bx + mouse.x * 0.4 * (1 + u.depth * -0.2);
      m.position.y = by + Math.sin(t * 0.6 + u.phase) * 0.35 - mouse.y * 0.3 + Math.sin(scroll * 0.0018 + u.phase) * 0.9;
      m.position.z = u.depth;
      const spinBoost = 1 + u.kick;
      m.rotation.x += u.spin.x * step * spinBoost;
      m.rotation.y += u.spin.y * step * spinBoost;
      m.rotation.z += u.spin.z * step;
      u.kick *= 0.94;
      u.bounce *= 0.9;
      const s = u.scale * (small ? 0.75 : 1) * (1 + Math.sin(u.bounce * 12) * u.bounce * 0.25);
      m.scale.setScalar(s);
    });

    renderer.render(scene, camera);
  }

  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

if (!reduce && host) {
  create().catch((err) => console.warn('3D-фон недоступен', err));
}
