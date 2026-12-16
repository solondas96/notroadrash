// Sound, made live with the Web Audio API. Browsers only allow it after a key, click or tap.
let ctx = null, master, engine, wind, skid, scrape, muted = false, noiseBuffer;

function start() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  ctx = new Audio();
  const squash = ctx.createDynamicsCompressor(); squash.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(squash);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // Engine: a four-cylinder note from several tones, roughened by a wave shaper.
  const shape = ctx.createWaveShaper(); shape.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 3.2));
  const tone = ctx.createBiquadFilter(), gain = ctx.createGain(); tone.type = 'lowpass'; tone.Q.value = 1.2; gain.gain.value = 0;
  const oscs = [[1, 'sawtooth', 0.4], [0.5, 'square', 0.28], [2.005, 'sawtooth', 0.16], [1.5, 'triangle', 0.2]].map(([ratio, type, vol]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; g.gain.value = vol; o.connect(g).connect(shape); o.start(); return [o, ratio];
  });
  shape.connect(tone).connect(gain).connect(master);
  engine = { oscs, tone, gain };
  const bed = (type, freq, q) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuffer; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(master); s.start(); return { f, g }; };
  wind = bed('bandpass', 500, 0.5); skid = bed('bandpass', 1500, 5); scrape = bed('bandpass', 3400, 1.6);
}
for (const e of ['keydown', 'pointerdown']) window.addEventListener(e, start);

const to = (param, v, t = 0.05) => param.setTargetAtTime(v, ctx.currentTime, t);
export const toggleMute = () => { muted = !muted; if (ctx) to(master.gain, muted ? 0 : 0.6); return muted; };

// Called every frame with the player's state, or null for silence.
export function ride(p) {
  if (!ctx) return;
  const on = p && p.state === 'riding', f = on ? 46 + p.rpm * 178 : 40;
  for (const [o, ratio] of engine.oscs) to(o.frequency, f * ratio, 0.025);
  to(engine.tone.frequency, on ? 350 + p.rpm * 1500 + p.throttle * 1500 + (p.boosting ? 1500 : 0) : 200);
  to(engine.gain.gain, on ? 0.085 + p.throttle * 0.085 + (p.boosting ? 0.04 : 0) : 0);
  const v = p ? p.v / 80 : 0;
  to(wind.f.frequency, 300 + v * 1300); to(wind.g.gain, on ? v * v * 0.3 : 0);
  to(skid.g.gain, on && !p.offRoad ? Math.max(0, p.slide - 0.15) * 0.22 + (p.braking > 0.8 && p.v > 18 ? 0.05 : 0) : 0);
  to(scrape.g.gain, p ? p.scrape * 0.3 : 0, 0.02);
}

function noise(seconds, vol, freq, type = 'lowpass', endFreq = freq) {
  if (!ctx) return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuffer; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(endFreq, t + seconds);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + seconds);
}
function tone(f0, f1, seconds, vol, type = 'sine') {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + seconds);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  o.connect(g).connect(master); o.start(t); o.stop(t + seconds);
}
export const swing = () => noise(0.16, 0.16, 700, 'bandpass', 2400);
export const hit = (hard) => { tone(hard ? 150 : 210, 45, 0.16, 0.7); noise(0.1, 0.5, hard ? 1300 : 2400); };
export const crash = () => { tone(110, 28, 0.55, 0.9); noise(0.9, 0.8, 2600, 'lowpass', 180); noise(0.35, 0.35, 4200, 'bandpass', 1500); };
export const thud = (v) => { tone(90, 34, 0.18, Math.min(0.6, v * 0.09)); noise(0.1, Math.min(0.3, v * 0.05), 600); };
export const bump = () => noise(0.09, 0.28, 1500);
export const whoosh = () => noise(0.5, 0.34, 2200, 'bandpass', 320);
export const boost = () => { noise(0.6, 0.3, 400, 'bandpass', 2600); tone(70, 160, 0.4, 0.3); };
export const beep = (go) => tone(go ? 880 : 440, go ? 880 : 440, go ? 0.5 : 0.14, 0.2, 'square');
