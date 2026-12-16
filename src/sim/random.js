// The race's own random numbers. Seeded per race, so the same seed plays out the same way every time.
// Visual effects must not use this (they use Math.random), so they can never change the race.
import { seededRandom } from '../util.js';

let rng = seededRandom(1);
export function seedSim(seed) { rng = seededRandom(seed); }
export const rand = () => rng();
