import { CONFIG } from '../config.js';
import { clamp, fbm, lerp, loopGap, noise2, seededRandom, smoothstep, wrap } from '../util.js';

// The circuit: a real closed loop in 3D, sampled every few metres.
// Everything on it is placed by two numbers:
//   s  distance along the centre line      d  sideways offset (+ is right)
// Heading `th` points along (sin th, 0, -cos th). `k` is curvature: + bends right.
const cfg = CONFIG.track;
const TAU = Math.PI * 2;

// A crest must not sit on a bend: the road has to stay nearly straight from 60 m before it to 200 m
// after it. Moves the crest to the nearest stretch that does (searching both ways along the lap).
const CALM = 0.002, BEFORE = 60, AFTER = 200;
const CREST_GAP = 450, START_CLEAR = 400, END_CLEAR = 250; // metres: apart, past the line, before the line
function calmSpot(k, ds, n, at, ok = () => true) {
  const from = -Math.round(BEFORE / ds), to = Math.round(AFTER / ds);
  const calm = (i) => {
    for (let j = from; j <= to; j++) if (Math.abs(k[((i + j) % n + n) % n]) >= CALM) return false;
    return true;
  };
  const c = Math.round(at / ds);
  for (let r = 0; r < n; r++) {
    for (const i of [c + r, c - r]) {
      const j = ((i % n) + n) % n;
      if (ok(j * ds) && calm(j)) return j * ds;
    }
  }
  throw new Error('no straight stretch for a crest');
}

// The next bend at least `curvature` sharp, within `ahead` metres of s. { dist, right } or null.
// right: the bend turns to the right (the road heading rises as s rises, which is a right turn).
export function nextBend(track, s, ahead, curvature) {
  const steps = Math.ceil(ahead / track.ds);
  for (let i = 0; i <= steps; i++) {
    const k = track.k[Math.floor(wrap(s + i * track.ds, track.length) / track.ds) % track.n];
    if (Math.abs(k) >= curvature) return { dist: i * track.ds, right: k > 0 };
  }
  return null;
}

export function buildTrack() {
  const rng = seededRandom(cfg.seed);

  // A circle pushed in and out by a few sine waves. It always closes and never crosses itself.
  const waves = [];
  for (const [n, amp] of [[2, 0.17], [3, 0.12], [4, 0.06], [5, 0.055], [7, 0.032], [9, 0.016], [11, 0.011]]) {
    waves.push([n, amp * (0.75 + rng() * 0.5), rng() * TAU]);
  }
  const shape = (a) => cfg.radius * (1 + waves.reduce((r, [n, amp, ph]) => r + amp * Math.sin(n * a + ph), 0));

  // Walk the shape finely, then resample it at even distances.
  const FINE = 20000;
  const fx = new Float64Array(FINE + 1), fz = new Float64Array(FINE + 1), fs = new Float64Array(FINE + 1);
  for (let i = 0; i <= FINE; i++) {
    const a = (i / FINE) * TAU, r = shape(a);
    fx[i] = Math.sin(a) * r; fz[i] = -Math.cos(a) * r;
    if (i) fs[i] = fs[i - 1] + Math.hypot(fx[i] - fx[i - 1], fz[i] - fz[i - 1]);
  }
  const length = fs[FINE];
  const n = Math.round(length / cfg.step);
  const ds = length / n;
  let x = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    while (fs[j + 1] < i * ds) j++;
    const t = (i * ds - fs[j]) / (fs[j + 1] - fs[j]);
    x[i] = lerp(fx[j], fx[j + 1], t); z[i] = lerp(fz[j], fz[j + 1], t);
  }
  const at = (i) => ((i % n) + n) % n;
  const curvature = () => {
    const th = new Float64Array(n), k = new Float64Array(n);
    for (let i = 0; i < n; i++) th[i] = Math.atan2(x[at(i + 1)] - x[at(i - 1)], -(z[at(i + 1)] - z[at(i - 1)]));
    for (let i = 0; i < n; i++) k[i] = loopGap(th[at(i - 1)], th[at(i + 1)], TAU) / (2 * ds);
    return { th, k };
  };

  // Start the lap on the straightest stretch.
  let { k } = curvature();
  let best = 0, bestBend = Infinity;
  const span = Math.round(260 / ds);
  for (let i = 0; i < n; i += 4) {
    let bend = 0;
    for (let j = 0; j < span; j++) bend += Math.abs(k[at(i + j)]);
    if (bend < bestBend) { bestBend = bend; best = i; }
  }
  best = at(best + Math.round(50 / ds));
  const roll = (a) => Float64Array.from(a, (_, i) => a[at(i + best)]);
  x = roll(x); z = roll(z);
  const res = curvature();
  k = res.k;
  const th = res.th;

  // Height: long rolling hills, plus a few short crests that can launch the bike.
  const y = new Float64Array(n);
  const ph = [rng() * TAU, rng() * TAU, rng() * TAU];
  // Crests are at least CREST_GAP apart around the lap, START_CLEAR past the start line and END_CLEAR before it. A crest that
  // cannot fit under those rules is dropped, so the lap may have fewer than six.
  const placed = [], crests = [];
  for (const u of [0.16, 0.31, 0.47, 0.63, 0.78, 0.9]) {
    const at0 = (u + (rng() - 0.5) * 0.05) * length, h = 4 + rng() * 2.6, w = 46 + rng() * 14;
    const ok = (s) => s >= START_CLEAR && s <= length - END_CLEAR && placed.every((p) => Math.abs(loopGap(p, s, length)) >= CREST_GAP);
    let at;
    try { at = calmSpot(k, ds, n, at0, ok); } catch { continue; }
    placed.push(at); crests.push({ at, h, w });
  }
  crests.sort((a, b) => a.at - b.at);
  for (let i = 0; i < n; i++) {
    const s = i * ds, u = (s / length) * TAU;
    let h = 26 + 11 * Math.sin(u * 2 + ph[0]) + 6 * Math.sin(u * 5 + ph[1]) + 2.4 * Math.sin(u * 9 + ph[2]);
    for (const c of crests) h += c.h * Math.exp(-((loopGap(c.at, s, length) / c.w) ** 2));
    y[i] = h;
  }
  const slope = new Float64Array(n), bank = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    slope[i] = (y[at(i + 1)] - y[at(i - 1)]) / (2 * ds);
    let b = 0;
    for (let j = -6; j <= 6; j++) b += k[at(i + j)] / 13;
    bank[i] = -clamp(b / 0.006, -1, 1) * cfg.maxBank; // the outside of the bend is higher
  }

  // Guardrails stand on the outside of the sharper bends. rail[i]: -1 left, +1 right, 0 none.
  const rail = new Int8Array(n);
  for (let i = 0; i < n; i++) if (Math.abs(k[i]) > 0.0036) for (let j = -9; j <= 9; j++) rail[at(i + j)] = k[i] > 0 ? -1 : 1;

  const track = { n, ds, length, x, y, z, th, k, slope, bank, rail, halfWidth: cfg.halfWidth, railAt: cfg.halfWidth + 2.2, crests };

  // Smoothly blended track values at any s.
  track.sample = (s, out = {}) => {
    const f = wrap(s, length) / ds, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f);
    out.x = lerp(x[i], x[j], t); out.y = lerp(y[i], y[j], t); out.z = lerp(z[i], z[j], t);
    out.th = th[i] + loopGap(th[i], th[j], TAU) * t;
    out.k = lerp(k[i], k[j], t); out.slope = lerp(slope[i], slope[j], t); out.bank = lerp(bank[i], bank[j], t);
    out.rail = rail[i];
    return out;
  };

  // Open desert height, away from the road: dunes, and flat-topped mesas.
  const wild = (px, pz) => {
    const dunes = fbm(px / 310 + 40, pz / 310 + 11, 4) * 62 - 6;
    const m = fbm(px / 520 + 90, pz / 520 + 70, 3);
    const mesa = smoothstep(0.56, 0.6, m) * 62 + smoothstep(0.63, 0.66, m) * 48;
    return { dunes, mesa };
  };
  // Ground height for a point `dist` metres from the road, whose surface there is `roadY`.
  track.ground = (px, pz, dist, roadY) => {
    if (dist <= cfg.halfWidth) return roadY;
    const { dunes, mesa } = wild(px, pz);
    const bumps = (noise2(px / 7, pz / 7) - 0.45) * 0.9 * smoothstep(9.5, 22, dist);
    const near = roadY - 0.35 * smoothstep(cfg.halfWidth, cfg.halfWidth + 3.5, dist) + bumps;
    return lerp(near, dunes, smoothstep(14, 170, dist)) + mesa * smoothstep(110, 240, dist);
  };
  const tmp = {};
  // World position (and ground height) of a point given by s and d.
  track.place = (s, d, out) => {
    track.sample(s, tmp);
    out.x = tmp.x + Math.cos(tmp.th) * d;
    out.z = tmp.z + Math.sin(tmp.th) * d;
    out.y = track.ground(out.x, out.z, Math.abs(d), tmp.y + clamp(d, -10, 10) * tmp.bank);
    return out;
  };
  // The reverse: s and d of a world position, searching near a known s.
  track.locate = (px, pz, near) => {
    let bestI = 0, bestD = Infinity;
    const c = Math.round(near / ds);
    for (let j = -14; j <= 14; j++) {
      const i = at(c + j), dd = (x[i] - px) ** 2 + (z[i] - pz) ** 2;
      if (dd < bestD) { bestD = dd; bestI = i; }
    }
    const dx = px - x[bestI], dz = pz - z[bestI];
    return {
      s: wrap(bestI * ds + dx * Math.sin(th[bestI]) - dz * Math.cos(th[bestI]), length),
      d: dx * Math.cos(th[bestI]) + dz * Math.sin(th[bestI]),
    };
  };
  track.props = buildProps(track);
  return track;
}

// Roadside objects. Only `solid` ones can be hit. Each has s, d, a size and a turn.
function buildProps(track) {
  const rng = seededRandom(4096);
  const list = [];
  const add = (type, s, d, size, solid = 0, extra) => list.push({ type, s: wrap(s, track.length), d, size, turn: rng() * TAU, solid, ...extra });
  const hw = track.halfWidth;
  for (let s = 0; s < track.length; s += 5) {
    const clear = s < 150 || s > track.length - 60;
    const busy = noise2(s / 130, 3.3);
    const side = () => (rng() < 0.5 ? -1 : 1);
    if (rng() < 0.1 + busy * 0.4) add('cactus', s, side() * (hw + (clear ? 9 : 4.5) + rng() ** 1.5 * 46), 0.75 + rng() * 0.6, 0.5);
    if (rng() < 0.45) { const z = 0.35 + rng() ** 3 * 2.6; add('rock', s, side() * (hw + 5 + z * 1.4 + rng() * 48), z, z > 0.7 ? z * 0.8 : 0); }
    for (let i = 0; i < 2; i++) if (rng() < 0.6) add('bush', s, side() * (hw + 2.6 + rng() * 50), 0.5 + rng() * 0.8);
    for (let i = 0; i < 8; i++) add('grass', s + rng() * 5, side() * (hw + 1.3 + rng() ** 2 * 34), 0.5 + rng() * 0.8);
  }
  for (let s = 20; s < track.length - 20; s += 48) add('pole', s, -(hw + 8.5), 1, 0.3);
  for (let i = 0; i < track.n; i += 4) if (Math.abs(track.k[i]) > 0.0042) {
    add('chevron', i * track.ds, (track.k[i] > 0 ? -1 : 1) * (hw + 3.4), 1, 0, { right: track.k[i] > 0 });
  }
  for (const [u, ad] of [[0.06, 0], [0.22, 1], [0.39, 2], [0.55, 0], [0.7, 1], [0.86, 2]]) add('billboard', u * track.length, hw + 13, 1, 0, { ad });
  const solids = Array.from({ length: Math.ceil(track.length / 20) + 1 }, () => []);
  for (const p of list) if (p.solid && Math.abs(p.d) < 26) solids[Math.floor(p.s / 20)].push(p);
  return { list, solids };
}
