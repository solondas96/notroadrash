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

test('difficulty scales the rivals and the traffic', () => {
  const track = buildTrack();
  const normal = createRivals(), hard = createRivals();
  const player = createRacer(INFO);
  const race = createRace();
  const mk = (rivals, difficulty) => createWorld({ track, racers: [player, ...rivals], cars: createTraffic(track), race, goal: track.length, difficulty });
  gridWorld(mk(normal, { pace: 1, aggression: 1 }));
  gridWorld(mk(hard, { pace: 1.03, aggression: 1.5 }));
  normal.forEach((r, i) => {
    assert.ok(Math.abs(hard[i].pace / normal[i].pace - 1.03) < 1e-9, `${r.name}: pace`);
    assert.ok(Math.abs(hard[i].aggression / normal[i].aggression - 1.5) < 1e-9, `${r.name}: aggression`);
  });
});

test('two races with the same seed finish at the same times, with the same crashes', () => {
  const a = raceOnce(7), b = raceOnce(7);
  assert.deepEqual(b, a);
  assert.ok(a.every((r) => r.finish !== null && Number.isFinite(r.finish)), 'every rider finished');
});
