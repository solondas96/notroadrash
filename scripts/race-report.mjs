// Headless races: runs seeded full races with the game's own rules and reports crashes per rival, by cause.
// Usage: node scripts/race-report.mjs [races=10] [firstSeed=1]
// Prints crashes per rival, then simulated finishing times for each difficulty.
import { CONFIG } from '../src/config.js';
import { createRace } from '../src/race.js';
import { buildTrack } from '../src/sim/track.js';
import { createRacer, stepBike } from '../src/sim/bike.js';
import { createRivals, stepRival } from '../src/sim/rivals.js';
import { createTraffic } from '../src/sim/traffic.js';
import { createWorld, gridWorld, stepWorld } from '../src/sim/world.js';
import { seedSim } from '../src/sim/random.js';

const DT = 1 / 120;
const CAUSES = ['car', 'scenery', 'rail', 'knocked'];
const PLAYER_AI = { pace: 0.96, corner: 0.9, line: 0, weave: 0.6, rate: 0.5, aggression: 0, dodge: 0 };

// One race. The player rides the rival AI (no crashes of its own are counted). Returns per-rider results.
export function runRace(seed, track = buildTrack(), level = 'normal') {
  const difficulty = CONFIG.difficulty[level];
  const player = createRacer({ name: 'You', bike: '#fff', accent: '#fff', suit: '#000', helmet: '#fff', aggression: 0, pace: 1, corner: 0.9, line: 0, weave: 0, rate: 0 });
  const rivals = createRivals();
  const racers = [player, ...rivals];
  const cars = createTraffic(track, Math.round(CONFIG.traffic.count * difficulty.traffic));
  const race = createRace();
  const crashes = new Map(racers.map((r) => [r, Object.fromEntries(CAUSES.map((c) => [c, 0]))]));
  const w = createWorld({ track, racers, cars, race, goal: CONFIG.race.laps * track.length, difficulty,
    emit: (type, d) => { if (type === 'wipe') crashes.get(d.r)[d.cause] += 1; } });
  gridWorld(w);
  Object.assign(player, PLAYER_AI); delete player.paceNow;
  seedSim(seed);
  while (race.time < 400 && !racers.every((r) => r.finishTime !== null)) {
    stepWorld(w, DT, (r, d) => {
      if (r === player) stepRival(r, track, racers[1], racers, cars, d);
      else stepRival(r, track, player, racers, cars, d);
    });
  }
  return racers.map((r) => ({ name: r.name, finish: r.finishTime, crashes: crashes.get(r) }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = Number(process.argv[2] || 10), first = Number(process.argv[3] || 1);
  const track = buildTrack();
  const totals = new Map();
  for (let seed = first; seed < first + n; seed++) {
    for (const r of runRace(seed, track)) {
      if (r.name === 'You') continue;
      const t = totals.get(r.name) ?? Object.fromEntries(CAUSES.map((c) => [c, 0]));
      for (const c of CAUSES) t[c] += r.crashes[c];
      totals.set(r.name, t);
    }
  }
  console.log(`Crashes per rival per race, normal difficulty, seeds ${first}-${first + n - 1}:`);
  console.log(`${'rival'.padEnd(14)}${CAUSES.map((c) => c.padStart(10)).join('')}${'all'.padStart(10)}`);
  let carAvg = 0;
  for (const [name, t] of totals) {
    const per = Object.fromEntries(CAUSES.map((c) => [c, t[c] / n]));
    carAvg += per.car / totals.size;
    console.log(`${name.padEnd(14)}${CAUSES.map((c) => per[c].toFixed(2).padStart(10)).join('')}${CAUSES.reduce((a, c) => a + per[c], 0).toFixed(2).padStart(10)}`);
  }
  console.log(`average crashes into cars per rival per race: ${carAvg.toFixed(2)}`);

  // Finishing times. The player is a stand-in rider (the rival AI at pace 0.96), since a real player's time depends on the player.
  console.log('');
  console.log(`Simulated finishing times, ${n} seeded races each (stand-in player = the rival AI at pace 0.96):`);
  console.log(`${'difficulty'.padEnd(12)}${'stand-in'.padStart(12)}${'rivals avg'.padStart(12)}${'fastest'.padStart(12)}${'finished'.padStart(12)}`);
  for (const level of CONFIG.difficulty.levels) {
    const you = [], rivalsT = [], fastest = [];
    let finished = 0, total = 0;
    for (let seed = first; seed < first + n; seed++) {
      const res = runRace(seed, track, level);
      for (const r of res) { total++; if (r.finish !== null) finished++; }
      you.push(res[0].finish);
      const rs = res.slice(1).map((r) => r.finish).filter((f) => f !== null);
      rivalsT.push(rs.reduce((a, b) => a + b, 0) / rs.length);
      fastest.push(Math.min(...res.map((r) => r.finish ?? Infinity)));
    }
    const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    console.log(`${level.padEnd(12)}${(mean(you).toFixed(1) + ' s').padStart(12)}${(mean(rivalsT).toFixed(1) + ' s').padStart(12)}${(mean(fastest).toFixed(1) + ' s').padStart(12)}${(finished + '/' + total).padStart(12)}`);
  }
}
