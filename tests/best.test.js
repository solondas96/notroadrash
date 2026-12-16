// Best lap and best race, kept per difficulty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordTimes } from '../src/best.js';

test('the first time on a difficulty is a new best', () => {
  const r = recordTimes({}, 'normal', { lap: 70, race: 150 });
  assert.deepEqual(r.bests, { normal: { lap: 70, race: 150 } });
  assert.equal(r.lap, true);
  assert.equal(r.race, true);
});

test('a slower time is not a new best and leaves the stored one alone', () => {
  const r = recordTimes({ hard: { lap: 60, race: 130 } }, 'hard', { lap: 65, race: 140 });
  assert.deepEqual(r.bests, { hard: { lap: 60, race: 130 } });
  assert.equal(r.lap, false);
  assert.equal(r.race, false);
});

test('a faster lap beats the stored lap but not the race, and each difficulty keeps its own', () => {
  const start = { easy: { lap: 80, race: 200 }, hard: { lap: 60, race: 130 } };
  const r = recordTimes(start, 'easy', { lap: 75, race: 210 });
  assert.deepEqual(r.bests, { easy: { lap: 75, race: 200 }, hard: { lap: 60, race: 130 } });
  assert.equal(r.lap, true);
  assert.equal(r.race, false);
});

test('a lap alone can be recorded before the race is finished', () => {
  const r = recordTimes({}, 'low', { lap: 90 });
  assert.deepEqual(r.bests, { low: { lap: 90 } });
  assert.equal(r.race, false);
});
