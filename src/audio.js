import { CONFIG } from './config.js';

// Sound, made with the Web Audio API. Nothing is loaded from files.
// Browsers only allow sound after a key press, so the audio starts on the first key.

const cfg = CONFIG.audio;
let ctx = null;
let master = null;
let engine = null;
let muted = false;

function ensureContext() {
  if (ctx) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  ctx = new AudioCtx();

  master = ctx.createGain();
  master.gain.value = muted ? 0 : cfg.master;
  master.connect(ctx.destination);

  // A looping engine tone. Its pitch and loudness follow the speed.
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = cfg.engineLow;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  osc.start();
  engine = { osc, gain };
}

// Start sound on the first key press. Calling this again is harmless.
function unlock() {
  ensureContext();
  if (ctx && ctx.state === 'suspended') ctx.resume();
}
window.addEventListener('keydown', unlock);

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : cfg.master;
  return muted;
}

export function isMuted() {
  return muted;
}

// speed is 0..1 (fraction of top speed). Pass 0 when the engine should be quiet.
export function setEngine(speed) {
  if (!engine) return;
  const t = ctx.currentTime;
  const f = Math.max(0, Math.min(1, speed));
  engine.osc.frequency.setTargetAtTime(cfg.engineLow + (cfg.engineHigh - cfg.engineLow) * f, t, 0.05);
  engine.gain.gain.setTargetAtTime(cfg.engineVolume * (0.25 + 0.75 * f), t, 0.05);
}

// A short burst of filtered noise: a punch, a graze, the crash's rumble.
function noise(duration, volume, frequency, type = 'bandpass') {
  if (!ctx) return;
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start();
}

// A tone that fades out, for beeps and the thud of a crash.
function tone(frequency, duration, volume, type = 'square') {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  const gain = ctx.createGain();
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t);
  osc.stop(t + duration);
}

export function punch() { noise(0.12, cfg.punch, 1200); }
export function kick() { noise(0.18, cfg.kick, 600, 'lowpass'); }
export function graze() { noise(0.08, cfg.graze, 2000); }
export function crash() {
  noise(0.5, cfg.crash, 300, 'lowpass');
  tone(90, 0.4, cfg.crash, 'sine');
}
// Countdown beeps: low for 3, 2, 1, and a higher one for GO.
export function beep(isGo) {
  tone(isGo ? 880 : 440, isGo ? 0.4 : 0.12, cfg.beep);
}
