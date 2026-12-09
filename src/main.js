import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import Lenis from 'lenis';
import { applyOpalShader, createOpalUniforms, HERO_POSE_DEG, KEY_LIGHT_INTENSITY, OPAL_FLASH_GAIN } from './opalTwinShader.js';
import { TWIN, VIEWS, MEDIA, GREEN_LOCAL, BLUE_LOCAL } from './twin.js';
import { initSpheres } from './spheres.js';
import { initCut } from './cut.js';
import { initOrder } from './order.js';
import { createMicroscope, scaleBar } from './microscope.js';

const params = new URLSearchParams(location.search);
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = reduceMQ.matches || params.has('reduced');
reduceMQ.addEventListener?.('change', (e) => { reduced = e.matches; });
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
document.getElementById('kbd-hint').textContent = isMac ? '⌘ K' : 'Ctrl K';
document.getElementById('year').textContent = String(new Date().getFullYear());
const smallScreen = () => innerWidth < 900;
const MOBILE_ASSETS = smallScreen() || !finePointer;

// One easing for everything: CSS uses cubic-bezier(.2,.7,.1,1); JS uses the matching
// critically damped approach below (frame-rate independent).
const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

// ---------------- smooth scroll ----------------
let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, anchors: true });
}
const scrollToEl = (el) => (lenis ? lenis.scrollTo(el, { duration: 1.4 }) : el.scrollIntoView({ behavior: 'auto' }));

// ---------------- renderer + scene ----------------
const canvas = document.getElementById('stage');
let renderer; let webglOK = true;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
} catch (e) { webglOK = false; }

const BG = new THREE.Color('#0d0b09');      // warm deep black
const BG_UV = new THREE.Color('#07040e');
const U = createOpalUniforms();
for (const k of ['uv', 'hyper', 'band', 'phosMode', 'phosLevel', 'treat', 'torchMode', 'torchOn', 'torchR', 'glow']) if (!U[k]) U[k] = { value: 0 };
U.torchPx = { value: new THREE.Vector2() };
// canvas size: the whole window on desktop; on phones the stone sits in its own dock under the header
const cssW = () => canvas.clientWidth || innerWidth, cssH = () => canvas.clientHeight || innerHeight;
const state = {
  yawDrag: 0, yawVel: 0, dragging: false,
  view: null, viewYaw: 0, viewLamp: null,
  scroll: 0, scrollSmooth: 0,
  px: 0.2, py: 0, dist: 7.2, wire: 0, xrfK: 0, uv: 0, uvTarget: 0, hyper: 0, phosMode: 0, treat: 0, lit: 1, flash: 0, lastY: 0, edgeP: 0, phosT0: 0, band: 0.25, cutP: 0, light: 'day', dayK: 1, ledK: 0, userLamp: { az: 30, el: 45 }, model: null,
  target: null, entered: false, ready: false, reveal: 0,
  loupe: { on: finePointer, x: 0, y: 0, active: 0, hit: new THREE.Vector3(), visible: false },
};
let spillPool;
let scene, camera, keyLight, ambient, spill, plinth, pivot, heroGroup, stoneRoot, wireLines, wirePick, xrfRing, blade, blob, baseY = -0.7;
const stoneMaterials = [];

if (webglOK) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE_ASSETS ? 1.25 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;   // the optical shader composites fire after ACES
  renderer.toneMappingExposure = 1.04;   // v5.8: restored v3/v4 exposure
  renderer.shadowMap.enabled = !MOBILE_ASSETS;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene = new THREE.Scene();
  scene.background = BG.clone();
  scene.fog = new THREE.Fog(BG.clone(), 8.5, 15);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;   // studio softboxes
  scene.environmentIntensity = 0.38;

  camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);

  ambient = new THREE.AmbientLight(0x403d39, 0.10);
  scene.add(ambient);
  keyLight = new THREE.DirectionalLight(0xfaf8f5, KEY_LIGHT_INTENSITY);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 16 });
  keyLight.shadow.bias = -0.0004; keyLight.shadow.normalBias = 0.02; keyLight.shadow.radius = 5;
  scene.add(keyLight, keyLight.target);
  // faint coloured light the opal throws onto the plinth when it flashes
  spill = new THREE.PointLight(0x40ff9a, 0, 2.4, 2.0);
  scene.add(spill);

  // ---- plinth: honed basalt
  const basalt = makeBasaltTextures();
  plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.78, 1.82, 0.36, 128, 1),
    [
      new THREE.MeshStandardMaterial({ color: 0x1b1916, roughness: 0.86, roughnessMap: basalt.rough, bumpMap: basalt.bump, bumpScale: 0.6, map: basalt.color, envMapIntensity: 0.6 }),
      new THREE.MeshStandardMaterial({ color: 0x24211d, roughness: 0.62, roughnessMap: basalt.rough, map: basalt.color, bumpMap: basalt.bump, bumpScale: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x0f0e0c, roughness: 0.9 }),
    ]
  );
  plinth.receiveShadow = true;
  scene.add(plinth);

  // soft contact shadow (always on; the shadow map adds the directional part on desktop)
  blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(0,0,0,0.85)'], [0.45, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.renderOrder = 1;
  scene.add(blob);
  // coloured spill: a soft diffuse pool on the honed top, driven by the flash estimate
  spillPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,255,255,0.9)'], [0.35, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  spillPool.rotation.x = -Math.PI / 2; spillPool.renderOrder = 2;
  scene.add(spillPool);

  pivot = new THREE.Group();        // turntable (world Y)
  heroGroup = new THREE.Group();    // fitted opening pose
  heroGroup.rotation.set(THREE.MathUtils.degToRad(HERO_POSE_DEG.pitch), THREE.MathUtils.degToRad(HERO_POSE_DEG.yaw), THREE.MathUtils.degToRad(HERO_POSE_DEG.roll));
  pivot.add(heroGroup);
  scene.add(pivot);

  // XRF ring
  xrfRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.004, 6, 160), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  xrfRing.rotation.x = Math.PI / 2;
  scene.add(xrfRing);

  // "Recover": a cutting blade that passes through the stone as you scroll
  blade = new THREE.Group();
  const bladeDisc = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, metalness: 0.92, roughness: 0.32, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
  bladeDisc.add(new THREE.Mesh(new THREE.CircleGeometry(1.55, 120), steel));
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe4cc95, metalness: 1, roughness: 0.25, transparent: true, opacity: 0.9 });
  bladeDisc.add(new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.018, 8, 160), rimMat));
  const teeth = new THREE.Group();
  for (let i = 0; i < 48; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 3), rimMat); const a = (i / 48) * Math.PI * 2; t.position.set(Math.cos(a) * 1.59, Math.sin(a) * 1.59, 0); t.rotation.z = a - Math.PI / 2; teeth.add(t); }
  bladeDisc.add(teeth);
  bladeDisc.add(new THREE.Mesh(new THREE.CircleGeometry(0.22, 48), new THREE.MeshStandardMaterial({ color: 0x2a2620, metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide })));
  blade.add(bladeDisc); blade.userData.disc = bladeDisc; blade.userData.mats = [steel, rimMat];
  blade.rotation.y = 1.05; blade.visible = false;
  scene.add(blade);

  layoutStage();
  loadTwin();
} else {
  canvas.setAttribute('aria-label', 'WebGL is unavailable; the 3D specimen cannot be shown.');
  canvas.style.background = 'radial-gradient(40% 40% at 65% 45%, #2b2620, #0d0b09 70%)';
  setLoadState(1, 'WebGL is unavailable on this device.');
}

function makeBasaltTextures() {
  const size = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const col = mk(), rough = mk(), bump = mk();
  const cc = col.getContext('2d'), rc = rough.getContext('2d'), bc = bump.getContext('2d');
  const img = cc.createImageData(size, size), rimg = rc.createImageData(size, size), bimg = bc.createImageData(size, size);
  // value noise + speckle: fine-grained honed basalt with sparse lighter feldspar flecks
  const rnd = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = rnd(xi % 64, yi % 64), b = rnd((xi + 1) % 64, yi % 64), c = rnd(xi % 64, (yi + 1) % 64), d = rnd((xi + 1) % 64, (yi + 1) % 64);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const n = noise(x / 8, y / 8) * 0.5 + noise(x / 32, y / 32) * 0.35 + noise(x / 2, y / 2) * 0.15;
    const fleck = rnd(x * 1.3, y * 0.7) > 0.992 ? 0.6 : 0;
    const v = 0.55 + n * 0.35 + fleck;
    img.data[i] = Math.min(255, v * 255 * 1.0); img.data[i + 1] = Math.min(255, v * 255 * 0.96); img.data[i + 2] = Math.min(255, v * 255 * 0.9); img.data[i + 3] = 255;
    const r = 180 + n * 60 - fleck * 120; rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = r; rimg.data[i + 3] = 255;
    const b = n * 255; bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = b; bimg.data[i + 3] = 255;
  }
  cc.putImageData(img, 0, 0); rc.putImageData(rimg, 0, 0); bc.putImageData(bimg, 0, 0);
  const t = (c, srgb) => { const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(3, 3); tx.anisotropy = 8; if (srgb) tx.colorSpace = THREE.SRGBColorSpace; return tx; };
  return { color: t(col, true), rough: t(rough), bump: t(bump) };
}
function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------- loading the stone ----------------
function loadTwin() {
  const draco = new DRACOLoader();
  draco.setDecoderPath(import.meta.env.BASE_URL + 'draco/');
  const loader = new GLTFLoader(); loader.setDRACOLoader(draco);
  const base = import.meta.env.BASE_URL + 'models/';
  const modelUrl = base + (MOBILE_ASSETS ? 'solid-01-mobile.glb' : 'solid-01.glb');
  const sfx = MOBILE_ASSETS ? '-1k' : '';   // v5.8 fix: the v5.7 rename left '_1k', so phones loaded no colour maps
  const prog = { model: 0, maps: 0 };
  const report = () => setLoadState(prog.model * 0.8 + prog.maps * 0.2);

  // optical maps: R = green potential, G = blue potential; RGB domain = layer direction
  const texLoader = new THREE.TextureLoader();
  const prepare = (tex) => {
    tex.flipY = false; tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 4;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true;
  };
  const tryEnable = () => { if (U.flashMask.value && U.domainMap.value) U.hasMaps.value = true; };
  let mapsDone = 0;
  texLoader.load(base + `solid-01-flash${sfx}.webp`, (tex) => { prepare(tex); U.flashTexelSize.value.set(1 / tex.image.width, 1 / tex.image.height); U.flashMask.value = tex; tryEnable(); prog.maps = ++mapsDone / 2; report(); });
  texLoader.load(base + `solid-01-domain${sfx}.webp`, (tex) => { prepare(tex); U.domainMap.value = tex; tryEnable(); prog.maps = ++mapsDone / 2; report(); });

  loader.load(modelUrl, (gltf) => {
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
    const s = 2.4 / (Math.max(size.x, size.y, size.z) || 1);
    root.position.set(-center.x * s, -center.y * s, -center.z * s); root.scale.setScalar(s);
    root.traverse((child) => {
      if (!child.isMesh) return;
      const old = child.material;
      // The stone's material is rebuilt as a clean physical material so it can carry a thin polished clearcoat.
      const m = new THREE.MeshPhysicalMaterial({
        color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
        map: old.map || null, normalMap: old.normalMap || null,
        roughnessMap: old.roughnessMap || null, metalnessMap: old.metalnessMap || null,
        roughness: old.roughness ?? 0.35, metalness: old.metalness ?? 0.05,
        clearcoat: 0.32, clearcoatRoughness: 0.14, envMapIntensity: 0.75,
        side: THREE.DoubleSide,
      });
      applyOpalShader(m, U, false);
      child.material = m; stoneMaterials.push(m);
      child.castShadow = true; child.receiveShadow = true;
    });
    stoneRoot = root;
    heroGroup.add(root);
    // rest the stone on the plinth: turntable yaw never changes world height
    scene.updateMatrixWorld(true);
    const wb = new THREE.Box3().setFromObject(heroGroup, true);
    baseY = wb.min.y; stoneHeight = wb.max.y - wb.min.y;
    layoutStage();
    loadWire(loader, center, s);
    prog.model = 1; report();
    renderer.compile(scene, camera);
    state.ready = true;
    document.body.classList.add('twin-ready');
  }, (e) => { if (e.total) { prog.model = Math.min(0.99, e.loaded / e.total); report(); } },
  (err) => { console.error(err); setLoadState(1, 'The stone could not be loaded.'); });
}
let stoneHeight = 1.4;

function loadWire(loader, center, s) {
  loader.load(import.meta.env.BASE_URL + 'models/solid-01-wire.glb', (g) => {
    g.scene.traverse((c) => {
      if (!c.isMesh) return;
      wirePick = new THREE.Mesh(c.geometry, new THREE.MeshBasicMaterial({ visible: false }));
      wireLines = new THREE.LineSegments(new THREE.WireframeGeometry(c.geometry), new THREE.LineBasicMaterial({ color: 0xd9bd84, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      for (const o of [wirePick, wireLines]) { o.position.set(-center.x * s, -center.y * s, -center.z * s); o.scale.setScalar(s * 1.004); heroGroup.add(o); }
    });
  });
}

function layoutStage() {
  plinth.position.y = baseY - 0.18 + 0.002;
  blob.position.y = baseY + 0.003; blob.scale.set(3.0, 1.9, 1);
  spill.position.set(0, baseY + 0.12, 0.55);
  spillPool.position.set(0.05, baseY + 0.006, 0.55); spillPool.scale.set(2.6, 1.5, 1);
}

// ---------------- loading state ----------------
const entry = document.getElementById('entry');
const loaderEl = document.getElementById('twin-loader');
function setLoadState(p, msg) {
  const pct = Math.round(p * 100);
  const bar = document.getElementById('entry-progress'); if (bar) bar.style.width = pct + '%';
  const status = document.getElementById('entry-status');
  const text = msg || (p < 1 ? `Bringing the stone into the light, ${pct}%` : 'The stone is ready');
  if (status) status.textContent = text;
  if (loaderEl) { loaderEl.querySelector('span').textContent = text; loaderEl.style.setProperty('--p', p); if (p >= 1) loaderEl.classList.add('done'); }
  if (p >= 1) { entry.classList.add('ready'); }
}

// ---------------- page content ----------------
function bindTwin() {
  document.querySelectorAll('[data-bind]').forEach((el) => {
    const k = el.dataset.bind;
    if (k === 'id') el.textContent = TWIN.id;
    else if (k === 'name') el.textContent = TWIN.name;
    else if (k === 'type') el.textContent = el.closest('.caption-block') ? TWIN.type.toLowerCase() : TWIN.type;
    else if (TWIN.data[k] !== undefined) el.textContent = TWIN.data[k];
  });
  const host = document.getElementById('xrf-bars'); if (!host) return;
  host.innerHTML = '';
  const xrf = TWIN.xrf;
  const fmt = (n) => Math.round(n).toLocaleString('en-AU');
  const pct = (ppm) => (ppm / 10000).toFixed(ppm >= 10000 ? 1 : 2);
  const row = (item, width, val) => {
    const li = document.createElement('li');
    const err = item.sd ? ` ± ${fmt(item.sd)} ppm` : '';
    const label = `${item.name} ${fmt(item.ppm)} ppm${err}`;
    li.tabIndex = 0;
    li.dataset.tip = label;
    li.setAttribute('aria-label', label);
    const bar = width == null ? '' : `<span class="bar"><i data-w="${width.toFixed(1)}"></i></span>`;
    li.innerHTML = `<b>${item.el}</b>${bar}<span class="val">${val}<span class="xrf__err">${err || ' · not detected'}</span></span>`;
    return li;
  };
  const group = (title, items, kind) => {
    const wrap = document.createElement('li');
    wrap.className = 'xrf__group';
    wrap.setAttribute('role', 'presentation');
    const h = document.createElement('p');
    h.className = 'xrf__label';
    h.textContent = title;
    wrap.appendChild(h);
    const ul = document.createElement('ul');
    if (kind === 'major') {
      const max = 100; // weight percent
      for (const it of items) {
        const wt = it.ppm / 10000;
        const val = it.el === 'Al' ? `${fmt(it.ppm)} ppm` : `${pct(it.ppm)}%`;
        ul.appendChild(row(it, (wt / max) * 100, val));
      }
    } else if (kind === 'nd') {
      for (const it of items) ul.appendChild(row(it, null, 'not detected'));
    } else {
      const max = Math.max(...items.map((i) => i.ppm));
      for (const it of items) ul.appendChild(row(it, (it.ppm / max) * 100, `${fmt(it.ppm)} ppm`));
    }
    wrap.appendChild(ul);
    host.appendChild(wrap);
  };
  group('The greater part', xrf.major, 'major');
  group('Also present', xrf.minor, 'minor');
  group('Traces', xrf.trace, 'trace');
  const cap = document.getElementById('xrf-caption');
  if (cap && !TWIN.xrfIsExample) {
    cap.innerHTML = 'Handheld XRF, one spot on this stone. Elements below detection are not shown, and not detected doesn’t mean absent.';
  }
}
bindTwin();

// ---------------- sections → camera, lamp, turntable ----------------
// px/py: where the stone sits on screen (fraction of width/height from centre)
// lampAz/lampEl: the jeweller's lamp, degrees around and above the stone (camera at az 0)
// side: where the stone sits within the 1240px frame (1 right, -1 left); py: vertical offset
const STAGES = {
  hero: { side: 1, py: 0.08, dist: 9.0, yaw: 0.0, lampAz: 30, lampEl: 49 },
  case: { side: 1, py: 0.06, dist: 10.2, yaw: 0.1, lampAz: 40, lampEl: 44 },
  prov: { side: 1, py: 0.06, dist: 10.2, yaw: 0.35, lampAz: 60, lampEl: 40 },
  matrix: { side: -1, py: 0.06, dist: 10.0, yaw: -0.25, lampAz: -60, lampEl: 30 },
  colour: { side: 1, py: 0.06, dist: 12.5, yaw: 0.12, lampAz: 18, lampEl: 52 },
  // v5.8: lit as the real photograph beside it was taken: one light at 45°, turned to the green face
  solid: { side: -1, py: 0.06, dist: 9.6, yaw: -0.2, lampAz: 0, lampEl: 45 },
  hyper: { side: 1, py: 0.06, dist: 10.0, yaw: -0.15, lampAz: -20, lampEl: 58, hyper: 1, xrfK: 1 },
  uv: { side: -1, py: 0.06, dist: 10.0, yaw: 0.2, lampAz: 30, lampEl: 49 },
  uvphotos: { side: 1, py: 0.06, dist: 10.6, yaw: 0.1, lampAz: 30, lampEl: 49 },
  phos: { side: 1, py: 0.06, dist: 10.0, yaw: 0.2, lampAz: 30, lampEl: 49, uv: 1, phos: 1 },
  edge: { side: 1, py: 0.06, dist: 9.2, yaw: 0, lampAz: 38, lampEl: 34, lit: 1.0, spin: 1 },
  theory: { side: 1, py: 0.06, dist: 12.5, yaw: 0.4, lampAz: 40, lampEl: 46 },
  // v6 chapters
  cut: { side: 1, py: 0.06, dist: 9.8, yaw: 0.25, lampAz: 38, lampEl: 40, cut: 1 },
  dive: { side: -1, py: 0.06, dist: 9.6, yaw: -0.2, lampAz: 0, lampEl: 45 },
  light: { side: -1, py: 0.06, dist: 9.4, yaw: -0.1, lampAz: 30, lampEl: 45, userLamp: 1 },
  order: { side: 1, py: 0.06, dist: 12.0, yaw: 0.2, lampAz: 24, lampEl: 50 },
  models: { side: 1, py: 0.06, dist: 10.4, yaw: -0.2, lampAz: 0, lampEl: 45 },
  cert: { side: 1, py: 0.06, dist: 11.2, yaw: 0.05, lampAz: 26, lampEl: 50 },
  treat: { side: 1, py: 0.06, dist: 11.6, yaw: 0.3, lampAz: 30, lampEl: 46 },
  ledger: { side: 1, py: 0.06, dist: 10.6, yaw: 0.05, lampAz: 26, lampEl: 50 },
  cta: { side: -1, py: 0.06, dist: 10.6, yaw: -0.6, lampAz: -40, lampEl: 38 },
};
const sections = [...document.querySelectorAll('[data-stage]')];
const viewerEl = document.getElementById('viewer');
let currentKey = 'hero';
function updateStage() {
  const vh = innerHeight; let best = null, bestD = Infinity;
  const top = smallScreen() ? viewerEl.getBoundingClientRect().bottom : 0;   // phones: the copy reads below the docked stone
  const win = vh - top, mid = top + win / 2;
  for (const s of sections) {
    const r = s.getBoundingClientRect();
    const d = Math.abs(r.top + Math.min(r.height, win) / 2 - mid);
    if (d < bestD) { bestD = d; best = s; }
  }
  currentKey = best?.dataset.stage || 'hero';
  const cs = document.getElementById('cut');
  if (cs) { const r = cs.getBoundingClientRect(); state.cutP = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.2))); }
  const act = best?.dataset.act || null;
  if (act !== state.act) { state.act = act; document.querySelectorAll('.rail a').forEach((a) => a.classList.toggle('is-on', a.dataset.act === act)); }
  state.scroll = scrollY / Math.max(1, document.documentElement.scrollHeight - vh);
}
addEventListener('scroll', updateStage, { passive: true });
updateStage();

function targetFor(key) {
  const t = { wire: 0, xrfK: 0, uv: 0, hyper: 0, phos: 0, treat: 0, lit: 1, cut: 0, ...STAGES[key] };
  if (t.userLamp) { t.lampAz = state.userLamp.az; t.lampEl = state.userLamp.el; }
  // "Authenticate": the chosen way of seeing
  if (key === 'models' && state.model === 'hyper') { t.hyper = 1; t.xrfK = 1; }
  // light buttons: the 45° LED matches the photograph of this stone (one light at 45°, turned to the green face)
  if (state.light === 'led' && !t.userLamp) { t.lampAz = 0; t.lampEl = 45; if (key === 'hero' || key === 'models') t.yaw = -0.2; }
  // hard matrix demo: scrolling through the chapter turns an edge past the lamp
  // keep the stone inside the centred frame: a quarter of the frame width from centre
  const w = innerWidth, frame = Math.min(1240, w) - 2 * Math.min(64, Math.max(20, w * 0.04));
  t.px = (t.side * frame * 0.26) / w;
  if (smallScreen()) { t.px = 0; t.py = 0.05; t.dist = Math.min(9.6, Math.max(7.6, (t.dist || 9) * 0.84)); }   // the docked stone: centred, never under copy
  if (state.view) { t.yaw = state.viewYaw; t.lampAz = state.viewLamp.az; t.lampEl = state.viewLamp.el; }
  return t;
}

function resize() {
  const w = cssW(), h = cssH();
  if (!webglOK) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);

// reveal-on-scroll (headlines pull focus from a soft blur)
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    e.target.classList.add('in');
    e.target.querySelector('.chapter__copy')?.classList.add('in');
    e.target.querySelectorAll('.xrf__bars i').forEach((b) => (b.style.width = b.dataset.w + '%'));
    io.unobserve(e.target);
  }
}, { threshold: 0.2 });
document.querySelectorAll('.chapter').forEach((s) => { s.querySelector('.chapter__copy')?.classList.add('reveal'); io.observe(s); });

// ---------------- interaction: turntable drag with inertia ----------------
let lastX = 0, lastT = 0, pid = null;
const canvasXY = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => {
  if (micro.open) { microPointerDown(e); return; }
  if (torch.on && e.pointerType !== 'mouse') { torch.drag = e.pointerId; [torch.x, torch.y] = canvasXY(e); torch.placed = true; canvas.setPointerCapture(e.pointerId); return; }
  state.dragging = true; pid = e.pointerId; lastX = e.clientX; lastT = performance.now(); state.yawVel = 0; canvas.setPointerCapture(pid); state.loupe.visible = false;
});
canvas.addEventListener('pointermove', (e) => {
  state.loupe.x = e.clientX; state.loupe.y = e.clientY;
  if (micro.open) { microPointerMove(e); return; }
  if (torch.on && (e.pointerType === 'mouse' || torch.drag === e.pointerId)) { [torch.x, torch.y] = canvasXY(e); torch.placed = true; }
  if (torch.drag === e.pointerId) return;
  if (!state.dragging) return;
  const now = performance.now(); const dt = Math.max(1, now - lastT) / 1000;
  const dYaw = (e.clientX - lastX) * 0.0065;
  state.yawDrag += dYaw; state.yawVel = damp(state.yawVel, dYaw / dt, 18, dt);
  lastX = e.clientX; lastT = now;
});
const endDrag = (e) => {
  if (e && micro.ptrs.has(e.pointerId)) { micro.ptrs.delete(e.pointerId); micro.pinch0 = 0; return; }
  if (e && torch.drag === e.pointerId) { torch.drag = null; return; }
  state.dragging = false; if (pid !== null) try { canvas.releasePointerCapture(pid); } catch {} pid = null;
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => { state.loupe.visible = false; });
canvas.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') state.yawVel -= 2.2; else if (e.key === 'ArrowRight') state.yawVel += 2.2; else return;
  e.preventDefault();
});

// ---------------- views (palette) ----------------
const lampDir = (az, el) => {
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
};
const lobe = (c) => 0.15 * c ** 10 + 0.30 * c ** 30 + 0.55 * c ** 80;
const heroQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(HERO_POSE_DEG.pitch), THREE.MathUtils.degToRad(HERO_POSE_DEG.yaw), THREE.MathUtils.degToRad(HERO_POSE_DEG.roll)));
const gLocal = new THREE.Vector3(...GREEN_LOCAL).normalize(), bLocal = new THREE.Vector3(...BLUE_LOCAL).normalize();
function flashFor(normalLocal, yaw, L, V) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(heroQuat);
  const n = normalLocal.clone().applyQuaternion(q);
  const H = L.clone().add(V).normalize();
  return lobe(Math.max(0, n.dot(H))) * Math.max(0, n.dot(L)) * OPAL_FLASH_GAIN;
}
function setView(v) {
  if (!v) { state.view = null; return; }
  if (v.solve) {
    // search turntable angle + lamp for the strongest response of that domain
    const V = new THREE.Vector3(0, Math.sin(0.2), Math.cos(0.2)).normalize();
    let best = { s: -1 };
    for (let yi = -24; yi <= 24; yi++) for (let az = -90; az <= 90; az += 6) for (let el = 15; el <= 75; el += 6) {
      const yaw = yi * 0.05, L = lampDir(az, el);
      const s = flashFor(v.solve === 'green' ? gLocal : bLocal, yaw, L, V) - (v.solve === 'blue' ? 0.6 * flashFor(gLocal, yaw, L, V) : 0) - Math.abs(yaw) * 0.01;
      if (s > best.s) best = { s, yaw, az, el };
    }
    state.viewYaw = best.yaw; state.viewLamp = { az: best.az, el: best.el };
  } else { state.viewYaw = v.yaw; state.viewLamp = { az: v.lampAz, el: v.lampEl }; }
  state.view = v.key; state.yawDrag = 0; state.yawVel = 0;
}
// scrolling releases a palette view
addEventListener('wheel', () => { if (state.view) state.view = null; }, { passive: true });
addEventListener('touchmove', () => { if (state.view) state.view = null; }, { passive: true });

// ---------------- light stages: real media slots ----------------
const bandNm = document.getElementById('band-nm'), bandMark = document.getElementById('band-mark');
for (const fig of document.querySelectorAll('.media-slot')) {
  const src = MEDIA[fig.dataset.media];
  if (!src) continue;
  const el = fig.querySelector('img, video');
  el.src = src; if (el.tagName === 'VIDEO' && MEDIA.afterglowPoster) el.poster = MEDIA.afterglowPoster;
  fig.hidden = false;
  const copy = fig.closest('.chapter__copy');
  copy?.querySelector('[data-visualisation]')?.remove();
  copy?.querySelector('[data-real]')?.removeAttribute('hidden');
}
for (const pair of document.querySelectorAll('[data-media-pair]')) {
  if ([...pair.querySelectorAll('.media-slot')].every((f) => MEDIA[f.dataset.media])) pair.hidden = false;
}
document.getElementById('replay-glow')?.addEventListener('click', () => { setLight('uv'); setTimeout(() => setLight('glow'), reduced ? 900 : 2200); });

// ---------------- loupe ----------------
const loupeEl = document.getElementById('loupe');
const loupeCam = new THREE.PerspectiveCamera(2.6, 1, 0.1, 60);   // 26° / 10 ≈ 10× magnification
const raycaster = new THREE.Raycaster();
let maskScene, maskCam, maskMesh;
if (webglOK) {
  maskScene = new THREE.Scene(); maskCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  maskMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uCol: { value: BG.clone() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 uCol; varying vec2 vUv;\nvoid main(){ if (length(vUv - 0.5) > 0.5) discard; gl_FragColor = vec4(uCol, 1.0);\n#include <colorspace_fragment>\n}',
    depthTest: false, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  }));
  maskScene.add(maskMesh);
}
function setStencilTest(on) {
  scene.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) { m.stencilWrite = on; m.stencilRef = 1; m.stencilFunc = on ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc; m.stencilZPass = THREE.KeepStencilOp; }
  });
}
const pointerNDC = new THREE.Vector2();
function updateLoupeHit() {
  if (!state.loupe.on || !wirePick || state.dragging || state.uv > 0.5 || state.hyper > 0.5 || smallScreen() || torch.mode > 0.05 || micro.open || micro.zs > 0.01) return false;
  const r = canvas.getBoundingClientRect();
  pointerNDC.set(((state.loupe.x - r.left) / r.width) * 2 - 1, -((state.loupe.y - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointerNDC, camera);
  const hit = raycaster.intersectObject(wirePick, false)[0];
  if (!hit) return false;
  state.loupe.hit.copy(hit.point);
  return true;
}
function renderLoupe() {
  const size = 240, dpr = renderer.getPixelRatio();
  const x = state.loupe.x - size / 2, y = cssH() - state.loupe.y - size / 2;
  loupeCam.position.copy(camera.position);
  loupeCam.lookAt(state.loupe.hit);
  loupeCam.aspect = 1; loupeCam.updateProjectionMatrix();
  renderer.setScissorTest(true);
  renderer.setScissor(x, y, size, size); renderer.setViewport(x, y, size, size);
  renderer.clearStencil(); renderer.clearDepth();
  renderer.render(maskScene, maskCam);          // fills the disc with background, stencil = 1
  const bg = scene.background; scene.background = null;
  setStencilTest(true);
  renderer.render(scene, loupeCam);
  setStencilTest(false);
  scene.background = bg;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, cssW(), cssH());
  void dpr;
}

// ---------------- render loop ----------------
const DT_CAP = params.has('stills') ? 4 : 0.25;   // stills: slow software renderers settle in a few frames
const tmpV = new THREE.Vector3();
let last = performance.now(), time = 0;
const look = new THREE.Vector3();
function frame(now = performance.now()) {
  const dt = Math.min((now - last) / 1000, DT_CAP); last = now; time += dt;
  lenis?.raf(now);
  if (webglOK) {
    updateStage();
    let T = targetFor(currentKey);
    if (micro.open || micro.zs > 0.002) { T = { ...(micro.frozenT || T) }; T.px = 0; T.py = smallScreen() ? T.py : 0; }
    const k = reduced ? 1e6 : 2.6;   // shared response for camera, lamp and turntable
    state.scrollSmooth = damp(state.scrollSmooth, state.scroll, reduced ? 1e6 : 4, dt);
    state.px = damp(state.px, T.px, k, dt); state.py = damp(state.py, T.py, k, dt); state.dist = damp(state.dist, T.dist, k, dt);
    state.wire = damp(state.wire, T.wire, k, dt); state.xrfK = damp(state.xrfK, T.xrfK, k, dt);
    state.uvTarget = T.uv; state.hyper = damp(state.hyper, T.hyper, reduced ? 1e6 : 2.4, dt);
    state.phosMode = damp(state.phosMode, T.phos, reduced ? 1e6 : 4, dt); state.treat = damp(state.treat, T.treat, reduced ? 1e6 : 1.6, dt);
    state.lit = damp(state.lit, T.lit, reduced ? 1e6 : 2.2, dt);
    state.cut = damp(state.cut ?? 0, T.cut, reduced ? 1e6 : 3, dt);
    state.dayK = damp(state.dayK, state.light === 'day' ? 1 : 0, reduced ? 1e6 : 3, dt);
    state.ledK = damp(state.ledK, state.light === 'led' ? 1 : 0, reduced ? 1e6 : 3, dt);
    // SOLID wordmark: a faint opal flash that follows scroll speed
    if (!reduced) {
      const sy = scrollY, v = Math.abs(sy - state.lastY) / Math.max(dt, 1 / 120); state.lastY = sy;
      state.flash = damp(state.flash, Math.min(1, v / 1400), v / 1400 > state.flash ? 9 : 1.6, dt);
      const f = state.flash < 0.004 ? 0 : state.flash;
      if (Math.abs(f - (state.flashShown ?? -1)) > 0.004 || f === 0 && state.flashShown !== 0) {
        state.flashShown = f; const rs = document.documentElement.style;
        rs.setProperty('--solid-flash', f.toFixed(3)); rs.setProperty('--solid-hue', ((sy * 0.12) % 360).toFixed(0));
      }
    }
    // afterglow: the UV torch cuts out on arrival, then the glow decays
    if (T.phos > 0.5 && !state.phosOn) { state.phosOn = true; state.phosT0 = time; }
    if (T.phos < 0.5) state.phosOn = false;
    const phosLevel = reduced ? 0.55 : Math.max(0.05, Math.exp(-Math.max(0, time - state.phosT0 - 0.6) / 3.2));
    // hyperspectral: sweep through the bands while the stage is active
    if (state.hyper > 0.02) state.band = reduced ? 0.42 : 0.5 + 0.5 * Math.sin(time * 0.45 - 1.2);
    U.hyper.value = state.hyper; U.band.value = state.band; U.treat.value = state.treat;
    U.phosMode.value = state.phosMode; U.phosLevel.value = phosLevel;
    if (state.hyper > 0.02 && bandNm) { const nm = Math.round(400 + state.band * 600); if (nm !== state.nmShown) { state.nmShown = nm; bandNm.textContent = nm; bandMark.style.left = (state.band * 100) + '%'; } }
    state.uv = damp(state.uv, state.uvTarget, reduced ? 1e6 : 3.2, dt);

    // turntable: section yaw + gentle scroll swing + inertial drag that spins down
    const frozen = micro.open || micro.zs > 0.002;
    if (!frozen) {
      if (!state.dragging) { state.yawDrag += state.yawVel * dt; state.yawVel *= Math.exp(-2.4 * dt); }
      state.yawTarget = T.yaw + (reduced || state.view ? 0 : Math.sin(state.scrollSmooth * Math.PI * 3) * 0.18);
      state.yawBase = state.yawBase === undefined ? state.yawTarget : damp(state.yawBase, state.yawTarget, k, dt);
      pivot.rotation.y = state.yawBase + state.yawDrag + (reduced ? 0 : Math.sin(time * 0.25) * 0.025);
    }

    // jeweller's lamp: one key light sweeping round the stone
    state.lampAz = state.lampAz === undefined ? T.lampAz : damp(state.lampAz, T.lampAz + (reduced || state.view || frozen ? 0 : Math.sin(time * 0.35) * 4), k * 0.8, dt);
    state.lampEl = state.lampEl === undefined ? T.lampEl : damp(state.lampEl, T.lampEl, k * 0.8, dt);
    const L = lampDir(state.lampAz, state.lampEl);
    const uvK = state.uv;
    keyLight.position.copy(L).multiplyScalar(7.07).add(new THREE.Vector3(0, baseY + stoneHeight * 0.5, 0));
    keyLight.target.position.set(0, baseY + stoneHeight * 0.5, 0);
    updateTorch(dt);
    const tk = torch.mode;
    // Daylight: a broad, soft room light; 45° LED: one hard light in a darker room, as photographed
    const lightMix = (1 - 0.12 * state.dayK) * (1 + 0.12 * state.ledK);
    keyLight.intensity = KEY_LIGHT_INTENSITY * lightMix * (0.45 + 0.55 * state.lit) * (1 - uvK * (0.82 + 0.18 * state.phosMode)) * (1 - 0.9 * tk);
    keyLight.color.setRGB(1 - uvK * 0.55, 0.98 - uvK * 0.75, 0.96 + uvK * 0.04);
    U.keyLightDir.value.copy(L);
    U.keyLightStrength.value = (1 - uvK) * state.lit * (state.ready ? 1 : 0);
    U.uv.value = uvK;
    scene.environmentIntensity = 0.38 * (1 + 0.55 * state.dayK - 0.45 * state.ledK) * (0.5 + 0.5 * state.lit) * (1 - uvK * 0.9) * (1 - 0.9 * tk);
    scene.background.copy(BG).lerp(BG_UV, Math.max(uvK * (1 - 0.6 * state.phosMode), tk * 0.8)); scene.fog.color.copy(scene.background);
    scene.fog.near = state.dist + 1.2; scene.fog.far = state.dist + 7.5; // fog only swallows the far edge of the plinth
    maskMesh.material.uniforms.uCol.value.copy(scene.background);

    // camera framed with a view offset so geometry never moves to make room for text
    const focusY = baseY + stoneHeight * 0.5;
    const camEl = 0.2;
    camera.position.set(0, focusY + Math.sin(camEl) * state.dist, Math.cos(camEl) * state.dist);
    look.set(0, focusY, 0); camera.lookAt(look);
    const w = cssW(), h = cssH();
    camera.setViewOffset(w, h, -state.px * w, state.py * h, w, h);
    updateMicroCamera(dt, focusY);
    // desktop: the tools sit under the stone, wherever it is in the frame
    if (!smallScreen()) { const vx = (0.5 + state.px) * 100; if (Math.abs(vx - (state.vx ?? -1)) > 0.05) { state.vx = vx; viewerEl.style.left = vx.toFixed(2) + '%'; } }
    else if (state.vx !== undefined) { state.vx = undefined; viewerEl.style.left = ''; }

    // flash estimate from representative domain normals → coloured spill on the plinth
    const V = tmpV.copy(camera.position).sub(look).normalize();
    const g = flashFor(gLocal, pivot.rotation.y, L, V) / OPAL_FLASH_GAIN, b = flashFor(bLocal, pivot.rotation.y, L, V) / OPAL_FLASH_GAIN;
    spill.color.setRGB(0.15 * g + 0.25 * b + 0.3 * uvK, 0.95 * g + 0.45 * b + 0.9 * uvK, 0.45 * g + 1.0 * b + 0.55 * uvK);
    spill.intensity = 0;
    spillPool.material.color.copy(spill.color).multiplyScalar(0.55);
    spillPool.material.opacity = state.ready ? Math.min(0.55, (g + b) * 0.7 + uvK * 0.35 + 0.08) * Math.min(1, state.lit * 2.4) * (1 - tk) : 0;

    if (wireLines) { wireLines.material.opacity = state.wire * 0.32; wireLines.visible = state.wire > 0.01; }
    xrfRing.material.opacity = state.xrfK * 0.9; xrfRing.visible = state.xrfK > 0.01;
    xrfRing.position.y = focusY + Math.sin(time * 1.2) * stoneHeight * 0.42;
    xrfRing.scale.set(1.32, 0.78, 1);
    if (blade) {
      const on = state.cut > 0.01; blade.visible = on;
      if (on) {
        const p = reduced ? 0.5 : state.cutP;
        const n = new THREE.Vector3(Math.sin(blade.rotation.y), 0, Math.cos(blade.rotation.y));
        blade.position.set(0, focusY + 1.05, 0).addScaledVector(n, -2.6 + p * 5.2);
        if (!reduced) blade.userData.disc.rotation.z -= dt * 5;
        blade.userData.mats[0].opacity = 0.62 * state.cut; blade.userData.mats[1].opacity = 0.9 * state.cut;
      }
    }

    renderer.autoClear = true;
    const semA = micro.alpha;
    if (semA < 0.999) renderer.render(scene, camera);
    if (semA > 0.001) {
      const dpr = renderer.getPixelRatio();
      micro.sem.U.uRes.value.set(w * dpr, h * dpr);
      micro.sem.U.uNmPerPx.value = micro.nmPerCss / dpr;
      micro.sem.U.uPan.value.copy(micro.pan);
      micro.sem.U.uAlpha.value = semA; micro.sem.U.uTime.value = reduced ? 0 : time;
      micro.sem.U.uG.value = micro.g; micro.sem.U.uB.value = micro.b; micro.sem.U.uTint.value = micro.tint;
      renderer.autoClear = semA >= 0.999;
      renderer.render(micro.sem.scene, micro.sem.cam);
      renderer.autoClear = true;
    }

    const showLoupe = state.ready && updateLoupeHit() && state.loupe.visible !== false;
    state.loupe.active = damp(state.loupe.active, showLoupe ? 1 : 0, 14, dt);
    if (showLoupe) { renderer.autoClear = false; renderLoupe(); renderer.autoClear = true; }
    if (loupeEl) {
      loupeEl.style.transform = `translate(${state.loupe.x}px, ${state.loupe.y}px)`;
      loupeEl.style.opacity = showLoupe ? 1 : 0;
    }
  }
  requestAnimationFrame(frame);
}
canvas.addEventListener('pointerenter', () => { state.loupe.visible = true; });
canvas.addEventListener('pointermove', () => { if (!state.dragging) state.loupe.visible = true; });
requestAnimationFrame(frame);

// ---------------- entry gate ----------------
const skipIntro = reduced || params.has('skipintro') || sessionStorage.getItem('app-entered') === '1';
function enter() {
  state.entered = true;
  sessionStorage.setItem('app-entered', '1');
  if (entry.hidden) return;
  entry.classList.add('out');
  document.documentElement.classList.remove('locked');
  lenis?.start();
  setTimeout(() => { entry.hidden = true; }, reduced ? 0 : 1100);
}
if (skipIntro) { state.entered = true; }
else {
  entry.hidden = false; document.documentElement.classList.add('locked'); lenis?.stop();
  document.getElementById('entry-enter').addEventListener('click', enter);
  document.getElementById('entry-skip').addEventListener('click', enter);
  entry.addEventListener('keydown', (e) => { if (e.key === 'Escape') enter(); });
  setTimeout(() => document.getElementById('entry-enter').focus(), 50);
}

// ---------------- ⌘K palette ----------------
const dlg = document.getElementById('palette');
const input = document.getElementById('palette-input');
const list = document.getElementById('palette-list');
const SECTIONS = [
  ['top', 'Opening', 'ERA, Opal under new light'],
  ['explore', '01 Explore', 'UV fluorescence as a guide to the opal level'], ['provenance', 'Provenance in Andamooka', 'Why it matters'],
  ['matrix', 'Matrix opal', 'Hard matrix and rainbow matrix'], ['uv', 'The opal level glows red', '275 nm and 254 nm'],
  ['opal-level', 'The opal level under 275 nm', 'Real photographs'], ['same-path', 'A separate stone: uranium', 'Green under UV, 229 ppm'],
  ['recover', '02 Recover', 'Portable XRF, UV fluorescence, imaging'], ['cut', 'A blade through the stone', 'Host-rock grains'],
  ['dive', 'The dive', 'Down to a single sphere, with a scale bar'], ['colour', 'Colour from order', 'Sphere size and colour'],
  ['light', 'Move the light', 'Drag the lamp'], ['order', 'Order, and potch', 'Disturb the spheres'], ['lingers', 'Light that lingers', 'Phosphorescence'],
  ['authenticate', '03 Authenticate', 'One stone, multiple models of observation'], ['hyperspectral', 'Hyperspectral and XRF', 'Colour beyond colour'],
  ['certificate', 'Digital certificate', 'From specimen to certificate'], ['story', 'Part of its story', 'A treated stone, before and after'],
  ['theories', 'Working theories and references', 'Go deeper'], ['ledger', 'TeraGlo', 'Scientific partner'],
  ['contact', 'Every place has a story', 'info@australianprovenanceproject.com.au'],
];
let items = [], sel = 0;
function buildItems(q = '') {
  q = q.trim().toLowerCase();
  const m = (s) => !q || s.toLowerCase().includes(q);
  const views = VIEWS.map((v) => ({ kind: 'view', v, label: v.label, sub: v.sub })).filter((x) => m(x.label + x.sub));
  const tools = [
    { kind: 'tool', id: 'uv', label: torch.on ? 'Switch the UV torch off' : 'Switch the UV torch on', sub: '365 nm, then watch the afterglow' },
    { kind: 'tool', id: 'micro', label: 'Zoom to a sphere', sub: 'Down to the silica spheres that make the colour' },
    ...(finePointer ? [{ kind: 'tool', id: 'loupe', label: state.loupe.on ? 'Hide the loupe' : 'Show the loupe', sub: 'Ten times magnification under the cursor' }] : []),
  ].filter((x) => m(x.label + x.sub));
  const secs = SECTIONS.map(([id, label, sub]) => ({ kind: 'sec', id, label, sub })).filter((x) => m(x.label + x.sub));
  items = [...views, ...tools, ...secs]; sel = 0;
  list.innerHTML = '';
  if (!items.length) { list.innerHTML = '<li class="palette__empty">Nothing matches.</li>'; return; }
  let idx = 0;
  const group = (title, arr) => {
    if (!arr.length) return;
    const g = document.createElement('li'); g.className = 'palette__group'; g.textContent = title; g.setAttribute('role', 'presentation'); list.appendChild(g);
    for (const it of arr) {
      const li = document.createElement('li');
      const current = it.kind === 'view' && state.view === it.v.key;
      li.className = 'palette__item' + (current ? ' is-current' : '');
      li.id = `pi-${idx}`; li.setAttribute('role', 'option'); li.dataset.idx = idx;
      const lead = it.kind === 'view' ? '<span class="palette__swatch palette__swatch--twin"></span>' : it.kind === 'tool' ? `<span class="palette__swatch palette__swatch--${it.id}"></span>` : '<span class="palette__rule"></span>';
      const meta = it.kind === 'view' ? (current ? 'Viewing' : 'View') : it.kind === 'tool' ? 'Toggle' : 'Go to';
      li.innerHTML = `${lead}<span class="palette__label"><strong>${it.label}</strong><small>${it.sub}</small></span><span class="palette__meta">${meta}</span>`;
      li.addEventListener('click', () => choose(+li.dataset.idx));
      li.addEventListener('mousemove', () => highlight(+li.dataset.idx));
      list.appendChild(li); idx++;
    }
  };
  group('Views of the SOLID', views); group('Lens', tools); group('Chapters', secs);
  highlight(0);
}
function highlight(i) {
  sel = i;
  list.querySelectorAll('.palette__item').forEach((el) => el.setAttribute('aria-selected', String(+el.dataset.idx === i)));
  const el = document.getElementById(`pi-${i}`);
  if (el) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
}
function choose(i) {
  const it = items[i]; if (!it) return;
  dlg.close();
  if (it.kind === 'view') { scrollToEl(document.getElementById('top')); setTimeout(() => setView(it.v), lenis ? 50 : 0); }
  else if (it.kind === 'tool' && it.id === 'uv') { setTorch(!torch.on); }
  else if (it.kind === 'tool' && it.id === 'micro') { openMicro(); }
  else if (it.kind === 'tool') { state.loupe.on = !state.loupe.on; }
  else scrollToEl(document.getElementById(it.id));
}
function openPalette() { if (dlg.open) return; buildItems(''); input.value = ''; dlg.showModal(); input.focus(); lenis?.stop(); }
dlg.addEventListener('close', () => lenis?.start());
document.getElementById('palette-open').addEventListener('click', openPalette);
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dlg.open ? dlg.close() : openPalette(); }
});
input.addEventListener('input', () => buildItems(input.value));
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); highlight(Math.min(items.length - 1, sel + 1)); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(Math.max(0, sel - 1)); }
  else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
});
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

// ---------------- v5.8: hand-held 365 nm UV torch ----------------
// A visualisation. The torch spot shows its visible violet spill; the stone's response and the
// afterglow use the green measured from our photograph of this stone, fading over about five seconds
// once the torch is off (as photographed). Nothing here attributes the glow to any element.
const uvBtn = document.getElementById('uv-torch');
const statusEl = document.getElementById('viewer-status');
const torch = { on: false, mode: 0, onK: 0, x: 0, y: 0, placed: false, drag: null, charge: 0, chargeAtOff: 0, tOff: -99, glow: 0, statusUntil: 0 };
function setStatus(text, secs = 0) {
  if (!statusEl) return;
  statusEl.textContent = text; statusEl.classList.toggle('is-on', !!text);
  torch.statusUntil = secs ? performance.now() + secs * 1000 : 0;
}
function centreSpot() {
  if (!camera) return;
  const v = new THREE.Vector3(0, baseY + stoneHeight * 0.5, 0).project(camera);
  torch.x = (v.x * 0.5 + 0.5) * cssW(); torch.y = (-v.y * 0.5 + 0.5) * cssH();
}
function setTorch(on) {
  if (on === torch.on) return;
  torch.on = on;
  uvBtn?.setAttribute('aria-pressed', String(on));
  document.documentElement.classList.toggle('is-torch', on);
  canvas.style.touchAction = on || micro.open ? 'none' : '';
  if (on) {
    if (micro.open) closeMicro();
    if (!torch.placed || !finePointer) centreSpot();
    setStatus(finePointer ? 'Torch on. Move the spot across the stone. Switch it off to see the afterglow.' : 'Torch on. Drag the spot across the stone. Switch it off to see the afterglow.');
  } else {
    torch.tOff = performance.now() / 1000; torch.chargeAtOff = torch.charge; torch.drag = null;
    setStatus('Torch off. The afterglow, shaded to match our photograph of this stone.', 6.5);
  }
}
// tap to toggle; press and hold to light it only while held
if (uvBtn) {
  let downAt = 0, wasOn = false;
  uvBtn.addEventListener('pointerdown', (e) => { if (e.button > 0) return; downAt = performance.now(); wasOn = torch.on; if (!torch.on) setTorch(true); });
  uvBtn.addEventListener('pointerup', () => {
    if (!downAt) return;
    const held = performance.now() - downAt; downAt = 0;
    if (wasOn || held > 450) setTorch(false);
  });
  uvBtn.addEventListener('pointercancel', () => { downAt = 0; });
  uvBtn.addEventListener('click', (e) => { if (e.detail === 0) setTorch(!torch.on); });   // keyboard
  uvBtn.addEventListener('contextmenu', (e) => e.preventDefault());
}
function updateTorch(dt) {
  if (torch.on) torch.charge = 1 - (1 - torch.charge) * Math.exp(-dt / 1.2);
  torch.glow = torch.on ? 0 : torch.chargeAtOff * Math.exp(-Math.max(0, performance.now() / 1000 - torch.tOff) / 1.6);   // wall-clock, ~5 s as photographed
  if (!torch.on && torch.glow < 0.01) torch.charge = 0;
  torch.onK = damp(torch.onK, torch.on ? 1 : 0, reduced ? 1e6 : 14, dt);
  const want = torch.on || torch.glow > 0.015 ? 1 : 0;
  torch.mode = damp(torch.mode, want, reduced ? 1e6 : (want ? 10 : 2.5), dt);
  if (torch.mode < 0.002) torch.mode = 0;
  const dpr = renderer.getPixelRatio();
  U.torchMode.value = torch.mode; U.torchOn.value = torch.onK; U.glow.value = torch.glow;
  U.torchR.value = (smallScreen() ? 70 : 140) * dpr;
  U.torchPx.value.set(torch.x * dpr, (cssH() - torch.y) * dpr);
  if (torch.statusUntil && performance.now() > torch.statusUntil) setStatus('');
  uvBtn?.classList.toggle('is-invite', !torch.on && ['uv', 'phos'].includes(currentKey));
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && torch.on) setTorch(false); });

// ---------------- v5.8: "Look closer" (illustration of the silica spheres) ----------------
const microEl = document.getElementById('micro');
const microBtn = document.getElementById('look-closer');
const microZoom = document.getElementById('micro-zoom');
const microRange = document.getElementById('micro-range');
const microBar = document.getElementById('micro-bar'), microBarLabel = document.getElementById('micro-bar-label');
const microHere = document.getElementById('micro-here');
const micro = {
  open: false, zt: 0, zs: 0, alpha: 0, nmPerCss: 40, pan: new THREE.Vector2(), g: 0.6, b: 0.2,
  focusLocal: null, frozenT: null, ptrs: new Map(), pinch0: 0, sem: webglOK ? createMicroscope() : null,
};
// the twin's own play-of-colour map (R = green, G = blue), read once for the spot being looked at
let flashPx = null;
(() => {
  const img = new Image(); img.decoding = 'async';
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    flashPx = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
  };
  img.src = import.meta.env.BASE_URL + 'models/solid-01-flash-1k.webp';
})();
function flashAt(uv) {
  if (!flashPx || !uv) return null;
  const x = Math.min(flashPx.w - 1, Math.max(0, Math.round(uv.x * (flashPx.w - 1))));
  const y = Math.min(flashPx.h - 1, Math.max(0, Math.round(uv.y * (flashPx.h - 1))));
  let r = 0, gg = 0, n = 0;
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const xx = Math.min(flashPx.w - 1, Math.max(0, x + i * 2)), yy = Math.min(flashPx.h - 1, Math.max(0, y + j * 2));
    const o = (yy * flashPx.w + xx) * 4; r += flashPx.d[o]; gg += flashPx.d[o + 1]; n++;
  }
  return { g: r / n / 255, b: gg / n / 255 };
}
function pickFocus() {
  // look where the twin shows the most play of colour, among points across the visible stone
  if (!stoneRoot) return;
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  const c = new THREE.Vector3(0, baseY + stoneHeight * 0.5, 0).project(camera);
  let best = null;
  for (let j = -1; j <= 1; j++) for (let i = -2; i <= 2; i++) {
    ndc.set(c.x + i * 0.07 * (cssH() / cssW()) * 1.6, c.y + j * 0.07);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(stoneRoot, true)[0];
    if (!hit) continue;
    const f = flashAt(hit.uv) || { g: 0.5, b: 0.2 };
    const score = f.g + f.b - Math.hypot(i, j) * 0.02;
    if (!best || score > best.score) best = { score, point: hit.point.clone(), ...f };
  }
  if (!best) return;
  micro.focusLocal = heroGroup.worldToLocal(best.point);
  micro.g = best.g; micro.b = best.b;
}
function describeSpot() {
  const g = micro.g, b = micro.b;
  const where = g + b < 0.15 ? 'little play of colour here: mostly jumbled spheres, as in potch' :
    g > b * 1.3 ? 'mostly green play of colour' : b > g * 1.3 ? 'mostly blue play of colour' : 'green and blue play of colour';
  return `Where we’re looking, the twin shows ${where}. The mix of domains drawn here follows it.`;
}
function openMicro() {
  if (micro.open || !webglOK || !state.ready) return;
  if (torch.on) setTorch(false);
  micro.frozenT = targetFor(currentKey);
  pickFocus();
  micro.open = true; micro.pan.set(0, 0); micro.zt = 0.74;
  if (reduced) micro.zs = micro.zt;
  microEl.hidden = false; microZoom.hidden = false;
  microBtn?.setAttribute('aria-pressed', 'true');
  document.documentElement.classList.add('is-micro');
  canvas.style.touchAction = 'none';
  if (!smallScreen()) lenis?.stop();
  if (microHere) microHere.textContent = describeSpot();
  setStatus(smallScreen() ? 'Pinch or use the slider to zoom. Rows of spheres about 190 nm across send back blue; about 225 nm, green.' : '');
  microRange?.focus({ preventScroll: true });
}
function closeMicro() {
  if (!micro.open) return;
  micro.open = false; micro.zt = 0; micro.ptrs.clear();
  if (reduced) micro.zs = 0;
  microZoom.hidden = true; microBtn?.setAttribute('aria-pressed', 'false');
  document.documentElement.classList.remove('is-micro');
  canvas.style.touchAction = torch.on ? 'none' : '';
  lenis?.start(); setStatus('');
  microBtn?.focus({ preventScroll: true });
}
microBtn?.addEventListener('click', () => (micro.open ? closeMicro() : openMicro()));
const dockBtn = document.getElementById('dock-toggle');
dockBtn?.addEventListener('click', () => {
  const small = document.documentElement.classList.toggle('dock-small');
  dockBtn.setAttribute('aria-pressed', String(small));
  dockBtn.querySelector('.vbtn__txt').textContent = small ? 'Bigger stone' : 'Smaller stone';
});
document.getElementById('micro-close')?.addEventListener('click', closeMicro);
const nudge = (d) => { micro.zt = Math.min(1, Math.max(0, micro.zt + d)); if (reduced) micro.zs = micro.zt; };
document.getElementById('micro-in')?.addEventListener('click', () => nudge(0.08));
document.getElementById('micro-out')?.addEventListener('click', () => nudge(-0.08));
microRange?.addEventListener('pointerdown', () => { micro.rangeDrag = true; });
addEventListener('pointerup', () => { micro.rangeDrag = false; });
microRange?.addEventListener('input', () => { micro.zt = +microRange.value / 1000; if (reduced) micro.zs = micro.zt; });
addEventListener('keydown', (e) => {
  if (!micro.open) return;
  if (e.key === 'Escape') closeMicro();
  else if (e.key === '+' || e.key === '=') nudge(0.06);
  else if (e.key === '-') nudge(-0.06);
});
canvas.addEventListener('wheel', (e) => {
  if (!micro.open) return;
  e.preventDefault(); e.stopPropagation();
  nudge(-e.deltaY * 0.0011);
}, { passive: false });
function microPointerDown(e) {
  micro.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  micro.pinch0 = 0;
}
function microPointerMove(e) {
  const p = micro.ptrs.get(e.pointerId); if (!p) return;
  const prev = { x: p.x, y: p.y }; p.x = e.clientX; p.y = e.clientY;
  if (micro.ptrs.size >= 2) {
    const [a, b] = [...micro.ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (micro.pinch0) nudge(Math.log(d / micro.pinch0) * 0.42);
    micro.pinch0 = d;
  } else if (micro.alpha > 0.2) {
    micro.pan.x -= (p.x - prev.x) * micro.nmPerCss;
    micro.pan.y += (p.y - prev.y) * micro.nmPerCss;
  }
}
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const focusW = new THREE.Vector3();
function updateMicroCamera(dt, focusY) {
  micro.zs = damp(micro.zs, micro.zt, reduced ? 1e6 : (micro.open ? 1.5 : 2.6), dt);
  if (!micro.open && micro.zs < 0.002) micro.zs = 0;
  const z = micro.zs;
  if (z > 0 && micro.focusLocal) {
    focusW.copy(micro.focusLocal); heroGroup.localToWorld(focusW);
    look.set(0, focusY, 0).lerp(focusW, smooth01(0, 0.3, z));
    camera.lookAt(look);
  }
  const fov = 26 * Math.pow(0.05, smooth01(0, 0.52, z));
  if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // past the macro texture, cross into the illustration
  micro.alpha = smooth01(0.44, 0.62, z);
  const zz = smooth01(0.44, 1.0, z) ** 1;
  const W0 = cssW() * 55, W1 = Math.max(700, cssW() * 0.75);   // down to a single sphere filling the frame
  const field = W0 * Math.pow(W1 / W0, zz);
  micro.nmPerCss = field / cssW();
  micro.tint = 1 - 0.5 * zz;   // colour reads at domain scale; close up it is mostly the grey of the spheres
  if (microEl && !microEl.hidden) {
    microEl.style.setProperty('--sem', micro.alpha.toFixed(3));
    const sb = scaleBar(field);
    microBar.style.width = (sb.nm / micro.nmPerCss).toFixed(1) + 'px';
    if (microBarLabel.textContent !== sb.label) microBarLabel.textContent = sb.label;
    if (!micro.open && micro.zs === 0) microEl.hidden = true;
  }
  if (microRange && !micro.rangeDrag && micro.open) microRange.value = String(Math.round(micro.zt * 1000));
}

initSpheres(reduced);
initCut(reduced, () => state.cutP);
initOrder(reduced);

// ---------------- v6: light buttons (Daylight, 45° LED, 365 nm UV, Afterglow) ----------------
const lightBtns = { day: document.getElementById('light-day'), led: document.getElementById('light-led'), glow: document.getElementById('light-glow') };
const uvBy = document.getElementById('uv-by');
function setLight(mode) {
  if (mode === 'uv') { state.light = 'uv'; setTorch(true); }
  else if (mode === 'glow') {
    // lights off: the stone gives back what the UV put in
    if (!torch.on) { torch.charge = 1; setTorch(true); }
    torch.charge = Math.max(torch.charge, 0.85); state.light = 'glow'; glowWatch = performance.now(); setTorch(false);
    setStatus('Lights off. The afterglow, shaded to match our photograph of this stone.', 6.5);
  } else { state.light = mode; if (torch.on) setTorch(false); torch.chargeAtOff = 0; torch.glow = 0; setStatus(''); }
  syncLights();
}
function syncLights() {
  const m = torch.on ? 'uv' : state.light;
  for (const [k, b] of Object.entries(lightBtns)) b?.setAttribute('aria-pressed', String(k === m));
  uvBtn?.setAttribute('aria-pressed', String(m === 'uv'));
  uvBy?.classList.toggle('is-on', m === 'uv');
}
for (const [k, b] of Object.entries(lightBtns)) b?.addEventListener('click', () => setLight(k));
let glowWatch = 0;
(function watchGlow() {
  // after the afterglow fades, the room light comes back up
  const glowing = !torch.on && torch.chargeAtOff * Math.exp(-Math.max(0, performance.now() / 1000 - torch.tOff) / 1.6) > 0.015;
  if (state.light === 'glow' && !glowing && performance.now() - glowWatch > 1200) { state.light = 'day'; syncLights(); }
  if (state.light === 'uv' && !torch.on) { state.light = glowing ? 'glow' : 'day'; glowWatch = performance.now(); syncLights(); }
  if (torch.on && state.light !== 'uv') { state.light = 'uv'; syncLights(); }
  requestAnimationFrame(watchGlow);
})();

// ---------------- v6: the dive ----------------
document.getElementById('dive-start')?.addEventListener('click', () => { if (!micro.open) openMicro(); });

// ---------------- v6: draggable lamp ----------------
(() => {
  const pad = document.getElementById('lamp-pad'), dot = document.getElementById('lamp-dot');
  if (!pad || !dot) return;
  // the pad is a top-down view of the stone: angle round = lamp azimuth, distance from centre = lower elevation
  const place = () => {
    const a = THREE.MathUtils.degToRad(state.userLamp.az), r = (90 - state.userLamp.el) / 80;
    dot.style.left = (50 + Math.sin(a) * r * 46) + '%'; dot.style.top = (50 + Math.cos(a) * r * 46) + '%';
    const side = state.userLamp.az < -4 ? `${Math.round(-state.userLamp.az)} degrees left` : state.userLamp.az > 4 ? `${Math.round(state.userLamp.az)} degrees right` : 'in front';
    pad.setAttribute('aria-valuetext', `Lamp ${side}, ${Math.round(state.userLamp.el)} degrees up`);
  };
  const fromEvent = (e) => {
    const r = pad.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    const d = Math.min(1, Math.hypot(x, y) / 0.46);
    state.userLamp.az = THREE.MathUtils.radToDeg(Math.atan2(x, y));
    state.userLamp.el = 90 - d * 80;
    place();
  };
  let drag = null;
  pad.addEventListener('pointerdown', (e) => { drag = e.pointerId; pad.setPointerCapture(e.pointerId); fromEvent(e); e.preventDefault(); });
  pad.addEventListener('pointermove', (e) => { if (drag === e.pointerId) fromEvent(e); });
  const end = (e) => { if (drag === e.pointerId) drag = null; };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  pad.addEventListener('keydown', (e) => {
    const L = state.userLamp;
    if (e.key === 'ArrowLeft') L.az = Math.max(-170, L.az - 8); else if (e.key === 'ArrowRight') L.az = Math.min(170, L.az + 8);
    else if (e.key === 'ArrowUp') L.el = Math.min(88, L.el + 5); else if (e.key === 'ArrowDown') L.el = Math.max(10, L.el - 5); else return;
    e.preventDefault(); place();
  });
  place();
})();

// ---------------- v6: one stone, several ways of seeing ----------------
document.querySelectorAll('.model').forEach((b) => b.addEventListener('click', () => {
  const m = b.dataset.model;
  document.querySelectorAll('.model').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  state.model = m;
  if (m === 'visible') setLight('led');
  else if (m === 'lum') { setLight('uv'); setTimeout(() => setLight('glow'), reduced ? 900 : 2400); }
  else setLight('day');
}));

// ---------------- v6: certificate strip ----------------
(() => {
  const cert = document.getElementById('cert'); const tabs = [...document.querySelectorAll('#cert-strip [data-step]')];
  if (!cert) return;
  const go = (i) => { cert.dataset.step = String(i); tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(j === i)); t.parentElement.classList.toggle('is-done', j <= i); }); };
  tabs.forEach((t, i) => t.addEventListener('click', () => go(i)));
  go(0);
})();

// ---------------- v6: before and after ----------------
(() => {
  const ba = document.getElementById('ba'), r = document.getElementById('ba-range');
  if (!ba || !r) return;
  const set = () => ba.style.setProperty('--ba', r.value + '%');
  r.addEventListener('input', set); set();
})();
window.__app = { state, setView, openPalette, VIEWS, torch, micro, setTorch, openMicro, closeMicro, setLight, get lenis() { return lenis; } };
