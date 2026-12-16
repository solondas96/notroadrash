import { CONFIG } from '../config.js';
import { clamp, loopGap, wrap } from '../util.js';
import { createRacer, stepBike } from './bike.js';
import { reachSide, startAttack } from './combat.js';
import { nextBend } from './track.js';
import { rand } from './random.js';

// Rival riders. They ride the same physics as the player and only choose the controls:
// a line across the road, and a speed that the next few bends will allow.
const cfg = CONFIG.rivals;

export const createRivals = () => cfg.roster.map((info, i) => Object.assign(createRacer(info), { clock: i * 1.7, dodge: 0, paceNow: info.pace }));

const kAt = (track, s) => track.k[Math.floor(wrap(s, track.length) / track.ds) % track.n];

// Share of the tyres' grip a rider trusts in a bend. Lower means more margin, so less running wide.
const CORNER_GRIP = 0.84;
const BERTH = 1.6; // metres a rider keeps from a car: riders drift about 1.2 m from their line
const STEER_SPAN = 2.2; // metres of line error for full steering lock

// The fastest the rival can go now and still slow down in time for every bend in view.
export function safeSpeed(r, track) {
  let best = 200;
  for (let ahead = 0; ahead < 40 + r.v * r.v / 18; ahead += 14) {
    const k = Math.abs(kAt(track, r.s + ahead));
    if (k < 0.0012) continue;
    const corner = Math.sqrt((CONFIG.bike.grip * CORNER_GRIP * r.corner) / k);
    best = Math.min(best, Math.sqrt(corner * corner + 2 * 10 * Math.max(0, ahead - 8)));
  }
  return best;
}

// Planning for traffic: the fastest the rider can go and still stop behind the nearest car in its line
// (same direction only; oncoming traffic is handled by the choice of line). Looks SEE metres ahead.
const PLAN_BRAKE = 9, SEE = 220, MARGIN = 12;
const ONCOMING = -1; // traffic going the other way keeps to the negative side of the road
function trafficLimit(r, cars, track, line) {
  let limit = Infinity;
  for (const c of cars) {
    if (c.dir < 0 || Math.abs(c.d - line) > c.halfWidth + CONFIG.bike.halfWidth + 0.9) continue;
    const room = loopGap(r.s, c.s, track.length) - c.halfLength - CONFIG.bike.halfLength;
    if (room <= 0 || room > SEE) continue;
    limit = Math.min(limit, Math.sqrt(c.v * c.v + 2 * PLAN_BRAKE * Math.max(0, room - MARGIN)));
  }
  return limit;
}

// Steer around cars: score a few lines across the road by what is in the way.
function chooseLine(r, wanted, cars, racers, track) {
  let best = wanted, bestScore = Infinity;
  for (const d of [wanted, -7.3, -3.85, 0, 3.85, 7.3]) {
    // The current line gets a bonus, so the rider only switches when another line is clearly better (no flicker).
    let score = Math.abs(d - wanted) * 0.3 + Math.abs(d - r.dodge) * 0.25 + (d < ONCOMING ? 4 : 0) - (Math.abs(d - r.dodge) < 0.5 ? 2.5 : 0);
    for (const c of cars) {
      const gap = loopGap(r.s, c.s, track.length);
      const closing = Math.max(4, r.v - c.v * c.dir);
      if (gap < -c.halfLength - 2 || gap / closing > 3.4) continue;
      if (Math.abs(c.d - d) < c.halfWidth + BERTH) score += 16 - (gap / closing) * 3;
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
  limit = Math.min(limit, trafficLimit(r, cars, track, r.dodge));
  stepBike(r, track, {
    steer: clamp((r.dodge - r.d) / STEER_SPAN, -1, 1),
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

// The HUD's bend warning: the next bend, and whether this rider is faster than the rival rules allow.
// Uses the same safe speed as the rivals (safeSpeed).
export function bendWarning(r, track, ahead, curvature) {
  const bend = nextBend(track, r.s, ahead, curvature);
  if (!bend) return null;
  return { ...bend, fast: r.v > safeSpeed(r, track) };
}

export const racePosition = (player, rivals) => 1 + rivals.filter((r) =>
  r.finishTime !== null || r.distance > player.distance).length;
