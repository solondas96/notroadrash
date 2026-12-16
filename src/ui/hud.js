import '@fontsource/barlow-condensed/latin-700-italic.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import './style.css';
import { CONFIG } from '../config.js';
import { formatTime } from '../race.js';
import { clamp, loopGap } from '../util.js';
import { bendWarning } from '../sim/rivals.js';

// Everything drawn over the 3D view: dials, map, messages and menus. Plain HTML and SVG.
const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const suffix = (n) => (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const arc = (r, a0, a1) => { const p = (a) => `${100 + Math.cos(a) * r} ${100 + Math.sin(a) * r}`; return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`; };
const A0 = Math.PI * 0.8, A1 = Math.PI * 2.06;

const LABEL = { auto: 'Auto', ultra: 'Ultra', high: 'High', medium: 'Medium', low: 'Low' };
const DIFFICULTY = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
// A row of choice buttons (quality or difficulty).
function choiceRow(name, attr, levels, labels, pick) {
  const row = $(`<div class="quality"><span>${name}</span><div class="seg"></div></div>`);
  for (const level of levels) {
    const b = $(`<button ${attr}="${level}">${labels[level]}</button>`);
    b.onclick = () => pick(level);
    row.querySelector('.seg').append(b);
  }
  return row;
}
// Quality buttons for the title and pause screens.
const qualityRow = (pick) => choiceRow('Quality', 'data-q', CONFIG.quality.levels, LABEL, pick);
const difficultyRow = (pick) => choiceRow('Difficulty', 'data-d', CONFIG.difficulty.levels, DIFFICULTY, pick);

export function createHud(track, racers, actions) {
  const ui = document.getElementById('ui');
  const markQuality = (level) => { for (const b of ui.querySelectorAll('[data-q]')) b.classList.toggle('on', b.dataset.q === level); };
  const markDifficulty = (level) => { for (const b of ui.querySelectorAll('[data-d]')) b.classList.toggle('on', b.dataset.d === level); };
  // The map is the circuit itself, seen from above.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < track.n; i++) { x0 = Math.min(x0, track.x[i]); x1 = Math.max(x1, track.x[i]); z0 = Math.min(z0, track.z[i]); z1 = Math.max(z1, track.z[i]); }
  const size = Math.max(x1 - x0, z1 - z0), mx = (x) => (((x - (x0 + x1) / 2) / size) * 92 + 50).toFixed(1), mz = (z) => (((z - (z0 + z1) / 2) / size) * 92 + 50).toFixed(1);
  let path = ''; for (let i = 0; i < track.n; i += 6) path += `${i ? 'L' : 'M'}${mx(track.x[i])} ${mz(track.z[i])}`;

  const hud = $(`<div class="hud" hidden>
    <div class="place"><div class="pos"><span></span><sup></sup><span class="of">of ${racers.length}</span></div><div class="lap"><span></span><span></span></div></div>
    <svg class="map" viewBox="0 0 100 100" aria-hidden="true"><path d="${path}Z" stroke="rgba(10,8,14,.6)" stroke-width="7"/><path d="${path}Z" stroke="#fff6e8" stroke-width="2.6"/>
      ${racers.slice().reverse().map((r) => `<circle r="${r === racers[0] ? 4.6 : 3}" fill="${r.bike}" stroke="${r === racers[0] ? '#fff' : '#120c14'}" stroke-width="${r === racers[0] ? 1.6 : 0.9}"/>`).join('')}</svg>
    <div class="bars"><div class="bar boost" style="--c:linear-gradient(90deg,#2f8bff,#7fe0ff)"><label><span>Boost</span></label><i></i></div>
      <div class="bar hp" style="--c:#ffb340"><label><span>Health</span></label><i></i></div></div>
    <div class="bar foe" style="opacity:0"><label></label><i></i></div>
    <div class="dial"><svg viewBox="0 0 200 172" aria-hidden="true">
      <path d="${arc(86, A0, A1)}" fill="none" stroke="rgba(10,8,14,.55)" stroke-width="13"/><path d="${arc(86, A0 + (A1 - A0) * 0.86, A1)}" fill="none" stroke="rgba(255,90,43,.55)" stroke-width="13"/>
      <path class="rpm" d="${arc(86, A0, A1)}" fill="none" stroke="#fff6e8" stroke-width="13" pathLength="100" stroke-dasharray="0 100"/>
      ${Array.from({ length: 13 }, (_, i) => { const a = A0 + ((A1 - A0) * i) / 12; return `<line x1="${100 + Math.cos(a) * 70}" y1="${100 + Math.sin(a) * 70}" x2="${100 + Math.cos(a) * (i % 2 ? 74 : 77)}" y2="${100 + Math.sin(a) * (i % 2 ? 74 : 77)}" stroke="#fff6e8" stroke-width="${i % 2 ? 1.4 : 2.6}"/>`; }).join('')}
      <text class="kmh" x="98" y="118" font-size="66" font-weight="800">0</text><text x="98" y="138" font-size="17">km/h</text><text class="gear" x="168" y="160" font-size="40" font-weight="800">1</text></svg></div>
    <div class="feed"></div>
    <div class="bend" hidden><svg class="arrow" viewBox="0 0 80 80" aria-hidden="true"><path d="M6 30 H50 V14 L76 40 L50 66 V50 H6Z"/></svg><svg class="warn" viewBox="0 0 80 80" aria-hidden="true"><path d="M40 6 L77 72 L3 72Z"/><rect x="36.5" y="28" width="7" height="24" fill="#120c14"/><circle cx="40" cy="62" r="4.2" fill="#120c14"/></svg><span></span></div></div>`);
  const shout = $('<div class="shout"></div>'), flash = $('<div class="flash"></div>');
  const title = $(`<div class="screen"><h1>Throttle<br>Riot</h1><p>Two laps of open desert, seven rivals, and no rule against kicking them off their bikes.</p>
    <div class="keys">${[['W', 'Throttle'], ['S', 'Brake'], ['A', 'Lean left'], ['D', 'Lean right'], ['Space', 'Boost'], ['J', 'Punch left'], ['K', 'Punch right'], ['L', 'Kick'], ['C', 'Camera'], ['M', 'Mute'], ['P', 'Pause']].map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}</div>
    <p>Brake for the sharp bends. Near misses, jumps and hits fill your boost.</p><p class="best"></p><button class="go-btn">Start race</button></div>`);
  const paused = $('<div class="screen" hidden><h2>Paused</h2><button class="go-btn">Resume</button></div>');
  const results = $('<div class="screen results" hidden></div>');
  const touch = $(`<div class="touch" hidden>${[['left', '◀', 'left:12px;bottom:24px;width:78px;height:78px;font-size:26px'], ['right', '▶', 'left:98px;bottom:24px;width:78px;height:78px;font-size:26px'], ['brake', 'Brake', 'right:14px;bottom:24px;width:78px;height:78px'], ['boost', 'Boost', 'right:100px;bottom:24px;width:76px;height:76px'], ['punchLeft', 'Punch ◀', 'right:96px;bottom:110px'], ['punchRight', 'Punch ▶', 'right:16px;bottom:110px'], ['kick', 'Kick', 'right:56px;bottom:184px'], ['pause', 'II', 'left:50%;top:64px;width:46px;height:46px;margin-left:-23px']].map(([k, t, s]) => `<button data-k="${k}" style="${s}">${t}</button>`).join('')}</div>`);
  ui.replaceChildren(flash, hud, shout, touch, title, paused, results);
  title.querySelector('button').onclick = actions.start; paused.querySelector('button').onclick = actions.resume;
  const pick = (level) => { markQuality(level); actions.quality(level); };
  for (const screen of [title, paused]) screen.querySelector('.go-btn').before(qualityRow(pick));
  const pickDifficulty = (level) => { markDifficulty(level); actions.difficulty(level); };
  title.querySelector('.go-btn').before(difficultyRow(pickDifficulty));
  markQuality(actions.level); markDifficulty(actions.difficultyLevel);

  if (matchMedia('(pointer: coarse)').matches) ui.classList.add('has-touch');
  for (const b of touch.querySelectorAll('button')) {
    const set = (on) => (e) => { e.preventDefault(); b.classList.toggle('on', on); actions.touch(b.dataset.k, on); };
    b.addEventListener('pointerdown', set(true)); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, set(false));
  }

  const q = (s) => hud.querySelector(s), el = { pos: q('.pos span'), sup: q('.pos sup'), lap: q('.lap').children, boost: q('.boost'), hp: q('.hp'), foe: q('.foe'), foeName: q('.foe label'), rpm: q('.rpm'), kmh: q('.kmh'), gear: q('.gear'), feed: q('.feed'), bend: q('.bend'), bendText: q('.bend span'), dots: [...hud.querySelectorAll('circle')].reverse() };
  const text = (n, v) => { if (n.textContent !== String(v)) n.textContent = v; };
  const here = {};
  return {
    isTouch: () => ui.classList.contains('has-touch'),
    show(phase) {
      hud.hidden = phase === 'title' || phase === 'results'; title.hidden = phase !== 'title'; paused.hidden = phase !== 'paused'; results.hidden = phase !== 'results';
      touch.hidden = phase !== 'race' && phase !== 'countdown';
      if (phase === 'title' || phase === 'results') shout.textContent = '';
      if (phase === 'race') document.activeElement?.blur();
    },
    update(player, race, position) {
      text(el.pos, position); text(el.sup, suffix(position)); text(el.lap[0], `Lap ${race.lap}/${CONFIG.race.laps}`); text(el.lap[1], formatTime(race.time));
      el.boost.style.setProperty('--v', player.boost.toFixed(3)); el.boost.classList.toggle('full', player.boost > 0.97);
      el.hp.style.setProperty('--v', (player.health / CONFIG.combat.health).toFixed(3)); el.hp.style.setProperty('--c', player.health < 35 ? '#ff5a2b' : '#ffb340');
      el.rpm.setAttribute('stroke-dasharray', `${(player.rpm * 100).toFixed(1)} 100`); el.rpm.setAttribute('stroke', player.rpm > 0.93 ? '#ff5a2b' : '#fff6e8');
      text(el.kmh, Math.round(player.v * 3.6)); text(el.gear, player.v < 1 ? 'N' : player.gear);
      let foe = null, near = 14;
      racers.forEach((r, i) => {
        track.sample(r.s, here); el.dots[i].setAttribute('cx', mx(here.x)); el.dots[i].setAttribute('cy', mz(here.z));
        const g = Math.abs(loopGap(player.s, r.s, track.length)); if (i && g < near && r.state === 'riding') { near = g; foe = r; }
      });
      el.foe.style.opacity = foe ? 1 : 0;
      // Bend warning: the next sharp bend, and whether this rider is too fast for the bends in view.
      const bw = bendWarning(player, track, CONFIG.bendWarning.ahead, CONFIG.bendWarning.curvature);
      el.bend.hidden = !bw;
      if (bw) { el.bend.classList.toggle('fast', bw.fast); el.bend.classList.toggle('left', !bw.right); text(el.bendText, `${Math.round(bw.dist)} m`); }
      if (foe) { text(el.foeName, foe.name); el.foe.style.setProperty('--v', foe.health / CONFIG.combat.health); el.foe.style.setProperty('--c', foe.bike === '#18181b' ? foe.accent : foe.bike); }
    },
    shout(t, animate = true) { shout.className = 'shout'; text(shout, t); if (animate) { void shout.offsetWidth; shout.classList.add('go'); } },
    note(t, boost) { const n = document.createElement('div'); n.textContent = t; if (boost) { const s = document.createElement('small'); s.textContent = '+ boost'; n.append(s); } el.feed.append(n); while (el.feed.children.length > 3) el.feed.firstChild.remove(); setTimeout(() => n.remove(), 1500); },
    flash(a) { flash.style.transition = 'none'; flash.style.opacity = a; requestAnimationFrame(() => requestAnimationFrame(() => { flash.style.transition = 'opacity .35s'; flash.style.opacity = 0; })); },
    setBests(level, best = {}) {
      title.querySelector('.best').textContent = best.race == null && best.lap == null ? `No best times yet on ${DIFFICULTY[level]}.`
        : `Best on ${DIFFICULTY[level]}: race ${best.race == null ? '-' : formatTime(best.race)}, lap ${best.lap == null ? '-' : formatTime(best.lap)}.`;
    },
    results(rows, s = {}) {
      const place = rows.findIndex((r) => r.me) + 1, won = place <= 3;
      const best = s.best ?? {}, mark = (label, t, fresh) => (t == null ? '' : `<span>${label} <b>${formatTime(t)}</b>${fresh ? ' <i class="new">New best</i>' : ''}</span>`);
      results.replaceChildren($(`<h2>${place === 1 ? 'You won' : won ? 'On the podium' : 'Finished ' + place + suffix(place)}</h2>`),
        $(`<p class="best">${mark('Best race', best.race, s.newRace)}${mark('Best lap', best.lap, s.newLap)}</p>`),
        $(`<table>${rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${r.bike}"></i>${r.name}</td><td>${r.time === null ? 'still riding' : formatTime(r.time)}</td></tr>`).join('')}</table>`), $('<button class="go-btn">Race again</button>'));
      results.querySelector('button').onclick = actions.start; results.scrollTop = 0;
    },
  };
}
