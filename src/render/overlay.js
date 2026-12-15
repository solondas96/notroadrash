import { CONFIG } from '../config.js';
import { formatTime } from '../race.js';

// Screens and messages drawn over the game: title, countdown, pause, results.

function dim(ctx, W, H, alpha) {
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function centred(ctx, text, x, y, size, color, bold = true) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px monospace`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

export function drawTitle(ctx, W, H) {
  dim(ctx, W, H, 0.55);
  centred(ctx, 'THROTTLE RIOT', W / 2, 120, 34, '#ffcf3f');
  centred(ctx, 'Press Enter to race', W / 2, 165, 14, '#ffffff');
  const lines = [
    'W/S throttle and brake    A/D steer',
    'J punch left    K punch right    L kick',
    'P or Esc to pause',
    'Hit scenery, traffic or a rival at speed and you crash',
    `${CONFIG.race.laps} laps. Get to the finish first.`,
  ];
  lines.forEach((line, i) => centred(ctx, line, W / 2, 215 + i * 20, 10, '#dddddd', false));
}

export function drawCountdown(ctx, W, H, n) {
  dim(ctx, W, H, 0.25);
  centred(ctx, String(n), W / 2, H / 2 + 22, 64, '#ffffff');
}

// A message that fades out over its last moment.
export function drawMessage(ctx, W, text, life) {
  if (!text) return;
  ctx.globalAlpha = Math.min(1, life / 0.3);
  centred(ctx, text, W / 2, 84, 22, '#ffd21f');
  ctx.globalAlpha = 1;
}

export function drawPaused(ctx, W, H) {
  dim(ctx, W, H, 0.5);
  centred(ctx, 'PAUSED', W / 2, H / 2 - 4, 28, '#ffffff');
  centred(ctx, 'P or Esc to resume', W / 2, H / 2 + 20, 11, '#dddddd', false);
}

// The finishing order, and how to go again.
export function drawResults(ctx, W, H, rows) {
  dim(ctx, W, H, 0.6);
  centred(ctx, 'RESULTS', W / 2, 70, 26, '#ffcf3f');
  rows.forEach((row, i) => {
    const y = 112 + i * 20;
    const highlight = row.name === 'You' ? '#ffcf3f' : '#ffffff';
    ctx.font = `${row.name === 'You' ? 'bold ' : ''}12px monospace`;
    ctx.fillStyle = highlight;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${row.name}`, W / 2 - 130, y);
    ctx.textAlign = 'right';
    ctx.fillText(row.time === null ? '--' : formatTime(row.time), W / 2 + 130, y);
  });
  ctx.textAlign = 'left';
  centred(ctx, 'Press Enter to race again', W / 2, H - 40, 12, '#ffffff');
}

