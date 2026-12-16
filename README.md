# Throttle Riot

A 3D combat motorcycle racer for the browser. Two laps of desert highway at sunset, seven rivals,
traffic, and a kick that takes people off their bikes. Built with Three.js. Every model, texture and
sound is generated in code.

    npm install
    npm run dev

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle / brake | W / S or arrows | Right / left trigger |
| Lean | A / D or arrows | Left stick |
| Boost | Space | A |
| Punch left / right, kick | J / K, L | X / B, Y |
| Camera, pause, mute | C, P, M | View, Menu |

Phones get on-screen buttons and automatic throttle.

## Settings

**Quality** (title or pause screen). Each level sets the picture size, the MSAA sample count of the scene,
the shadow map, light shafts, motion blur and how much grass and scenery is drawn.

| Level | Picture size | MSAA | Notes |
|---|---|---|---|
| Ultra | 1.75 x | 4x | Full detail |
| High | 1.5 x | 2x | Default when Auto starts |
| Medium | 1.25 x | 2x | Half grass and scenery |
| Low | 1 x | 2x | No light shafts or motion blur |
| Auto | adapts | 2x | Starts at High; steps the picture size down when frames run slow |

Auto judges each second by its median frame. It drops a step when the second is over 17.5 ms, and climbs
back after 10 steady seconds at or under 17.5 ms. A climb that drops again within 5 s doubles the wait
before the next try, up to 5 minutes. The first 3 s after load, a tab return, a resize or a quality change
are ignored.

**Difficulty** (title screen). Multipliers on the rivals' pace, cornering, aggression, and on the number of
cars on the road. Easy: pace 0.62, corner 0.48, aggression 0.6, traffic 0.7. Normal: pace 0.82, corner 0.7,
aggression 1, traffic 1. Hard: pace 1.04, corner 1.02, aggression 1.4, traffic 1.2. These are the values in
`src/config.js`. Your choice is saved in this browser, and so are your best lap and best race for each
difficulty.

## Keys and screens

- **F3** shows or hides the performance readout: frame times, draw calls, triangles and picture size.
- **`/#bench`** is an automatic benchmark. The autopilot rides one lap at High, then one at Low, with a fixed
  1/60 s step and the same seed each time. It never saves your quality choice, and it does not record
  best times. When it finishes, a report appears with each lap's frame times, draw calls and drawing-buffer
  size, the shader program count, and the five slowest frames. Copy it from the panel.

## Development

    npm test

Runs the tests in `tests/` (Node's built-in test runner). They cover the track, the physics, the race as
a whole (same seed, same result), the auto-quality governor, the bench statistics and best times.

    node scripts/race-report.mjs [races=10] [firstSeed=1]

Runs seeded full races with the game's own rules, without a browser. It prints crashes per rival, split by
cause (car, scenery, rail, knocked off), and simulated finishing times for each difficulty.

- `src/config.js`: every tuning number, in metres and seconds
- `src/sim/`: track, bike physics, rivals, traffic, combat and the crash ragdoll (no graphics, runs in Node)
- `src/gfx/`: world, models, sky, lighting, particles and camera
- `src/ui/`: HUD and menus
