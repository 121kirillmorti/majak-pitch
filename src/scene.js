import * as THREE from 'three';

// «Класс как связанная группа»: рой узлов, соединённых дугами.
// Один узел — тревожный (тёплый янтарь). Когда api.state.calm → 1, «Маяк» его гасит.
// Шейдер свечения (френель + аддитивный ореол) перенесён из сцены «Орбиты».

const N = 140;             // узлы роя
const ALERT = 23;          // индекс тревожного узла
const C_CALM = new THREE.Color('#8fd3ff');
const C_ALERT = new THREE.Color('#ff8a4c');

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.5)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Детерминированный псевдослучай — сцена одинаковая на каждом показе
// Ключевые кадры по прогрессу прокрутки (6 экранов → p = 0, .2, .4, .6, .8, 1), как в «Орбите»
const KF = [ // ключевые кадры «Орбиты», 11 экранов → p = i / 10
  { p: 0 / 10, x: 0.0, y: -1.72, s: 1.75 },
  { p: 1 / 10, x: 1.15, y: 0.0, s: 1.0 },
  { p: 2 / 10, x: -1.15, y: 0.0, s: 1.05 },
  { p: 3 / 10, x: 1.1, y: 0.0, s: 1.0 },
  { p: 4 / 10, x: 0.0, y: 0.38, s: 1.12 },
  { p: 5 / 10, x: -1.1, y: 0.0, s: 1.0 },
  { p: 6 / 10, x: 1.1, y: 0.0, s: 1.0 },
  { p: 7 / 10, x: 0.0, y: 0.72, s: 0.6 },
  { p: 8 / 10, x: 0.0, y: -1.95, s: 1.5 },   // clasp: планета-горизонт снизу
  { p: 9 / 10, x: -1.35, y: 1.0, s: 0.45 },  // clasp: маленькая, в углу
  { p: 10 / 10, x: 1.35, y: -1.0, s: 0.45 },
];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function sample(p) {
  let i = 0; while (i < KF.length - 2 && p > KF[i + 1].p) i++;
  const a = KF[i], b = KF[i + 1], t = sstep(a.p, b.p, p);
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t) };
}

function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

export function mountScene(canvas, { animate = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 6);

  const holder = new THREE.Group(); scene.add(holder);            // позиция/масштаб от скролла
  const group = new THREE.Group(); group.rotation.set(0.35, 0, 0.12); holder.add(group);
  const rand = rng(7);

  // Узлы: оболочка «облака», а не планета — радиус с разбросом
  const pos = [];
  for (let i = 0; i < N; i++) {
    const v = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    v.multiplyScalar(1.1 + rand() * 0.55); // рой кружит вокруг планеты
    pos.push(v);
  }
  pos[ALERT].set(0.7, 0.45, 1.3); // тревожный узел ближе к камере

  // Планета из «Орбиты» в центре роя: день/ночь + френель-свечение
  const tl = new THREE.TextureLoader(), base = import.meta.env.BASE_URL + 'tex/';
  const dayTex = tl.load(base + 'earth_atmos_2048.jpg'); dayTex.colorSpace = THREE.SRGBColorSpace;
  const nightTex = tl.load(base + 'earth_lights_2048.png'); nightTex.colorSpace = THREE.SRGBColorSpace;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(0.92, 64, 64), new THREE.ShaderMaterial({
    uniforms: { uDay: { value: dayTex }, uNight: { value: nightTex } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0);
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform sampler2D uDay; uniform sampler2D uNight; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vec3 n = normalize(vN); float l = dot(n, normalize(vec3(-0.6,0.4,1.0)));
        float k = smoothstep(-0.2, 0.35, l);
        vec3 col = texture2D(uDay, vUv).rgb * mix(0.05, 1.2, k) + texture2D(uNight, vUv).rgb * vec3(1.0,0.8,0.55) * (1.0-k) * 2.2;
        col += vec3(0.42,0.66,1.0) * pow(1.0 - max(dot(n, normalize(vV)), 0.0), 2.4) * 0.9;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  group.add(earth);

  // Атмосфера Земли (шейдер-ободок из «Орбиты»)
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(0.92, 48, 48), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vN; void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.0);
      gl_FragColor = vec4(vec3(0.45, 0.7, 1.0) * i * 0.35, 1.0); }`,
  }));
  atmo.scale.setScalar(1.14); group.add(atmo);

  // Точки — мягкое свечение через тот же additive-шейдер
  const pGeo = new THREE.BufferGeometry().setFromPoints(pos);
  const sizes = new Float32Array(N).map(() => 0.6 + rand() * 0.8);
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: C_CALM }, uPx: { value: renderer.getPixelRatio() }, uTime: { value: 0 } },
    vertexShader: `attribute float aSize; uniform float uPx; varying float vFade; varying vec3 vP;
      void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0);
        vFade = smoothstep(9.0, 4.0, -mv.z);
        gl_PointSize = aSize * 26.0 * uPx / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying float vFade; varying vec3 vP;
      void main(){ float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d); a = a * a;
        // перелив: радужная палитра бежит по рою
        vec3 iri = 0.55 + 0.45 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + uTime * 0.07 + vP.x * 0.35 + vP.y * 0.25));
        vec3 col = mix(uColor, iri, 0.55);
        gl_FragColor = vec4(col * (0.6 + a), a * (0.35 + 0.65 * vFade)); }`,
  });
  group.add(new THREE.Points(pGeo, pMat));

  // Дуги: каждый узел связан с 2 ближайшими
  const seg = [];
  const linked = new Set();
  const curves = [];
  for (let i = 0; i < N; i++) {
    const near = pos.map((p, j) => [j, p.distanceToSquared(pos[i])]).filter(([j]) => j !== i)
      .sort((a, b) => a[1] - b[1]).slice(0, i === ALERT ? 5 : 2);
    near.forEach(([j]) => {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (linked.has(key)) return; linked.add(key);
      const a = pos[i], b = pos[j];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.multiplyScalar(1 + a.distanceTo(b) * 0.25); // выгибаем наружу — дуга
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b); curves.push(curve);
      const pts = curve.getPoints(14);
      for (let k = 0; k < pts.length - 1; k++) seg.push(pts[k], pts[k + 1]);
    });
  }
  const lineMat = new THREE.LineBasicMaterial({ color: C_CALM, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), lineMat));

  // Далёкие планеты на заднем плане
  const planetMat = (a, b) => new THREE.ShaderMaterial({
    uniforms: { cA: { value: new THREE.Color(a) }, cB: { value: new THREE.Color(b) } },
    vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 cA; uniform vec3 cB; varying vec3 vN; varying vec3 vP;
      void main(){ float l = max(dot(vN, normalize(vec3(-0.5,0.4,0.8))), 0.0);
        float band = 0.5 + 0.5 * sin(vP.y * 9.0 + sin(vP.x * 3.0));
        vec3 col = mix(cA, cB, band) * (0.12 + 0.95 * l);
        col += cB * pow(1.0 - max(vN.z, 0.0), 3.0) * 0.6;
        gl_FragColor = vec4(col, 1.0); }`,
  });
  const far = new THREE.Group(); scene.add(far);
  const mkPlanet = (r, a, b, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 48), planetMat(a, b)); m.position.set(x, y, z); far.add(m); return m; };
  const pA = mkPlanet(1.4, '#3a1d6e', '#c68bff', -9, 4, -18);
  const pB = mkPlanet(0.9, '#5a2a12', '#ffb36b', 10, -3.5, -16);
  const pC = mkPlanet(0.55, '#0e3b4a', '#7fe3ff', 6, 5.5, -12);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.9, 96), new THREE.MeshBasicMaterial({ color: '#ffcf9a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.set(1.2, 0.3, 0.2); pB.add(ring);

  // Звёздное небо из «Орбиты» + цветные звёзды
  const SN = 2600, sp = new Float32Array(SN * 3), sc = new Float32Array(SN * 3);
  const tint = [new THREE.Color('#ffffff'), new THREE.Color('#b9e6ff'), new THREE.Color('#e7c6ff'), new THREE.Color('#ffd9b8')];
  for (let i = 0; i < SN; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(30 + Math.random() * 60);
    sp.set([v.x, v.y, v.z], i * 3);
    sc.set(tint[i % 4].toArray(), i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const starMat = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
  const stars = new THREE.Points(sg, starMat);
  scene.add(stars);

  // Тревожный узел: ядро + ореол + «волна», которой Маяк его гасит
  const glowMap = glowTexture();
  const mk = (scale, opacity) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: C_ALERT.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity }));
    s.position.copy(pos[ALERT]); s.scale.setScalar(scale); group.add(s); return s;
  };
  const halo = mk(0.6, 0.8), core = mk(0.18, 1), wave = mk(0.2, 0);

  // Маршрут тревожной точки: цепочка ближайших узлов — точка едет по связям при прокрутке
  const chain = [ALERT], used = new Set([ALERT]);
  for (let k = 0; k < 9; k++) {
    const cur = pos[chain[chain.length - 1]];
    let best = -1, bd = Infinity;
    pos.forEach((p, j) => { if (!used.has(j)) { const d = p.distanceToSquared(cur); if (d < bd) { bd = d; best = j; } } });
    chain.push(best); used.add(best);
  }
  const route = new THREE.CatmullRomCurve3(chain.map((j) => pos[j].clone()));
  const trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(route.getPoints(200)),
    new THREE.LineBasicMaterial({ color: C_CALM, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.geometry.setDrawRange(0, 0); group.add(trail);

  // От себя: сигналы-«сообщения», которые бегут по дугам между учениками
  const pulses = Array.from({ length: 22 }, (_, k) => {
    const sp2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: C_CALM.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    sp2.scale.setScalar(0.09); group.add(sp2);
    return { sp: sp2, c: curves[(k * 7) % curves.length], off: rand(), speed: 0.25 + rand() * 0.35 };
  });

  const state = { calm: 0, progress: 0 };
  let raf = 0, last = performance.now(), t = 0, prog = 0, idle = 0, mobile = false;

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    mobile = w < 820;
    camera.position.z = mobile ? 7.6 : 6;
    camera.updateProjectionMatrix();
  }

  function draw(now = performance.now()) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    if (animate) { idle += dt * 0.07; prog += (state.progress - prog) * Math.min(1, dt * 5); } else prog = state.progress;
    const k = sample(prog);
    const halfW = Math.tan(camera.fov * Math.PI / 360) * camera.position.z * camera.aspect;
    const fit = Math.min(1, halfW / 3.1);
    holder.position.set(mobile ? 0 : k.x / 1.15 * halfW * 0.5, mobile ? lerp(k.y * 0.9, 1.15, sstep(0.04, 0.18, prog)) : k.y, 0);
    holder.scale.setScalar(k.s * (mobile ? lerp(0.95, 0.72, sstep(0.04, 0.18, prog)) : Math.abs(k.x) > 0.3 ? fit : 1));
    group.rotation.y = idle + prog * Math.PI * 1.6;
    group.rotation.x = 0.35 + prog * 0.4;
    // «Маяк» гасит тревожный узел между 2-м и 3-м экраном
    const c = Math.max(state.calm, sstep(0.14, 0.2, prog));
    const col = C_ALERT.clone().lerp(C_CALM, c);
    const pulse = animate ? 0.5 + 0.5 * Math.sin(t * 3.2) : 0.6;
    core.material.color.copy(col); halo.material.color.copy(col);
    core.scale.setScalar(0.14 + 0.04 * (1 - c));
    halo.scale.setScalar((0.45 + 0.35 * pulse) * (1 - 0.65 * c));
    halo.material.opacity = 0.85 * (1 - 0.8 * c);
    // волна «гашения»: расходится, пока calm идёт от 0 к 1
    const w = Math.sin(Math.PI * c);
    wave.material.color.copy(C_CALM); wave.material.opacity = 0.7 * w;
    wave.scale.setScalar(0.2 + 1.4 * c);
    pMat.uniforms.uTime.value = t;
    earth.rotation.y = t * 0.12 + prog * Math.PI * 3; // крутится быстрее, когда листаешь
    // тревожная точка едет по связям роя вместе с прокруткой
    const P = route.getPointAt(Math.min(1, prog * 1.6));
    core.position.copy(P); halo.position.copy(P); wave.position.copy(P);
    trail.geometry.setDrawRange(0, Math.floor(200 * Math.min(1, prog * 1.6)));
    trail.material.opacity = 0.55;
    trail.material.color.copy(col);
    pulses.forEach(({ sp: q, c: cv, off, speed }) => {
      const u = animate ? (t * speed + off) % 1 : off;
      q.position.copy(cv.getPoint(u));
      q.material.opacity = Math.sin(Math.PI * u) * 0.9;
      q.material.color.setHSL((0.55 + u * 0.25) % 1, 0.9, 0.75);
    });
    far.position.x = -prog * 3; far.position.y = prog * 1.5; // параллакс планет при прокрутке
    pA.rotation.y = t * 0.05 + prog * 2; pB.rotation.y = -t * 0.07 - prog * 2.5; pC.rotation.y = t * 0.1 + prog * 3;
    stars.rotation.y = prog * 0.7 + t * 0.006; stars.rotation.x = prog * 0.2;
    starMat.opacity = 0.7 + 0.15 * Math.sin(t * 0.8); // мерцание
    lineMat.color.setHSL((0.55 + Math.sin(t * 0.15) * 0.12 + 1) % 1, 0.8, 0.72); // дуги переливаются
    renderer.render(scene, camera);
  }

  function loop(now) { draw(now); raf = requestAnimationFrame(loop); }

  resize(); window.addEventListener('resize', resize);
  if (animate) raf = requestAnimationFrame(loop); else draw();

  return {
    state,
    setProgress(v) { state.progress = v; if (!animate) draw(); },  // 0..1 — прогресс прокрутки страницы
    dispose() { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); renderer.dispose(); },
  };
}
