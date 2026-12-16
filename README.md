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

- `src/config.js`: every tuning number, in metres and seconds
- `src/sim/`: track, bike physics, rivals, traffic, combat and the crash ragdoll (no graphics, runs in Node)
- `src/gfx/`: world, models, sky, lighting, particles and camera
- `src/ui/`: HUD and menus
