import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, loopGap, seededRandom, smoothstep, wrap } from './util.js';
import { input } from './input.js';
import * as sound from './audio.js';
import { buildResults, createRace, lapOf, markFinishes } from './race.js';
import { buildTrack } from './sim/track.js';
import { bumpRacers, createRacer, hitScenery, placeRacer, stepBike } from './sim/bike.js';
import { createRivals, racePosition, stepRival } from './sim/rivals.js';
import { reachSide, startAttack, stepCombat } from './sim/combat.js';
import { createTraffic, hitTraffic, stepTraffic } from './sim/traffic.js';
import { createRagdoll, createWreck, JOINTS, stepRagdoll, stepWreck } from './sim/ragdoll.js';
import { createStage } from './gfx/stage.js';
import { buildWorld } from './gfx/world.js';
import { createBikeModel } from './gfx/bikeModel.js';
import { createCarModel } from './gfx/carModel.js';
import { createCameraRig } from './gfx/camera.js';
import { createEffects } from './gfx/particles.js';
import { createHud } from './ui/hud.js';
import { createPerf } from './ui/perf.js';
import { createBenchPanel } from './ui/bench.js';
import { formatReport, slowest, summarize } from './bench.js';

// Ties it together: builds the world, steps the physics, draws the result.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('game');
const track = buildTrack(), GOAL = CONFIG.race.laps * track.length;

// Signs use the game's font, so wait for it (but never for long).
await Promise.race([Promise.all(['700', '800'].map((w) => document.fonts.load(`italic ${w} 40px "Barlow Condensed"`))), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

// A low sun, up the road and to the left of the start line.
const heading = track.sample(60).th - 0.42, high = 0.2;
const sunDir = new THREE.Vector3(Math.sin(heading) * Math.cos(high), Math.sin(high), -Math.cos(heading) * Math.cos(high));
const stage = createStage(canvas, sunDir, calm);
const world = buildWorld(track, stage.scene);
const fx = createEffects(stage.scene), rig = createCameraRig(stage.camera, calm);

const race = createRace(), player = createRacer(CONFIG.player), rivals = createRivals(), racers = [player, ...rivals];
const cars = createTraffic(track), fresh = cars.map((c) => ({ ...c }));
const models = new Map();
for (const r of racers) { const m = createBikeModel(r.info); models.set(r, m); stage.scene.add(m.root); }
for (const c of cars) { const m = createCarModel(c); models.set(c, m); stage.scene.add(m.root); }
const QUALITY_KEY = 'throttle-riot.quality';
function savedQuality() {
  try { const v = localStorage.getItem(QUALITY_KEY); return CONFIG.quality.levels.includes(v) ? v : 'auto'; } catch { return 'auto'; }
}
// Applies a level without saving it (the benchmark uses this).
function applyQuality(level) { world.setDetail(stage.setQuality(level)); }
function setQuality(level) {
  try { localStorage.setItem(QUALITY_KEY, level); } catch { /* storage blocked: the choice lasts for this visit */ }
  applyQuality(level);
}
const level = savedQuality();
const hud = createHud(track, racers, { start: () => begin(), resume: () => setPhase('race'), touch: input.touch, quality: setQuality, level });
applyQuality(level);
await stage.warm(new THREE.Vector3()); // compile every shader while the loading screen is up
const perf = createPerf(document.getElementById('ui'));

let slowmo = 0, clock = 0, finalLap = false, lastBeep = 0, wasBoosting = false;

function setPhase(phase) { race.phase = phase; hud.show(phase); }

function grid() {
  // The autopilot after the finish gives the player a rival's reduced pace. Take it away again.
  delete player.pace; delete player.paceNow;
  racers.forEach((r, i) => {
    clearCrash(r);
    Object.assign(r, { health: CONFIG.combat.health, boost: r === player ? 0.4 : 0.3, finishTime: null, invuln: 0, cooldown: 0, gear: 1, rpm: 0.2, boosting: false, draft: 0, accel: 0, throttle: 0, braking: 0, scrape: 0 });
    const slot = r === player ? racers.length - 1 : i - 1; // the player starts at the back
    placeRacer(r, track, -6 - slot * CONFIG.rivals.spacing * 0.62, [-4.6, 0, 4.6][slot % 3]);
  });
  cars.forEach((c, i) => Object.assign(c, fresh[i]));
}
function begin() {
  grid(); Object.assign(race, { time: 0, lap: 1, countdown: CONFIG.race.countdown + 0.6, over: 0 });
  finalLap = false; lastBeep = 0; slowmo = 0; rig.cut(); setPhase('countdown');
}

// --- Crashing ----------------------------------------------------------------------------
const here = {}, vel = new THREE.Vector3(), point = new THREE.Vector3();
function velocityOf(r) {
  track.sample(r.s, here); const a = here.th + r.psi;
  return vel.set(Math.sin(a) * r.v, r.vy, -Math.cos(a) * r.v);
}
function wipeOut(r, stop = 0.75) {
  if (r.state !== 'riding') return;
  const m = models.get(r);
  m.lod(0); // the ragdoll needs the detailed rider
  m.update(r, track, 0.016); m.root.updateMatrixWorld(true);
  const v = velocityOf(r).multiplyScalar(stop).clone(), joints = {};
  for (const n of JOINTS) joints[n] = m.joints[n].clone().applyMatrix4(m.rider.group.matrixWorld);
  r.doll = createRagdoll(joints, v, 2.6 + Math.min(4.5, r.v * 0.07));
  r.wreck = createWreck(m.root.position, v, Math.sign(r.lean) || 1); r.wreck.heading = -(here.th + r.psi);
  stage.scene.attach(m.rider.group); m.rider.group.position.set(0, 0, 0); m.rider.group.rotation.set(0, 0, 0); m.rider.group.scale.set(1, 1, 1);
  m.joints.headUp = null; m.root.visible = true;
  Object.assign(r, { state: 'crashed', crashTime: 0, attack: null, boosting: false, acc: 0 });
  for (let i = 0; i < 14; i++) fx.dust(r.wreck.x, r.wreck.y, r.wreck.z, v.x, v.z, 1.1);
  fx.sparks(r.wreck.x, r.wreck.y, r.wreck.z, v.x, v.z, 40);
  if (r === player) { slowmo = 0.55; rig.shake(1.5); stage.hurt(1); sound.crash(); hud.shout('Wipeout'); }
}
function clearCrash(r) {
  if (!r.doll) return;
  const m = models.get(r);
  m.root.add(m.rider.group); m.rider.group.position.set(0, 0, 0); m.rider.group.rotation.set(0, 0, 0);
  m.joints.headUp = new THREE.Vector3(0, 1, 0); m.tilt.visible = true;
  r.doll = r.wreck = null; r.state = 'riding';
}
function stepCrash(r, dt) {
  r.crashTime += dt; r.acc += dt;
  while (r.acc >= 1 / 120) { r.acc -= 1 / 120; stepRagdoll(r.doll, track, r.s); stepWreck(r.wreck, track, r.s, 1 / 120); }
  r.v = 0; r.boosting = false;
  const w = r.wreck, c = r.doll.pts.hips;
  if (w.contact > 4) { fx.sparks(w.x, w.y - 0.2, w.z, w.vx, w.vz, Math.random() < dt * 90 ? 5 : 0, w.y - 0.28); if (Math.abs(w.d) > track.halfWidth || Math.random() < 0.3) fx.dust(w.x, w.y - 0.2, w.z, w.vx, w.vz, 0.8); }
  if (r.doll.hit > 1.5 && Math.random() < 0.5) fx.dust(c.x, c.y - 0.1, c.z, 0, 0, 0.7);
  if (r === player && r.doll.hit > 5) { sound.thud(r.doll.hit); rig.shake(0.35); }
  if (r.crashTime < CONFIG.crash.seconds) return;
  clearCrash(r); // back on the bike, in the lane, where you fell
  placeRacer(r, track, r.distance, clamp(r.d, -2, 2) > 0 ? 3.85 : 0.2, CONFIG.crash.respawnSpeed);
  Object.assign(r, { health: CONFIG.combat.health, invuln: CONFIG.crash.invulnSeconds, gear: 1, boost: Math.max(r.boost, 0.25) });
  if (r === player) rig.cut();
}

// --- One physics step --------------------------------------------------------------------
const CB = CONFIG.boost;
function earn(amount, text) { player.boost = Math.min(1, player.boost + amount); if (text) hud.note(text, true); }

function step(dt, controls) {
  for (const r of racers) {
    r.invuln = Math.max(0, r.invuln - dt);
    if (r.state === 'crashed') { stepCrash(r, dt); continue; }
    draft(r, dt);
    if (r === player && !race.over && !bench.driving) stepBike(r, track, controls, dt);
    else stepRival(r === player && !bench.driving ? autopilot(r) : r, track, player, racers, cars, dt);
    const struck = hitScenery(r, track, dt);
    if (struck === 'crash') wipeOut(r, 0.5);
    else if (struck === 'scrape') { if (r === player) rig.shake(0.3); sparkAt(r, r.d > 0 ? 0.4 : -0.4, 0.6); }
    const t = hitTraffic(r, cars, track, dt);
    if (t.hit === 'crash') { wipeOut(r, t.car.dir < 0 ? -0.12 : 0.55); t.car.v *= 0.6; }
    else if (t.hit === 'graze') { sparkAt(r, r.d > t.car.d ? -0.4 : 0.4, 0.7); if (r === player) rig.shake(0.5); }
    if (t.near && !race.over) { earn(CB.nearMiss, 'Near miss'); sound.whoosh(); rig.shake(0.35); }
    if (r === player && r.landed) {
      sound.thud(r.landed + 2); rig.shake(Math.min(1, r.landed * 0.16)); wheelPoint(r, 0.7); for (let i = 0; i < 8; i++) fx.smoke(point.x, r.y, point.z, vel.x, vel.z, 0.3);
      if (r.jump > 0.45) earn(CB.air * Math.min(2, r.jump), `${r.jump.toFixed(1)} s of air`);
    }
    if (r.height > 0.04) r.jump = r.air;
  }
  bumpRacers(racers, track, (_, e) => { if (e.a === player || e.b === player) { sound.bump(); rig.shake(0.4); } sparkAt(e.a, (e.b.d - e.a.d) / 2, 0.6, 4); });
  stepTraffic(cars, racers, track, dt);
  stepCombat(racers, track, dt, onHit);
  race.time += dt;
  markFinishes(racers, race, GOAL);
}

function onHit({ kind, attacker, target, side, out }) {
  track.place(target.s, target.d - side * 0.3, point);
  velocityOf(target); fx.burst(point.x, target.y + 1.25, point.z, vel.x, vel.z);
  const mine = attacker === player, me = target === player;
  if (mine || me) { sound.hit(kind === 'kick'); rig.shake(kind === 'kick' ? 0.95 : 0.6); }
  if (me) stage.hurt(0.7);
  if (out) { wipeOut(target, 0.8); if (mine) { slowmo = 0.5; hud.flash(0.3); sound.crash(); earn(CB.takedown, `${target.name} is down`); } }
  else if (mine) earn(CB.hit);
}

// Riding close behind someone cuts the wind and slowly fills boost.
function draft(r, dt) {
  let best = 0;
  for (const o of [...racers, ...cars]) {
    if (o === r || o.state === 'crashed' || o.dir < 0) continue;
    const gap = loopGap(r.s, o.s, track.length);
    if (gap > 2 && gap < 20 && Math.abs(o.d - r.d) < 1.3) best = Math.max(best, 1 - gap / 24);
  }
  r.draft = r.v > 35 ? best : 0;
  if (r.draft) r.boost = Math.min(1, r.boost + CB.draft * r.draft * dt);
}
// After the finish line the game rides for you.
const autopilot = (r) => Object.assign(r, { clock: r.clock ?? 0, pace: 0.7, corner: 0.7, line: 2, weave: 0, rate: 1, aggression: 0, dodge: r.dodge ?? r.d });

const wheelPoint = (r, back) => { track.sample(r.s, here); const a = here.th + r.psi + r.slip; velocityOf(r); return point.set(here.x + Math.cos(here.th) * r.d - Math.sin(a) * back, r.y, here.z + Math.sin(here.th) * r.d + Math.cos(a) * back); };
const sparkAt = (r, side, up, n = 2) => { if (Math.random() < 0.45) { wheelPoint(r, 0); fx.sparks(point.x + Math.cos(here.th) * side, r.y + up, point.z + Math.sin(here.th) * side, vel.x, vel.z, n, r.y); } };

// Dust, smoke and tyre marks, for bikes near the camera.
function trail(r, dt) {
  if (r.state !== 'riding' || stage.camera.position.distanceToSquared(models.get(r).root.position) > 140 * 140) { fx.mark(r, 0, 0, 0, 0, 0, false); return; }
  const onGround = r.height < 0.05, hard = r.slide > 0.25 || (r.braking > 0.85 && r.v > 14) || (r.v < 14 && r.throttle > 0.9 && r.v > 0.5);
  wheelPoint(r, 0.7);
  if (onGround && r.offRoad && r.v > 5) { if (Math.random() < dt * 75) fx.dust(point.x, r.y, point.z, vel.x, vel.z, Math.min(1.2, r.v / 24)); }
  else if (onGround && hard && Math.random() < dt * 55) fx.smoke(point.x, r.y, point.z, vel.x, vel.z, 0.17);
  fx.mark(r, point.x, r.y + 0.035, point.z, Math.cos(here.th), Math.sin(here.th), onGround && hard && !r.offRoad);
  if (Math.abs(r.lean) > 0.93 && onGround && r.v > 25 && !r.offRoad && Math.random() < dt * 60) sparkAt(r, Math.sign(r.lean) * 0.5, 0.08, 2); // knee and pegs touching down
}

// --- Every frame -------------------------------------------------------------------------
function frame(real) {
  input.poll();
  if (input.hit('mute')) sound.toggleMute();
  if (input.hit('overlay')) perf.toggle();
  if (input.hit('camera')) rig.next();
  if (input.hit('confirm') && (race.phase === 'title' || (race.phase === 'results' && race.over > 4))) begin();
  else if (input.hit('pause') && (race.phase === 'race' || race.phase === 'paused')) setPhase(race.phase === 'race' ? 'paused' : 'race');
  else if (input.hit('confirm') && race.phase === 'paused') setPhase('race');

  slowmo = Math.max(0, slowmo - real);
  const dt = real * (slowmo > 0 ? 0.3 + 0.7 * smoothstep(0.2, 0, slowmo) : 1);
  const running = race.phase === 'race' || race.phase === 'results';

  if (race.phase === 'countdown') {
    race.countdown -= real;
    const n = Math.ceil(race.countdown);
    if (n !== lastBeep && n <= 3 && n > 0) { lastBeep = n; hud.shout(n); sound.beep(false); }
    const rev = input.riding(false).throttle; player.rpm = damp(player.rpm, 0.2 + rev * (0.55 + Math.random() * 0.25), 8, real); player.throttle = rev;
    if (race.countdown <= 0) { hud.shout('Go'); sound.beep(true); setPhase('race'); if (rev) earn(0.1); }
  }
  if (running) {
    const controls = input.riding(hud.isTouch());
    if (player.state === 'riding' && !race.over) {
      if (input.hit('punchLeft') && startAttack(player, 'punch', -1)) sound.swing();
      if (input.hit('punchRight') && startAttack(player, 'punch', 1)) sound.swing();
      if (input.hit('kick') && startAttack(player, 'kick', reachSide(player, racers, 'kick', track.length) || (controls.steer < 0 ? -1 : 1))) sound.swing();
    }
    const n = Math.max(1, Math.ceil(dt * 120)); // small steps keep the springs steady at any frame rate
    for (let i = 0; i < n; i++) step(dt / n, controls);
    if (player.boosting && !wasBoosting) { sound.boost(); rig.shake(0.4); }
    wasBoosting = player.boosting;
    const lap = lapOf(player.distance, track.length);
    if (lap > race.lap) { race.lap = lap; if (lap === CONFIG.race.laps && !finalLap) { finalLap = true; hud.shout('Final lap'); } }
    if (player.finishTime !== null && !race.over) { race.over = 0.001; hud.shout('Finish'); sound.beep(true); }
    if (race.over) {
      race.over += real;
      if (race.over > 2.6 && race.phase === 'race') setPhase('results');
      if (race.phase === 'results' && (race.shown ?? 0) < race.over - 0.5) { race.shown = race.over; const focus = document.activeElement?.className === 'go-btn'; hud.results(buildResults(racers)); if (focus) document.querySelector('.results button')?.focus(); }
    } else race.shown = 0;
    for (const r of racers) trail(r, dt);
  }
  sound.ride(race.phase === 'race' || race.phase === 'countdown' ? player : null);
  if (race.phase !== 'paused') draw(dt, real);
  input.endFrame();
}

function draw(dt, real) {
  clock += dt;
  for (const r of racers) {
    const m = models.get(r);
    if (r.state === 'crashed') {
      m.lod(0);
      for (const n of JOINTS) m.joints[n].copy(r.doll.pts[n]);
      m.rider.place(m.joints);
      const w = r.wreck; m.root.position.set(w.x, w.y - 0.3 + Math.abs(Math.sin(w.roll)) * 0.2, w.z); m.root.rotation.set(-w.flip, w.heading + w.turn, w.roll);
    } else {
      m.update(r, track, dt);
      const d = Math.sqrt(m.root.position.distanceToSquared(stage.camera.position));
      m.lod(r === player ? 0 : d);
      if (r !== player && d > 450) m.root.visible = false;
    }
    if (r === player && rig.onboard() && r.state === 'riding' && race.phase !== 'title') m.rider.group.traverse((o) => { o.layers.set(1); }); else if (r === player) m.rider.group.traverse((o) => o.layers.set(0));
  }
  for (const c of cars) { const m = models.get(c); m.update(c, track, dt); m.root.visible = m.root.position.distanceToSquared(stage.camera.position) < 700 * 700; }
  const doll = player.doll?.pts.chest;
  rig.update(player, track, dt, { orbit: race.phase === 'title' || race.phase === 'results', target: doll });
  fx.update(dt, stage.renderer.domElement.height);
  if (race.phase !== 'title') hud.update(player, race, racePosition(player, rivals));
  const fast = smoothstep(38, 88, player.v) * 0.75 + (player.boosting ? 0.55 : 0);
  world.update(stage.camera);
  stage.render(doll ? point.copy(doll) : models.get(player).root.position, race.phase === 'race' && !doll ? fast : 0, clock, real);
}

// --- Benchmark (/#bench): the autopilot rides one lap on High, then one on Low ---------------
const BENCH_LEVELS = ['high', 'low'], BENCH_WARM = 30, BENCH_TIMEOUT = 180, BENCH_SEED = 20240601;
const realRandom = Math.random;
const bench = { on: false, driving: false, index: 0, level: '', frames: [], goal: null, results: [] };
const benchPanel = createBenchPanel(document.getElementById('ui'));
function benchEnv() {
  const s = stage.stats();
  return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, scale: s.scale, warm: BENCH_WARM };
}
function benchStart(index) {
  Object.assign(bench, { index, level: BENCH_LEVELS[index], frames: [], goal: null, on: true });
  Math.random = seededRandom(BENCH_SEED); // the same race on every lap and every run
  applyQuality(bench.level); // not saved: the player's choice goes back at the end
  begin();
  // The rival AI drives the player, with calm, steady settings.
  Object.assign(player, { pace: 0.96, paceNow: 0.96, corner: 0.9, line: 0, weave: 0.6, rate: 0.5, aggression: 0, dodge: 0, clock: 0 });
  bench.driving = true;
}
function benchFrame(ms) {
  if (!bench.on || race.phase !== 'race') return;
  if (bench.goal === null) bench.goal = player.distance + track.length;
  const s = stage.stats();
  bench.frames.push({ ms, calls: s.calls, tris: s.triangles, t: race.time, programs: s.programs });
  const done = player.distance >= bench.goal;
  if (done || race.time > BENCH_TIMEOUT) benchFinish(done);
}
function benchFinish(done) {
  const all = bench.frames, frames = all.slice(BENCH_WARM), s = stage.stats();
  bench.results.push({ level: bench.level, buffer: `${s.w}x${s.h}`, complete: done, time: race.time, frames: frames.length, ...summarize(frames),
    slow: slowest(all, 5), programs: [all[0]?.programs ?? 0, all.at(-1)?.programs ?? 0] });
  bench.on = bench.driving = false;
  if (bench.index + 1 < BENCH_LEVELS.length) benchStart(bench.index + 1);
  else {
    Math.random = realRandom; applyQuality(savedQuality()); // back to the player's own setting
    setPhase('paused'); benchPanel.show(formatReport(bench.results, benchEnv()));
  }
}

grid(); hud.show('title');
if (location.hash === '#bench') { window.bench = bench; benchStart(0); }
let last = performance.now();
function loop(now) {
  const ms = now - last; last = now;
  if (ms > 0 && ms < 200 && race.phase !== 'paused') stage.watch(ms);
  frame(bench.driving ? 1 / 60 : clamp(ms / 1000, 0.001, 0.05)); // the bench steps at a fixed 1/60 s
  perf.frame(ms, stage);
  benchFrame(ms);
  requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && race.phase === 'race' && !race.over) setPhase('paused'); last = performance.now(); stage.settle(); });
if (import.meta.env.DEV && location.hash === '#test') window.game = { models, bench, frame, race, player, rivals, racers, cars, track, rig, stage, hud, begin, wipeOut, draw, placeRacer, input };
else requestAnimationFrame(loop);
