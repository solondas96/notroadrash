// Best times, per difficulty: the fastest lap and the fastest race. Pure: the game saves them.
// Returns the updated bests, and whether the lap or the race beat the stored best.
export function recordTimes(bests, level, { lap = null, race = null }) {
  const cur = bests[level] ?? {};
  const next = { ...cur };
  const isNew = { lap: false, race: false };
  if (lap !== null && (cur.lap == null || lap < cur.lap)) { next.lap = lap; isNew.lap = true; }
  if (race !== null && (cur.race == null || race < cur.race)) { next.race = race; isNew.race = true; }
  return { bests: { ...bests, [level]: next }, ...isNew };
}
