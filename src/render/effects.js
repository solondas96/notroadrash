import { CONFIG } from '../config.js';

// Short-lived text on screen, such as WHAP! and WIPEOUT!. It fades and rises.
export function drawPopups(ctx, popups) {
  const life = CONFIG.combat.popupSeconds;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  for (const p of popups) {
    const alpha = 1 - p.age / life;
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = '#000000';
    ctx.fillText(p.text, p.x + 1, p.y - p.age * 24 + 1);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y - p.age * 24);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}
