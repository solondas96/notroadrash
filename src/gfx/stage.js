import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createReflections, createSky, installHaze } from './atmosphere.js';
import { damp } from '../util.js';
import { CONFIG } from '../config.js';

// Renderer, sun, shadows, sky and the final image treatment.
// The 3D scene is drawn once into a multisampled target and resolved once. Everything after that
// (bloom, light shafts, the final grade) runs on plain targets, so no pass pays for multisampling.
const quadVertex = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLOOM = { threshold: 1.05, strength: 0.42, levels: 4 };
const BRIGHT = {
  uniforms: { tDiffuse: { value: null }, threshold: { value: BLOOM.threshold } }, vertexShader: quadVertex,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float threshold; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      gl_FragColor = vec4(c * max(l - threshold, 0.0) / max(l, 0.0001), 1.0); }`,
};
const COPY = {
  uniforms: { tDiffuse: { value: null } }, vertexShader: quadVertex,
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }',
};
const BLUR = { // nine taps, Gaussian weights, one direction at a time
  uniforms: { tDiffuse: { value: null }, step: { value: new THREE.Vector2() } }, vertexShader: quadVertex,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 step; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
      c += (texture2D(tDiffuse, vUv + step * 1.3846).rgb + texture2D(tDiffuse, vUv - step * 1.3846).rgb) * 0.316216;
      c += (texture2D(tDiffuse, vUv + step * 3.2308).rgb + texture2D(tDiffuse, vUv - step * 3.2308).rgb) * 0.070270;
      gl_FragColor = vec4(c, 1.0); }`,
};
const SHAFT = { // light shafts: bright pixels smeared toward the sun, run at quarter size
  uniforms: { tDiffuse: { value: null }, sunAt: { value: new THREE.Vector3() }, time: { value: 0 } }, vertexShader: quadVertex,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 sunAt; uniform float time; varying vec2 vUv;
    float rand(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){ vec3 shafts = vec3(0.0); vec2 d = (sunAt.xy - vUv) * 0.9 / 14.0; float j = rand(vUv);
      for (int i = 0; i < 14; i++) { vec3 s = min(texture2D(tDiffuse, clamp(vUv + d * (float(i) + j), 0.001, 0.999)).rgb, vec3(7.0)); shafts += max(s - 1.15, 0.0) * (1.0 - float(i) / 16.0); }
      gl_FragColor = vec4(shafts, 1.0); }`,
};
const FINISH = {
  uniforms: { tDiffuse: { value: null }, tS: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null },
    speed: { value: 0 }, hurt: { value: 0 }, time: { value: 0 }, sunAt: { value: new THREE.Vector3() }, aspect: { value: 1 } },
  vertexShader: quadVertex,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, tS, tB0, tB1, tB2, tB3; uniform float speed, hurt, time, aspect; uniform vec3 sunAt; varying vec2 vUv;
    // Bloom: the blurred bright areas at four sizes, added together.
    vec3 bloom(vec2 uv){ return (texture2D(tB0, uv).rgb * 1.0 + texture2D(tB1, uv).rgb * 0.8 + texture2D(tB2, uv).rgb * 0.6 + texture2D(tB3, uv).rgb * 0.4) * ${BLOOM.strength.toFixed(2)}; }
    float rand(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    vec3 film(vec3 x){ // ACES filmic curve
      x = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * x;
      x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * x, 0.0, 1.0); }
    void main(){
      vec2 c = vUv - vec2(0.5, 0.46); float r = length(c * vec2(aspect * 0.72, 1.0)), j = rand(vUv);
      // Speed: the edges of the picture streak away from the centre.
      float amt = speed * smoothstep(0.2, 0.8, r) * 0.075; vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (speed > 0.0) { // the blur loop only runs while moving
        col = vec3(0.0);
        for (int i = 0; i < 8; i++) col += texture2D(tDiffuse, vUv - c * amt * (float(i) + j) / 8.0).rgb;
        col /= 8.0; }
      float fringe = 0.0012 + hurt * 0.006 + speed * 0.001;
      col.r = mix(col.r, texture2D(tDiffuse, vUv - c * (amt * 0.5 + fringe * r * 2.0)).r, 0.6);
      col.b = mix(col.b, texture2D(tDiffuse, vUv - c * (amt * 0.5 - fringe * r * 2.0)).b, 0.6);
      col += bloom(vUv);
      // Light shafts, spreading from the sun.
      if (sunAt.z > 0.0) col += texture2D(tS, vUv).rgb * vec3(1.0, 0.72, 0.46) * 0.022 * sunAt.z;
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

  // Passes. Each material gets its own uniforms; the quad draws into whatever target is set.
  const mat = (def) => new THREE.ShaderMaterial({ vertexShader: def.vertexShader, fragmentShader: def.fragmentShader, uniforms: THREE.UniformsUtils.clone(def.uniforms), depthTest: false, depthWrite: false });
  const bright = mat(BRIGHT), copy = mat(COPY), blur = mat(BLUR), shaft = mat(SHAFT), finish = mat(FINISH);
  const quad = new FullScreenQuad(null);
  const pass = (material, target, inputs) => {
    for (const [k, v] of Object.entries(inputs)) material.uniforms[k].value = v;
    quad.material = material; renderer.setRenderTarget(target); quad.render(renderer);
  };
  const hdr = (w, h, samples = 0) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: samples > 0, samples });
  // Bloom: a chain of halving sizes. bloomT[k] holds the blurred result at 1/(2^(k+1)) of the picture.
  const shaftT = hdr(1, 1);
  const bloomT = Array.from({ length: BLOOM.levels }, () => hdr(1, 1)), blurT = Array.from({ length: BLOOM.levels }, () => hdr(1, 1));
  let sceneT = null;

  // Picture size. Drops a step when frames run slow, and climbs back when there is room.
  // Auto: judged on a one-second average. Drops at once when that average is over 17.5 ms (60 fps with a
  // margin). Climbs back only after 10 steady seconds under 14 ms, and never within 60 s of a drop, so the
  // picture does not bounce between two sizes. Frame times are measured, not assumed, so 120 Hz screens
  // (about 8 ms frames) are simply under budget and are allowed to climb to full size.
  const AUTO = { over: 17.5, under: 14, steadySeconds: 10, holdMs: 60000 };
  let mode = 'auto', preset = CONFIG.quality.presets.high, scale = 1;
  let winMs = 0, winFrames = 0, steady = 0, hold = 0;
  const limit = () => Math.min(window.devicePixelRatio || 1, preset.pixels);
  const resize = () => {
    const w = window.innerWidth || 1, h = window.innerHeight || 1, pr = limit() * scale;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    const W = renderer.domElement.width, H = renderer.domElement.height;
    if (!sceneT || sceneT.samples !== preset.msaa) { sceneT?.dispose(); sceneT = hdr(W, H, preset.msaa); }
    sceneT.setSize(W, H);
    shaftT.setSize(W >> 2, H >> 2);
    bloomT.forEach((t, k) => t.setSize(W >> (k + 1), H >> (k + 1)));
    blurT.forEach((t, k) => t.setSize(W >> (k + 1), H >> (k + 1)));
    camera.aspect = w / h; camera.updateProjectionMatrix(); finish.uniforms.aspect.value = w / h;
  };
  window.addEventListener('resize', resize);
  const setShadow = (px) => {
    if (sun.shadow.mapSize.x === px) return;
    sun.shadow.mapSize.set(px, px); sun.shadow.map?.dispose(); sun.shadow.map = null;
  };
  // Picture size, shadows, light shafts, motion blur and grass. Auto starts at High and then adapts.
  const setQuality = (level) => {
    mode = level; preset = CONFIG.quality.presets[level === 'auto' ? 'high' : level];
    scale = 1; winMs = 0; winFrames = 0; steady = 0; hold = 0; setShadow(preset.shadow); resize();
    return preset;
  };
  setQuality(mode === 'auto' ? 'high' : mode);

  const p = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();
  let blurAmount = 0, hurt = 0;
  return {
    renderer, scene, camera, setQuality,
    stats: () => { const r = renderer.info.render; return { calls: r.calls, triangles: r.triangles, programs: renderer.info.programs.length, scale, pr: renderer.getPixelRatio(), w: renderer.domElement.width, h: renderer.domElement.height, mode }; },
    hurt(x) { hurt = Math.max(hurt, x); },
    // Compiles every shader before play starts: all meshes (far LODs, effects, hidden riders) are made visible
    // for the compile, then put back. Two real frames then compile the post passes and the shadow pass.
    async warm(focus) {
      const hidden = [];
      scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
      try { await renderer.compileAsync(scene, camera); } finally { for (const o of hidden) o.visible = false; }
      this.render(focus, 0, 0, 1 / 60); this.render(focus, 0, 0, 1 / 60);
    },
    // Measures real frame times and adjusts resolution and shadows to hold a smooth rate.
    watch(ms) {
      if (mode !== 'auto') return;
      winMs += ms; winFrames++; hold -= ms;
      if (winMs < 1000) return;
      const avg = winMs / winFrames; winMs = 0; winFrames = 0;
      if (avg > AUTO.over) {
        steady = 0; hold = AUTO.holdMs;
        if (scale > 0.5) { scale = Math.max(0.5, scale * 0.82); resize(); }
        if (scale < 0.7) setShadow(Math.min(preset.shadow, 1024));
      } else if (avg < AUTO.under) {
        steady++;
        if (steady >= AUTO.steadySeconds && hold <= 0 && scale < 1) {
          scale = Math.min(1, scale * 1.12); steady = 0; resize();
          if (scale >= 0.7) setShadow(preset.shadow);
        }
      } else steady = 0;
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
      blurAmount = damp(blurAmount, calm || !preset.blur ? 0 : speed, 5, dt); hurt = damp(hurt, 0, 3, dt);
      u.speed.value = blurAmount < 0.002 ? 0 : blurAmount; u.hurt.value = hurt; u.time.value = time % 10;
      p.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
      const ahead = camera.getWorldDirection(fwd).dot(sunDir);
      const shafts = preset.shafts ? Math.max(0, (ahead - 0.45) / 0.55) : 0;
      u.sunAt.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, shafts);

      renderer.info.reset();
      // 1. The scene, multisampled. Three resolves it into sceneT.texture when the render ends.
      renderer.setRenderTarget(sceneT); renderer.render(scene, camera);
      // 2. Bloom: bright areas, then blur and halve, level by level.
      pass(bright, bloomT[0], { tDiffuse: sceneT.texture });
      bloomT.forEach((t, k) => {
        pass(blur, blurT[k], { tDiffuse: t.texture, step: new THREE.Vector2(1 / t.width, 0) });
        pass(blur, t, { tDiffuse: blurT[k].texture, step: new THREE.Vector2(0, 1 / t.height) });
        if (k + 1 < BLOOM.levels) pass(copy, bloomT[k + 1], { tDiffuse: t.texture });
      });
      // 3. Light shafts at quarter size, only when the sun is in view and shafts are on.
      if (shafts > 0) pass(shaft, shaftT, { tDiffuse: sceneT.texture, sunAt: u.sunAt.value, time: u.time.value });
      // 4. The grade, with bloom and shafts added in the shader. Nothing is drawn into the scene target.
      pass(finish, null, { tDiffuse: sceneT.texture, tS: shaftT.texture, tB0: bloomT[0].texture, tB1: bloomT[1].texture, tB2: bloomT[2].texture, tB3: bloomT[3].texture });
    },
  };
}
