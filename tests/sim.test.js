// Headless checks for src/sim. Nothing here touches three.js or the DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import { createRacer, placeRacer, stepBike, hitScenery, bumpRacers } from '../src/sim/bike.js';
import { createWorld, gridWorld, stepWorld } from '../src/sim/world.js';
import { createRace } from '../src/race.js';
import { createRivals, stepRival, racePosition } from '../src/sim/rivals.js';
import { reachSide, startAttack, stepCombat } from '../src/sim/combat.js';
import { createTraffic, stepTraffic, hitTraffic } from '../src/sim/traffic.js';
import { CONFIG } from '../src/config.js';

const DT = 1 / 120;
const INFO = { name: 'test', bike: '#fff', accent: '#fff', suit: '#000', helmet: '#fff', aggression: 0, pace: 1, corner: 0.9, line: 0, weave: 0, rate: 0 };

// A dead-straight, flat track with the same interface as the real one, for the acceleration test.
function straightTrack(length = 5000) {
  const point = (s, d = 0) => ({ x: d, y: 0, z: -s, th: 0, k: 0, slope: 0, bank: 0, rail: 0 });
  return {
    length, ds: 4, n: length / 4, halfWidth: CONFIG.track.halfWidth, railAt: CONFIG.track.halfWidth + 2.2,
    props: { solids: [] },
    sample: (s, out = {}) => Object.assign(out, point(s)),
    place: (s, d, out) => Object.assign(out, { x: d, y: 0, z: -s }),
    locate: () => ({ s: 0, d: 0 }),
  };
}

// Runs one racer around the lap with the game's own rival AI (it brakes for bends) and no traffic.
test('a lap braking for bends finishes without a crash', () => {
  const track = buildTrack();
  const r = createRacer(INFO);
  Object.assign(r, { clock: 0, dodge: 0, paceNow: 1 });
  placeRacer(r, track, 0, 0, 20);
  const far = createRacer(INFO);
  placeRacer(far, track, -2000, 0, 0);
  let t = 0;
  while (r.distance < track.length && t < 400) {
    stepRival(r, track, far, [r], [], DT);
    assert.notEqual(hitScenery(r, track, DT), 'crash', `crashed at ${r.distance.toFixed(0)} m`);
    t += DT;
  }
  assert.ok(r.distance >= track.length, `did not finish, reached ${r.distance.toFixed(0)} m`);
});

// One lap, flat out: the throttle stays pinned and the rider only steers back toward the road. The world
// handles crashes, so a crash costs its real time (the rider lies still, then gets back on at the same spot).
function flatOutLap() {
  const track = buildTrack();
  const player = createRacer(INFO);
  const race = createRace();
  const crashes = [];
  let leftRoad = false;
  const w = createWorld({ track, racers: [player], cars: [], race, goal: track.length, emit: (type, d) => { if (type === 'wipe') crashes.push(d.cause); } });
  gridWorld(w);
  placeRacer(player, track, 0, 0, 20);
  while (player.finishTime === null && race.time < 900) {
    stepWorld(w, DT, (r, d) => {
      const steer = Math.max(-1, Math.min(1, -r.d / 2.5 - r.psi * 3));
      stepBike(r, track, { steer, throttle: 1, brake: 0, boost: false }, d);
      if (r.offRoad) leftRoad = true;
    });
  }
  return { time: race.time, crashes, leftRoad, finished: player.finishTime !== null };
}

// One lap with the rival AI, which brakes for the bends.
function brakingLap() {
  const track = buildTrack();
  const r = createRacer(INFO), far = createRacer(INFO);
  Object.assign(r, { clock: 0, dodge: 0, paceNow: 1 });
  placeRacer(r, track, 0, 0, 20);
  placeRacer(far, track, -2000, 0, 0);
  let t = 0, crashes = 0;
  while (r.distance < track.length && t < 400) {
    stepRival(r, track, far, [r], [], DT);
    if (hitScenery(r, track, DT) === 'crash') crashes++;
    t += DT;
  }
  return { time: t, crashes, finished: r.distance >= track.length };
}

test('riding flat out leaves the road or crashes at least once', () => {
  const lap = flatOutLap();
  assert.ok(lap.finished, 'the flat-out lap did not finish');
  assert.ok(lap.crashes.length >= 1 || lap.leftRoad, 'flat out never left the road or crashed');
});

test('braking for bends finishes cleanly, and is faster than flat out counting crash time', () => {
  const brake = brakingLap();
  assert.ok(brake.finished, 'the braking lap did not finish');
  assert.equal(brake.crashes, 0, 'the braking lap crashed');
  const flat = flatOutLap();
  assert.ok(brake.time < flat.time,
    `braking ${brake.time.toFixed(1)} s, flat out ${flat.time.toFixed(1)} s with ${flat.crashes.length} crash(es)`);
});

test('0 to 100 km/h takes 2 to 3.5 seconds on a straight', () => {
  const track = straightTrack();
  const p = createRacer(INFO);
  placeRacer(p, track, 0, 0, 0);
  let t = 0;
  while (p.v < 100 / 3.6 && t < 20) {
    stepBike(p, track, { steer: 0, throttle: 1, brake: 0, boost: false }, DT);
    t += DT;
  }
  assert.ok(p.v >= 100 / 3.6, 'never reached 100 km/h');
  assert.ok(t >= 2 && t <= 3.5, `took ${t.toFixed(2)} s`);
});

// A full eight-rider race with traffic, punches and kicks. Every number in every racer and car
// must stay finite the whole way.
test('no NaN in any racer over a full eight-rider race', () => {
  const track = buildTrack();
  const player = createRacer({ ...INFO, name: 'You' });
  const rivals = createRivals();
  const racers = [player, ...rivals];
  const cars = createTraffic(track);
  racers.forEach((r, i) => placeRacer(r, track, -6 - i * 5, [-4.6, 0, 4.6][i % 3], 0));
  const GOAL = CONFIG.race.laps * track.length;
  const finite = (o, where) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'number') assert.ok(Number.isFinite(v), `${where}: ${k} = ${v}`);
    }
  };

  let t = 0;
  while (t < 600 && !racers.every((r) => r.distance >= GOAL)) {
    // The player steers like a keyboard would: a gentle pull back to the road centre.
    const steer = Math.max(-1, Math.min(1, -player.d / 2.5 - player.psi * 3));
    if (player.state === 'riding' && Math.random() < 0.02) startAttack(player, 'punch', reachSide(player, racers, 'punch', track.length) || 1);
    for (const r of racers) {
      if (r.state === 'crashed') { r.crashTime += DT; if (r.crashTime > 2.7) { r.state = 'riding'; r.crashTime = 0; r.v = 20; r.health = CONFIG.combat.health; } continue; }
      if (r === player) stepBike(r, track, { steer, throttle: 1, brake: 0, boost: false }, DT);
      else stepRival(r, track, player, racers, cars, DT);
      hitScenery(r, track, DT);
      const hit = hitTraffic(r, cars, track, DT);
      if (hit.hit === 'crash') { r.state = 'crashed'; r.crashTime = 0; r.v = 0; }
      if (r.distance >= GOAL && r.finishTime === null) r.finishTime = t;
    }
    bumpRacers(racers, track, () => {});
    stepTraffic(cars, racers, track, DT);
    stepCombat(racers, track, DT, (e) => { if (e.crashed || e.out) e.target.state = 'crashed'; });
    for (const r of racers) finite(r, `t=${t.toFixed(2)} ${r.name ?? 'rider'}`);
    for (const c of cars) finite(c, `t=${t.toFixed(2)} car`);
    t += DT;
  }
  for (const r of racers) assert.ok(Number.isFinite(racePosition(player, rivals)));
  assert.ok(racers.some((r) => r.distance > 0), 'nothing moved');
});
