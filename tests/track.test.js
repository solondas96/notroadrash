// The track's crests must never sit on a bend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import { loopGap } from '../src/util.js';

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
