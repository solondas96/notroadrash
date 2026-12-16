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
const BERTH = 1.0; // metres of clear air a rider wants beside a car
const HOLD = (1 - CONFIG.bike.roadFollow) / (CONFIG.bike.steerGain * CONFIG.bike.lateralSpeed); // steering that cancels a bend's outward drift
const SETTLE = 0.3; // seconds of sideways travel to allow for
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

// Overtaking. A rider looks at lines across the whole road and takes one that stays clear for long
// enough to finish the pass, using the oncoming side when it is empty. Only if every line is blocked
// does the rider sit behind a car.
const LINES = Array.from({ length: 19 }, (_, i) => -7.2 + i * 0.8);
const SIDEWAYS = 6; // metres per second a rider can count on when changing line
const LOOK = 4.2; // seconds ahead to look for cars
const FOLLOW_BRAKE = 10;

// Seconds until rider r would reach car c, and whether c blocks the line d.
const timeTo = (r, c, track) => {
  const gap = loopGap(r.s, c.s, track.length), long = c.halfLength + CONFIG.bike.halfLength;
  if (gap < -long - 1) return Infinity;
  return Math.max(0, gap - long) / Math.max(3, r.v - c.v * c.dir);
};
const blocks = (c, d, berth) => Math.abs(c.d - d) < c.halfWidth + CONFIG.bike.halfWidth + berth;

function chooseLine(r, wanted, cars, racers, track) {
  const near = [];
  for (const c of cars) { const t = timeTo(r, c, track); if (t < LOOK) near.push([c, t]); }
  let best = wanted, bestScore = Infinity;
  for (const d of [wanted, r.dodge, ...LINES]) {
    let score = Math.abs(d - wanted) * 0.25 + Math.abs(d - r.dodge) * 0.35 + (d < -1 ? 1.2 : 0) + (Math.abs(d) > 7 ? 1 : 0);
    for (const [c, t] of near) {
      const urgent = (LOOK - t) * (c.dir < 0 ? 9 : 6);
      if (blocks(c, d, BERTH)) score += 12 + urgent;
      else if (blocks(c, d, BERTH + 0.5)) score += 1.5;
      // Crossing in front of a car to reach this line needs time to get all the way past it.
      if (Math.sign(c.d - r.d) !== Math.sign(c.d - d) && t < Math.abs(d - r.d) / SIDEWAYS + 0.35) score += 25;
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

// Slow down only for a car the rider will not clear in time: one on the chosen line, or one still in the
// way while the rider moves across.
function trafficLimit(r, cars, track) {
  let limit = Infinity;
  for (const c of cars) {
    const t = timeTo(r, c, track);
    if (t > LOOK) continue;
    const stuck = blocks(c, r.dodge, 0.35);
    const clears = Math.max(0, c.halfWidth + CONFIG.bike.halfWidth + 0.35 - Math.abs(c.d - r.d)) / SIDEWAYS + 0.25;
    if (!stuck && (!blocks(c, r.d, 0.35) || t > clears)) continue;
    const room = loopGap(r.s, c.s, track.length) - c.halfLength - CONFIG.bike.halfLength - 4;
    if (room < -2) continue;
    const v = c.dir > 0 ? c.v : 12;
    limit = Math.min(limit, Math.sqrt(v * v + 2 * FOLLOW_BRAKE * Math.max(0, room)));
  }
  return limit;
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
  limit = Math.min(limit, trafficLimit(r, cars, track));
  stepBike(r, track, {
    // Ease off as the bike nears its line, or it swings past. The last part holds the line through a bend, where the bike would otherwise drift wide.
    steer: clamp((r.dodge - r.d - r.v * Math.sin(r.psi) * SETTLE) / STEER_SPAN + kAt(track, r.s) * r.v * r.v * HOLD, -1, 1),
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
