import * as THREE from 'three';
import { lerp, smoothstep } from '../util.js';
import { at, box, merge, panel } from './geometry.js';

// Traffic. Each type is a side profile given width, with glass, trim, lights and wheels.
const std = (o) => new THREE.MeshStandardMaterial(o);
const M = {
  glass: new THREE.MeshPhysicalMaterial({ color: '#10141b', roughness: 0.06, metalness: 0.5, clearcoat: 1 }),
  trim: std({ color: '#17181b', roughness: 0.7 }), tyre: std({ color: '#151517', roughness: 0.85 }), rim: std({ color: '#9ba0a8', roughness: 0.3, metalness: 1 }),
  head: new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.2, 4.6) }), cargo: std({ color: '#d4cfc4', roughness: 0.6, metalness: 0.2 }),
};
const coats = new Map(), cache = {};
const coat = (c) => coats.get(c) ?? coats.set(c, new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.38, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 })).get(c);
const cabin = (lo, hi) => (f, y) => lerp(1, 0.8, smoothstep(lo, hi, y));

const SHAPES = {
  sedan: { w: 1.84, wheels: [1.38, -1.4], r: 0.34, lamp: [2.24, 0.68], tail: [-2.28, 0.82],
    body: [[2.3, 0.4], [2.28, 0.68], [1.95, 0.84], [0.95, 0.96], [-1.5, 1.0], [-2.2, 0.98], [-2.3, 0.75], [-2.25, 0.36], [0, 0.26], [2.1, 0.28]],
    top: [[1.0, 0.94], [0.25, 1.4], [-0.75, 1.43], [-1.7, 0.98]], },
  pickup: { w: 1.96, wheels: [1.7, -1.65], r: 0.41, lamp: [2.62, 0.95], tail: [-2.68, 0.98],
    body: [[2.68, 0.5], [2.66, 1.02], [2.3, 1.16], [1.15, 1.22], [0.9, 1.24], [-0.55, 1.24], [-0.62, 1.2], [-2.66, 1.2], [-2.7, 0.55], [0, 0.42]],
    top: [[1.2, 1.2], [0.62, 1.78], [-0.45, 1.8], [-0.62, 1.2]], },
  van: { w: 2.0, wheels: [1.6, -1.5], r: 0.37, lamp: [2.52, 0.86], tail: [-2.58, 1.05],
    body: [[2.58, 0.42], [2.55, 0.9], [2.2, 1.12], [1.35, 1.96], [1.05, 2.06], [-2.45, 2.08], [-2.6, 1.9], [-2.6, 0.45], [0, 0.32]],
    top: [[2.1, 1.16], [1.4, 1.86], [0.75, 1.88], [0.75, 1.16]], },
  truck: { w: 2.4, wheels: [4.2, -2.6, -3.75], r: 0.5, lamp: [5.14, 0.95], tail: [-5.2, 0.95],
    body: [[5.18, 0.55], [5.16, 1.6], [4.95, 2.7], [4.6, 2.95], [3.3, 2.98], [3.22, 0.6]],
    top: [[5.19, 1.72], [4.99, 2.6], [3.95, 2.6], [3.95, 1.72]], },
};
function geometry(type) {
  if (cache[type]) return cache[type];
  const s = SHAPES[type], truck = type === 'truck', low = s.top[0][1];
  const wheels = s.wheels.flatMap((f) => [-1, 1].map((x) => [x * (s.w / 2 - 0.13), f]));
  return (cache[type] = {
    body: panel(s.body, s.w, { bevel: truck ? 0.08 : 0.12, crease: 0.5, taper: (f, y) => lerp(1, 0.9, smoothstep(s.w * 0.9, s.w * 1.35, Math.abs(f))) * (type === 'van' ? lerp(1, 0.88, smoothstep(1, 2.1, y)) : 1) }),
    glass: merge([panel(s.top, s.w * (truck ? 0.985 : 0.97), { bevel: 0.06, taper: type === 'van' ? (f, y) => lerp(1.005, 0.9, smoothstep(1.1, 2, y)) : truck ? () => 1.02 : cabin(low, low + 0.5) })]),
    roof: type === 'sedan' || type === 'pickup' ? panel(s.top.slice(1, 3).flatMap(([f, y], i) => [[f + (i ? -0.06 : 0.06), y - 0.04], [f, y + 0.035]]).sort((a, b) => b[0] - a[0]), s.w * 0.8, { bevel: 0.015 }) : null,
    trim: merge([box(s.w * 0.96, 0.2, 0.14, 0, 0.42, -s.lamp[0] - 0.03), box(s.w * 0.96, 0.2, 0.14, 0, 0.45, -s.tail[0] - 0.02), ...[-1, 1].map((x) => box(0.2, 0.13, 0.11, x * (s.w / 2 + 0.06), low + 0.1, -(s.top[0][0] - 0.35))),
      ...(truck ? [box(1.1, 0.3, 8.8, 0, 0.85, 0.6)] : []), ...wheels.map(([x, f]) => at(new THREE.CylinderGeometry(s.r * 1.2, s.r * 1.2, 0.12, 20), x * 0.96, s.r + 0.02, -f, 0, 0, Math.PI / 2))]),
    cargo: truck ? merge([box(2.5, 2.75, 8, 0, 2.4, 1.2), ...Array.from({ length: 13 }, (_, i) => [-1, 1].map((x) => box(0.05, 2.7, 0.09, x * 1.26, 2.4, -2.6 + i * 0.63))).flat()]) : null,
    head: merge([-1, 1].map((x) => box(0.34, 0.13, 0.06, x * (s.w / 2 - 0.3), s.lamp[1], -s.lamp[0] - 0.03))),
    tail: merge([-1, 1].map((x) => box(truck ? 0.2 : 0.36, 0.12, 0.05, x * (s.w / 2 - 0.28), s.tail[1], -s.tail[0] + 0.01))),
    tyres: merge(wheels.map(([x, f]) => at(new THREE.CylinderGeometry(s.r, s.r, 0.25, 26), x, s.r, -f, 0, 0, Math.PI / 2))),
    rims: merge(wheels.flatMap(([x, f]) => [at(new THREE.CylinderGeometry(s.r * 0.62, s.r * 0.62, 0.262, 10), x, s.r, -f, 0, 0, Math.PI / 2)])),
  });
}

export function createCarModel(car) {
  const g = geometry(car.type), root = new THREE.Group(), here = {};
  const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 0.06, 0.04) });
  for (const [geo, m] of [[g.body, coat(car.color)], [g.roof, coat(car.color)], [g.glass, M.glass], [g.trim, M.trim], [g.cargo, M.cargo], [g.head, M.head], [g.tail, tail], [g.tyres, M.tyre], [g.rims, M.rim]]) {
    if (!geo) continue;
    const o = new THREE.Mesh(geo, m); o.castShadow = m !== M.head && m !== tail; o.receiveShadow = true; root.add(o);
  }
  root.rotation.order = 'YXZ';
  let nod = 0;
  return { root, update(c, track, dt) {
    track.sample(c.s, here);
    nod += ((c.braking ? -0.018 : 0) - nod) * Math.min(1, dt * 6);
    root.position.set(here.x + Math.cos(here.th) * c.d, here.y + c.d * here.bank, here.z + Math.sin(here.th) * c.d);
    root.rotation.set(Math.atan(here.slope) * c.dir + nod, -here.th + (c.dir < 0 ? Math.PI : 0), Math.atan(here.bank) * c.dir);
    tail.color.setRGB(c.braking ? 8 : 1.8, 0.06, 0.04);
  } };
}
