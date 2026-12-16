import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { CONFIG } from '../config.js';
import { buildTrack } from '../sim/track.js';
import { createRacer, placeRacer } from '../sim/bike.js';
import { createBikeModel } from '../gfx/bikeModel.js';

// The look test (/#look). Nothing here is shared with the game except the track and the bike.
// It loads its own assets (public/look, see ASSETS.md) and only runs on this address.

const BASE = import.meta.env.BASE_URL;
const LEN = 200, START = 400; // 200 m of road, from 400 m along the lap
const MODES = ['orbit', 'chase', 'road', 'far'];
// Tone curves to compare (T cycles them). Neutral is the default: the sky JPG is already tone mapped,
// and Neutral is almost an identity below 0.8, so the sky is not squashed a second time.
const TONES = [['Neutral', THREE.NeutralToneMapping], ['AgX', THREE.AgXToneMapping], ['ACES', THREE.ACESFilmicToneMapping]];
let toneIndex = Math.max(0, TONES.findIndex(([n]) => n.toLowerCase() === (new URLSearchParams(location.search).get('tone') || 'neutral')));

// --- Loading bar ------------------------------------------------------------------------
const ui = document.getElementById('ui');
ui.innerHTML = `<div id="look-load"><b>Look test</b><i><em></em></i><span>Loading 0%</span></div>`;
const bar = ui.querySelector('em'), label = ui.querySelector('span');
const style = document.createElement('style');
style.textContent = `
  #look-load{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,70vw);font:700 20px/1.2 system-ui,sans-serif;color:#f4ede4;text-align:center;letter-spacing:.04em}
  #look-load i{display:block;height:6px;margin:14px 0 8px;background:rgba(255,255,255,.18)}
  #look-load em{display:block;height:100%;width:0;background:#f4ede4;transition:width .15s}
  #look-load span{font:400 13px system-ui,sans-serif;opacity:.8}
  html,body{margin:0;height:100%;overflow:hidden;background:#000}
  canvas#game{position:fixed;inset:0;width:100vw;height:100vh;display:block}
  #look-hud{position:fixed;left:12px;bottom:10px;font:400 13px/1.5 system-ui,sans-serif;color:#f4ede4;text-shadow:0 1px 2px #000;pointer-events:none;white-space:pre}`;
document.head.append(style);
const setProgress = (f) => { bar.style.width = `${Math.round(f * 100)}%`; label.textContent = `Loading ${Math.round(f * 100)}%`; };

// --- Renderer, environment and sun ------------------------------------------------------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.toneMapping = TONES[toneIndex][1];
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const manager = new THREE.LoadingManager();
manager.onProgress = (_, loaded, total) => setProgress(loaded / total);
const texLoader = new THREE.TextureLoader(manager);
const tex = (name, srgb) => {
  const t = texLoader.load(`${BASE}look/${name}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
};
const hdrLoader = new RGBELoader(manager);
const hdrPromise = hdrLoader.loadAsync(`${BASE}look/goegap_1k.hdr`).then((h) => {
  // Cap the sun's pixels (up to about 260000 in this HDRI) so the environment holds sky light only.
  // The directional lamp supplies the sun. Sky pixels are below the cap and stay as they are.
  const d = h.image.data, CAP = 4;
  for (let o = 0; o < d.length; o += 4) {
    const l = 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];
    if (l > CAP) { const k = CAP / l; d[o] *= k; d[o + 1] *= k; d[o + 2] *= k; }
  }
  h.needsUpdate = true;
  return h;
});
const skyTex = texLoader.load(`${BASE}look/goegap_sky_4k.jpg`);
skyTex.mapping = THREE.EquirectangularReflectionMapping; skyTex.colorSpace = THREE.SRGBColorSpace;

// The sun in goegap_1k.hdr, measured from its 30 brightest pixels: 46.7 degrees up, azimuth 38.8 degrees.
// Direction in three.js world space (the same convention as the equirect map).
const SUN_EL = 46.7 * Math.PI / 180, SUN_AZ = 38.8 * Math.PI / 180;
const sunDir = new THREE.Vector3(Math.cos(SUN_EL) * Math.cos(SUN_AZ), Math.sin(SUN_EL), Math.cos(SUN_EL) * Math.sin(SUN_AZ)).normalize();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1500);
// Light distance haze only: a soft, desaturated fade with no colour cast.
scene.fog = new THREE.Fog(new THREE.Color(0.66, 0.7, 0.74), 260, 1200);

const csm = new CSM({
  fade: true, maxFar: 200, cascades: 3, mode: 'practical', shadowMapSize: 2048, shadowBias: -0.0005,
  lightDirection: sunDir.clone().negate(), lightIntensity: 3.0, lightNear: 1, lightFar: 400, lightMargin: 60,
  camera, parent: scene,
});
for (const l of csm.lights) l.color.set(0xffffff); // near-white sun lamp

// --- Track: 200 metres of the real circuit -------------------------------------------------
const track = buildTrack();
const hw = track.halfWidth;
const sample = (s) => { const o = {}; track.sample(s, o); return o; };
const edge = (s, side) => side * (hw + 0.2 * Math.sin(s * 0.31 + side) + 0.12 * Math.sin(s * 1.7 + 2 * side)); // wobbly tarmac edge
const outer = (s, side) => side * (hw + 3.8 + 0.9 * Math.sin(s * 0.2 + side)); // gravel shoulder's outer edge

// A strip of quads along the track from `from` to `to` (metres across the road, `dA` and `dB` as functions of s).
function strip({ dA, dB, tile, lift = 0, cols = 6, mat, local = false, castShadow = false }) {
  const pos = [], uv = [], idx = [];
  const rows = LEN; // one row per metre
  for (let i = 0; i <= rows; i++) {
    const s = START + i;
    const p = sample(s);
    for (let j = 0; j < cols; j++) {
      const t = j / (cols - 1);
      const d = dA(s) + (dB(s) - dA(s)) * t;
      pos.push(p.x + Math.cos(p.th) * d, p.y + d * p.bank + lift, p.z + Math.sin(p.th) * d);
      uv.push((local ? (d - dA(s)) : d) / tile.across, i / tile.along);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols - 1; j++) {
    const a = i * cols + j, b = a + cols;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = castShadow; m.receiveShadow = true;
  scene.add(m);
  return m;
}

// Materials: colour, normal (OpenGL), roughness and ambient occlusion from Poly Haven, 1k JPG for now.
function pbr(name, { repeat = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tex(`${name}_diff_1k.jpg`, true),
    normalMap: tex(`${name}_nor_gl_1k.jpg`, false),
    roughnessMap: tex(`${name}_rough_1k.jpg`, false),
    aoMap: tex(`${name}_ao_1k.jpg`, false),
    roughness: 1, metalness: 0, envMapIntensity: 0.9,
  });
  m.normalScale.set(0.9, 0.9);
  m.userData.repeat = repeat;
  return m;
}
const asphalt = pbr('asphalt_02'), gravel = pbr('gravel_concrete_03'), sand = pbr('coast_sand_02'), rock = pbr('dry_ground_rocks');
const surfaces = [asphalt, gravel, sand, rock];
for (const s of surfaces) csm.setupMaterial(s);

strip({ dA: (s) => edge(s, -1), dB: (s) => edge(s, 1), tile: { across: 6, along: 6 }, cols: 9, mat: asphalt, lift: 0.02 });
for (const side of [-1, 1]) {
  strip({ dA: (s) => edge(s, side), dB: (s) => outer(s, side), tile: { across: 3, along: 3 }, cols: 6, mat: gravel, lift: 0.01 });
  strip({ dA: (s) => outer(s, side), dB: (s) => side * 26, tile: { across: 8, along: 8 }, cols: 6, mat: sand });
  strip({ dA: (s) => side * 26, dB: (s) => side * 150, tile: { across: 12, along: 12 }, cols: 8, mat: rock });
}
// The tarmac edge has a soft dark band where it breaks into gravel.
const edgeMat = new THREE.MeshBasicMaterial({ color: 0x1b1714, transparent: true, opacity: 0.35, depthWrite: false });
for (const side of [-1, 1]) strip({ dA: (s) => edge(s, side) - side * 0.12, dB: (s) => edge(s, side) + side * 0.08, tile: { across: 1, along: 1 }, cols: 2, mat: edgeMat, lift: 0.03 });

// --- Worn lines and gravel spilling over the edge (part C) ----------------------------------
// Painted lines are canvas decals: a dashed centre line (4 m on, 4 m off, repeating every 8 m), and
// solid edge lines. Chips and wear are cut out of the paint, and grime is added on top.
function lineTexture(kind) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = kind === 'centre' ? '#e2b84d' : '#ece9df';
  g.fillRect(0, 0, 64, kind === 'centre' ? 256 : 512);
  g.globalCompositeOperation = 'destination-out';          // chips: the paint is gone, the road shows through
  for (let i = 0; i < 220; i++) {
    g.globalAlpha = 0.35 + Math.random() * 0.6;
    g.beginPath(); g.arc(Math.random() * 64, Math.random() * 512, 0.6 + Math.random() * 2.6, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'source-atop';              // grime on the paint that is left
  g.globalAlpha = 1;
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(48,42,34,${0.12 + Math.random() * 0.3})`; g.fillRect(Math.random() * 64, Math.random() * 512, 1 + Math.random() * 2, 1 + Math.random() * 3); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const paint = (kind) => {
  const m = new THREE.MeshStandardMaterial({ map: lineTexture(kind), transparent: true, depthWrite: false, roughness: 0.55, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  csm.setupMaterial(m); return m;
};
const centreMat = paint('centre'), edgePaint = paint('edge');
strip({ dA: () => -0.11, dB: () => 0.11, tile: { across: 0.22, along: 8 }, cols: 3, mat: centreMat, lift: 0.03, local: true });
for (const side of [-1, 1]) strip({ dA: (s) => edge(s, side) - side * 0.42, dB: (s) => edge(s, side) - side * 0.22, tile: { across: 0.2, along: 8 }, cols: 3, mat: edgePaint, lift: 0.03, local: true });

// Gravel spilling over the tarmac edge: small stones on both sides, some lying on the tarmac.
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a8c78, roughness: 0.95, metalness: 0, flatShading: true });
csm.setupMaterial(stoneMat);
const STONES = 2400;
const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 0), stoneMat, STONES);
{
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), sc = new THREE.Vector3();
  let n = 0;
  for (let s = START; s < START + LEN && n < STONES; s += 0.5) {
    const p = sample(s);
    for (const side of [-1, 1]) for (let k = 0; k < 2 && n < STONES; k++) {
      const d = edge(s, side) + side * (Math.random() * 0.55 - 0.3); // up to 0.3 m over the edge
      v3.set(p.x + Math.cos(p.th) * d, p.y + d * p.bank + 0.03, p.z + Math.sin(p.th) * d);
      e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.setFromEuler(e);
      sc.setScalar(0.5 + Math.random() * 1.2); m4.compose(v3, q, sc); stones.setMatrixAt(n++, m4);
    }
  }
  stones.count = n; stones.instanceMatrix.needsUpdate = true; stones.receiveShadow = true;
  scene.add(stones);
}

// --- Parked bike (the game's model for now; see ASSETS.md for what is not yet done) ------
const rider = createRacer(CONFIG.player);
placeRacer(rider, track, START + LEN / 2, 0, 0);
const bike = createBikeModel(CONFIG.player);
scene.add(bike.root);
bike.lod(0); // full detail: hides the far model and the shadow box
bike.root.traverse((o) => { // CSM must set up every lit material, or only the ground gets the cascades
  if (!o.isMesh) return;
  o.castShadow = o.castShadow || o.visible;
  for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && !m.userData.csm) { csm.setupMaterial(m); m.userData.csm = true; }
});
bike.update(rider, track, 0.016);
bike.root.updateMatrixWorld(true);

// --- Post: MSAA scene pass, AO at half size, light bloom, depth of field (orbit only), tone curve
const sceneT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
class ScenePass extends Pass { // draws the scene with MSAA into sceneT, then copies it into the chain
  constructor() { super(); this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: sceneT.texture } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }' })); }
  render(r, writeBuffer) {
    r.setRenderTarget(sceneT); r.render(scene, camera);
    r.setRenderTarget(writeBuffer); this.copy.render(r);
  }
}
const composer = new EffectComposer(renderer);
composer.addPass(new ScenePass());
const ao = new GTAOPass(scene, camera, 1, 1);
const aoSetSize = ao.setSize.bind(ao);
ao.setSize = (w, h) => aoSetSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); // half resolution
composer.addPass(ao);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.12, 0.5, 1.0);
composer.addPass(bloom);
const dof = new BokehPass(scene, camera, { focus: 3.2, aperture: 0.00009, maxblur: 0.006 });
composer.addPass(dof);
composer.addPass(new OutputPass());

// --- Cameras -------------------------------------------------------------------------------
const bikeAt = sample(rider.s);
const bikePos = new THREE.Vector3(bikeAt.x + Math.cos(bikeAt.th) * rider.d, bikeAt.y + 0.5, bikeAt.z + Math.sin(bikeAt.th) * rider.d);
const look = new THREE.Vector3(), at = new THREE.Vector3();
let mode = 0, clock = 0;
function frame(dt) {
  clock += dt;
  const b = sample(rider.s), fwd = [Math.sin(b.th), -Math.cos(b.th)], side = [Math.cos(b.th), Math.sin(b.th)];
  const along = (dist, across, up) => at.set(b.x + fwd[0] * dist + side[0] * across, b.y + up, b.z + fwd[1] * dist + side[1] * across);
  const name = MODES[mode];
  if (name === 'orbit') { // slow orbit, close, shallow depth of field
    const t = Math.sin(clock * 0.13) * 0.42 + Math.PI * 0.5 + 0.2;
    camera.position.set(bikePos.x + Math.cos(t) * 3.4, bikePos.y + 0.9 + Math.sin(clock * 0.2) * 0.12, bikePos.z + Math.sin(t) * 3.4);
    camera.lookAt(bikePos.x, bikePos.y + 0.55, bikePos.z);
    camera.fov = 42;
    dof.enabled = true; dof.uniforms.focus.value = camera.position.distanceTo(bikePos);
  } else if (name === 'chase') { // the game's chase view, same spot relative to the bike
    camera.position.copy(along(-4.4, 0, 1.75));
    camera.lookAt(along(11, 0, 1.05)); camera.fov = 58; dof.enabled = false;
  } else if (name === 'road') { // ground level, beside the tyre, looking along the tarmac
    camera.position.copy(along(3.5, 2.6, 0.45)); camera.lookAt(along(16, 1.0, 0.0)); camera.fov = 55; dof.enabled = false;
  } else { // distant: from ahead, looking back at the bike across the desert
    camera.position.copy(along(70, 9, 6)); camera.lookAt(along(0, 0, 0.8)); camera.fov = 45; dof.enabled = false;
  }
  camera.updateProjectionMatrix();
  csm.update();
  composer.render();
}

// --- Loop, keys and frame time -------------------------------------------------------------
let last = performance.now(), recent = [], shown = 0;
const size = new THREE.Vector2();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(size);
  sceneT.setSize(size.x, size.y);
  composer.setSize(w, h); // CSS size: the composer multiplies by the pixel ratio itself
}
window.addEventListener('resize', resize);
window.addEventListener('keydown', (e) => {
  if (e.key >= '1' && e.key <= '4') mode = Number(e.key) - 1;
  if (e.key === 't' || e.key === 'T') { toneIndex = (toneIndex + 1) % TONES.length; renderer.toneMapping = TONES[toneIndex][1]; }
});
const hud = document.createElement('div'); hud.id = 'look-hud'; document.body.append(hud);
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  recent.push(dt * 1000); if (recent.length > 60) recent.shift();
  frame(dt);
  if (now - shown > 500) {
    shown = now; const ms = recent.reduce((a, b) => a + b, 0) / recent.length;
    hud.textContent = `${MODES[mode]}  (1 orbit · 2 chase · 3 road · 4 distant · T tone: ${TONES[toneIndex][0]})\n${ms.toFixed(1)} ms/frame · ${(1000 / ms).toFixed(0)} fps`;
  }
  requestAnimationFrame(tick);
}

// Wait for every texture and the HDR, then show the scene.
const hdr = await hdrPromise;
hdr.mapping = THREE.EquirectangularReflectionMapping;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromEquirectangular(hdr).texture;
scene.environmentIntensity = 0.55;
scene.background = skyTex;
pmrem.dispose();
resize();
setProgress(1);
document.getElementById('look-load')?.remove();
requestAnimationFrame(tick);
window.lookReady = true;
