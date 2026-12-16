import * as THREE from 'three';

// Sky, sun and haze. The haze uses the same colours as the sky, warmer toward the sun, so
// distant hills melt into the horizon instead of fading to a flat colour.
const SKY = /* glsl */`
  vec3 skyColor(vec3 dir) {
    float h = max(dir.y, 0.0);
    float sun = max(dot(dir, SUN_DIR), 0.0);
    float side = max(dot(normalize(vec3(dir.x, 0.0001, dir.z)), normalize(vec3(SUN_DIR.x, 0.0, SUN_DIR.z))), 0.0);
    vec3 low = mix(vec3(0.46, 0.27, 0.33), vec3(1.25, 0.56, 0.2), pow(side, 3.0));
    vec3 mid = mix(vec3(0.19, 0.17, 0.35), vec3(0.62, 0.3, 0.31), pow(side, 2.0));
    vec3 top = vec3(0.035, 0.055, 0.17);
    vec3 c = mix(low, mid, smoothstep(0.0, 0.2, h));
    c = mix(c, top, smoothstep(0.1, 0.72, h));
    c += vec3(1.0, 0.45, 0.14) * (pow(sun, 9.0) * 0.42 + pow(sun, 90.0) * 0.7);
    return c;
  }`;

// Must run before any material is compiled: it changes how three.js draws fog.
export function installHaze(sunDir) {
  const sun = `#define SUN_DIR vec3(${sunDir.toArray().map((v) => v.toFixed(5)).join(',')})\n`;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHaze;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vHaze = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor;\n varying vec3 vHaze;\n uniform float fogDensity;\n ${sun}${SKY}\n#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float hazeDist = length(vHaze);
    vec3 hazeDir = vHaze / max(hazeDist, 0.001);
    float haze = 1.0 - exp(-pow(hazeDist * fogDensity, 1.35));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColor(normalize(vec3(hazeDir.x, max(hazeDir.y, 0.015), hazeDir.z))) * 0.92, haze);
  #endif`;
  return sun;
}

export function createSky(sunDefine) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, disc: { value: 1 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `${sunDefine}${SKY}
      uniform float time; uniform float disc; varying vec3 vDir;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= 0.5; } return s; }
      void main(){
        vec3 dir = normalize(vDir);
        vec3 c = skyColor(normalize(vec3(dir.x, max(dir.y, 0.0), dir.z)));
        float sun = max(dot(dir, SUN_DIR), 0.0);
        c += vec3(1.0, 0.72, 0.42) * smoothstep(0.99935, 0.99965, sun) * 26.0 * disc;
        if (dir.y > 0.0) {
          // Two layers of cloud: long streaks high up, broken banks lower down. Lit from the sun side.
          vec2 p = dir.xz / (dir.y + 0.13);
          float streak = fbm(p * vec2(0.55, 2.1) + vec2(time * 0.004, 3.0));
          float bank = fbm(p * 1.15 + vec2(9.0 + time * 0.006, 1.0));
          float edge = fbm(p * 1.15 + SUN_DIR.xz * 0.16 + vec2(9.0 + time * 0.006, 1.0));
          float fade = smoothstep(0.015, 0.16, dir.y);
          vec3 lit = mix(vec3(0.62, 0.28, 0.33), vec3(1.7, 0.78, 0.34), pow(sun, 2.5));
          vec3 shade = mix(vec3(0.13, 0.1, 0.2), vec3(0.4, 0.18, 0.2), pow(sun, 3.0));
          c = mix(c, lit, smoothstep(0.5, 0.82, streak) * 0.5 * fade);
          c = mix(c, mix(shade, lit, clamp((bank - edge) * 5.0 + 0.42, 0.0, 1.0)), smoothstep(0.5, 0.72, bank) * 0.82 * fade);
          vec2 g = floor(dir.xz / (dir.y + 0.4) * 330.0);
          c += step(0.9978, hash(g)) * hash(g + 7.0) * smoothstep(0.35, 0.85, dir.y) * (1.0 - smoothstep(0.45, 0.6, bank)) * 0.8;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  mesh.frustumCulled = false; mesh.renderOrder = 10;
  material.depthFunc = THREE.LessEqualDepth;
  return mesh;
}

// What shiny surfaces reflect: the sky above, warm sand below.
export function createReflections(renderer, sunDefine) {
  const scene = new THREE.Scene();
  const sky = createSky(sunDefine);
  sky.material.uniforms.disc.value = 0.25;
  const sand = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.12, 0.085), fog: false }));
  sand.position.y = -2;
  scene.add(sky, sand);
  const gen = new THREE.PMREMGenerator(renderer);
  const env = gen.fromScene(scene, 0.015, 0.1, 100).texture;
  gen.dispose();
  return env;
}
