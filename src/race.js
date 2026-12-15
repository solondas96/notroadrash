import { CONFIG } from './config.js';
import { clamp } from './util.js';

// The race flow: title, countdown, race, pause and results. The world itself lives in main.js.
//   phase     'title' | 'countdown' | 'race' | 'paused' | 'results'
//   time      race time in seconds (counts up during the race)
//   countdown seconds left before the start
//   lap       the player's current lap
//   message   a short message on screen, like GO! or FINISH!
//   results   finishing order, once the player has finished

export function createRace() {
  return { phase: 'title', time: 0, countdown: 0, lap: 1, message: '', messageTime: 0, results: [] };
}

export function beginCountdown(race) {
  race.phase = 'countdown';
  race.countdown = CONFIG.race.countdown;
  race.time = 0;
  race.lap = 1;
  race.results = [];
  race.message = '';
}

// Counts the countdown down. Returns true on the frame the race starts.
export function tickCountdown(race, dt) {
  race.countdown -= dt;
  if (race.countdown > 0) return false;
  race.phase = 'race';
  race.time = 0;
  flash(race, 'GO!');
  return true;
}

export function flash(race, text) {
  race.message = text;
  race.messageTime = CONFIG.race.messageSeconds;
}

export function tickMessage(race, dt) {
  race.messageTime = Math.max(0, race.messageTime - dt);
  if (race.messageTime === 0) race.message = '';
}

// The lap a distance falls in, from 1 up to the number of laps.
export function lapOf(distance, trackLength) {
  return clamp(Math.floor(distance / trackLength) + 1, 1, CONFIG.race.laps);
}

// Records the race time for any racer that has just crossed the finish line.
export function markFinishes(racers, race, goal) {
  for (const r of racers) {
    if (r.finishTime === null && r.distance >= goal) r.finishTime = race.time;
  }
}

// Finishing order. Racers who finished come first, by time. The rest follow, by distance.
export function buildResults(racers) {
  return [...racers]
    .sort((a, b) => {
      const fa = a.finishTime !== null;
      const fb = b.finishTime !== null;
      if (fa && fb) return a.finishTime - b.finishTime;
      if (fa !== fb) return fa ? -1 : 1;
      return b.distance - a.distance;
    })
    .map((r) => ({ name: r.name ?? 'You', time: r.finishTime }));
}

// m:ss.hh, or -- for a racer who hasn't finished.
export function formatTime(t) {
  if (t === null || t === undefined) return '--';
  const minutes = Math.floor(t / 60);
  const seconds = (t % 60).toFixed(2).padStart(5, '0');
  return `${minutes}:${seconds}`;
}
