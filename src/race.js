import { CONFIG } from './config.js';
import { clamp } from './util.js';

// Race flow. phase: 'title' | 'countdown' | 'race' | 'paused' | 'results'
export const createRace = () => ({ phase: 'title', time: 0, countdown: 0, lap: 1, over: 0 });
export const lapOf = (distance, length) => clamp(Math.floor(distance / length) + 1, 1, CONFIG.race.laps);

export function markFinishes(racers, race, goal) {
  for (const r of racers) if (r.finishTime === null && r.distance >= goal) r.finishTime = race.time - (r.distance - goal) / Math.max(r.v, 1);
}
// Finishers by time, then everyone else by how far they got.
export const buildResults = (racers) => [...racers]
  .sort((a, b) => (a.finishTime ?? 1e9 - a.distance) - (b.finishTime ?? 1e9 - b.distance))
  .map((r) => ({ name: r.name, bike: r.bike, time: r.finishTime, me: r === racers[0] }));

export function formatTime(t) {
  return `${Math.floor(t / 60)}:${(Math.floor((t % 60) * 100) / 100).toFixed(2).padStart(5, '0')}`;
}
