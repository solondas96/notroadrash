import { CONFIG } from './config.js';
import { crashRacer } from './crash.js';
import { wrap } from './util.js';

// Combat: punches and kicks between racers. Works on any racer, so rivals can hit the player,
// the player can hit rivals, and rivals can hit each other.
//
// An attack runs in three stages: wind-up (it can't land yet), active (it can land, once per
// target), then a cooldown before the racer can attack again.

const cfg = CONFIG.combat;

// Popups on screen: { text, color, x, y, age }. Drawn by render/effects.js.
export const popups = [];

// Distance from `from` to `to` along the lap, from -L/2 to +L/2.
function lapGap(from, to, L) {
  return wrap(to - from + L / 2, L) - L / 2;
}

// Can `attacker`'s attack of this kind, to this side (+1 right, -1 left), reach `target`?
export function inReach(attacker, target, kind, side, L) {
  const k = cfg[kind];
  if (Math.abs(lapGap(attacker.z, target.z, L)) > k.length / 2) return false;
  const sideways = (target.x - attacker.x) * side;
  return sideways >= k.minLat && sideways <= k.maxLat;
}

// Starts an attack, unless the racer is crashed, already attacking, or cooling down.
export function startAttack(racer, kind, side) {
  if (racer.state !== 'riding' || racer.attack || racer.cooldown > 0) return false;
  racer.attack = { kind, side, age: 0, hit: new Set() };
  return true;
}

// The side (+1 right, -1 left) of the nearest racer this kind of attack could reach, or null.
export function reachSide(racer, racers, kind, L) {
  let best = null;
  let bestDist = Infinity;
  for (const other of racers) {
    if (other === racer || other.state !== 'riding' || other.invulnTime > 0) continue;
    for (const side of [-1, 1]) {
      if (!inReach(racer, other, kind, side, L)) continue;
      const d = Math.abs(other.x - racer.x) + Math.abs(lapGap(racer.z, other.z, L));
      if (d < bestDist) {
        best = side;
        bestDist = d;
      }
    }
  }
  return best;
}

// Rivals decide to attack. Chance per second scales with how aggressive the rival is.
export function tryRivalAttack(rival, racers, track, dt) {
  if (rival.attack || rival.cooldown > 0 || rival.state !== 'riding') return;
  if (Math.random() >= rival.skill.aggression * cfg.rivalRate * dt) return;

  if (Math.random() < cfg.kickChance) {
    const side = reachSide(rival, racers, 'kick', track.length);
    if (side !== null) {
      startAttack(rival, 'kick', side);
      return;
    }
  }
  const side = reachSide(rival, racers, 'punch', track.length);
  if (side !== null) startAttack(rival, 'punch', side);
}

// Health and the hit itself. A hit on zero health crashes the target.
function applyHit(attacker, target, kind, side) {
  const k = cfg[kind];
  target.health = Math.max(0, target.health - k.damage);
  target.x += side * k.knock;
  target.wobble = cfg.wobbleSeconds;

  const event = { kind, attacker, target, side, crashed: false };
  if (target.health <= 0) {
    crashRacer(target);
    target.attack = null;
    event.crashed = true;
  }
  return event;
}

// Moves every racer's attack along, lands hits, and counts down cooldowns and wobbles.
// Returns the hits that happened this step.
export function updateCombat(racers, track, dt) {
  const events = [];
  for (const a of racers) {
    if (a.wobble > 0) a.wobble = Math.max(0, a.wobble - dt);
    if (a.cooldown > 0) a.cooldown = Math.max(0, a.cooldown - dt);
    if (!a.attack) continue;

    const atk = a.attack;
    const k = cfg[atk.kind];
    atk.age += dt;

    const activeEnd = k.windup + k.active;
    if (atk.age >= k.windup && atk.age < activeEnd && a.state === 'riding') {
      for (const t of racers) {
        if (t === a || atk.hit.has(t) || t.state !== 'riding' || t.invulnTime > 0) continue;
        if (!inReach(a, t, atk.kind, atk.side, track.length)) continue;
        atk.hit.add(t);
        events.push(applyHit(a, t, atk.kind, atk.side));
      }
    }

    if (atk.age >= activeEnd) {
      a.attack = null;
      a.cooldown = k.cooldown;
    }
  }
  return events;
}

// For drawing: how far the attacking limb is out (0..1), or null if not attacking.
export function attackPose(racer) {
  const atk = racer.attack;
  if (!atk) return null;
  const k = cfg[atk.kind];
  const ext = atk.age < k.windup ? atk.age / k.windup : 1;
  return { kind: atk.kind, side: atk.side, ext };
}

// Turns the hits from updateCombat into popups. `cx` is the screen centre x, `y` the height.
// Only hits involving the player get a popup.
export function spawnPopups(events, player, cx, y) {
  for (const e of events) {
    if (e.attacker !== player && e.target !== player) continue;
    const text = e.crashed ? 'WIPEOUT!' : e.kind === 'kick' ? 'THWACK!' : 'WHAP!';
    const color = e.crashed ? '#ff7a59' : '#ffd21f';
    // Show the popup on the side where the attacker is, relative to the player.
    const onRight = e.attacker === player ? e.side > 0 : e.side < 0;
    popups.push({ text, color, x: cx + (onRight ? 70 : -70), y, age: 0 });
  }
}

export function updatePopups(dt) {
  for (let i = popups.length - 1; i >= 0; i--) {
    popups[i].age += dt;
    if (popups[i].age > cfg.popupSeconds) popups.splice(i, 1);
  }
}
