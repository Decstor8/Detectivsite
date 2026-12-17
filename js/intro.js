/* =========================================================
   3D-ЗАСТАВКА ПРИ ВХОДЕ
   Тысячи светящихся частиц кружат галактикой, слетаются
   в объёмное сердце, оно дважды бьётся — и разлетается,
   открывая сайт. Управляет показом js/app.js (playIntro).
   ========================================================= */

const KD = window.KD;
const host = document.getElementById('introCanvas');

let api = null;

async function create() {
  const THREE = await import('./vendor/three.module.min.js');
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
  const small = window.innerWidth < 760;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  host.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 0, small ? 17 : 14);

  function resize() {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  const N = small ? 2600 : 5200;
  const gal = new Float32Array(N * 3);
  const heart = new Float32Array(N * 3);
  const rnd4 = new Float32Array(N * 4);
  const rand = Math.random;

  for (let i = 0; i < N; i++) {
    // Галактика: три спиральных рукава
    const arm = i % 3;
    const r = Math.pow(rand(), 0.7) * 9 + 0.3;
    const a = r * 0.75 + (arm * Math.PI * 2) / 3 + (rand() - 0.5) * 0.6;
    gal[i * 3] = Math.cos(a) * r;
    gal[i * 3 + 1] = (rand() - 0.5) * 0.8 * (1 - r / 10);
    gal[i * 3 + 2] = Math.sin(a) * r;

    // Объёмное сердце: часть точек на контуре (чтобы форма читалась),
    // остальные равномерно внутри, с толщиной к центру
    if (rand() < 0.42) {
      const t = rand() * Math.PI * 2;
      heart[i * 3] = 16 * Math.pow(Math.sin(t), 3) * 0.2;
      heart[i * 3 + 1] = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.2 + 1.4;
      heart[i * 3 + 2] = (rand() - 0.5) * 0.25;
    } else {
      let x, y;
      do {
        x = (rand() * 2 - 1) * 1.2;
        y = (rand() * 2 - 1) * 1.3;
      } while (Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y > 0);
      heart[i * 3] = x * 2.7;
      heart[i * 3 + 1] = y * 2.6 + 0.85;
      heart[i * 3 + 2] = (rand() - 0.5) * 2.4 * Math.max(0.1, 1 - (x * x + y * y) / 1.6);
    }

    rnd4[i * 4] = 0.6 + rand() * 1.6;      // размер
    rnd4[i * 4 + 1] = rand() * 6.283;     // фаза
    rnd4[i * 4 + 2] = rand();             // цвет
    rnd4[i * 4 + 3] = 0.5 + rand();       // сила разлёта
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(gal, 3));
  geo.setAttribute('aHeart', new THREE.BufferAttribute(heart, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd4, 4));

  const uniforms = { uT: { value: 0 }, uPx: { value: renderer.getPixelRatio() } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aHeart;
      attribute vec4 aRnd;
      uniform float uT, uPx;
      varying vec3 vCol;
      varying float vA;
      vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
      vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
      void main() {
        float t = uT;
        vec3 g = rotX(rotY(position, t * 0.9 + length(position) * 0.05), 0.9);
        float m = smoothstep(0.7, 2.6, t);
        float beat = 1.0 + 0.09 * pow(max(0.0, sin((t - 2.6) * 4.2)), 6.0) * step(2.6, t);
        vec3 h = rotY(aHeart * beat, sin(t * 0.8) * 0.5);
        vec3 p = mix(g, h, m);
        p += 0.06 * vec3(sin(t * 2.0 + aRnd.y), cos(t * 1.7 + aRnd.y), sin(t * 1.3 + aRnd.y * 2.0));
        float b = max(0.0, t - 4.3);
        p += normalize(p + vec3(0.001)) * b * b * 9.0 * aRnd.w;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aRnd.x * uPx * (60.0 / -mv.z) * (1.0 + m * 0.4);
        gl_Position = projectionMatrix * mv;
        vec3 violet = vec3(0.55, 0.45, 1.0);
        vec3 coral = vec3(1.0, 0.36, 0.5);
        vec3 pearl = vec3(1.0, 0.92, 0.98);
        vCol = aRnd.z < 0.45 ? mix(violet, pearl, aRnd.z) : mix(coral, pearl, (aRnd.z - 0.45) * 0.8);
        vCol = mix(vCol, coral, m * 0.45);
        vA = smoothstep(0.0, 0.6, t) * (1.0 - smoothstep(4.4, 5.4, t));
      }
    `,
    fragmentShader: `
      varying vec3 vCol;
      varying float vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vCol * a * vA, 1.0);
      }
    `
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  let raf = 0;
  let t0 = 0;
  function loop() {
    raf = requestAnimationFrame(loop);
    uniforms.uT.value = (performance.now() - t0) / 1000;
    renderer.render(scene, camera);
  }

  return {
    start() {
      cancelAnimationFrame(raf);
      resize();
      t0 = performance.now();
      loop();
    },
    stop() {
      cancelAnimationFrame(raf);
      renderer.setAnimationLoop(null);
    }
  };
}

try {
  api = await create();
  KD.intro3d = api;
  if (KD.introRun) api.start();
} catch (err) {
  console.warn('3D-заставка недоступна', err);
}
