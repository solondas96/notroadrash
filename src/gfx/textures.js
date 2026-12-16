import * as THREE from 'three';
import { clamp, seededRandom } from '../util.js';

// Every texture is painted in code at start-up. Nothing is downloaded.
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texture(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 12;
  return t;
}

// Noise that repeats at its edges: a few octaves of blurred random grids.
function tileNoise(size, octaves, seed) {
  const rng = seededRandom(seed), out = new Float32Array(size * size);
  let total = 0;
  for (const [cells, amp] of octaves) {
    const g = Float32Array.from({ length: cells * cells }, rng);
    total += amp;
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells, y0 = Math.floor(fy), ty = fy - y0, v = ty * ty * (3 - 2 * ty), r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, x0 = Math.floor(fx), tx = fx - x0, u = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * u, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * u;
        out[y * size + x] += (a + (b - a) * v) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
function normalMap(height, size, strength) {
  const c = canvas(size, size), g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data, m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + ((x - 1) & m)] - height[y * size + ((x + 1) & m)]) * strength;
    const dy = (height[((y - 1) & m) * size + x] - height[((y + 1) & m) * size + x]) * strength;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    d[i] = (dx * l * 0.5 + 0.5) * 255; d[i + 1] = (-dy * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return texture(c, { srgb: false });
}

// The road, painted across its full width: worn tarmac, lanes, tyre tracks, cracks and repairs.
export function roadTextures() {
  const W = 1024, H = 2048, M = W / 15.2; // M = pixels per metre, across
  const rng = seededRandom(5);
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#5a595c'; g.fillRect(0, 0, W, H);
  const my = H / 36; // pixels per metre, along (the texture covers 36 m)
  for (const lane of [-5.6, -2.1, 2.1, 5.6]) for (const w of [-0.75, 0.75]) { // polished wheel tracks
    const x = W / 2 + (lane + w) * M, gr = g.createLinearGradient(x - 34, 0, x + 34, 0);
    gr.addColorStop(0, 'rgba(18,18,21,0)'); gr.addColorStop(0.5, 'rgba(18,18,21,.3)'); gr.addColorStop(1, 'rgba(18,18,21,0)');
    g.fillStyle = gr; g.fillRect(x - 34, 0, 68, H);
  }
  for (let i = 0; i < 5; i++) { // repaired patches
    g.fillStyle = `rgba(${rng() < 0.5 ? '22,22,25' : '84,82,82'},.4)`;
    g.fillRect(rng() * W * 0.8, 60 + rng() * (H - 420), 90 + rng() * 190, 60 + rng() * 260);
  }
  const crack = (x, y, dir, len, w) => {
    g.strokeStyle = 'rgba(10,10,12,.75)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < len; i++) { dir += (rng() - 0.5) * 0.9; x += Math.cos(dir) * 13; y += Math.sin(dir) * 13; g.lineTo(x, clamp(y, 4, H - 4)); if (rng() < 0.06 && w > 1.2) { g.stroke(); crack(x, y, dir + 1, len * 0.4, w * 0.6); g.beginPath(); g.moveTo(x, y); } }
    g.stroke();
  };
  for (let i = 0; i < 9; i++) crack(rng() * W, 100 + rng() * (H - 200), rng() * 6.3, 10 + rng() * 30, 1 + rng() * 1.8);
  const line = (x, w, color, y0 = 0, h = H) => { g.fillStyle = color; g.fillRect(W / 2 + x * M - (w * M) / 2, y0, w * M, h); };
  for (const x of [-0.16, 0.16]) line(x, 0.14, '#d99a20');
  for (const x of [-7.15, 7.15]) line(x, 0.17, '#d8d4cb');
  for (const x of [-3.85, 3.85]) for (let i = 0; i < 3; i++) line(x, 0.15, '#d8d4cb', i * 12 * my + 3 * my, 4.4 * my);

  // Grain and wear, pixel by pixel. Roughness: worn tar shines a little in the low sun.
  const grain = tileNoise(1024, [[512, 1], [256, 0.6], [64, 0.35]], 8), wear = tileNoise(1024, [[8, 1], [24, 0.7], [90, 0.5]], 9);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  const rc = canvas(W / 2, H / 2), rg = rc.getContext('2d'), ri = rg.createImageData(W / 2, H / 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, n = grain[(y % 1024) * 1024 + x], w = wear[((y >> 1) % 1024) * 1024 + x];
    const paint = d[i] > 150, chip = paint && n * 0.6 + w * 0.6 > 0.69 ? 0.42 : 1;
    const f = (0.62 + n * 0.55 + (w - 0.5) * 0.5) * chip;
    d[i] *= f; d[i + 1] *= f; d[i + 2] *= f;
    if (!(x & 1) && !(y & 1)) {
      const j = ((y >> 1) * (W / 2) + (x >> 1)) * 4, dark = (80 - Math.min(80, d[i])) / 80;
      ri.data[j + 1] = clamp(0.93 - dark * 0.42 - (w > 0.56 ? (w - 0.56) * 1.6 : 0) - (paint ? 0.22 : 0), 0.3, 1) * 255;
      ri.data[j + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0); rg.putImageData(ri, 0, 0);
  const bump = tileNoise(512, [[256, 1], [128, 0.5], [32, 0.3]], 3);
  return { map: texture(c), roughnessMap: texture(rc, { srgb: false }), normalMap: normalMap(bump, 512, 2.2) };
}

// Sand and rock detail, shared by the ground and the boulders.
export function groundTextures() {
  const size = 512, h = tileNoise(size, [[6, 1], [16, 0.7], [48, 0.5], [160, 0.35], [256, 0.22]], 21);
  const c = canvas(size, size), g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < h.length; i++) { const v = clamp(150 + (h[i] - 0.5) * 300, 0, 255); img.data.set([v, v, v, 255], i * 4); }
  g.putImageData(img, 0, 0);
  return { detail: texture(c, { srgb: false }), normal: normalMap(h, size, 5) };
}

export function grassTexture() {
  const c = canvas(128, 128), g = c.getContext('2d'), rng = seededRandom(12);
  for (let i = 0; i < 46; i++) {
    const x = 64 + (rng() - 0.5) * 46, lean = (x - 64) * 1.3 + (rng() - 0.5) * 34, h = 60 + rng() * 64, t = rng();
    g.strokeStyle = `rgb(${150 + t * 90},${112 + t * 78},${58 + t * 46})`; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 128 - h * 0.6, x + lean, 128 - h); g.stroke();
  }
  return texture(c, { repeat: false });
}

// A cluster of leaf blobs on transparency, for distant bushes drawn as crossed cards.
export function bushCardTexture() {
  const c = canvas(128, 128), g = c.getContext('2d'), rng = seededRandom(44);
  for (let i = 0; i < 70; i++) {
    const r = 7 + rng() * 15, shade = rng();
    g.fillStyle = `rgb(${Math.round(60 + shade * 50)},${Math.round(98 + shade * 48)},${Math.round(46 + shade * 18)})`;
    g.beginPath(); g.ellipse(22 + rng() * 84, 34 + rng() * 74, r, r * 0.72, rng() * 3, 0, Math.PI * 2); g.fill();
  }
  return texture(c, { repeat: false });
}

export function softDot() {
  const c = canvas(64, 64), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return texture(c, { repeat: false });
}

export function signTexture(kind) {
  if (kind === 'checker') {
    const c = canvas(512, 64), g = c.getContext('2d');
    for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#f3f1ea' : '#15161a'; g.fillRect(x * 16, y * 16, 16, 16); }
    return texture(c);
  }
  if (kind === 'chevron') {
    const c = canvas(128, 128), g = c.getContext('2d');
    g.fillStyle = '#f4b414'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#121212';
    g.beginPath(); for (const [x, y] of [[34, 12], [64, 12], [102, 64], [64, 116], [34, 116], [72, 64]]) g.lineTo(x, y); g.fill();
    return texture(c, { repeat: false });
  }
  const c = canvas(1024, 384), g = c.getContext('2d');
  const font = (px) => `italic 800 ${px}px "Barlow Condensed", Impact, sans-serif`;
  g.textBaseline = 'middle';
  if (kind === 'gantry') {
    g.fillStyle = '#101317'; g.fillRect(0, 0, 1024, 384); g.fillStyle = '#ffc21a'; g.fillRect(0, 0, 1024, 22); g.fillRect(0, 362, 1024, 22);
    g.font = font(230); g.textAlign = 'center'; g.fillText('THROTTLE RIOT', 512, 204, 940);
    return texture(c, { repeat: false });
  }
  const [bg, fg, accent, big, small] = [
    ['#0c6b66', '#fff4d8', '#ffcf3f', 'COYOTE FUEL', 'Last pump for a very long way'],
    ['#a52a1c', '#ffe9cf', '#18181b', 'BRASK TYRES', 'Grip now. Regret later.'],
    ['#1c2140', '#ffd9a8', '#ff6a3c', 'MESA MOTEL', 'Beds, coffee, no questions'],
  ][kind];
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 384); g.fillStyle = accent;
  g.beginPath(); g.moveTo(760, 0); g.lineTo(1024, 0); g.lineTo(1024, 384); g.lineTo(640, 384); g.fill();
  g.fillStyle = fg; g.font = font(190); g.fillText(big, 48, 150, 900); g.font = font(74); g.fillText(small, 54, 296, 760);
  return texture(c, { repeat: false });
}
