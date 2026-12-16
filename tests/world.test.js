// The race as a whole: the same seed plays out the same way, whatever happened before it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { createRace } from '../src/race.js';
import { buildTrack } from '../src/sim/track.js';
import { createRacer, stepBike } from '../src/sim/bike.js';
import { createRivals, stepRival } from '../src/sim/rivals.js';
import { createTraffic } from '../src/sim/traffic.js';
import { createWorld, gridWorld, stepWorld } from '../src/sim/world.js';
import { seedSim } from '../src/sim/random.js';

const DT = 1 / 120;
const INFO = { name: 'You', bike: '#fff', accent: '#fff', suit: '#000', helmet: '#fff', aggression: 0, pace: 1, corner: 0.9, line: 0, weave: 0, rate: 0 };

// One full race: the player rides flat out (with a keyboard-style steer back to the road), the rivals use their AI.
// Returns each racer's finish time and how many times each rider crashed.
function raceOnce(seed) {
  const track = buildTrack();
  const player = createRacer(INFO);
  const racers = [player, ...createRivals()];
  const cars = createTraffic(track);
  const race = createRace();
  const crashes = new Map(racers.map((r) => [r, 0]));
  const w = createWorld({ track, racers, cars, race, goal: CONFIG.race.laps * track.length, emit: (type, d) => { if (type === 'wipe') crashes.set(d.r, crashes.get(d.r) + 1); } });
  gridWorld(w);
  seedSim(seed);
  while (race.time < 400 && !racers.every((r) => r.finishTime !== null)) {
    stepWorld(w, DT, (r, d) => {
      if (r === player) stepBike(r, track, { steer: Math.max(-1, Math.min(1, -r.d / 2.5 - r.psi * 3)), throttle: 1, brake: 0, boost: false }, d);
      else stepRival(r, track, player, racers, cars, d);
    });
  }
  return racers.map((r) => ({ finish: r.finishTime, crashes: crashes.get(r) }));
}

test('two races with the same seed finish at the same times, with the same crashes', () => {
  const a = raceOnce(7), b = raceOnce(7);
  assert.deepEqual(b, a);
  assert.ok(a.every((r) => r.finish !== null && Number.isFinite(r.finish)), 'every rider finished');
});
