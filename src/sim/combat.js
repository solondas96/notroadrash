import { CONFIG } from '../config.js';
import { loopGap } from '../util.js';

// Punches and kicks. Wind-up, a short moment where it can land, then a cooldown.
const cfg = CONFIG.combat;

function inReach(a, t, kind, side, L) {
  const k = cfg[kind], across = (t.d - a.d) * side;
  return Math.abs(loopGap(a.s, t.s, L)) < k.length && across > 0.2 && across < k.reach && Math.abs(a.y - t.y) < 1.3;
}

// Which side (-1 left, +1 right) has the nearest rider in reach. 0 if none.
export function reachSide(a, racers, kind, L) {
  let best = 0, dist = Infinity;
  for (const t of racers) {
    if (t === a || t.state !== 'riding' || t.invuln > 0) continue;
    for (const side of [-1, 1]) {
      const gap = Math.abs(t.d - a.d) + Math.abs(loopGap(a.s, t.s, L));
      if (gap < dist && inReach(a, t, kind, side, L)) { best = side; dist = gap; }
    }
  }
  return best;
}

export function startAttack(a, kind, side) {
  if (a.state !== 'riding' || a.attack || a.cooldown > 0) return false;
  a.attack = { kind, side, age: 0, hit: new Set() };
  return true;
}

// Moves attacks along. Calls onHit({ kind, attacker, target, side, out }) for each that lands.
export function stepCombat(racers, track, dt, onHit) {
  for (const a of racers) {
    const atk = a.attack;
    if (!atk) continue;
    const k = cfg[atk.kind];
    atk.age += dt;
    if (a.state === 'riding' && atk.age >= k.windup && atk.age < k.windup + k.active) {
      for (const t of racers) {
        if (t === a || atk.hit.has(t) || t.state !== 'riding' || t.invuln > 0 || !inReach(a, t, atk.kind, atk.side, track.length)) continue;
        atk.hit.add(t);
        t.health = Math.max(0, t.health - k.damage);
        t.psi += (atk.side * k.push) / Math.max(t.v, 15);
        t.leanVel += atk.side * k.push * 0.7;
        t.wobble = cfg.wobble;
        onHit({ kind: atk.kind, attacker: a, target: t, side: atk.side, out: t.health <= 0 });
      }
    }
    if (atk.age >= k.windup + k.active + 0.16) { a.attack = null; a.cooldown = k.cooldown; }
  }
}

// How far the arm or leg is out, 0..1.
export function attackReach(a) {
  if (!a.attack) return 0;
  const k = cfg[a.attack.kind], t = a.attack.age;
  if (t < k.windup) return (t / k.windup) ** 2;
  return t < k.windup + k.active ? 1 : Math.max(0, 1 - (t - k.windup - k.active) / 0.16);
}
