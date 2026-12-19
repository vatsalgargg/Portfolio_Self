// The scroll-driven corridor behind the page. Plain Three.js (vendored, pinned 0.172.0), no network access.
import * as THREE from './vendor/three.module.min.js';
import { FontLoader } from './vendor/FontLoader.js';
import { TextGeometry } from './vendor/TextGeometry.js';
import { Reflector } from './vendor/Reflector.js';

const SECTIONS = ['home', 'about', 'expertise', 'experience', 'practice', 'work', 'contact'];
// Camera z at the start of each section, plus the end of the last one.
const ANCHORS = [34, 6, -32, -110, -150, -186, -296, -330];
// 1 = daylight, 0 = night, per section start (same indexing as ANCHORS).
const DAYLIGHT = [1, 1, 1, 1, .85, .08, 0, 0];
const ARCH_COUNT = 48, ARCH_START = -28, ARCH_GAP = 7; // starts far enough back to stay hidden behind the hero portal
const HALF = 5.3; // corridor half width at the bracket backs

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
  day: { top: '#3c4c63', horizon: '#c9d2dd', fog: '#d3dbe5', floor: '#b4bfcc', bracket: '#a7b3c4', letters: '#1d3556', words: '#5d6878', hemiSky: '#eef3ff', hemiGround: '#7d889b', hemi: 1.8, sun: 1.5, strip: .6, stars: 0 },
  dusk: { top: '#5f6f96', horizon: '#f3c595', fog: '#d6bfa8', floor: '#b9ad9f', bracket: '#d9d1c6', letters: '#151821', words: '#8a7f72', hemiSky: '#ffe3c2', hemiGround: '#6b5f58', hemi: 1.6, sun: 1.2, strip: .8, stars: .15 },
  night: { top: '#04060b', horizon: '#141a28', fog: '#0a0c11', floor: '#14171d', bracket: '#2b2e35', letters: '#1d222c', words: '#262b34', hemiSky: '#8ea4ff', hemiGround: '#05060a', hemi: .42, sun: .15, strip: 1.25, stars: 1 },
};
const white = new THREE.Color(0xffffff);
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
  // Decide the device class first: antialiasing is fixed when the context is created.
  const small = matchMedia('(max-width: 900px)').matches;
  const lowPower = small || (navigator.hardwareConcurrency || 8) <= 4;
  const gl = canvas.getContext('webgl2', { antialias: !lowPower, powerPreference: 'high-performance', stencil: false });
  if (!gl) throw new Error('WebGL2 unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: !lowPower });
  const maxDpr = Math.min(devicePixelRatio || 1, lowPower ? 1.25 : 1.5);
  let dpr = maxDpr; renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(small ? 64 : 50, 1, .4, 420);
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
        float f = fbm(uv), f2 = fbm(uv * 1.7 + 3.1);
        float cl = smoothstep(.36, .78, f) * smoothstep(-.02, .22, y) * uCloud;
        vec3 cloud = mix(uTop * 1.15 + .04, mix(uHorizon, vec3(1.), .35), smoothstep(.35, .8, f2));
        c = mix(c, cloud, cl * .9);
        float s = step(.9965, h(floor(vDir.xz * 900. / max(y + .3, .1)))) * smoothstep(.05, .4, y) * uStars;
        gl_FragColor = vec4(c + s, 1.); }`,
  }));
  scene.add(sky);

  // Floor: a real mirror under a glossy veil on capable devices, a plain satin floor elsewhere.
  const floorLen = 460, floorZ = -170;
  let reflector = null;
  if (!lowPower) {
    reflector = new Reflector(new THREE.PlaneGeometry(40, floorLen), { textureWidth: innerWidth * .4, textureHeight: innerHeight * .4, color: 0x8a8f98, clipBias: .003 });
    reflector.rotation.x = -Math.PI / 2; reflector.position.set(0, -.04, floorZ); scene.add(reflector);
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
  const bracketMat = new THREE.MeshStandardMaterial({ color: 0xa7b3c4, roughness: .3, metalness: .35 });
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
  const PORTAL_S = .62, PORTAL_X = 3.2;                          // hero portal: a square frame as tall as the letters
  place(-PORTAL_X, 0, PORTAL_S, false); place(PORTAL_X, 0, PORTAL_S, true);
  const endZ = ARCH_START - ARCH_COUNT * ARCH_GAP + 2;
  place(-5.4, endZ, 1.35, false); place(5.4, endZ, 1.35, true); // contact portal
  sides.forEach(side => side.set.forEach(mesh => { mesh.count = side.n; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }));

  // Navy slats behind the arches: the corridor's walls.
  const slatMat = new THREE.MeshStandardMaterial({ color: 0x0b1a30, roughness: .5, metalness: .2 });
  const SLAT_GAP = 1.15, slatSpan = ARCH_COUNT * ARCH_GAP + 6, slatN = Math.ceil(slatSpan / SLAT_GAP);
  const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(.9, 11, .34), slatMat, slatN * 2);
  for (let i = 0, k = 0; i < slatN; i++) for (const sx of [-1, 1]) {
    pos.set(sx * (HALF + .9), 5.5, ARCH_START + 2 - i * SLAT_GAP); scl.set(1, 1, 1); m.compose(pos, q, scl); slats.setMatrixAt(k++, m);
  }
  slats.instanceMatrix.needsUpdate = true; slats.computeBoundingSphere(); scene.add(slats);

  // Blinds inside the hero portal; they turn edge-on as the camera walks through.
  const pT = T * PORTAL_S, pIn = PORTAL_X - pT, pH = H * PORTAL_S - 2 * pT;
  const BLINDS = 24, blindW = pIn * 2 / BLINDS;
  const blinds = new THREE.InstancedMesh(new THREE.BoxGeometry(blindW * .82, pH, .06), slatMat, BLINDS);
  const blindQ = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0);
  let blindOpen = -1;
  const setBlinds = open => {
    if (Math.abs(open - blindOpen) < .002) return; blindOpen = open;
    blindQ.setFromAxisAngle(yAxis, open * Math.PI * .5);
    for (let i = 0; i < BLINDS; i++) { pos.set(-pIn + blindW * (i + .5), pT + pH / 2, 0); scl.set(1, 1, 1); m.compose(pos, blindQ, scl); blinds.setMatrixAt(i, m); }
    blinds.instanceMatrix.needsUpdate = true;
  };
  setBlinds(0); blinds.computeBoundingSphere(); scene.add(blinds);

  // Warm posts on the floor in front of the portal, and a faint floor grid.
  const postGeo = new THREE.CylinderGeometry(.045, .045, 1, 8); postGeo.translate(0, .5, 0);
  const posts = new THREE.InstancedMesh(postGeo, stripMat, 14);
  [[-.6, 1.2, .5], [.7, 1.6, .45], [-1.4, 3.2, .7], [1.5, 3.6, .6], [-.3, 5, .4], [2.2, 6.4, .8], [-2.4, 7.2, .75], [1, 8.6, .5], [-1.1, 10.4, .6], [2.9, 11.8, .9], [-3, 13, .55], [.4, 14.4, .7], [3.4, 16, .6], [-3.6, 17.5, .8]]
    .forEach(([x, z, hgt], i) => { pos.set(x, 0, z); scl.set(1, hgt, 1); m.compose(pos, q, scl); posts.setMatrixAt(i, m); });
  posts.instanceMatrix.needsUpdate = true; posts.computeBoundingSphere(); scene.add(posts);
  const gridPts = [];
  for (let x = -20; x <= 20; x += 2) gridPts.push(x, .025, 40, x, .025, -14);
  for (let z = 40; z >= -14; z -= 2) gridPts.push(-20, .025, z, 20, .025, z);
  const gridGeo = new THREE.BufferGeometry(); gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
  const gridMat = new THREE.LineBasicMaterial({ color: 0x5d6876, transparent: true, opacity: .22, depthWrite: false });
  scene.add(new THREE.LineSegments(gridGeo, gridMat));
  onProgress(.5, 'Setting the type');

  // Giant name and the words on the floor.
  const font = await new Promise((res, rej) => new FontLoader().load('assets/fonts/sora-extrabold.typeface.json', res, undefined, rej));
  // Letter faces a lighter navy than their sides, so each letter reads on its own.
  const lettersMat = new THREE.MeshStandardMaterial({ color: 0x1d3556, roughness: .55, metalness: .05 });
  const lettersSide = new THREE.MeshStandardMaterial({ color: 0x050b14, roughness: .7, metalness: 0 });
  const text = (str, size, depth, mat, bevel = true) => {
    const g = new TextGeometry(str, { font, size, depth, curveSegments: lowPower ? 4 : 7, bevelEnabled: bevel, bevelThickness: .06, bevelSize: .04, bevelSegments: 2 });
    g.computeBoundingBox(); return [new THREE.Mesh(g, mat), g.boundingBox];
  };
  const LETTER = 8.6, GAP = PORTAL_X + .3;
  const [left, lb] = text('VAT', LETTER, 1.1, [lettersMat, lettersSide]); left.position.set(-GAP - lb.max.x, 0, -.7);
  const [right, rb] = text('SAL', LETTER, 1.1, [lettersMat, lettersSide]); right.position.set(GAP, 0, -.7);
  scene.add(left, right);
  // The opening shot frames the whole name: its width, centre and height drive the hero camera.
  const nameL = -GAP - lb.max.x, nameR = GAP + rb.max.x, nameW = nameR - nameL, nameCx = (nameL + nameR) / 2;
  const nameH = lb.max.y, nameFront = .45;
  let heroDist = 40, heroCamY = 3.4, heroLookY = 6;
  const wordsMat = new THREE.MeshStandardMaterial({ color: 0x5d6878, roughness: .55, metalness: .05 });
  for (const [w, z] of [['ABOUT', -24], ['EXPERTISE', -52], ['EXPERIENCE', -122], ['PRACTICE', -162], ['SELECTED WORK', -206], ['CONTACT', -312]]) {
    // Big floor lettering spanning the corridor, capped in height for short words.
    const [mesh, b] = text(w, 2, .12, wordsMat, false);
    const sc = Math.min(10.6 / (b.max.x - b.min.x), 3.4 / (b.max.y - b.min.y));
    mesh.scale.set(sc, sc, 1); mesh.rotation.x = -Math.PI / 2; mesh.position.set(-(b.max.x + b.min.x) / 2 * sc, .03, z); scene.add(mesh);
  }
  onProgress(.7, 'Hanging the panels');

  // Standing boards for "Now" and "Practice": tall printed boards on plinths with a warm base light.
  await document.fonts?.ready;
  const drawBrackets = (ctx, x, y, w, h) => {
    const cx = x + w / 2, cy = y + h / 2;
    for (let i = 0; i < 5; i++) {
      const bw = w * (1 - i * .17), bh = h * (1 - i * .15), arm = bw * .22, r = 26 - i * 4;
      ctx.lineWidth = i === 0 ? 7 : 4; ctx.strokeStyle = i % 2 ? '#c9935a' : '#2a3140';
      for (const sx of [-1, 1]) {
        const ex = cx + sx * bw / 2;
        ctx.beginPath(); ctx.moveTo(ex - sx * arm, cy - bh / 2); ctx.lineTo(ex - sx * r, cy - bh / 2); ctx.quadraticCurveTo(ex, cy - bh / 2, ex, cy - bh / 2 + r);
        ctx.lineTo(ex, cy + bh / 2 - r); ctx.quadraticCurveTo(ex, cy + bh / 2, ex - sx * r, cy + bh / 2); ctx.lineTo(ex - sx * arm, cy + bh / 2); ctx.stroke();
      }
    }
    ctx.strokeStyle = '#2a314055'; ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy + 20); ctx.lineTo(cx, y + h); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#587bff'; ctx.fillRect(cx - 5, cy - 9, 10, 18);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x + w * .2, y + h * .92, 11, 0, Math.PI * 2); ctx.fill();
  };
  const drawDots = (ctx, x, y, w, h) => {
    const cols = 9, rows = 11, gx = w / (cols - 1), gy = h / (rows - 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { ctx.fillStyle = '#6b717c'; ctx.beginPath(); ctx.arc(x + c * gx, y + r * gy, 4.2, 0, Math.PI * 2); ctx.fill(); }
    const bx = x + 6 * gx, by = y + 4 * gy;
    ctx.strokeStyle = '#587bff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(bx, by, 17, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#587bff'; ctx.beginPath(); ctx.arc(bx, by, 9, 0, Math.PI * 2); ctx.fill();
  };
  const board = (word, kicker, title, sub, art) => canvasTexture(640, 1440, ctx => {
    const g = ctx.createLinearGradient(0, 0, 0, 1440); g.addColorStop(0, '#e9eaec'); g.addColorStop(1, '#d3d6db');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 640, 1440);
    ctx.fillStyle = '#3a4150'; ctx.font = `500 26px ${MONO}`; ctx.fillText(kicker, 56, 110);
    ctx.fillStyle = '#587bff'; ctx.fillRect(56, 134, 44, 5);
    ctx.fillStyle = '#0b1220'; ctx.font = `800 ${title.some(l => l.length > 9) ? 70 : 84}px ${SANS}`;
    title.forEach((l, i) => ctx.fillText(l, 52, 250 + i * 88));
    const subY = 250 + title.length * 88 + 8;
    ctx.fillStyle = '#4b5059'; ctx.font = `400 30px ${SANS}`; ctx.fillText(sub, 56, subY);
    (art === 'dots' ? drawDots : drawBrackets)(ctx, 70, subY + 90, 500, 1180 - subY - 90 - 40);
    ctx.fillStyle = '#0b122030'; ctx.font = `800 210px ${SANS}`; ctx.fillText(word, 40, 1395);
  });
  const boards = [
    [board('Now', 'Now — Education', ['B.M.S.', 'COLLEGE'], 'B.E. Computer Science · 2024–28', 'brackets'), 3.3, -136.5, -.42, 1],
    [board('Now', 'Now — Self-initiated', ['BUILDS'], '7 shipped · 5 live systems', 'dots'), 2.3, -143.5, -.3, .8],
    [board('Learn', 'Practice — ISC2', ['CERTIFIED', 'IN CYBER-', 'SECURITY'], 'Certified in Cybersecurity', 'brackets'), 3.3, -171.5, -.42, 1],
    [board('Learn', 'Practice — TryHackMe', ['TOP 6%'], 'Exploitation · privesc · OSINT', 'dots'), 2.3, -178.5, -.3, .8],
  ];
  const boardGeo = new THREE.BoxGeometry(3.3, 7.4, .12), plinthGeo = new THREE.BoxGeometry(3.6, .55, 1), baseGeo = new THREE.BoxGeometry(3.3, .07, .16);
  const boardSide = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: .5 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xbfc3ca, roughness: .35, metalness: .1 });
  for (const [tex, x, z, ry, s] of boards) {
    const g = new THREE.Group();
    const face = new THREE.Mesh(boardGeo, [boardSide, boardSide, boardSide, boardSide, new THREE.MeshStandardMaterial({ map: tex, roughness: .6 }), boardSide]);
    face.position.y = .55 + 3.7;
    const plinth = new THREE.Mesh(plinthGeo, plinthMat); plinth.position.y = .275;
    const base = new THREE.Mesh(baseGeo, stripMat); base.position.set(0, .6, .08);
    g.add(face, plinth, base); g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(s); scene.add(g);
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
  const SVG = 'http://www.w3.org/2000/svg';
  const web = document.createElementNS(SVG, 'svg'); web.setAttribute('class', 'chips__web'); web.setAttribute('aria-hidden', 'true');
  const links = chipEls.map(() => { const l = document.createElementNS(SVG, 'line'), d = document.createElementNS(SVG, 'circle'); d.setAttribute('r', '5'); web.append(l, d); return { l, d, on: false }; });
  chipsEl.prepend(web);
  const hub = new THREE.Vector3();
  const rand = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
  const chipPts = chipEls.map((el, i) => ({ el, area: el.dataset.chipArea, p: new THREE.Vector3((rand(i, 1) < .5 ? -1 : 1) * (1.3 + rand(i, 4) * 2.6), 1.2 + rand(i, 2) * 5.4, -40 - (i / chipEls.length) * 66 - rand(i, 3) * 4), shown: -1, x: 0, y: 0 }));
  onProgress(.9, 'Lighting the corridor');

  // State
  let slow = 0, area = 'security', track = 0, trackTarget = 0, w = 0, h = 0, time = 0, last = performance.now(), visible = true;
  const pal = {}; const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const proj = new THREE.Vector3();
  addEventListener('pointermove', e => { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; last = performance.now(); });

  const bay = document.querySelector('.hero__namebay'), heroFoot = document.querySelector('.hero__foot');
  const heroTop = [...document.querySelectorAll('.hero__title, .hero__lead, .hero__card')];
  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < .8 ? 66 : w / h < 1.25 ? 58 : 50;
    camera.updateProjectionMatrix();
    if (reflector) reflector.getRenderTarget().setSize(Math.round(w * .4 * renderer.getPixelRatio()), Math.round(h * .4 * renderer.getPixelRatio()));
    // Fit the name to the width, letters in the lower third. On portrait screens the page leaves an
    // empty slot (.hero__namebay) in the hero text, and the camera aims the name exactly into it.
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
    const portrait = camera.aspect < .8;
    let fit = portrait ? .92 : camera.aspect < 1.9 ? .66 : .72, below = .42;
    if (bay) bay.style.height = portrait ? Math.round(w * fit * nameH / nameW * 1.9) + 'px' : '';
    // Narrower than a laptop: centre the name in the free gap between the hero text above and below,
    // shrinking it if the gap is short, so letters never cover text.
    if (camera.aspect < 1.5 && heroFoot) {
      // Positions relative to the hero's own top: the hero starts at the top of the page, where the
      // fixed canvas starts, so this is right whatever the current scroll position is.
      const y = e => e.getBoundingClientRect(), base = y(heroFoot.closest('.hero')).top;
      const upper = Math.max(...heroTop.map(e => y(e).bottom)) - base, lower = y(heroFoot).top - base;
      const gap = lower - upper;
      if (gap > 30) {
        const shown = w * fit * nameH / nameW, room = gap * (portrait ? .62 : .5);
        if (shown > room) fit *= room / shown;
        below = Math.min(.85, Math.max(-.5, (upper + lower) / h - 1));
      }
    }
    heroDist = (nameW / 2) / (tanH * fit);
    heroCamY = nameH * .5;
    const mid = nameH * .5;
    heroLookY = heroCamY + 20 * Math.tan(Math.atan((mid - heroCamY) / heroDist) + Math.atan(below * tanV));
  }
  new ResizeObserver(resize).observe(canvas); resize();
  document.fonts?.ready.then(resize); setTimeout(resize, 1800); addEventListener("orientationchange", () => setTimeout(resize, 300));

  const heroZ = () => nameFront + heroDist;
  const zAt = t => { const i = Math.min(Math.floor(t), SECTIONS.length - 1), f = clamp01(t - i); return lerp(i === 0 ? heroZ() : ANCHORS[i], ANCHORS[i + 1], f); };
  const dayAt = t => { const i = Math.min(Math.floor(t), SECTIONS.length - 1), f = smooth(clamp01(t - i)); return lerp(DAYLIGHT[i], DAYLIGHT[i + 1], f); };

  function frameLoop(now) {
    const dt = Math.min(.25, (now - last) / 1000); last = now; time += dt;
    if (!visible) return;
    // Keep motion smooth on slower GPUs: lower the render resolution if frames run long.
    slow = slow * .95 + (dt > .022 ? 1 : 0) * .05;
    const minDpr = lowPower ? .8 : 1;
    if (slow > .5 && dpr > minDpr) { dpr = Math.max(minDpr, dpr - .2); renderer.setPixelRatio(dpr); resize(); slow = 0; }
    const st = getState(now);
    trackTarget = st.track;
    track = reducedMotion ? trackTarget : lerp(track, trackTarget, 1 - Math.exp(-dt * 5.5));
    ptr.x = lerp(ptr.x, ptr.tx, 1 - Math.exp(-dt * 3)); ptr.y = lerp(ptr.y, ptr.ty, 1 - Math.exp(-dt * 3));

    const z = zAt(track), inHero = clamp01(1 - track);
    const sway = reducedMotion ? 0 : Math.sin(z * .035) * .5;
    const hs = smooth(inHero);
    camera.position.set(sway + ptr.x * .45 + nameCx * hs, lerp(2.7, heroCamY, hs) - ptr.y * .25, z);
    const look = new THREE.Vector3(sway * .4 + ptr.x * .8 + nameCx * hs, lerp(2.5, heroLookY, hs), z - 20);
    camera.lookAt(look);

    // Day to night.
    const day = dayAt(track); mixPalette(day, pal);
    skyU.uTop.value.copy(pal.top); skyU.uHorizon.value.copy(pal.horizon); skyU.uTime.value = time; skyU.uStars.value = pal.stars; skyU.uCloud.value = clamp01(day * 1.4);
    scene.fog.color.copy(pal.fog); floorMat.color.copy(pal.floor); bracketMat.color.copy(pal.bracket);
    lettersMat.color.copy(pal.letters); lettersSide.color.copy(pal.letters).multiplyScalar(.3); wordsMat.color.copy(pal.words);
    hemi.color.copy(pal.hemiSky); hemi.groundColor.copy(pal.hemiGround); hemi.intensity = pal.hemi; sun.intensity = pal.sun;
    stripMat.color.setRGB(1, .6, .22).multiplyScalar(.7 + pal.strip * .45); haloMat.opacity = .02 + pal.strip * .1;
    renderer.toneMappingExposure = lerp(1.15, .94, day);

    setBlinds(smooth(clamp01((track - .15) / .55)));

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
      // Centred above the project list and facing the camera, so the whole screen is in view.
      screen.position.set(small ? .4 : 1.1, small ? 4.8 : 5.3, z - (small ? 15 : 14));
      screen.rotation.y = small ? 0 : -.08 + ptr.x * .04; screen.rotation.x = .04 + ptr.y * .03;
      face.material.opacity = workT; screen.scale.setScalar(small ? .85 + workT * .15 : .72 + workT * .12);
    }

    // Chips.
    const chipVis = clamp01((track - 1.75) / .25) * clamp01((3.05 - track) / .2);
    // The blue guide orb only appears where it is used: as the hub of the skill links in Expertise.
    guide.visible = chipVis > .01; guide.scale.setScalar(Math.max(.001, chipVis));
    hub.copy(guide.position).project(camera); const hx = (hub.x * .5 + .5) * w, hy = (-hub.y * .5 + .5) * h;
    web.style.opacity = chipVis.toFixed(2);
    chipPts.forEach((c, k) => {
      let o = 0;
      if (chipVis > 0) {
        proj.copy(c.p).project(camera);
        const dz = z - c.p.z;
        if (proj.z < 1 && dz > 2.5) { o = chipVis * clamp01((dz - 2.5) / 3) * clamp01((42 - dz) / 14); c.x = (proj.x * .5 + .5) * w; c.y = (-proj.y * .5 + .5) * h; }
      }
      const lit = c.area === area;
      if (o > .01) c.el.style.transform = `translate3d(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px,0) translate(-50%,-50%) scale(${lit ? 1.06 : .94})`;
      const op = (o * (lit ? 1 : small ? 0 : .8)).toFixed(2);
      if (op !== c.shown) { c.el.style.opacity = op; c.shown = op; }
      const ln = links[k], show = lit && o > .05 && chipVis > 0;
      if (show) {
        ln.l.setAttribute('x1', hx.toFixed(1)); ln.l.setAttribute('y1', hy.toFixed(1)); ln.l.setAttribute('x2', c.x.toFixed(1)); ln.l.setAttribute('y2', c.y.toFixed(1));
        ln.d.setAttribute('cx', c.x.toFixed(1)); ln.d.setAttribute('cy', c.y.toFixed(1)); ln.l.style.opacity = ln.d.style.opacity = o.toFixed(2);
      }
      if (show !== ln.on) { ln.on = show; ln.l.style.display = ln.d.style.display = show ? '' : 'none'; }
    });

    renderer.render(scene, camera);
  }

  // Compile once so the first scroll does not stutter.
  renderer.compile(scene, camera);
  renderer.setAnimationLoop(frameLoop);
  onProgress(1, 'Ready');

  return {
    metresAt: () => Math.max(0, Math.round(heroZ() - camera.position.z)),
    totalMetres: () => Math.round(heroZ() - ANCHORS[ANCHORS.length - 1]),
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
