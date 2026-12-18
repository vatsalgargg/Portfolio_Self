// The scroll-driven corridor behind the page. Plain Three.js (vendored, pinned 0.172.0), no network access.
import * as THREE from './vendor/three.module.min.js';
import { FontLoader } from './vendor/FontLoader.js';
import { TextGeometry } from './vendor/TextGeometry.js';
import { Reflector } from './vendor/Reflector.js';

const SECTIONS = ['home', 'about', 'expertise', 'experience', 'practice', 'work', 'contact'];
// Camera z at the start of each section, plus the end of the last one.
const ANCHORS = [30, 6, -32, -110, -150, -186, -296, -330];
// 1 = daylight, 0 = night, per section start (same indexing as ANCHORS).
const DAYLIGHT = [1, 1, 1, .82, .55, .08, 0, 0];
const ARCH_COUNT = 44, ARCH_START = -14, ARCH_GAP = 8;
const HALF = 6.4; // corridor half width at the bracket backs

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = t => t * t * (3 - 2 * t);

function bracketShape(W, H, R, T) {
  const r2 = Math.max(R - T, .25);
  const s = new THREE.Shape();
  s.moveTo(W, 0); s.lineTo(R, 0); s.quadraticCurveTo(0, 0, 0, R); s.lineTo(0, H - R); s.quadraticCurveTo(0, H, R, H); s.lineTo(W, H);
  s.lineTo(W, H - T); s.lineTo(T + r2, H - T); s.quadraticCurveTo(T, H - T, T, H - T - r2); s.lineTo(T, T + r2); s.quadraticCurveTo(T, T, T + r2, T); s.lineTo(W, T);
  s.closePath();
  return s;
}
function stripCurve(W, H, R, T, z) {
  const i = T + .02, r = Math.max(R - T, .25) + .02, path = new THREE.CurvePath();
  const v = (x, y) => new THREE.Vector3(x, y, z);
  path.add(new THREE.LineCurve3(v(W - .15, H - i), v(i + r, H - i)));
  path.add(new THREE.QuadraticBezierCurve3(v(i + r, H - i), v(i, H - i), v(i, H - i - r)));
  path.add(new THREE.LineCurve3(v(i, H - i - r), v(i, i + r)));
  path.add(new THREE.QuadraticBezierCurve3(v(i, i + r), v(i, i), v(i + r, i)));
  path.add(new THREE.LineCurve3(v(i + r, i), v(W - .15, i)));
  return path;
}

const PALETTE = {
  day: { top: '#93a6c4', horizon: '#eef0f2', fog: '#dde1e7', floor: '#cfd4dc', bracket: '#ecebe8', letters: '#0e1320', words: '#9aa3b1', hemiSky: '#ffffff', hemiGround: '#8d96a6', hemi: 2.1, sun: 1.7, strip: .45, stars: 0 },
  dusk: { top: '#5f6f96', horizon: '#f3c595', fog: '#d6bfa8', floor: '#b9ad9f', bracket: '#d9d1c6', letters: '#151821', words: '#8a7f72', hemiSky: '#ffe3c2', hemiGround: '#6b5f58', hemi: 1.6, sun: 1.2, strip: .8, stars: .15 },
  night: { top: '#04060b', horizon: '#141a28', fog: '#0a0c11', floor: '#14171d', bracket: '#2b2e35', letters: '#1d222c', words: '#262b34', hemiSky: '#8ea4ff', hemiGround: '#05060a', hemi: .42, sun: .15, strip: 1.25, stars: 1 },
};
const col = {}; for (const k of Object.keys(PALETTE)) col[k] = Object.fromEntries(Object.entries(PALETTE[k]).map(([n, v]) => [n, typeof v === 'string' ? new THREE.Color(v) : v]));
function mixPalette(daylight, out) {
  const [a, b, t] = daylight >= .55 ? [col.dusk, col.day, (daylight - .55) / .45] : [col.night, col.dusk, daylight / .55];
  for (const k of Object.keys(a)) out[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], t) : (out[k] || new THREE.Color()).copy(a[k]).lerp(b[k], t);
  return out;
}

// A left-right mirror image of a geometry with its triangle winding repaired, so lighting stays correct.
function mirrored(geo) {
  const g = geo.clone(); g.scale(-1, 1, 1);
  if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } }
  else for (const name of Object.keys(g.attributes)) {
    const at = g.attributes[name], n = at.itemSize, arr = at.array;
    for (let i = 0; i < at.count; i += 3) for (let k = 0; k < n; k++) { const a = (i + 1) * n + k, b = (i + 2) * n + k, t = arr[a]; arr[a] = arr[b]; arr[b] = t; }
  }
  return g;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  tex.redraw = (...args) => { draw(c.getContext('2d'), w, h, ...args); tex.needsUpdate = true; };
  tex.redraw();
  return tex;
}
const SANS = '"Sora Variable", Sora, system-ui, sans-serif', MONO = '"DM Mono", ui-monospace, monospace';

export async function createWorld({ canvas, chipsEl, getState, onProgress = () => {}, reducedMotion = false }) {
  const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 unavailable');
  const small = matchMedia('(max-width: 900px)').matches;
  const lowPower = small || (navigator.hardwareConcurrency || 8) <= 4;
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: !lowPower });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1.25 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(small ? 64 : 50, 1, .1, 420);
  scene.fog = new THREE.Fog(0xdde1e7, 28, 175);
  onProgress(.15, 'Laying the floor');

  // Sky dome with drifting procedural clouds and stars at night.
  const skyU = { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uTime: { value: 0 }, uStars: { value: 0 }, uCloud: { value: 1 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; uniform float uTime; uniform float uStars; uniform float uCloud; varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=.5; } return v; }
      void main(){ float y = clamp(vDir.y, -.2, 1.); vec3 c = mix(uHorizon, uTop, pow(smoothstep(-.05, .75, y), .8));
        vec2 uv = vDir.xz / max(vDir.y + .25, .05) * 1.6 + vec2(uTime * .012, uTime * .004);
        float cl = smoothstep(.48, .85, fbm(uv)) * smoothstep(.0, .25, y) * uCloud;
        c = mix(c, mix(uHorizon, vec3(1.), .55), cl * .75);
        float s = step(.9965, h(floor(vDir.xz * 900. / max(y + .3, .1)))) * smoothstep(.05, .4, y) * uStars;
        gl_FragColor = vec4(c + s, 1.); }`,
  }));
  scene.add(sky);

  // Floor: a real mirror under a glossy veil on capable devices, a plain satin floor elsewhere.
  const floorLen = 460, floorZ = -170;
  let reflector = null;
  if (!lowPower) {
    reflector = new Reflector(new THREE.PlaneGeometry(40, floorLen), { textureWidth: innerWidth * .5, textureHeight: innerHeight * .5, color: 0x8a8f98, clipBias: .003 });
    reflector.rotation.x = -Math.PI / 2; reflector.position.set(0, -.001, floorZ); scene.add(reflector);
  }
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xcfd4dc, roughness: reflector ? .55 : .38, metalness: .05, transparent: !!reflector, opacity: reflector ? .74 : 1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, floorLen), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, floorZ); scene.add(floor);

  // Lights and the guide light that walks ahead of the camera.
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8d96a6, 2.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(-12, 30, 18); scene.add(sun);
  const guide = new THREE.Group();
  const guideCore = new THREE.Mesh(new THREE.SphereGeometry(.22, 24, 16), new THREE.MeshBasicMaterial({ color: 0x9fb2ff, toneMapped: false }));
  const guideHalo = new THREE.Mesh(new THREE.SphereGeometry(.55, 24, 16), new THREE.MeshBasicMaterial({ color: 0x587bff, transparent: true, opacity: .22, depthWrite: false, blending: THREE.AdditiveBlending }));
  const guideLight = new THREE.PointLight(0x7f96ff, 6, 14, 1.6);
  guide.add(guideCore, guideHalo, guideLight); scene.add(guide);
  onProgress(.3, 'Raising the arches');

  // Bracket arches, instanced: left "(" and right ")" with warm strips on their inner edge.
  const W = 2.5, H = 10.5, R = 1.5, T = .78, D = 1.5;
  const bracketGeo = new THREE.ExtrudeGeometry(bracketShape(W, H, R, T), { depth: D, bevelEnabled: true, bevelSize: .07, bevelThickness: .07, bevelSegments: 2, curveSegments: 10 });
  const bracketMat = new THREE.MeshStandardMaterial({ color: 0xecebe8, roughness: .32, metalness: .12 });
  const curve = stripCurve(W, H, R, T, D + .09);
  const stripGeo = new THREE.TubeGeometry(curve, 96, .075, 6, false);
  const haloGeo = new THREE.TubeGeometry(curve, 64, .3, 8, false);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffc98a, toneMapped: false });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: .1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const perSide = ARCH_COUNT + 2; // corridor + hero portal + contact portal
  const sides = [false, true].map(mirror => {
    const set = [[bracketGeo, bracketMat], [stripGeo, stripMat], [haloGeo, haloMat]].map(([g, mat]) => new THREE.InstancedMesh(mirror ? mirrored(g) : g, mat, perSide));
    set.forEach(mesh => scene.add(mesh));
    return { set, n: 0 };
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const place = (x, z, s, mirror) => {
    const side = sides[mirror ? 1 : 0];
    pos.set(x, 0, z - D * s / 2); scl.set(s, s, s); m.compose(pos, q, scl);
    side.set.forEach(mesh => mesh.setMatrixAt(side.n, m)); side.n++;
  };
  for (let i = 0; i < ARCH_COUNT; i++) { const z = ARCH_START - i * ARCH_GAP; place(-HALF, z, 1, false); place(HALF, z, 1, true); }
  place(-2.95, 0, .9, false); place(2.95, 0, .9, true);       // hero portal between the letters
  const endZ = ARCH_START - ARCH_COUNT * ARCH_GAP + 2;
  place(-5.4, endZ, 1.35, false); place(5.4, endZ, 1.35, true); // contact portal
  sides.forEach(side => side.set.forEach(mesh => { mesh.count = side.n; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }));
  onProgress(.5, 'Setting the type');

  // Giant name and the words on the floor.
  const font = await new Promise((res, rej) => new FontLoader().load('assets/fonts/sora-extrabold.typeface.json', res, undefined, rej));
  const lettersMat = new THREE.MeshStandardMaterial({ color: 0x0e1320, roughness: .26, metalness: .35 });
  const text = (str, size, depth, mat, bevel = true) => {
    const g = new TextGeometry(str, { font, size, depth, curveSegments: lowPower ? 4 : 7, bevelEnabled: bevel, bevelThickness: .06, bevelSize: .04, bevelSegments: 2 });
    g.computeBoundingBox(); return [new THREE.Mesh(g, mat), g.boundingBox];
  };
  const [left, lb] = text('VAT', 9, 2.4, lettersMat); left.position.set(-3.35 - lb.max.x, 0, -2.4);
  const [right] = text('SAL', 9, 2.4, lettersMat); right.position.set(3.35, 0, -2.4);
  scene.add(left, right);
  const wordsMat = new THREE.MeshStandardMaterial({ color: 0x9aa3b1, roughness: .7, metalness: 0 });
  for (const [w, z] of [['ABOUT', -24], ['EXPERTISE', -52], ['EXPERIENCE', -122], ['PRACTICE', -162], ['SELECTED WORK', -206], ['CONTACT', -312]]) {
    const [mesh, b] = text(w, small ? 1.5 : 1.9, .1, wordsMat, false);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(-(b.max.x + b.min.x) / 2, .015, z); scene.add(mesh);
  }
  onProgress(.7, 'Hanging the panels');

  // Standing panels for "Now" and "Practice".
  await document.fonts?.ready;
  const panel = (title, label, sub, accent) => canvasTexture(512, 1024, ctx => {
    const g = ctx.createLinearGradient(0, 0, 0, 1024); g.addColorStop(0, '#e9e7e1'); g.addColorStop(1, '#c9c6bf');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 1024);
    ctx.strokeStyle = '#08090b22'; ctx.lineWidth = 2; ctx.strokeRect(24, 24, 464, 976);
    ctx.fillStyle = '#4b5059'; ctx.font = `500 22px ${MONO}`; ctx.fillText(label.toUpperCase(), 52, 92);
    ctx.fillStyle = '#08090b'; ctx.font = `600 52px ${SANS}`; sub.forEach((l, i) => ctx.fillText(l, 52, 170 + i * 62));
    ctx.strokeStyle = '#08090b30'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(52, 420 + i * 34); ctx.lineTo(460, 420 + i * 34); ctx.stroke(); }
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(256, 560, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#08090b26'; ctx.font = `800 170px ${SANS}`; ctx.fillText(title, 40, 950);
  });
  const panels = [
    [panel('Now', 'Education · 2024 — 2028', ['B.M.S. College', 'of Engineering'], '#587bff'), -3.4, -128, .35],
    [panel('Build', 'Personal projects', ['Security, AI', '& the web'], '#ff9a3c'), 3.3, -140, -.4],
    [panel('Learn', 'Hands-on research', ['Top 6% on', 'TryHackMe'], '#3ccf7a'), -3.3, -168, .4],
    [panel('Certs', 'Credentials', ['ISC2 CC', 'Bug Bounty 1.0'], '#587bff'), 3.4, -180, -.35],
  ];
  const panelGeo = new THREE.BoxGeometry(3.4, 6.8, .14);
  for (const [tex, x, z, ry] of panels) {
    const side = new THREE.MeshStandardMaterial({ color: 0xd6d3cc, roughness: .6 });
    const mesh = new THREE.Mesh(panelGeo, [side, side, side, side, new THREE.MeshStandardMaterial({ map: tex, roughness: .55 }), side]);
    mesh.position.set(x, 3.45, z); mesh.rotation.y = ry; scene.add(mesh);
  }

  // The project screen that follows the camera through Selected work.
  let caseTextures = [];
  const screenDraw = (ctx, w, h, title = 'Selected work', sub = '', n = '') => {
    ctx.fillStyle = '#0b0e1a'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * .8, h * .1, 10, w * .8, h * .1, w * .8); g.addColorStop(0, '#2a3a8a66'); g.addColorStop(1, '#0b0e1a00');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8ea4ff'; ctx.font = `500 22px ${MONO}`; ctx.fillText(`${n ? n + ' / 08' : ''}`, 56, 70);
    ctx.fillStyle = '#a8adb7'; ctx.fillText('VATSAL GARG · CASE FILE', w - 380, 70);
    ctx.strokeStyle = '#eae9e41f'; ctx.beginPath(); ctx.moveTo(56, 96); ctx.lineTo(w - 56, 96); ctx.stroke();
    ctx.fillStyle = '#eae9e4'; ctx.font = `600 ${title.length > 18 ? 58 : 74}px ${SANS}`; ctx.fillText(title, 56, 230);
    ctx.fillStyle = '#a8adb7'; ctx.font = `400 34px ${SANS}`; ctx.fillText(sub, 56, 290);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = '#eae9e414'; ctx.fillRect(56 + i * 232, 360, 212, 150); ctx.fillStyle = i === 0 ? '#587bff' : '#eae9e433'; ctx.fillRect(76 + i * 232, 470, 60 + i * 22, 8); }
  };
  const screenTex = canvasTexture(1024, 600, screenDraw);
  const screen = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(7.6, 4.6, .22), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: .4, metalness: .5 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 4.22), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false, transparent: true }));
  face.position.z = .115; screen.add(frame, face); scene.add(screen);

  // Expertise chips: HTML labels pinned to points in the corridor.
  const chipEls = [...chipsEl.querySelectorAll('.chip')];
  const rand = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
  const chipPts = chipEls.map((el, i) => ({ el, area: el.dataset.chipArea, p: new THREE.Vector3((rand(i, 1) * 2 - 1) * 4.6, 1.3 + rand(i, 2) * 5.2, -40 - (i / chipEls.length) * 66 - rand(i, 3) * 4), shown: -1, x: 0, y: 0 }));
  onProgress(.9, 'Lighting the corridor');

  // State
  let area = 'security', track = 0, trackTarget = 0, w = 0, h = 0, time = 0, last = performance.now(), visible = true;
  const pal = {}; const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const proj = new THREE.Vector3();
  addEventListener('pointermove', e => { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; last = performance.now(); });

  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < .8 ? 66 : w / h < 1.25 ? 58 : 50;
    camera.updateProjectionMatrix();
    if (reflector) reflector.getRenderTarget().setSize(Math.round(w * .5 * renderer.getPixelRatio()), Math.round(h * .5 * renderer.getPixelRatio()));
  }
  new ResizeObserver(resize).observe(canvas); resize();

  // Narrow screens start further back so the whole name fits.
  const heroZ = () => ANCHORS[0] + Math.max(0, 1.15 - camera.aspect) * 78;
  const zAt = t => { const i = Math.min(Math.floor(t), SECTIONS.length - 1), f = clamp01(t - i); return lerp(i === 0 ? heroZ() : ANCHORS[i], ANCHORS[i + 1], f); };
  const dayAt = t => { const i = Math.min(Math.floor(t), SECTIONS.length - 1), f = smooth(clamp01(t - i)); return lerp(DAYLIGHT[i], DAYLIGHT[i + 1], f); };

  function frameLoop(now) {
    const dt = Math.min(.25, (now - last) / 1000); last = now; time += dt;
    if (!visible) return;
    const st = getState();
    trackTarget = st.track;
    track = reducedMotion ? trackTarget : lerp(track, trackTarget, 1 - Math.exp(-dt * 5.5));
    ptr.x = lerp(ptr.x, ptr.tx, 1 - Math.exp(-dt * 3)); ptr.y = lerp(ptr.y, ptr.ty, 1 - Math.exp(-dt * 3));

    const z = zAt(track), inHero = clamp01(1 - track);
    const sway = reducedMotion ? 0 : Math.sin(z * .035) * .5;
    camera.position.set(sway + ptr.x * .45, lerp(2.7, 7, smooth(inHero)) - ptr.y * .25, z);
    const look = new THREE.Vector3(sway * .4 + ptr.x * .8, lerp(2.5, 6.2, smooth(inHero)), z - 20);
    camera.lookAt(look);

    // Day to night.
    const day = dayAt(track); mixPalette(day, pal);
    skyU.uTop.value.copy(pal.top); skyU.uHorizon.value.copy(pal.horizon); skyU.uTime.value = time; skyU.uStars.value = pal.stars; skyU.uCloud.value = clamp01(day * 1.4);
    scene.fog.color.copy(pal.fog); floorMat.color.copy(pal.floor); bracketMat.color.copy(pal.bracket);
    lettersMat.color.copy(pal.letters); wordsMat.color.copy(pal.words);
    hemi.color.copy(pal.hemiSky); hemi.groundColor.copy(pal.hemiGround); hemi.intensity = pal.hemi; sun.intensity = pal.sun;
    stripMat.color.setRGB(1, .79, .54).multiplyScalar(.55 + pal.strip * .45); haloMat.opacity = .04 + pal.strip * .14;
    renderer.toneMappingExposure = lerp(1.15, 1.02, day);

    // Guide light ahead of the camera.
    const bob = reducedMotion ? 0 : Math.sin(time * 1.6) * .18;
    const guideZ = lerp(z - 9, -.6, smooth(clamp01((inHero - .35) / .5)));
    const atEnd = smooth(clamp01((track - 6) / .4));
    guide.position.set(Math.sin(time * .5) * .6 * (1 - inHero) + sway * .6, lerp(lerp(1.25, .55, atEnd), 3.4, inHero) + bob, guideZ - atEnd * 6);
    guideLight.intensity = lerp(2.2, 7, 1 - day); guideHalo.scale.setScalar(1 + Math.sin(time * 3) * .08);

    // Project screen in Selected work.
    const workT = clamp01((track - 4.85) / .3) * clamp01((6.1 - track) / .25);
    screen.visible = workT > .01;
    if (screen.visible) {
      screen.position.set(small ? .4 : 3.4, small ? 4.8 : 4.3, z - (small ? 15 : 12));
      screen.rotation.y = small ? 0 : -.32 + ptr.x * .05; screen.rotation.x = ptr.y * .03;
      face.material.opacity = workT; screen.scale.setScalar(.85 + workT * .15);
    }

    // Chips.
    const chipVis = clamp01((track - 1.75) / .25) * clamp01((3.05 - track) / .2);
    for (const c of chipPts) {
      let o = 0;
      if (chipVis > 0) {
        proj.copy(c.p).project(camera);
        const dz = z - c.p.z;
        if (proj.z < 1 && dz > 2.5) { o = chipVis * clamp01((dz - 2.5) / 3) * clamp01((70 - dz) / 20); c.x = (proj.x * .5 + .5) * w; c.y = (-proj.y * .5 + .5) * h; }
      }
      const lit = c.area === area;
      if (o > .01) c.el.style.transform = `translate3d(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px,0) translate(-50%,-50%) scale(${lit ? 1.06 : .94})`;
      const op = (o * (lit ? 1 : small ? 0 : .55)).toFixed(2);
      if (op !== c.shown) { c.el.style.opacity = op; c.shown = op; }
    }

    renderer.render(scene, camera);
  }

  // Compile once so the first scroll does not stutter.
  renderer.compile(scene, camera);
  renderer.setAnimationLoop(frameLoop);
  onProgress(1, 'Ready');

  return {
    metresAt: () => Math.max(0, Math.round(heroZ() - camera.position.z)),
    setArea(a) { area = a; chipPts.forEach(c => c.el.classList.toggle('is-lit', c.area === a)); },
    // Draw every case screen once and upload it, so switching cases never stalls a frame.
    prepareCases(items) {
      caseTextures = items.map(([title, sub, i]) => { const t = canvasTexture(1024, 600, screenDraw); t.redraw(title, sub, String(i + 1).padStart(2, '0')); renderer.initTexture(t); return t; });
    },
    setCase(i, title, sub) {
      if (caseTextures[i]) { face.material.map = caseTextures[i]; }
      else screenTex.redraw(title, sub, String(i + 1).padStart(2, '0'));
    },
    jump() { track = getState().track; },
    // Debug only (?debug): render n frames with a forced GPU sync and report the cost of each.
    benchmark(n = 60) {
      const px = new Uint8Array(4), out = [];
      for (let i = 0; i < n; i++) { const t = performance.now(); frameLoop(t); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push(performance.now() - t); }
      out.sort((a, b) => a - b);
      return { median: +out[n >> 1].toFixed(2), p95: +out[Math.floor(n * .95)].toFixed(2), max: +out[n - 1].toFixed(2), z: +camera.position.z.toFixed(1), track: +track.toFixed(3) };
    },
  };
}
