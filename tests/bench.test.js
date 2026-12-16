import { test } from 'node:test';
import assert from 'node:assert/strict';
import { percentile, slowest, summarize, formatReport } from '../src/bench.js';

test('percentile picks the value at the given rank', () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
  assert.equal(percentile(xs, 0.95), 95);
  assert.equal(percentile(xs, 1), 100);
  assert.equal(percentile([7], 0.95), 7);
});

test('summarize gives average, p95, worst and mean draws and triangles', () => {
  const frames = [{ ms: 10, calls: 100, tris: 1000 }, { ms: 20, calls: 300, tris: 3000 }];
  const s = summarize(frames);
  assert.equal(s.frames, 2);
  assert.equal(s.avg, 15);
  assert.equal(s.worst, 20);
  assert.equal(s.calls, 200);
  assert.equal(s.tris, 2000);
});

test('formatReport lists each lap with its numbers', () => {
  const text = formatReport([{ level: 'high', buffer: '2048x1536', complete: true, time: 80, frames: 4000, avg: 17.9, p95: 20, worst: 20.8, calls: 300, tris: 600000,
    programs: [10, 12], slow: [{ ms: 183, t: 3.5, programs: 12 }] }],
    { width: 1024, height: 768, dpr: 2, scale: 1, buffer: '2048x1536', warm: 30 });
  assert.match(text, /high: lap complete in 80\.0 s/);
  assert.match(text, /avg 17\.9 ms/);
  assert.match(text, /draw calls  300/);
  assert.match(text, /programs 10 at start, 12 at finish/);
  assert.match(text, /183\.0 ms at 3\.50 s, programs 12/);
});

test('slowest returns the worst frames first, with their position in the lap', () => {
  const top = slowest([{ ms: 16 }, { ms: 183, t: 4 }, { ms: 20 }], 2);
  assert.deepEqual(top.map((f) => f.ms), [183, 20]);
  assert.equal(top[0].i, 1);
});
