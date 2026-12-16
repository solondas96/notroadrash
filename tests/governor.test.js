// Auto picture size, from frame times alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGovernor } from '../src/governor.js';

// Feeds `seconds` of frames at `ms` each. Returns the list of level changes with their times (s).
function run(g, ms, seconds, log = [], t0 = 0) {
  const frames = Math.round((seconds * 1000) / ms);
  for (let i = 0; i < frames; i++) {
    const ev = g.frame(ms);
    if (ev) log.push({ ev, at: t0 + ((i + 1) * ms) / 1000, level: g.level });
  }
  return log;
}

test('a load hitch does not drop the picture', () => {
  const g = createGovernor({ levels: 6, start: 3 });
  g.reset();
  const log = run(g, 120, 3); // the first seconds after load are slow
  run(g, 16.7, 1, log, 3);
  assert.deepEqual(log.filter((e) => e.ev === 'down'), []);
  assert.equal(g.level, 3, 'still at the starting level once grace ends');
});

test('steady 60 Hz holds the top level and never changes it', () => {
  const g = createGovernor({ levels: 6 });
  g.reset();
  assert.deepEqual(run(g, 16.7, 60), []);
  assert.equal(g.level, 5);
});

test('steady 120 Hz climbs to the top: its frames are under budget', () => {
  const g = createGovernor({ levels: 6, start: 0 });
  g.reset();
  const log = run(g, 8.3, 60);
  assert.ok(log.every((e) => e.ev === 'up'), 'only ever steps up');
  assert.equal(g.level, 5);
});

test('a slow machine steps down once a second until it is at the bottom', () => {
  const g = createGovernor({ levels: 6 });
  g.reset();
  const log = run(g, 25, 9);
  assert.equal(g.level, 0);
  assert.equal(log.filter((e) => e.ev === 'down').length, 5);
  assert.ok(log.every((e) => e.ev === 'down'), 'never steps up on a slow machine');
});

test('after a temporary slowdown it recovers: 10 steady seconds per step up', () => {
  const g = createGovernor({ levels: 6 });
  g.reset();
  run(g, 16.7, 3); // grace
  const stall = run(g, 30, 1.5, [], 3); // a stall of about a second
  assert.deepEqual(stall.map((e) => e.ev), ['down']);
  assert.equal(g.level, 4, 'stepped down for the stall');
  const log = run(g, 16.7, 25, [], 4);
  const ups = log.filter((e) => e.ev === 'up');
  assert.equal(ups.length, 1, 'one step up after 10 steady seconds');
  assert.ok(ups[0].at - 4 >= 9.5 && ups[0].at - 4 <= 11, `stepped up after ${(ups[0].at - 4).toFixed(1)} s`);
  assert.equal(g.level, 5);
});

test('a try that drops again within 5 s doubles the wait before the next try', () => {
  const g = createGovernor({ levels: 6, start: 2 });
  g.reset();
  run(g, 16.7, 3); // grace
  const up = run(g, 16.7, 11, [], 3); // steady: steps up to 3 at about 13 s
  assert.deepEqual(up.map((e) => e.ev), ['up']);
  const t = up[0].at;
  const drop = run(g, 30, 1.5, [], t); // the try fails straight away
  assert.deepEqual(drop.map((e) => e.ev), ['down']);
  assert.equal(g.level, 2);
  assert.equal(g.wait, 20000, 'wait doubled from 10 s to 20 s');
  const again = run(g, 16.7, 25, [], t + 1);
  const ups = again.filter((e) => e.ev === 'up');
  assert.equal(ups.length, 1);
  assert.ok(ups[0].at - (t + 1) >= 19.5, `tried again after ${(ups[0].at - t - 1).toFixed(1)} s, not 10 s`);
});
