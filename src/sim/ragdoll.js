// Visual only: uses Math.random, never the race's seeded numbers (see random.js).
import { CONFIG } from '../config.js';

// Crash physics. The rider becomes points joined by sticks (Verlet ragdoll), and the bike
// becomes a tumbling body. Both bounce and slide on the real ground.
export const JOINTS = ['hips', 'chest', 'head', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hpL', 'hpR', 'knL', 'knR', 'ftL', 'ftR'];
const STICKS = [
  ['hips', 'chest'], ['chest', 'head'], ['chest', 'shL'], ['chest', 'shR'], ['shL', 'shR'], ['hips', 'hpL'], ['hips', 'hpR'], ['hpL', 'hpR'],
  ['shL', 'hpL'], ['shR', 'hpR'], ['shL', 'hpR'], ['shR', 'hpL'], ['head', 'shL'], ['head', 'shR'],
  ['shL', 'elL'], ['elL', 'haL'], ['shR', 'elR'], ['elR', 'haR'], ['hpL', 'knL'], ['knL', 'ftL'], ['hpR', 'knR'], ['knR', 'ftR'],
];
// Keeps the body from folding flat: these pairs may not get closer than a set share of full length.
const STOPS = [['head', 'hips', 0.75], ['shL', 'haL', 0.4], ['shR', 'haR', 0.4], ['hpL', 'ftL', 0.45], ['hpR', 'ftR', 0.45], ['knL', 'knR', 0.5], ['head', 'knL', 0.35], ['head', 'knR', 0.35]];
const G = CONFIG.bike.gravity;
const spot = {};

// joints: { name: {x,y,z} } in world space. vel: the velocity carried into the crash.
export function createRagdoll(joints, vel, throwUp) {
  const pts = {};
  for (const name of JOINTS) {
    const j = joints[name];
    // Upper body leaves faster than the feet, so the rider pitches over the bars.
    const top = name === 'head' || name === 'chest' || name.startsWith('sh') ? 1 : name.startsWith('ft') || name.startsWith('kn') ? 0.72 : 0.88;
    const vx = vel.x * top + (Math.random() - 0.5) * 2.5, vy = vel.y + throwUp * (0.7 + Math.random() * 0.4), vz = vel.z * top + (Math.random() - 0.5) * 2.5;
    pts[name] = { x: j.x, y: j.y, z: j.z, px: j.x - vx / 120, py: j.y - vy / 120, pz: j.z - vz / 120, r: name === 'head' ? 0.16 : name === 'chest' || name === 'hips' ? 0.14 : 0.07 };
  }
  const len = (a, b) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y, pts[a].z - pts[b].z);
  return { pts, sticks: STICKS.map(([a, b]) => [pts[a], pts[b], len(a, b)]), stops: STOPS.map(([a, b, f]) => [pts[a], pts[b], Math.max(0.2, len(a, b) * f)]), hit: 0 };
}

// Always steps at 120 Hz. `s` is where on the track to look for ground.
export function stepRagdoll(doll, track, s) {
  const dt = 1 / 120;
  const c = doll.pts.chest;
  const here = track.locate(c.x, c.z, s);
  track.place(here.s, here.d, spot);
  const slope = track.sample(here.s, {}).slope;
  const th = track.sample(here.s, {}).th;
  const ground = (p) => spot.y + ((p.x - spot.x) * Math.sin(th) - (p.z - spot.z) * Math.cos(th)) * slope;
  doll.hit = 0; doll.s = here.s; doll.d = here.d;
  for (const p of Object.values(doll.pts)) {
    const vx = (p.x - p.px) * 0.9995, vy = (p.y - p.py) * 0.9995, vz = (p.z - p.pz) * 0.9995;
    p.px = p.x; p.py = p.y; p.pz = p.z;
    p.x += vx; p.y += vy - G * dt * dt; p.z += vz;
  }
  for (let i = 0; i < 7; i++) {
    for (const [a, b, len] of doll.sticks) pull(a, b, len, 0.5);
    for (const [a, b, min] of doll.stops) if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 < min * min) pull(a, b, min, 0.25);
    for (const p of Object.values(doll.pts)) {
      const floor = ground(p) + p.r;
      if (p.y >= floor) continue;
      if (i === 0) {
        const down = p.py - p.y;
        doll.hit = Math.max(doll.hit, down / dt);
        p.py = floor - down * 0.28; // bounce a little
        const grab = 0.985; // slide
        p.px = p.x - (p.x - p.px) * grab; p.pz = p.z - (p.z - p.pz) * grab;
      }
      p.y = floor;
    }
  }
}
function pull(a, b, len, stiff) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const now = Math.hypot(dx, dy, dz) || 1e-6, f = ((now - len) / now) * stiff;
  a.x += dx * f; a.y += dy * f; a.z += dz * f;
  b.x -= dx * f; b.y -= dy * f; b.z -= dz * f;
}

// The bike without its rider.
export function createWreck(pos, vel, side) {
  return { x: pos.x, y: pos.y + 0.3, z: pos.z, vx: vel.x * 0.92, vy: vel.y + 2.2, vz: vel.z * 0.92,
    spin: (Math.random() - 0.5) * 7, tumble: 5 + Math.random() * 5, side, turn: 0, flip: 0, roll: 0, contact: 0 };
}
export function stepWreck(w, track, s, dt) {
  const here = track.locate(w.x, w.z, s);
  track.place(here.s, here.d, spot);
  w.vy -= G * dt;
  w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt;
  w.turn += w.spin * dt; w.flip += w.tumble * dt;
  w.roll += (w.side * 1.45 - w.roll) * Math.min(1, 7 * dt); // falls on its side
  w.contact = 0;
  const floor = spot.y + 0.3;
  if (w.y < floor) {
    w.contact = Math.hypot(w.vx, w.vz);
    w.y = floor;
    if (w.vy < -2.5) { w.vy *= -0.38; w.tumble *= 0.6; w.spin += (Math.random() - 0.5) * 4; } else {
      w.vy = 0; w.tumble = 0;
      const flat = Math.round(w.flip / (Math.PI * 2)) * Math.PI * 2;
      w.flip += (flat - w.flip) * Math.min(1, 9 * dt);
    }
    const slow = Math.exp(-1.1 * dt);
    w.vx *= slow; w.vz *= slow; w.spin *= Math.exp(-1.3 * dt);
  }
  w.s = here.s; w.d = here.d;
}
