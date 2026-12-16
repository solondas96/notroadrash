import { CONFIG } from '../config.js';
import { clamp, loopGap, wrap } from '../util.js';
import { createRacer, stepBike } from './bike.js';
import { reachSide, startAttack } from './combat.js';
import { rand } from './random.js';

// Rival riders. They ride the same physics as the player and only choose the controls:
// a line across the road, and a speed that the next few bends will allow.
const cfg = CONFIG.rivals;

export const createRivals = () => cfg.roster.map((info, i) => Object.assign(createRacer(info), { clock: i * 1.7, dodge: 0, paceNow: info.pace }));

const kAt = (track, s) => track.k[Math.floor(wrap(s, track.length) / track.ds) % track.n];

// The fastest the rival can go now and still slow down in time for every bend in view.
function safeSpeed(r, track) {
  let best = 200;
  for (let ahead = 0; ahead < 40 + r.v * r.v / 18; ahead += 14) {
    const k = Math.abs(kAt(track, r.s + ahead));
    if (k < 0.0012) continue;
    const corner = Math.sqrt((CONFIG.bike.grip * 0.84 * r.corner) / k);
    best = Math.min(best, Math.sqrt(corner * corner + 2 * 10 * Math.max(0, ahead - 8)));
  }
  return best;
}

// Steer around cars: score a few lines across the road by what is in the way.
function chooseLine(r, wanted, cars, racers, track) {
  let best = wanted, bestScore = Infinity;
  for (const d of [wanted, -7.3, -3.85, 0, 3.85, 7.3]) {
    let score = Math.abs(d - wanted) * 0.3 + Math.abs(d - r.dodge) * 0.25;
    for (const c of cars) {
      const gap = loopGap(r.s, c.s, track.length);
      const closing = Math.max(4, r.v - c.v * c.dir);
      if (gap < -c.halfLength - 2 || gap / closing > 3.4) continue;
      if (Math.abs(c.d - d) < c.halfWidth + 0.72) score += 16 - (gap / closing) * 3;
    }
    for (const o of racers) {
      if (o === r || o.state !== 'riding') continue;
      const gap = loopGap(r.s, o.s, track.length);
      if (gap > 0 && gap < 12 && o.v < r.v && Math.abs(o.d - d) < 1.1) score += 2.5;
    }
    if (score < bestScore) { bestScore = score; best = d; }
  }
  return best;
}

export function stepRival(r, track, player, racers, cars, dt) {
  r.clock += dt;
  const gap = player.distance - r.distance; // + when the rival is behind
  r.paceNow = r.pace * (1 + clamp(gap / cfg.rubberRange, -1, 1) * cfg.rubberStrength * 2);

  // Aim inside the coming bend, plus this rival's own habits. Aggressive riders drift toward you.
  const bend = kAt(track, r.s + r.v * 0.7);
  let line = r.line + Math.sin(r.clock * r.rate) * r.weave + clamp(bend * 650, -3.5, 3.5);
  const close = loopGap(r.s, player.s, track.length);
  if (player.state === 'riding' && Math.abs(close) < 7) {
    const side = Math.sign(r.d - player.d) || 1;
    line = line * (1 - r.aggression) + (player.d + side * 1.35) * r.aggression;
  }
  r.dodge = chooseLine(r, clamp(line, -6.6, 6.6), cars, racers, track);
  let limit = safeSpeed(r, track) * (1 + clamp(gap / cfg.rubberRange, -1, 1) * 0.04);
  for (const c of cars) { // no way round yet: sit behind it
    const room = loopGap(r.s, c.s, track.length) - c.halfLength;
    if (room > 0 && room < 60 && Math.abs(c.d - r.d) < c.halfWidth + 0.7 && room / Math.max(1, r.v - c.v * c.dir) < 1.1) limit = Math.min(limit, c.dir > 0 ? c.v : 25);
  }
  stepBike(r, track, {
    steer: clamp((r.dodge - r.d) / 2.2, -1, 1),
    throttle: r.v < limit ? 1 : 0,
    brake: r.v > limit + 1 ? clamp((r.v - limit) / 6, 0.2, 1) : 0,
    boost: gap > 60 && Math.abs(bend) < 0.002 && r.boost > 0.4,
  }, dt);

  if (!r.attack && r.cooldown <= 0 && rand() < r.aggression * CONFIG.combat.rivalRate * dt) {
    const kind = rand() < CONFIG.combat.kickChance ? 'kick' : 'punch';
    const side = reachSide(r, racers, kind, track.length);
    if (side) startAttack(r, kind, side);
  }
}

export const racePosition = (player, rivals) => 1 + rivals.filter((r) =>
  r.finishTime !== null || r.distance > player.distance).length;
