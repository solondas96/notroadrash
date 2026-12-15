# Throttle Riot: Plan & Master Prompt

An original combat motorcycle racing game for the browser, with a retro pseudo-3D road.
"Throttle Riot" is a working title; rename it whenever you like.

---

## Part 1: The Plan

### Concept
You race a motorcycle down a desert highway at dusk with 7 rival riders. You can punch and
kick riders beside you to knock them off their bikes. You also have to dodge oncoming traffic
and survive hills and curves. Finish in the top 3 to win the race.

### Tech choices
| Choice | Pick | Why |
|---|---|---|
| Language | JavaScript (ES modules) | No compile step, easy to debug |
| Rendering | HTML5 Canvas 2D | Pseudo-3D sprite scaling needs nothing more |
| Dev server | Vite | One command to run, instant reload |
| Art | Drawn in code (shapes on canvas) | Needs no asset files, and you can swap in sprites later |
| Audio | Web Audio API, synthesized | Engine hum and hit sounds with no asset files |

### Milestones (build them in this order, and play-test after each one)
1. **Road:** a scrolling pseudo-3D road with curves, hills, roadside stripes and a sky.
2. **Player bike:** steering, throttle, braking, speed, and drifting outward on curves.
3. **Scenery:** roadside objects (cacti, signs, rocks) that cause a crash if you hit them.
4. **Rivals:** 7 AI riders that race, follow the road and block you.
5. **Combat:** punch and kick riders beside you. They wobble, lose health and crash.
6. **Traffic:** oncoming and same-direction cars that cause a crash on contact.
7. **Crashes:** the rider flies off, the bike slides, you respawn on the road after about 2 seconds.
8. **Race loop:** countdown, laps or a distance to the finish, live position, finish screen with results.
9. **HUD and polish:** speedometer, position, health bars, a minimap strip, screen shake and sounds.

### Later (version 2 ideas)
Prize money and bike upgrades, police riders, weapons you can grab (a pipe or chain), several
tracks and settings, rivals who hold grudges, real sprite art, and a gamepad option.

---

## Part 2: The Master Prompt

Copy everything between the lines below into Claude Code in VS Code, with this folder open.
It works best with plan mode on: Claude shows you the plan first and you approve it.

---

```
You are building an ORIGINAL browser game called "Throttle Riot": a combat motorcycle
racing game with a retro pseudo-3D (sprite-scaling) road. Do not copy any existing game's
name, characters, art, music or tracks. Every name, rider and visual must be original.

## Tech
- Vanilla JavaScript (ES modules), HTML5 Canvas 2D, Vite as the dev server. No game engine and no
  framework.
- No external image or audio assets. Draw everything with canvas primitives (bikes, riders,
  cars, cacti, signs, sky, mountains). Synthesize sounds with the Web Audio API.
- Internal resolution of 640x360, scaled up to fit the window with crisp pixels
  (imageSmoothingEnabled = false) and letterboxed to keep the aspect ratio.
- A fixed-timestep game loop (60 Hz update, rendering on requestAnimationFrame).
- Put all tuning numbers (max speed, accel, steering, AI skill, hit damage, etc.) in one
  file, src/config.js.

## Project structure
index.html
package.json          (scripts: "dev": "vite", "build": "vite build")
src/
  main.js             entry point, boot, and the game state machine (title, countdown, race, results)
  config.js           all tuning constants
  loop.js             fixed-timestep loop
  input.js            keyboard state with a pressed-this-frame helper
  road.js             track segments, curves, hills, projection, road rendering
  track.js            track definition (a list of straights, curves and hills) and the scenery list
  player.js           player bike physics and state
  rival.js            AI rider behaviour
  traffic.js          cars
  combat.js           punch/kick hit detection and resolution
  collision.js        sprite overlap checks against scenery, cars and riders
  crash.js            crash animation and respawn
  render/
    sprites.js        functions that draw each object procedurally at a given scale
    background.js     parallax sky, sun, mountains
    hud.js            speed, position, lap, health, minimap strip, messages
  audio.js            engine tone tied to speed, hit/crash/countdown sounds
  util.js             math helpers (lerp, clamp, easing, random)

## Road rendering (the core technique)
Use the classic segment-based pseudo-3D approach:
- The track is an array of segments (each about 200 units long). Every segment has
  a curve value and a world y (for hills), plus the sprites and cars on it.
- Each frame, project roughly 300 segments ahead from the camera (camera height about 1000,
  field of view about 100 degrees). Accumulate curve offsets so the road bends. Draw from back
  to front. Clip by the highest drawn y so hills hide the road behind them.
- Alternate light and dark colours every few segments for the road, rumble strips, grass and
  lane markings, which gives the sense of speed.
- Draw sprites (scenery, cars, riders) back to front, scaled by their segment's projection
  and clipped behind hills.
- On curves, apply centrifugal force so the player drifts outward in proportion to speed
  times curve.
- Background layers scroll horizontally with the curve, and the sky gets a dusk gradient.
- The track is a loop of about 1500 segments with a mix of straights, gentle and sharp
  curves, and rolling hills. Race length is 2 laps.

## Player
- Controls: Up/W = throttle, Down/S = brake, Left/A and Right/D = steer,
  J = punch left, K = punch right, L = kick (the side with the nearest rival),
  P/Esc = pause, Enter = confirm.
- Speed rises to maxSpeed. Riding off the road (on the grass or sand) caps speed at
  about 40% and shakes the camera.
- The bike leans when steering (draw the sprite with a tilt).
- Health starts at 100. Hits from rivals lower it, and at 0 you crash.

## Rivals (7 AI riders)
- Give each one an original name, colour scheme, skill (max speed and cornering) and aggression.
- They follow the road with some lane-weaving and slow down for sharp curves according to skill.
- Rubber-banding: rivals far behind speed up a little, and rivals far ahead ease off a little.
- When one is beside the player (within about 1 segment and a small lateral gap), it may attack,
  depending on aggression and a cooldown.
- Rivals have health. At 0 they crash, and they respawn behind the pack after a delay.
- They also crash into cars and scenery like the player does.

## Combat
- An attack has a wind-up of about 100 ms, an active hit window, and a cooldown of about 400 ms.
  Show the arm or leg on the sprite.
- A hit lands if a rival is on the attacked side, within range laterally and lengthwise.
- On a hit: the target loses health, gets pushed sideways and wobbles, a "WHAP!" style
  popup appears, and there's a short screen shake and a hit sound.
- A kick does more damage and knockback than a punch but has a longer cooldown.

## Traffic
- Cars on the track, some driving with you and some oncoming in the left lanes,
  in a few colours and shapes (sedan, van, pickup).
- Touching a car at speed crashes you. A light graze just bumps you and slows you down.

## Crashes
- The rider sprite tumbles forward along an arc and the bike slides and spins.
- After about 2 seconds the player respawns at the road centre at low speed, and you lose
  the time spent crashed.
- Riding into scenery (cacti, signs, rocks) at speed causes a crash.

## Race flow (state machine)
TITLE ("Press Enter") -> COUNTDOWN (3,2,1,GO with sounds) -> RACE -> RESULTS
(finishing order with times, "Enter to race again"). Pause overlay while racing.
Live position comes from total distance travelled (lap * trackLength + z).

## HUD
Speed (number plus a bar), position "3rd / 8", lap "1/2", player health bar,
health bar of the nearest rival beside you, a horizontal progress strip with
dots for every racer, and centre-screen messages (GO!, CRASH!, FINAL LAP, FINISH).

## Audio
An engine oscillator whose pitch follows speed, a noise burst for hits, a bigger noise
burst plus thud for crashes, beeps for the countdown. Audio starts on the first key press
(browser autoplay rules). M mutes.

## How to work
1. First, show me a short plan of the milestones below. Then build them ONE AT A TIME.
2. After each milestone: make sure `npm run dev` runs with no console errors, tell me
   what to test in the browser, and wait for my OK before starting the next one.
3. Keep functions small and comment the tricky maths (projection, curves, hills).
4. Don't add libraries beyond Vite.

Milestones:
 M1 Project setup, loop, input, scaled canvas, and a pseudo-3D road with curves, hills and sky
 M2 Player bike: physics, steering, lean, off-road slowdown, centrifugal drift
 M3 Scenery sprites and collisions that cause a crash, with respawn
 M4 Rival AI riders racing on the track
 M5 Combat (punch/kick both ways, health, knockdowns)
 M6 Traffic cars
 M7 Race flow: title, countdown, laps, positions, results
 M8 HUD, screen shake, hit popups, audio, final polish and a tuning pass

Start with M1 now.
```

---

## Tips while you build
- **Run it:** `npm install` once, then `npm run dev`, and open the URL it prints.
- **If something feels off**, describe what you see rather than how to fix it, e.g.
  "the bike drifts off the road too fast on curves" or "rivals never attack me".
- **Tuning:** ask Claude to "loosen up the steering" or "make rivals more aggressive".
  Those values all live in `config.js`.
- **Use git:** run `git init` before M1 and commit after each milestone works, so you can
  roll back if a change breaks things.
- **Changing the theme:** to use a different setting (neon city, snowy mountains,
  post-apocalyptic), edit the setting and rider descriptions in the prompt before you paste it.
