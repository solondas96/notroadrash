import * as THREE from 'three';
import { softDot } from './textures.js';

// Dust, smoke and sparks: one pool for soft clouds, one for glowing sparks. Plus tyre marks.
class Pool {
  constructor(scene, max, glow) {
    this.max = max; this.next = 0; this.glow = glow;
    this.p = Array.from({ length: max }, () => ({ life: 0, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, size: 0, grow: 0, age: 0, alpha: 0, r: 1, g: 1, b: 1, gravity: 0, drag: 0, floor: -999 }));
    const g = (this.geo = new THREE.BufferGeometry());
    for (const [n, s] of [['position', 3], ['tint', 4], ['size', 1]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(max * s), s).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: softDot() }, scale: { value: 600 } },
      vertexShader: `attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vT; void main(){ vT = tint; vec4 p = modelViewMatrix * vec4(position,1.0); vT.a *= smoothstep(0.6, 3.0, -p.z); gl_Position = projectionMatrix * p; gl_PointSize = min(size * scale / max(-p.z, 0.1), ${glow ? '14.0' : '700.0'}); }`,
      fragmentShader: 'uniform sampler2D map; varying vec4 vT; void main(){ gl_FragColor = vec4(vT.rgb, vT.a * texture2D(map, gl_PointCoord).a); }',
    });
    const pts = new THREE.Points(g, this.mat); pts.frustumCulled = false; pts.renderOrder = 20; scene.add(pts);
  }
  add(o) { Object.assign(this.p[this.next], { age: 0, grow: 0, gravity: 0, drag: 0, floor: -999 }, o); this.next = (this.next + 1) % this.max; }
  update(dt) {
    const { position, tint, size } = this.geo.attributes;
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i];
      if (q.life > 0) {
        q.age += dt;
        if (q.age >= q.life) { q.life = 0; q.alpha = 0; } else {
          const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy = q.vy * k - q.gravity * dt; q.vz *= k;
          q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
          if (q.y < q.floor) { q.y = q.floor; q.vy *= -0.45; q.vx *= 0.7; q.vz *= 0.7; }
        }
      }
      const t = q.life > 0 ? q.age / q.life : 1;
      position.setXYZ(i, q.x, q.y, q.z);
      tint.setXYZW(i, q.r, q.g, q.b, q.life > 0 ? q.alpha * (this.glow ? 1 - t : Math.min(1, t * 8) * (1 - t)) : 0);
      size.setX(i, q.size + q.grow * q.age);
    }
    position.needsUpdate = tint.needsUpdate = size.needsUpdate = true;
  }
}

const rnd = (s) => (Math.random() - 0.5) * 2 * s;
export function createEffects(scene) {
  const soft = new Pool(scene, 700, false), glow = new Pool(scene, 600, true);

  // Tyre marks: a ring of flat quads laid on the road.
  const MARKS = 900, pos = new Float32Array(MARKS * 12), idx = [];
  for (let i = 0; i < MARKS; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); mg.setIndex(idx);
  const marks = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: '#0a0a0c', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  marks.frustumCulled = false; scene.add(marks);
  let mark = 0; const last = new Map();

  return {
    soft, glow,
    dust(x, y, z, vx, vz, amount = 1) { soft.add({ x: x + rnd(0.2), y: y + 0.12, z: z + rnd(0.2), vx: vx * 0.3 + rnd(1.2), vy: 0.8 + Math.random() * 1.6, vz: vz * 0.3 + rnd(1.2), size: 0.5, grow: 2.6, life: 0.9 + Math.random() * 0.7, alpha: 0.34 * amount, r: 0.66, g: 0.43, b: 0.27, drag: 1.6 }); },
    smoke(x, y, z, vx, vz, a = 0.2) { soft.add({ x: x + rnd(0.1), y: y + 0.08, z: z + rnd(0.1), vx: vx * 0.22 + rnd(0.5), vy: 0.6 + Math.random(), vz: vz * 0.22 + rnd(0.5), size: 0.3, grow: 2, life: 0.7 + Math.random() * 0.5, alpha: a, r: 0.6, g: 0.52, b: 0.52, drag: 1.5 }); },
    sparks(x, y, z, vx, vz, n = 4, floor = y - 0.3) { for (let i = 0; i < n; i++) glow.add({ x, y, z, vx: vx * (0.45 + Math.random() * 0.4) + rnd(3.5), vy: 1 + Math.random() * 4.5, vz: vz * (0.45 + Math.random() * 0.4) + rnd(3.5), size: 0.022 + Math.random() * 0.022, life: 0.2 + Math.random() * 0.55, alpha: 1, r: 9, g: 4.2, b: 1.1, gravity: 14, floor }); },
    burst(x, y, z, vx, vz) { for (let i = 0; i < 16; i++) glow.add({ x, y, z, vx: vx + rnd(6), vy: rnd(5) + 1, vz: vz + rnd(6), size: 0.05, life: 0.16 + Math.random() * 0.16, alpha: 1, r: 6, g: 5, b: 3 }); },
    mark(key, x, y, z, rx, rz, on) { // rx,rz: the sideways direction
      const prev = last.get(key), w = 0.085, now = on ? [x - rx * w, y, z - rz * w, x + rx * w, y, z + rz * w] : null;
      if (prev && now) { const far = Math.hypot(now[0] - prev[0], now[2] - prev[2]); if (far < 0.35) return; if (far < 6) { pos.set([...prev, ...now], mark * 12); mark = (mark + 1) % MARKS; mg.attributes.position.needsUpdate = true; } }
      last.set(key, now);
    },
    update(dt, height) { soft.mat.uniforms.scale.value = glow.mat.uniforms.scale.value = height * 0.8; soft.update(dt); glow.update(dt); },
  };
}
