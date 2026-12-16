// The track's crests must never sit on a bend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, nextBend } from '../src/sim/track.js';
import { bendWarning } from '../src/sim/rivals.js';
import { loopGap, wrap } from '../src/util.js';

const CALM = 0.002, BEFORE = 60, AFTER = 200;

test('every crest sits on a stretch that stays nearly straight', () => {
  const track = buildTrack();
  assert.ok(track.crests.length > 0);
  for (const crest of track.crests) {
    for (let s = crest.at - BEFORE; s <= crest.at + AFTER; s += track.ds) {
      const k = Math.abs(track.sample(s, {}).k);
      assert.ok(k < CALM, `crest at ${crest.at.toFixed(0)} m: curvature ${k.toFixed(4)} at ${s.toFixed(0)} m`);
    }
  }
});

test('the guardrails still stand on the sharp bends', () => {
  const track = buildTrack();
  let railed = 0;
  for (let i = 0; i < track.n; i++) if (Math.abs(track.k[i]) > 0.0036) {
    assert.notEqual(track.rail[i], 0, `no guardrail on a bend at ${(i * track.ds).toFixed(0)} m`);
    railed++;
  }
  assert.ok(railed > 0, 'the track has no sharp bends to check');
});

test('crests are at least 450 m apart around the lap, 400 m past the start line and 250 m before it', () => {
  const track = buildTrack();
  assert.ok(track.crests.length >= 1, 'no crest fits at all');
  for (const c of track.crests) {
    assert.ok(c.at >= 400, `crest at ${c.at.toFixed(0)} m is within 400 m of the start line`);
    assert.ok(track.length - c.at >= 250, `crest at ${c.at.toFixed(0)} m is within 250 m before the start line`);
  }
  for (let i = 0; i < track.crests.length; i++) for (let j = i + 1; j < track.crests.length; j++) {
    const gap = Math.abs(loopGap(track.crests[i].at, track.crests[j].at, track.length));
    assert.ok(gap >= 450, `crests ${track.crests[i].at.toFixed(0)} m and ${track.crests[j].at.toFixed(0)} m are only ${gap.toFixed(0)} m apart`);
  }
});

test('nextBend finds the next sharp bend ahead, with its direction', () => {
  const track = buildTrack();
  const bend = nextBend(track, 0, 5000, 0.0025);
  assert.ok(bend, 'no sharp bend on the lap');
  assert.ok(bend.dist >= 0 && bend.dist <= 5000);
  const k = track.sample(bend.dist, {}).k;
  assert.ok(Math.abs(k) >= 0.0025 - 1e-6, `curvature ${k} at the bend`);
  assert.equal(bend.right, k > 0, 'direction matches the curvature sign');
  assert.equal(nextBend(track, 0, 0, 0.0025), null, 'nothing within 0 m');
});

test('the bend warning is raised only when the rider is faster than the rival rules allow', () => {
  const track = buildTrack();
  const bend = nextBend(track, 0, 5000, 0.0025);
  const s = wrap(bend.dist - 150, track.length); // 150 m before the bend
  const rider = { s, v: 5, corner: 0.9 };
  assert.equal(bendWarning(rider, track, 220, 0.0025).fast, false, 'slow enough at 5 m/s');
  const corner = Math.sqrt((31 * 0.84 * 0.9) / Math.abs(track.sample(bend.dist, {}).k)); // the rival rules' corner speed
  rider.v = corner * 1.3;
  assert.equal(bendWarning(rider, track, 220, 0.0025).fast, true, `too fast at ${rider.v.toFixed(0)} m/s`);
});
