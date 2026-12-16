// The race as pure simulation: every rider and car, the crash and respawn rules, boost rewards, the
// lap clock and the finish. Nothing here touches three.js or the DOM. The game supplies how each rider
// drives (`drive`), and listens to the events (`emit`) for sound, visuals and messages.
import { CONFIG } from '../config.js';
import { clamp, loopGap } from '../util.js';
import { markFinishes } from '../race.js';
import { bumpRacers, hitScenery, placeRacer } from './bike.js';
import { stepCombat } from './combat.js';
import { hitTraffic, stepTraffic } from './traffic.js';

const CB = CONFIG.boost, CRASH = CONFIG.crash;
const noop = () => {};

// racers: the player first, then the rivals. cars: the traffic. race: { time, lap, over }. goal: metres to the finish.
// Events: 'wipe' {r, stop, cause}, 'respawn' {r}, 'hit' {kind, attacker, target, side, out},
// 'takedown' {attacker, target}, 'scrape' {r}, 'graze' {r, car}, 'near' {r}, 'landed' {r, value},
// 'bump' {a, b, force}, 'note' {text, boost}. A 'wipe' is reported before the rider is marked crashed.
export function createWorld({ track, racers, cars, race, goal, emit = noop, difficulty = { pace: 1, aggression: 1 } }) {
  return { track, racers, cars, race, goal, emit, difficulty, player: racers[0], fresh: cars.map((c) => ({ ...c })) };
}

// Puts every rider and car back at the start, with every bit of race state reset (rivals included).
export function gridWorld(w) {
  const { track, racers, cars, fresh, player } = w;
  racers.forEach((r, i) => {
    const mine = r === player;
    Object.assign(r, {
      state: 'riding', crashTime: 0, attack: null, wobble: 0, wobbleSide: 0, cooldown: 0,
      health: CONFIG.combat.health, boost: mine ? 0.4 : 0.3, finishTime: null, invuln: 0,
      gear: 1, rpm: 0.2, boosting: false, draft: 0, accel: 0, throttle: 0, braking: 0, scrape: 0,
      jump: 0, landed: 0, clock: mine ? 0 : (i - 1) * 1.7, dodge: mine ? undefined : 0,
    });
    if (mine) { delete r.pace; delete r.paceNow; r.corner = r.info.corner; } else {
      r.pace = r.info.pace * w.difficulty.pace; r.paceNow = r.pace;
      r.corner = r.info.corner * (w.difficulty.corner ?? 1);
      r.aggression = r.info.aggression * w.difficulty.aggression;
    }
    const slot = mine ? racers.length - 1 : i - 1; // the player starts at the back
    placeRacer(r, track, -6 - slot * CONFIG.rivals.spacing * 0.62, [-4.6, 0, 4.6][slot % 3]);
  });
  cars.forEach((c, i) => Object.assign(c, fresh[i]));
}

// Riding close behind someone cuts the wind and slowly fills boost.
function draft(w, r, dt) {
  let best = 0;
  for (const o of [...w.racers, ...w.cars]) {
    if (o === r || o.state === 'crashed' || o.dir < 0) continue;
    const gap = loopGap(r.s, o.s, w.track.length);
    if (gap > 2 && gap < 20 && Math.abs(o.d - r.d) < 1.3) best = Math.max(best, 1 - gap / 24);
  }
  r.draft = r.v > 35 ? best : 0;
  if (r.draft) r.boost = Math.min(1, r.boost + CB.draft * r.draft * dt);
}

function earn(w, amount, text) {
  w.player.boost = Math.min(1, w.player.boost + amount);
  if (text) w.emit('note', { text, boost: true });
}

function wipe(w, r, stop, cause) {
  if (r.state !== 'riding') return;
  w.emit('wipe', { r, stop, cause });
  Object.assign(r, { state: 'crashed', crashTime: 0, attack: null, boosting: false });
}

// A crashed rider lies still for a while, then goes back on the bike where they fell.
function crashed(w, r, dt) {
  r.crashTime += dt; r.v = 0; r.boosting = false;
  if (r.crashTime < CRASH.seconds) return;
  placeRacer(r, w.track, r.distance, clamp(r.d, -2, 2) > 0 ? 3.85 : 0.2, CRASH.respawnSpeed);
  Object.assign(r, { state: 'riding', crashTime: 0, health: CONFIG.combat.health, invuln: CRASH.invulnSeconds, gear: 1, boost: Math.max(r.boost, 0.25) });
  w.emit('respawn', { r });
}

function hit(w, e) {
  const { attacker, target, out } = e;
  w.emit('hit', e);
  if (out) {
    wipe(w, target, 0.8, 'knocked');
    if (attacker === w.player) { w.emit('takedown', { attacker, target }); earn(w, CB.takedown, `${target.name} is down`); }
  } else if (attacker === w.player) earn(w, CB.hit);
}

// One step of the race. drive(r, dt) makes a rider ride for this step (the bike physics or the rival AI).
export function stepWorld(w, dt, drive) {
  const { track, racers, cars, race, player, emit } = w;
  for (const r of racers) {
    r.invuln = Math.max(0, r.invuln - dt);
    if (r.state === 'crashed') { crashed(w, r, dt); continue; }
    draft(w, r, dt);
    drive(r, dt);
    const struck = hitScenery(r, track, dt);
    if (struck === 'crash') wipe(w, r, 0.5, r.hitBy);
    else if (struck === 'scrape') emit('scrape', { r });
    const t = hitTraffic(r, cars, track, dt);
    if (t.hit === 'crash') { wipe(w, r, t.car.dir < 0 ? -0.12 : 0.55, 'car'); t.car.v *= 0.6; }
    else if (t.hit === 'graze') emit('graze', { r, car: t.car });
    if (t.near && !race.over) { if (r === player) earn(w, CB.nearMiss, 'Near miss'); emit('near', { r }); }
    if (r === player && r.landed) {
      emit('landed', { r, value: r.landed });
      if (r.jump > 0.45) earn(w, CB.air * Math.min(2, r.jump), `${r.jump.toFixed(1)} s of air`);
    }
    if (r.height > 0.04) r.jump = r.air;
  }
  bumpRacers(racers, track, (_, e) => emit('bump', e));
  stepTraffic(cars, racers, track, dt);
  stepCombat(racers, track, dt, (e) => hit(w, e));
  race.time += dt;
  markFinishes(racers, race, w.goal);
}
