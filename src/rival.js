import { CONFIG } from './config.js';
import { createRacer, driveRacer } from './player.js';
import { tryRivalAttack } from './combat.js';
import { clamp, wrap } from './util.js';

// AI rivals. Each rival is a racer (see player.js), driven by this file instead of the keyboard.
// Rivals use the same bike physics as the player. Their personality comes from the roster in
// config.js: top speed, how carefully they take corners, how they weave, and how aggressive they are.

const cfg = CONFIG.rivals;

export function createRivals(track) {
  return cfg.roster.map((skill, i) => {
    const racer = createRacer();
    const distance = cfg.gridStart - i * cfg.spacing; // a grid behind the line
    Object.assign(racer, {
      name: skill.name,
      palette: skill.palette,
      skill,
      distance,
      z: wrap(distance, track.length),
      x: skill.line,
      clock: 0,            // time, for the weave
      phase: i * 1.7,      // so the rivals don't weave in step
    });
    return racer;
  });
}

// The largest bend in the next few segments from z (0 = straight). Used to slow down for corners.
function maxCurveAhead(track, z, segments) {
  const first = Math.floor(z / track.segmentLength);
  let max = 0;
  for (let j = 0; j < segments; j++) {
    max = Math.max(max, Math.abs(track.curve[(first + j) % track.count]));
  }
  return max;
}

// Distance from `from` to `to` along the lap, from -L/2 to +L/2.
function lapGap(from, to, L) {
  return ((to - from + L / 2) % L + L) % L - L / 2;
}

// Picks the line that's clearest of traffic ahead. Tries a few lines across the road and takes
// the one with the fewest cars in its way. Ties go to the line closest to the one it wanted.
const CANDIDATE_LINES = [-0.7, -0.35, 0, 0.35, 0.7];
function clearLine(rival, cars, track, wanted) {
  let best = wanted;
  let bestScore = Infinity;
  for (const x of CANDIDATE_LINES) {
    let blockers = 0;
    for (const car of cars) {
      const gap = lapGap(rival.z, car.z, track.length);
      if (gap < -car.halfLength || gap > cfg.avoidAhead) continue;
      if (Math.abs(car.x - x) < car.halfWidth + cfg.avoidMargin) blockers++;
    }
    const score = blockers * 10 + Math.abs(x - wanted);
    if (score < bestScore) {
      best = x;
      bestScore = score;
    }
  }
  return best;
}

// Decides one step of driving for a rival, returns the distance it wants to travel, and maybe
// starts an attack. `player` drives the rubber band: rivals far behind speed up, far ahead slow down.
export function updateRival(rival, track, player, racers, cars, dt) {
  rival.clock += dt;
  const { skill } = rival;

  // Rubber band: positive when the rival is behind the player.
  const gap = player.distance - rival.distance;
  const rubber = clamp(gap / cfg.rubberRange, -1, 1) * cfg.rubberStrength;

  // Corners: slow down in proportion to how sharp the bend ahead is, by how cautious the rival is.
  const bend = clamp(maxCurveAhead(track, rival.z, cfg.lookahead) / CONFIG.road.maxCurve, 0, 1);
  const target = CONFIG.player.maxSpeed * skill.topSpeed * (1 + rubber) * (1 - bend * skill.cornerCaution);

  // Line: steer toward the rival's own line, weaving around it over time.
  const wanted = skill.line + Math.sin(rival.clock * skill.weaveRate + rival.phase) * skill.weave;
  const line = clearLine(rival, cars, track, wanted);
  const steer = clamp((line - rival.x) * cfg.steerGain, -1, 1);

  const want = driveRacer(rival, track, {
    throttle: rival.speed < target,
    brake: rival.speed > target + cfg.brakeMargin,
    steer: Math.round(steer), // -1, 0 or 1, the same kind of input the keyboard gives
  }, dt);

  tryRivalAttack(rival, racers, track, dt);
  return want;
}

// Puts a crashed rival back at the rear of the pack. Its distance moves back to match.
export function placeBehindPack(rival, racers, track) {
  const rearmost = Math.min(...racers.filter((r) => r !== rival).map((r) => r.distance));
  rival.distance = rearmost - cfg.respawnGap;
  rival.z = wrap(rival.distance, track.length);
}

// Lists racer indexes for each track segment, so drawing only looks at nearby racers.
export function indexBySegment(racers, track) {
  const by = Array.from({ length: track.count }, () => []);
  racers.forEach((r, i) => {
    const seg = Math.min(track.count - 1, Math.max(0, Math.floor(r.z / track.segmentLength)));
    by[seg].push(i);
  });
  return by;
}

// The player's race position: 1 for the leader, counting the rivals ahead.
export function racePosition(player, rivals) {
  return 1 + rivals.filter((r) => r.distance > player.distance).length;
}
