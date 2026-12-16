import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, smoothstep, wrap } from './util.js';
import { input } from './input.js';
import * as sound from './audio.js';
import { buildResults, createRace, lapOf } from './race.js';
import { buildTrack } from './sim/track.js';
import { createRacer, placeRacer, stepBike } from './sim/bike.js';
import { createWorld, gridWorld, stepWorld } from './sim/world.js';
import { seedSim } from './sim/random.js';
import { recordTimes } from './best.js';
import { createRivals, racePosition, stepRival } from './sim/rivals.js';
import { reachSide, startAttack } from './sim/combat.js';
import { createTraffic } from './sim/traffic.js';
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
let difficulty = savedDifficulty();
let cars = createTraffic(track, Math.round(CONFIG.traffic.count * CONFIG.difficulty[difficulty].traffic));
const models = new Map();
for (const r of racers) { const m = createBikeModel(r.info); models.set(r, m); stage.scene.add(m.root); }
for (const c of cars) { const m = createCarModel(c); models.set(c, m); stage.scene.add(m.root); }
let sim = createWorld({ track, racers, cars, race, goal: GOAL, emit: onEvent, difficulty: CONFIG.difficulty[difficulty] });
const DIFFICULTY_KEY = 'throttle-riot.difficulty';
function savedDifficulty() {
  try { const v = localStorage.getItem(DIFFICULTY_KEY); return CONFIG.difficulty.levels.includes(v) ? v : 'normal'; } catch { return 'normal'; }
}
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
// Changes the rivals' pace and the traffic. Only between races (from the title screen).
function setDifficulty(level) {
  try { localStorage.setItem(DIFFICULTY_KEY, level); } catch { /* storage blocked: the choice lasts for this visit */ }
  difficulty = level; hud.setBests(level, bests[level]);
  for (const c of cars) { const m = models.get(c); if (m) stage.scene.remove(m.root); models.delete(c); }
  cars = createTraffic(track, Math.round(CONFIG.traffic.count * CONFIG.difficulty[level].traffic));
  for (const c of cars) { const m = createCarModel(c); models.set(c, m); stage.scene.add(m.root); }
  sim = createWorld({ track, racers, cars, race, goal: GOAL, emit: onEvent, difficulty: CONFIG.difficulty[level] });
  grid();
}
// Best lap and best race for each difficulty. Bench laps are never recorded.
const BEST_KEY = 'throttle-riot.best';
let bests = (() => { try { return JSON.parse(localStorage.getItem(BEST_KEY)) ?? {}; } catch { return {}; } })();
function saveBests() { try { localStorage.setItem(BEST_KEY, JSON.stringify(bests)); } catch { /* storage blocked: the best lasts for this visit */ } }
let lapStart = 0, run = { lap: null, newLap: false, newRace: false }; // this race's own best lap, and what is new
function recordLap(t) {
  if (bench.on) return;
  const res = recordTimes(bests, difficulty, { lap: t });
  bests = res.bests; saveBests();
  run.lap = run.lap === null ? t : Math.min(run.lap, t); run.newLap ||= res.lap;
}
function recordRace(t) {
  if (bench.on) return;
  const res = recordTimes(bests, difficulty, { race: t });
  bests = res.bests; saveBests(); run.newRace ||= res.race;
}
const hud = createHud(track, racers, { start: () => begin(), resume: () => setPhase('race'), touch: input.touch, quality: setQuality, level, difficulty: setDifficulty, difficultyLevel: difficulty });
applyQuality(level);
await stage.warm(new THREE.Vector3()); // compile every shader while the loading screen is up
const perf = createPerf(document.getElementById('ui'));

let slowmo = 0, clock = 0, finalLap = false, lastBeep = 0, wasBoosting = false;

function setPhase(phase) { race.phase = phase; hud.show(phase); }

function grid() {
  for (const r of racers) clearCrash(r);
  gridWorld(sim);
}
function begin() {
  grid(); seedSim(bench.on ? BENCH_SEED : Math.random() * 2 ** 32); // a bench lap is the same race every time
  Object.assign(race, { time: 0, lap: 1, countdown: CONFIG.race.countdown + 0.6, over: 0 });
  finalLap = false; lastBeep = 0; slowmo = 0; rig.cut(); setPhase('countdown');
  lapStart = 0; run = { lap: null, newLap: false, newRace: false };
}

// --- Crashing ----------------------------------------------------------------------------
const here = {}, vel = new THREE.Vector3(), point = new THREE.Vector3();
function velocityOf(r) {
  track.sample(r.s, here); const a = here.th + r.psi;
  return vel.set(Math.sin(a) * r.v, r.vy, -Math.cos(a) * r.v);
}
function wipeOut(r, stop = 0.75) {
  const m = models.get(r);
  m.lod(0); // the ragdoll needs the detailed rider
  m.update(r, track, 0.016); m.root.updateMatrixWorld(true);
  const v = velocityOf(r).multiplyScalar(stop).clone(), joints = {};
  for (const n of JOINTS) joints[n] = m.joints[n].clone().applyMatrix4(m.rider.group.matrixWorld);
  r.doll = createRagdoll(joints, v, 2.6 + Math.min(4.5, r.v * 0.07));
  r.wreck = createWreck(m.root.position, v, Math.sign(r.lean) || 1); r.wreck.heading = -(here.th + r.psi);
  stage.scene.attach(m.rider.group); m.rider.group.position.set(0, 0, 0); m.rider.group.rotation.set(0, 0, 0); m.rider.group.scale.set(1, 1, 1);
  m.joints.headUp = null; m.root.visible = true;
  r.acc = 0;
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
  r.acc += dt;
  while (r.acc >= 1 / 120) { r.acc -= 1 / 120; stepRagdoll(r.doll, track, r.s); stepWreck(r.wreck, track, r.s, 1 / 120); }
  r.v = 0; r.boosting = false;
  const w = r.wreck, c = r.doll.pts.hips;
  if (w.contact > 4) { fx.sparks(w.x, w.y - 0.2, w.z, w.vx, w.vz, Math.random() < dt * 90 ? 5 : 0, w.y - 0.28); if (Math.abs(w.d) > track.halfWidth || Math.random() < 0.3) fx.dust(w.x, w.y - 0.2, w.z, w.vx, w.vz, 0.8); }
  if (r.doll.hit > 1.5 && Math.random() < 0.5) fx.dust(c.x, c.y - 0.1, c.z, 0, 0, 0.7);
  if (r === player && r.doll.hit > 5) { sound.thud(r.doll.hit); rig.shake(0.35); }
}

// --- One physics step --------------------------------------------------------------------
const CB = CONFIG.boost;
function earn(amount, text) { player.boost = Math.min(1, player.boost + amount); if (text) hud.note(text, true); }

// The race itself runs in src/sim/world.js. Each step, riders drive, then the world reports what happened.
function step(dt, controls) {
  stepWorld(sim, dt, (r, d) => {
    if (r === player && !race.over && !bench.driving) stepBike(r, track, controls, d);
    else stepRival(r === player && !bench.driving ? autopilot(r) : r, track, player, racers, cars, d);
  });
  for (const r of racers) if (r.state === 'crashed') stepCrash(r, dt);
}

// Turns the world's events into sound, camera shake, sparks and messages.
function onEvent(type, d) {
  switch (type) {
    case 'wipe': wipeOut(d.r, d.stop); break;
    case 'respawn': clearCrash(d.r); if (d.r === player) rig.cut(); break;
    case 'hit': {
      const { kind, target, side } = d;
      track.place(target.s, target.d - side * 0.3, point);
      velocityOf(target); fx.burst(point.x, target.y + 1.25, point.z, vel.x, vel.z);
      const mine = d.attacker === player, me = target === player;
      if (mine || me) { sound.hit(kind === 'kick'); rig.shake(kind === 'kick' ? 0.95 : 0.6); }
      if (me) stage.hurt(0.7);
      break;
    }
    case 'takedown': slowmo = 0.5; hud.flash(0.3); sound.crash(); break;
    case 'note': hud.note(d.text, d.boost); break;
    case 'scrape': if (d.r === player) rig.shake(0.3); sparkAt(d.r, d.r.d > 0 ? 0.4 : -0.4, 0.6); break;
    case 'graze': sparkAt(d.r, d.r.d > d.car.d ? -0.4 : 0.4, 0.7); if (d.r === player) rig.shake(0.5); break;
    case 'near': if (d.r === player) { sound.whoosh(); rig.shake(0.35); } break;
    case 'landed': {
      const r = d.r;
      sound.thud(d.value + 2); rig.shake(Math.min(1, d.value * 0.16)); wheelPoint(r, 0.7);
      for (let i = 0; i < 8; i++) fx.smoke(point.x, r.y, point.z, vel.x, vel.z, 0.3);
      break;
    }
    case 'bump':
      if (d.a === player || d.b === player) { sound.bump(); rig.shake(0.4); }
      sparkAt(d.a, (d.b.d - d.a.d) / 2, 0.6, 4);
      break;
  }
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
    if (lap > race.lap) { recordLap(race.time - lapStart); lapStart = race.time; race.lap = lap; if (lap === CONFIG.race.laps && !finalLap) { finalLap = true; hud.shout('Final lap'); } }
    if (player.finishTime !== null && !race.over) { race.over = 0.001; hud.shout('Finish'); sound.beep(true); recordLap(player.finishTime - lapStart); recordRace(player.finishTime); }
    if (race.over) {
      race.over += real;
      if (race.over > 2.6 && race.phase === 'race') setPhase('results');
      if (race.phase === 'results' && (race.shown ?? 0) < race.over - 0.5) { race.shown = race.over; const focus = document.activeElement?.className === 'go-btn'; hud.results(buildResults(racers), { best: bests[difficulty], ...run }); if (focus) document.querySelector('.results button')?.focus(); }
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
const bench = { on: false, driving: false, index: 0, level: '', frames: [], goal: null, results: [] };
const benchPanel = createBenchPanel(document.getElementById('ui'));
function benchEnv() {
  const s = stage.stats();
  return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, scale: s.scale, warm: BENCH_WARM };
}
function benchStart(index) {
  Object.assign(bench, { index, level: BENCH_LEVELS[index], frames: [], goal: null, on: true });
  applyQuality(bench.level); // not saved: the player's choice goes back at the end
  begin(); // seeds the race with BENCH_SEED, so every lap and every run is the same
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
    applyQuality(savedQuality()); // back to the player's own setting
    setPhase('paused'); benchPanel.show(formatReport(bench.results, benchEnv()));
  }
}

grid(); hud.show('title'); hud.setBests(difficulty, bests[difficulty]);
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
