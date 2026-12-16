import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createReflections, createSky, installHaze } from './atmosphere.js';
import { damp } from '../util.js';
import { CONFIG } from '../config.js';

// Renderer, sun, shadows, sky and the final image treatment.
const FINISH = {
  uniforms: { tDiffuse: { value: null }, speed: { value: 0 }, hurt: { value: 0 }, time: { value: 0 }, sunAt: { value: new THREE.Vector3() }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float speed, hurt, time, aspect; uniform vec3 sunAt; varying vec2 vUv;
    float rand(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    vec3 film(vec3 x){ // ACES filmic curve
      x = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * x;
      x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * x, 0.0, 1.0); }
    void main(){
      vec2 c = vUv - vec2(0.5, 0.46); float r = length(c * vec2(aspect * 0.72, 1.0)), j = rand(vUv);
      // Speed: the edges of the picture streak away from the centre.
      float amt = speed * smoothstep(0.2, 0.8, r) * 0.075; vec3 col = vec3(0.0);
      for (int i = 0; i < 8; i++) col += texture2D(tDiffuse, vUv - c * amt * (float(i) + j) / 8.0).rgb;
      col /= 8.0;
      float fringe = 0.0012 + hurt * 0.006 + speed * 0.001;
      col.r = mix(col.r, texture2D(tDiffuse, vUv - c * (amt * 0.5 + fringe * r * 2.0)).r, 0.6);
      col.b = mix(col.b, texture2D(tDiffuse, vUv - c * (amt * 0.5 - fringe * r * 2.0)).b, 0.6);
      // Light shafts, spreading from the sun.
      if (sunAt.z > 0.0) { vec3 shafts = vec3(0.0); vec2 d = (sunAt.xy - vUv) * 0.9 / 14.0;
        for (int i = 0; i < 14; i++) { vec3 s = min(texture2D(tDiffuse, clamp(vUv + d * (float(i) + j), 0.001, 0.999)).rgb, vec3(7.0)); shafts += max(s - 1.15, 0.0) * (1.0 - float(i) / 16.0); }
        col += shafts * vec3(1.0, 0.72, 0.46) * 0.022 * sunAt.z; }
      col *= 1.0 - smoothstep(0.42, 1.15, r) * 0.55;
      col = film(col * 1.22);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 1.12 - hurt * 0.55);
      col = mix(col, col * vec3(0.93, 0.97, 1.1), 1.0 - smoothstep(0.0, 0.42, l)); // cool the shadows
      col += vec3(0.35, 0.02, 0.0) * hurt * smoothstep(0.35, 0.95, r);
      col = mix(col * 12.92, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
      gl_FragColor = vec4(col + (j - 0.5) * 0.022, 1.0);
    }`,
};

export function createStage(canvas, sunDir, calm) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping; // done in FINISH, after bloom
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const sunDefine = installHaze(sunDir);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.12, 7000);
  scene.fog = new THREE.FogExp2('#c07a55', 0.00062);
  scene.environment = createReflections(renderer, sunDefine); scene.environmentIntensity = 0.85;
  const sky = createSky(sunDefine);
  scene.add(sky);

  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.63, 0.34), 5.2), SPAN = 34;
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -SPAN, right: SPAN, top: SPAN, bottom: -SPAN, near: 1, far: 260 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.5;
  scene.add(sun, sun.target, new THREE.HemisphereLight(new THREE.Color(0.42, 0.4, 0.75), new THREE.Color(0.5, 0.25, 0.14), 0.55));

  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.62, 1.05), finish = new ShaderPass(FINISH);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(finish);

  // Picture size. Drops a step when frames run slow, and climbs back when there is room.
  let mode = 'auto', preset = CONFIG.quality.presets.high, scale = 1, slow = 0, quick = 0;
  const limit = () => Math.min(window.devicePixelRatio || 1, preset.pixels);
  const resize = () => {
    const w = window.innerWidth || 1, h = window.innerHeight || 1, pr = limit() * scale;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix(); finish.uniforms.aspect.value = w / h;
  };
  window.addEventListener('resize', resize); resize();
  const setShadow = (px) => {
    if (sun.shadow.mapSize.x === px) return;
    sun.shadow.mapSize.set(px, px); sun.shadow.map?.dispose(); sun.shadow.map = null;
  };
  // Picture size, shadows, light shafts, motion blur and grass. Auto starts at High and then adapts.
  const setQuality = (level) => {
    mode = level; preset = CONFIG.quality.presets[level === 'auto' ? 'high' : level];
    scale = 1; slow = 0; quick = 0; setShadow(preset.shadow); resize();
    return preset;
  };

  const p = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();
  let blur = 0, hurt = 0;
  return {
    renderer, scene, camera, setQuality,
    stats: () => { const r = renderer.info.render; return { calls: r.calls, triangles: r.triangles, scale, pr: renderer.getPixelRatio(), w: renderer.domElement.width, h: renderer.domElement.height, mode }; },
    hurt(x) { hurt = Math.max(hurt, x); },
    // Measures real frame times and adjusts resolution and shadows to hold a smooth rate.
    watch(ms) {
      if (mode !== 'auto') return;
      if (ms > 24) { slow++; quick = 0; } else if (ms < 17.5) { quick++; slow = Math.max(0, slow - 1); }
      if (slow > 40 && scale > 0.5) { scale = Math.max(0.5, scale * 0.82); slow = 0; resize(); if (scale < 0.7 && sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } }
      if (quick > 900 && scale < 1) { scale = Math.min(1, scale * 1.12); quick = 0; resize(); }
    },
    render(focus, speed, time, dt) {
      sky.material.uniforms.time.value = time;
      // Shadows follow the action. Snapping to whole shadow texels stops the edges crawling.
      camera.getWorldDirection(fwd); p.copy(focus).addScaledVector(fwd.setY(0).normalize(), SPAN * 0.62);
      const texel = (SPAN * 2) / sun.shadow.mapSize.x;
      right.crossVectors(up.set(0, 1, 0), sunDir).normalize(); up.crossVectors(sunDir, right);
      const x = Math.round(p.dot(right) / texel) * texel, y = Math.round(p.dot(up) / texel) * texel, z = p.dot(sunDir);
      p.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(sunDir, z);
      sun.target.position.copy(p); sun.position.copy(p).addScaledVector(sunDir, 130);

      const u = finish.uniforms;
      blur = damp(blur, calm || !preset.blur ? 0 : speed, 5, dt); hurt = damp(hurt, 0, 3, dt);
      u.speed.value = blur; u.hurt.value = hurt; u.time.value = time % 10;
      p.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
      const ahead = camera.getWorldDirection(fwd).dot(sunDir);
      u.sunAt.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, Math.max(0, (ahead - 0.45) / 0.55) * (preset.shafts ? 1 : 0));
      renderer.info.reset(); composer.render(dt);
    },
  };
}
