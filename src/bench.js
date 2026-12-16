// Benchmark numbers. Pure functions, so they can be tested in Node.

// The value below which `p` (0..1) of the sorted values fall.
export function percentile(values, p) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// frames: [{ ms, calls, tris }] for one lap.
export function summarize(frames) {
  const ms = frames.map((f) => f.ms);
  return {
    frames: ms.length,
    avg: mean(ms),
    p95: percentile(ms, 0.95),
    worst: Math.max(...ms),
    calls: Math.round(mean(frames.map((f) => f.calls))),
    tris: Math.round(mean(frames.map((f) => f.tris))),
  };
}

// The n slowest frames, worst first, each with its race time and shader program count.
export function slowest(frames, n = 5) {
  return frames.map((f, i) => ({ ...f, i })).sort((a, b) => b.ms - a.ms).slice(0, n);
}

// The text the Copy button puts on the clipboard.
export function formatReport(results, env) {
  const lines = [
    'Throttle Riot benchmark (/#bench)',
    `Window ${env.width}x${env.height} CSS px, device pixel ratio ${env.dpr}, scale ${env.scale.toFixed(2)}`,
    `Each lap runs at the quality named below, with a fixed 1/60 s step and the same seed. The first ${env.warm} frames of each lap are left out, for shader warm-up.`,
    '',
  ];
  for (const r of results) {
    lines.push(`${r.level}: ${r.complete ? 'lap complete' : 'lap NOT complete'} in ${r.time.toFixed(1)} s, ${r.frames} frames, drawing buffer ${r.buffer}`);
    lines.push(`  frame time  avg ${r.avg.toFixed(1)} ms   p95 ${r.p95.toFixed(1)} ms   worst ${r.worst.toFixed(1)} ms`);
    lines.push(`  draw calls  ${r.calls} (average)    triangles ${(r.tris / 1000).toFixed(0)}k (average)`);
    lines.push(`  shader programs ${r.programs[0]} at start, ${r.programs[1]} at finish`);
    lines.push('  slowest frames (race time, programs):');
    for (const f of r.slow) lines.push(`    ${f.ms.toFixed(1)} ms at ${f.t.toFixed(2)} s, programs ${f.programs}`);
  }
  return lines.join('\n');
}
