import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, lerp, smoothstep } from '../util.js';
import { attackReach } from '../sim/combat.js';
import { at, ball, box, merge, panel, paintGeo, rod, V } from './geometry.js';

// The motorcycle and its rider. Models face -Z, with the origin on the road between the wheels.
const FRONT = -0.74, REAR = 0.7, R = 0.315;
const mat = (o) => new THREE.MeshStandardMaterial(o);
const paint = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.36, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 });
const M = {
  rubber: mat({ color: '#141416', roughness: 0.86 }),
  dark: mat({ color: '#1a1b1f', roughness: 0.5, metalness: 0.35 }),
  metal: mat({ color: '#a7acb3', roughness: 0.26, metalness: 1 }),
  gold: mat({ color: '#c8963c', roughness: 0.28, metalness: 1 }),
  pipe: mat({ color: '#8d8a88', roughness: 0.2, metalness: 1 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#0b0e14', roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.72 }),
  visor: new THREE.MeshPhysicalMaterial({ color: '#0a0a10', roughness: 0.04, metalness: 0.6, clearcoat: 1 }),
  head: new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.4, 5) }),
};

const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(Math.PI / 2);
let shared; // geometry is built once and used by all eight bikes
// Far-away bikes: vertex-coloured, so each bike is a handful of draw calls.
const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 });
function farRiderGeo(info) {
  return merge([
    paintGeo(box(0.3, 0.5, 0.25, 0, 1.2, 0.1), info.suit),
    paintGeo(box(0.15, 0.45, 0.17, -0.2, 0.72, 0.05), info.suit),
    paintGeo(box(0.15, 0.45, 0.17, 0.2, 0.72, 0.05), info.suit),
    paintGeo(box(0.08, 0.42, 0.08, -0.23, 1.2, -0.12), info.suit),
    paintGeo(box(0.08, 0.42, 0.08, 0.23, 1.2, -0.12), info.suit),
    paintGeo(ball(0.13, 0.14, 0.14, 0, 1.52, -0.28, 8), info.helmet),
  ]);
}
function parts() {
  if (shared) return shared;
  const tyre = (w) => lathe([[0.215, -w], [0.25, -w * 1.02], [0.285, -w * 0.92], [0.305, -w * 0.6], [R, 0], [0.305, w * 0.6], [0.285, w * 0.92], [0.25, w * 1.02], [0.215, w]]);
  const rim = (w) => merge([
    lathe([[0.222, -w], [0.205, -w * 0.9], [0.196, 0], [0.205, w * 0.9], [0.222, w]]),
    at(new THREE.CylinderGeometry(0.045, 0.045, w * 2.1, 16), 0, 0, 0, 0, 0, Math.PI / 2),
    ...[0, 1, 2, 3, 4].flatMap((i) => [-0.17, 0.17].map((o) => { const a = (i / 5) * Math.PI * 2; return rod(V(0, Math.sin(a) * 0.04, Math.cos(a) * 0.04), V(0, Math.sin(a + o) * 0.205, Math.cos(a + o) * 0.205), 0.016, 0.011, 6); })),
  ]);
  const disc = (x, r) => merge([at(new THREE.CylinderGeometry(r, r, 0.007, 36), x, 0, 0, 0, 0, Math.PI / 2), at(new THREE.TorusGeometry(r * 0.96, 0.006, 5, 36), x, 0, 0, 0, Math.PI / 2)]);

  const nose = (f, y) => lerp(1, 0.46, smoothstep(0.42, 0.96, f)) * lerp(0.72, 1, smoothstep(0.34, 0.62, y));
  const fairing = panel([[0.93, 0.8], [0.86, 0.94], [0.6, 1.05], [0.36, 0.98], [0.3, 0.8], [0.12, 0.62], [-0.1, 0.36], [0.06, 0.27], [0.32, 0.3], [0.45, 0.55], [0.62, 0.68]], 0.46, { bevel: 0.075, smooth: 0.45, taper: nose });
  const tank = panel([[0.38, 0.93], [0.28, 1.04], [0.06, 1.06], [-0.14, 0.95], [-0.2, 0.83], [0.1, 0.78], [0.36, 0.8]], 0.36, { bevel: 0.12, smooth: 0.5, taper: (f) => lerp(0.62, 1, smoothstep(-0.2, 0.16, f)) });
  const tail = panel([[-0.14, 0.82], [-0.14, 0.9], [-0.42, 0.95], [-0.66, 1.06], [-0.95, 1.1], [-0.97, 1.07], [-0.74, 0.94], [-0.42, 0.81]], 0.29, { bevel: 0.055, smooth: 0.35, taper: (f) => lerp(0.34, 1, smoothstep(-0.98, -0.4, f)) });
  const fender = panel([[0.5, 0.62], [0.74, 0.665], [0.98, 0.58], [1.05, 0.46], [1.0, 0.5], [0.78, 0.63], [0.52, 0.58]], 0.15, { bevel: 0.02, smooth: 0.4 });
  const stripe = (x) => panel([[0.8, 0.845], [0.56, 0.91], [0.34, 0.83], [0.14, 0.57], [0.0, 0.37], [0.08, 0.36], [0.22, 0.54], [0.42, 0.76], [0.58, 0.82]], 0.022, { bevel: 0.006, smooth: 0.3, x: 0, taper: () => 1 }).translate(x, 0, 0);
  shared = {
    front: { tyre: tyre(0.062), rim: rim(0.058), disc: merge([disc(-0.085, 0.15), disc(0.085, 0.15)]) },
    rear: { tyre: tyre(0.098), rim: rim(0.09), disc: disc(0.1, 0.1) },
    paint: merge([fairing, tail, tank]),
    accent: merge([stripe(-0.222), stripe(0.222), panel([[-0.5, 0.99], [-0.66, 1.07], [-0.95, 1.112], [-0.95, 1.095], [-0.66, 1.04]], 0.1, { bevel: 0.01 }), panel([[0.3, 1.045], [0.05, 1.066], [0.05, 1.05], [0.3, 1.025]], 0.09, { bevel: 0.006 })]),
    dark: merge([
      panel([[0.3, 0.72], [-0.2, 0.76], [-0.3, 0.46], [-0.16, 0.27], [0.24, 0.26], [0.36, 0.44]], 0.36, { bevel: 0.04 }), // engine
      at(new THREE.CylinderGeometry(0.11, 0.11, 0.43, 22), 0, 0.42, 0.1, 0, 0, Math.PI / 2),
      ...[-1, 1].map((s) => panel([[-0.06, 0.46], [-0.64, 0.375], [-0.78, 0.33], [-0.72, 0.27], [-0.08, 0.36]], 0.04, { bevel: 0.012 }).translate(s * 0.145, 0, 0)), // swingarm
      panel([[-0.12, 0.93], [-0.4, 0.965], [-0.46, 0.94], [-0.14, 0.89]], 0.24, { bevel: 0.03, smooth: 0.3 }), // seat
      ...[-1, 1].flatMap((s) => [rod(V(s * 0.17, 1.0, -0.47), V(s * 0.36, 0.975, -0.36), 0.013), rod(V(s * 0.26, 0.985, -0.415), V(s * 0.385, 0.965, -0.345), 0.02), rod(V(s * 0.14, 0.42, 0.26), V(s * 0.28, 0.42, 0.3), 0.014), rod(V(s * 0.2, 1.03, -0.62), V(s * 0.36, 1.13, -0.56), 0.01), ball(0.07, 0.04, 0.02, s * 0.39, 1.14, -0.55, 12)]), // bars, pegs, mirrors
      rod(V(0, 1.02, 0.86), V(0, 0.72, 1.06), 0.02), box(0.17, 0.11, 0.01, 0, 0.72, 1.07, 0.35), // number plate arm
      box(0.2, 0.09, 0.03, 0, 1.01, -0.56, -0.7),
    ]),
    metal: merge([rod(V(0, 0.62, 0.22), V(0, 0.42, 0.42), 0.035), at(new THREE.TorusGeometry(0.1, 0.007, 5, 28), -0.13, R, REAR, 0, Math.PI / 2), rod(V(-0.13, R + 0.1, REAR), V(-0.13, 0.5, 0.12), 0.008, 0.008, 5), rod(V(-0.13, R - 0.1, REAR), V(-0.13, 0.36, 0.12), 0.008, 0.008, 5)]),
    pipe: merge([rod(V(0.1, 0.3, 0.05), V(0.17, 0.34, 0.34), 0.03), rod(V(0.17, 0.34, 0.34), V(0.215, 0.56, 0.84), 0.046, 0.06, 18), at(new THREE.TorusGeometry(0.048, 0.013, 8, 20), 0.216, 0.563, 0.845, -0.42)]),
    glass: panel([[0.83, 0.96], [0.55, 1.2], [0.42, 1.19], [0.5, 1.04], [0.7, 0.98]], 0.31, { bevel: 0.05, smooth: 0.35, taper: (f) => lerp(1, 0.5, smoothstep(0.45, 0.85, f)) }),
    head: merge([-1, 1].map((s) => ball(0.055, 0.022, 0.03, s * 0.068, 0.83, -0.895, 12))),
    tail: merge([box(0.13, 0.026, 0.02, 0, 1.065, 0.965), box(0.02, 0.018, 0.05, -0.06, 1.065, 0.94), box(0.02, 0.018, 0.05, 0.06, 1.065, 0.94)]),
    fender,
    fork: merge([-1, 1].flatMap((s) => [rod(V(s * 0.1, 0.98, -0.46), V(s * 0.1, 0.56, -0.645), 0.027, 0.027, 14)])),
    forkLow: merge([-1, 1].flatMap((s) => [rod(V(s * 0.1, 0.6, -0.625), V(s * 0.1, R - 0.03, -0.745), 0.021, 0.021, 12), box(0.035, 0.11, 0.07, s * 0.1, R + 0.11, FRONT + 0.11)])),
  };
  return shared;
}

// A limb: drawn from one joint to another by stretching a unit-length shape.
const limbGeo = (r0, r1, r2 = r0) => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 14, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5, r = t < 0.4 ? lerp(r0, r2, smoothstep(0, 0.4, t)) : lerp(r2, r1, smoothstep(0.4, 1, t)); p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); }
  g.translate(0, 0.5, 0); g.computeVertexNormals();
  return g;
};
const UP = V(0, 1, 0), tmpA = V(0, 0, 0), tmpB = V(0, 0, 0), tmpM = new THREE.Matrix4();

function buildRider(info) {
  const g = new THREE.Group(), meshes = [];
  const suit = mat({ color: info.suit, roughness: 0.48, metalness: 0.08 }), trim = mat({ color: info.bike, roughness: 0.45 }), glove = mat({ color: '#101114', roughness: 0.6 });
  const accent = mat({ color: info.accent, roughness: 0.45 });
  const add = (geo, m, parent = g) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.userData.cast = true; parent.add(o); meshes.push(o); return o; };
  const limbs = [];
  const limb = (a, b, r0, r1, r2, m, joint) => { limbs.push([add(limbGeo(r0, r1, r2), m), a, b]); if (joint) limbs.push([add(new THREE.SphereGeometry(joint, 14, 10), m), b]); };
  for (const s of ['L', 'R']) {
    limb('sh' + s, 'el' + s, 0.062, 0.047, 0.06, trim, 0.052);
    limb('el' + s, 'ha' + s, 0.05, 0.034, 0.052, suit);
    limb('hp' + s, 'kn' + s, 0.095, 0.062, 0.093, suit, 0.066);
    limb('kn' + s, 'ft' + s, 0.062, 0.048, 0.067, suit);
    limbs.push([add(new THREE.SphereGeometry(0.075, 14, 10), trim), 'sh' + s], [add(new THREE.SphereGeometry(0.048, 12, 8).scale(1, 0.9, 1.15), glove), 'ha' + s]);
  }
  const torso = new THREE.Group(); // oriented from hips to chest
  add(panel([[0.02, -0.06], [0.13, 0.12], [0.12, 0.34], [0.03, 0.46], [-0.12, 0.44], [-0.17, 0.22], [-0.11, -0.04]], 0.4, { bevel: 0.1, smooth: 0.5, taper: (f, y) => lerp(0.74, 1.02, smoothstep(0.02, 0.36, y)) }), suit, torso);
  add(panel([[-0.1, 0.43], [-0.2, 0.36], [-0.21, 0.2], [-0.16, 0.08], [-0.12, 0.2]], 0.2, { bevel: 0.05, smooth: 0.5 }), trim, torso); // speed hump
  add(panel([[-0.172, 0.17], [-0.182, 0.2], [0.13, 0.22], [0.14, 0.19]], 0.415, { bevel: 0.005 }), accent, torso);
  const hips = add(ball(0.165, 0.13, 0.165, 0, 0, 0), suit);
  const helmet = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ color: info.helmet, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  add(merge([ball(0.135, 0.15, 0.165, 0, 0.02, 0.01, 26), ball(0.098, 0.07, 0.1, 0, -0.075, -0.07, 18), panel([[-0.12, 0.1], [-0.24, 0.13], [-0.25, 0.1], [-0.15, 0.03]], 0.15, { bevel: 0.015 })]), shell, helmet);
  add(new THREE.SphereGeometry(1, 24, 12, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.34, Math.PI * 0.26).scale(0.139, 0.148, 0.171).rotateY(Math.PI).translate(0, 0.025, 0.004), M.visor, helmet);
  add(box(0.034, 0.012, 0.2, 0, 0.166, 0.02), accent, helmet);
  g.add(torso, helmet);
  const boots = ['L', 'R'].map((s) => [add(panel([[0.17, -0.02], [0.13, 0.05], [0, 0.09], [-0.09, 0.07], [-0.09, -0.045], [0.16, -0.045]], 0.095, { bevel: 0.025, smooth: 0.3 }), glove), s]);

  // Moves every piece to match the joints. Used for riding and for the crash ragdoll alike.
  const place = (J) => {
    for (const [mesh, a, b] of limbs) {
      mesh.position.copy(J[a]);
      if (!b) continue;
      tmpA.subVectors(J[b], J[a]); const len = tmpA.length() || 0.01;
      mesh.quaternion.setFromUnitVectors(UP, tmpA.divideScalar(len)); mesh.scale.set(1, len, 1);
    }
    const orient = (o, up, right) => { // build a frame from "up" and "right"
      tmpA.copy(up).normalize(); tmpB.copy(right).addScaledVector(tmpA, -right.dot(tmpA)).normalize();
      o.quaternion.setFromRotationMatrix(tmpM.makeBasis(tmpB, tmpA, V(0, 0, 0).crossVectors(tmpB, tmpA)));
    };
    const across = V(0, 0, 0).subVectors(J.shR, J.shL);
    torso.position.copy(J.hips); orient(torso, V(0, 0, 0).subVectors(J.chest, J.hips), across);
    hips.position.copy(J.hips);
    helmet.position.copy(J.head); orient(helmet, J.headUp || V(0, 0, 0).subVectors(J.head, J.chest), across);
    for (const [b, s] of boots) { b.position.copy(J['ft' + s]); orient(b, V(0, 0, 0).subVectors(J['kn' + s], J['ft' + s]), V(0, 0, 0).subVectors(J.hpR, J.hpL)); if (J.headUp) b.rotation.set(-0.3, 0, 0); }
  };
  return { group: g, place, meshes };
}

// Two-bone reach: where the elbow or knee goes so the hand or foot lands on its target.
function bend(a, c, l1, l2, pole, out) {
  const dir = tmpA.subVectors(c, a), len = clamp(dir.length(), 0.05, (l1 + l2) * 0.999);
  dir.normalize(); c.copy(a).addScaledVector(dir, len);
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  tmpB.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(a).addScaledVector(dir, along).addScaledVector(tmpB, h);
}

export function createBikeModel(info) {
  const P = parts(), root = new THREE.Group(), tilt = new THREE.Group(), body = new THREE.Group(), fork = new THREE.Group();
  const coat = paint(info.bike), accent = paint(info.accent);
  const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 0.06, 0.04) });
  const full = []; // every detailed mesh, switched off when the bike is far away
  const add = (geo, m, parent) => { const o = new THREE.Mesh(geo, m); o.castShadow = m !== tail && m !== M.head && m !== M.glass; o.userData.cast = o.castShadow; parent.add(o); full.push(o); return o; };
  root.rotation.order = 'YXZ';
  root.add(tilt); tilt.add(body, fork);
  add(P.paint, coat, body); add(P.accent, accent, body); add(P.dark, M.dark, body); add(P.metal, M.metal, body); add(P.pipe, M.pipe, body);
  add(P.glass, M.glass, body); add(P.head, M.head, body); add(P.tail, tail, body); add(P.fork, M.gold, body);
  add(P.fender, coat, fork); add(P.forkLow, M.metal, fork);
  const wheel = (w, z, parent) => { const g = new THREE.Group(); add(w.tyre, M.rubber, g); add(w.rim, accent, g); add(w.disc, M.metal, g); g.position.set(0, R, z); parent.add(g); return g; };
  const front = wheel(P.front, FRONT, fork), rear = wheel(P.rear, REAR, tilt);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.6, 12, 1, true).translate(0, 0.3, 0).rotateX(Math.PI / 2 - 0.42), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.6, 7), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  flame.position.set(0.216, 0.565, 0.86); body.add(flame);

  const rider = buildRider(info);
  root.add(rider.group);
  full.push(...rider.meshes);
  const J = { headUp: V(0, 1, 0) };
  for (const n of ['hips', 'chest', 'head', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hpL', 'hpR', 'knL', 'knR', 'ftL', 'ftR']) J[n] = V(0, 0, 0);
  const pole = V(0, 0, 0);
  let tuck = 0, kneeOut = 0;

  // Poses the rider from the physics: tucked at speed, hanging off in bends, swinging in a fight.
  const poseRider = (r, dt) => {
    const fast = smoothstep(38, 74, r.v) * (1 - r.braking) * (1 - Math.min(1, Math.abs(r.lean) * 1.3));
    tuck = lerp(tuck, fast, Math.min(1, dt * 4)); kneeOut = lerp(kneeOut, clamp(r.lean * 1.35, -1, 1), Math.min(1, dt * 7));
    const off = kneeOut, up = r.braking * 0.07 + (r.height > 0.1 ? 0.12 : 0), w = r.wobble > 0 ? Math.sin(r.wobble * 30) * r.wobble * 0.25 : 0;
    const reach = attackReach(r), atk = r.attack, side = atk ? atk.side : 0, kick = atk?.kind === 'kick' ? reach * side : 0, punch = atk?.kind === 'punch' ? reach * side : 0;
    J.hips.set(off * 0.13 - kick * 0.1, 1.0 + up * 0.8 - tuck * 0.02 + r.squat * 0.5, 0.27);
    J.chest.set(off * 0.21 + w + punch * 0.12 - kick * 0.2, 1.36 + up - tuck * 0.16 + r.squat * 0.5, -0.1 - tuck * 0.06 + r.braking * 0.03);
    J.head.set(J.chest.x + off * 0.07 + w, J.chest.y + 0.2 - tuck * 0.055, J.chest.z - 0.19);
    J.headUp.set(-off * 0.25, 1, 0.12 - tuck * 0.1);
    const twist = punch * 0.16;
    J.shL.set(J.chest.x - 0.185, J.chest.y - 0.01 + off * 0.04, J.chest.z + 0.01 + twist); J.shR.set(J.chest.x + 0.185, J.chest.y - 0.01 - off * 0.04, J.chest.z + 0.01 - twist);
    for (const [s, n] of [[-1, 'L'], [1, 'R']]) {
      const hand = J['ha' + n].set(s * 0.335, 0.995, -0.365);
      if (punch * s > 0) hand.lerp(pole.set(J['sh' + n].x + s * 0.66, J.chest.y + 0.05, J.chest.z - 0.12), reach);
      bend(J['sh' + n], hand, 0.29, 0.29, pole.set(s * 0.75, -0.55, 0.5), J['el' + n]);
      J['hp' + n].set(J.hips.x + s * 0.09, J.hips.y - 0.03, J.hips.z - 0.02);
      const foot = J['ft' + n].set(s * 0.215, 0.5, 0.36);
      if (kick * s > 0) foot.lerp(pole.set(J.hips.x + s * 0.95, 0.86, 0.02), reach);
      bend(J['hp' + n], foot, 0.43, 0.42, pole.set(s * (0.28 + Math.max(0, off * s) * 1.5), 0.25, -1), J['kn' + n]);
    }
    rider.place(J);
  };

  // Far bikes: one mesh per part, plus one box that only casts a shadow past 25 m.
  const far = [
    new THREE.Mesh(merge([paintGeo(P.paint, info.bike), paintGeo(P.accent, info.accent), paintGeo(P.dark, '#1a1b1f'), paintGeo(P.metal, '#a7acb3'), paintGeo(P.fork, '#c8963c'), paintGeo(P.pipe, '#8d8a88'), paintGeo(P.glass, '#0b0e14'), paintGeo(P.head, '#ffe9b0'), paintGeo(P.tail, '#ff3030'), paintGeo(P.fender, info.bike), paintGeo(P.forkLow, '#a7acb3')]), farMat),
    new THREE.Mesh(merge([paintGeo(P.front.tyre, '#141416'), paintGeo(P.front.rim, info.accent), paintGeo(P.front.disc, '#a7acb3')]), farMat),
    new THREE.Mesh(merge([paintGeo(P.rear.tyre, '#141416'), paintGeo(P.rear.rim, info.accent), paintGeo(P.rear.disc, '#a7acb3')]), farMat),
    new THREE.Mesh(farRiderGeo(info), farMat),
  ];
  body.add(far[0]); front.add(far[1]); rear.add(far[2]); rider.group.add(far[3]);
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 1.9).translate(0, 0.8, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  proxy.visible = false; tilt.add(proxy);
  let level = -1;

  const here = {};
  return {
    root, rider, joints: J, tilt,
    // Picks the detail level from the distance to the camera: full under 25 m, full without shadow
    // to 40 m, then the simple model. Shadows come from the full model up close and the box beyond.
    lod(dist) {
      const next = dist < 25 ? 0 : dist < 40 ? 1 : 2;
      if (next === level) return;
      level = next;
      for (const m of full) { m.visible = next < 2; m.castShadow = next === 0 && m.userData.cast; }
      for (const m of far) { m.visible = next === 2; m.castShadow = false; }
      proxy.visible = next > 0; proxy.castShadow = next > 0;
    },
    // Puts the whole model where the physics says the bike is.
    update(r, track, dt) {
      track.sample(r.s, here);
      const roadPitch = r.height > 0.05 ? Math.atan(clamp(r.vy / Math.max(r.v, 10), -0.3, 0.3)) : Math.atan(here.slope);
      root.position.set(here.x + Math.cos(here.th) * r.d, r.y, here.z + Math.sin(here.th) * r.d);
      root.rotation.set(roadPitch, -(here.th + r.psi + r.slip), Math.atan(here.bank) * (Math.abs(r.d) < 10 ? 1 : 0) - r.lean);
      tilt.rotation.x = r.pitch; tilt.position.y = Math.abs(Math.sin(r.pitch)) * 0.72; // rocks about the tyre still on the ground
      rider.group.rotation.x = r.pitch; rider.group.position.y = tilt.position.y;
      body.position.y = r.squat * 0.7; body.rotation.x = r.accel * 0.0012;
      fork.rotation.y = -r.steer * clamp(1.2 - r.v / 25, 0.02, 0.5) + r.slip * 0.8;
      front.rotation.x = rear.rotation.x = -r.wheel;
      tail.color.setRGB(r.braking > 0.2 ? 9 : 1.8, 0.07, 0.05);
      flame.visible = r.boosting; if (r.boosting) flame.scale.set(1, 1, 0.6 + Math.random() * 0.8);
      const blink = r.invuln > 0 && Math.floor(r.invuln * 9) % 2 === 1;
      root.visible = !blink;
      poseRider(r, dt);
    },
  };
}
