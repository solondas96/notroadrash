import { CONFIG } from '../config.js';
import { clamp, loopGap, seededRandom, wrap } from '../util.js';

// Cars and trucks. They keep right, follow the one in front, and brake rather than run into it.
const cfg = CONFIG.traffic;

export function createTraffic(track, count = cfg.count) {
  const rng = seededRandom(cfg.seed);
  const bag = Object.entries(cfg.types).flatMap(([type, t]) => Array(t.weight).fill(type));
  return Array.from({ length: count }, (_, i) => {
    const type = bag[Math.floor(rng() * bag.length)];
    const dir = i % 2 ? -1 : 1;
    const s = cfg.clear + ((i + rng() * 0.7) / count) * (track.length - cfg.clear - 80);
    const lane = type === 'truck' ? cfg.lanes[1] : cfg.lanes[Math.floor(rng() * 2)];
    const v = cfg.speed[0] + rng() * (cfg.speed[1] - cfg.speed[0]);
    return { type, dir, s, d: lane * dir, v, cruise: v, wheel: 0, braking: 0, passed: false,
      color: cfg.colors[Math.floor(rng() * cfg.colors.length)], ...cfg.types[type] };
  });
}

export function stepTraffic(cars, racers, track, dt) {
  for (const c of cars) {
    let target = c.cruise;
    for (const o of cars) {
      if (o === c || o.d !== c.d) continue;
      const gap = loopGap(c.s, o.s, track.length) * c.dir - c.halfLength - o.halfLength;
      if (gap > 0 && gap < 22) target = Math.min(target, o.v * clamp(gap / 12, 0.2, 1));
    }
    for (const r of racers) { // slow down for a rider lying in the road
      const gap = loopGap(c.s, r.s, track.length) * c.dir;
      if (r.state === 'crashed' && gap > 0 && gap < 45 && Math.abs(r.d - c.d) < 2.5) target = 0;
    }
    c.braking = target < c.v - 0.5 ? 1 : 0;
    c.v += clamp(target - c.v, -14 * dt, 4 * dt);
    c.s = wrap(c.s + c.dir * c.v * dt, track.length);
    c.wheel += (c.v * dt) / 0.36;
  }
}

// Checks one racer against the cars. Returns { hit: 'crash' | 'graze' | null, car, near }.
export function hitTraffic(p, cars, track, dt) {
  const out = { hit: null, car: null, near: null };
  if (p.state !== 'riding' || p.invuln > 0) return out;
  for (const c of cars) {
    const gap = loopGap(p.s, c.s, track.length);
    const closing = p.v - c.v * c.dir;
    const long = c.halfLength + CONFIG.bike.halfLength, side = p.d - c.d;
    const wide = c.halfWidth + CONFIG.bike.halfWidth;
    if (gap > 25) c.passed = false;
    if (!p.pace && !c.passed && gap < 0 && gap > -12) { // the player just went by
      c.passed = true;
      if (Math.abs(side) < wide + 1 && closing > 22) out.near = c;
    }
    if (Math.abs(gap) > long + Math.abs(closing) * dt || Math.abs(side) > wide || p.height > 1.5) continue;
    out.car = c;
    const overlap = wide - Math.abs(side);
    if (overlap < 0.3 || closing < 9 || Math.abs(gap) < long - 1.2) { // alongside: scrape down the side
      p.d = c.d + (Math.sign(side) || 1) * wide;
      p.psi = (Math.sign(side) * 2.5) / Math.max(p.v, 10);
      p.v = Math.max(0, p.v - 12 * dt); p.wobble = Math.max(p.wobble, 0.3); p.scrape = 1;
      out.hit = 'graze';
    } else out.hit = 'crash';
    return out;
  }
  return out;
}
