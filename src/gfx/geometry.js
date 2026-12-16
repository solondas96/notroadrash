import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Helpers for building models out of simple shapes.
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

function plain(g) { // merging needs every piece to carry the same data
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
}
export const merge = (list) => mergeGeometries(list.map(plain));
// A copy of the shape with every vertex coloured, so many materials can share one draw call.
export function paintGeo(geo, hex) {
  const g = plain(geo).clone(), n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)));
export const box = (w, h, d, x, y, z, rx, ry, rz) => at(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
export const ball = (rx, ry, rz, x, y, z, seg = 18) => at(new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.7)).scale(rx, ry, rz), x, y, z);

// A tube between two points.
export function rod(a, b, r0, r1 = r0, seg = 10) {
  const dir = b.clone().sub(a), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()), V(1, 1, 1)));
}

// A body panel: a side outline [forward, up], given width, rounded edges, and an optional
// taper(forward, up) that narrows it. `smooth` turns the points into flowing curves.
export function panel(points, width, { bevel = 0.04, smooth = 0, taper, crease = 0.7, x = 0 } = {}) {
  let pts = points.map(([f, y]) => new THREE.Vector2(f, y));
  if (smooth) {
    const curve = new THREE.CatmullRomCurve3(points.map(([f, y]) => V(f, y, 0)), true, 'catmullrom', smooth);
    pts = curve.getPoints(points.length * 5).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y));
  }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 4, steps: 4, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(Math.PI / 2);
  const p = g.attributes.position;
  if (taper) for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * taper(-p.getZ(i), p.getY(i)));
  if (x) g.translate(x, 0, 0);
  return toCreasedNormals(g, crease);
}
