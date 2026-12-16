// Rivals must be quick as well as safe: avoiding cars by crawling behind them does not count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { buildTrack } from '../src/sim/track.js';
import { createRacer } from '../src/sim/bike.js';
import { createRivals } from '../src/sim/rivals.js';
import { createWorld, gridWorld } from '../src/sim/world.js';
import { runRace } from '../scripts/race-report.mjs';

const track = buildTrack(), SEEDS = [1, 2, 3];
const stats = (level) => {
  const rivals = SEEDS.flatMap((s) => runRace(s, track, level).slice(1));
  return { time: rivals.reduce((a, r) => a + (r.finish ?? 400), 0) / rivals.length, cars: rivals.reduce((a, r) => a + r.crashes.car, 0) / rivals.length };
};

test('rivals overtake traffic: quick laps, few car crashes, and each difficulty is faster than the last', () => {
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(stats);
  const all = JSON.stringify({ easy, normal, hard });
  assert.ok(normal.time < 180, `normal is too slow ${all}`);
  for (const s of [easy, normal, hard]) assert.ok(s.cars <= 1, `too many car crashes ${all}`);
  assert.ok(easy.time > normal.time + 5 && normal.time > hard.time + 4, `difficulties out of order ${all}`);
});

test('the grid clears what the autopilot changed on the player', () => {
  const player = createRacer(CONFIG.player), racers = [player, ...createRivals()];
  const w = createWorld({ track, racers, cars: [], race: {}, goal: 1 });
  Object.assign(player, { pace: 0.7, paceNow: 0.7, corner: 0.7 });
  gridWorld(w);
  assert.equal(player.pace, undefined); assert.equal(player.paceNow, undefined); assert.equal(player.corner, CONFIG.player.corner);
});
