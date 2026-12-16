import * as THREE from 'three';
import { clamp, damp, noise2, smoothstep } from '../util.js';

// Camera: chase (near and far), on-board, crash, and a slow orbit for the title screen.
const VIEWS = [{ back: 4.4, up: 1.75, fov: 58 }, { back: 6.6, up: 2.5, fov: 54 }, { onboard: true, fov: 72 }];
const a = {}, b = {}, v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export function createCameraRig(camera, calm) {
  let view = 0, shake = 0, clock = 0, fov = 58, roll = 0, side = 0, back = 4.4, lift = 0, fresh = true, crashMix = 0;
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  return {
    next() { view = (view + 1) % VIEWS.length; fresh = true; },
    shake(x) { shake = Math.min(1.6, Math.max(shake, x * (calm ? 0.25 : 1))); },
    cut() { fresh = true; },
    onboard: () => !!VIEWS[view].onboard,
    update(p, track, dt, { orbit = false, target = null } = {}) {
      clock += dt;
      shake = Math.max(0, shake - dt * 2.4);
      const o = VIEWS[view], fast = smoothstep(15, 85, p.v);
      track.sample(p.s, a);
      const sin = Math.sin(a.th), cos = Math.cos(a.th);
      let wantFov = o.fov + fast * (calm ? 8 : 20) + (p.boosting ? (calm ? 2 : 9) : 0);

      if (orbit) {
        const t = -0.62 + Math.sin(clock * 0.13) * 0.42, an = a.th + Math.PI + t;
        pos.set(a.x + cos * p.d + Math.sin(an) * 4.7, p.y + 0.95 + Math.sin(clock * 0.2) * 0.2, a.z + sin * p.d - Math.cos(an) * 4.7);
        look.set(a.x + cos * p.d + sin * 0.4, p.y + 0.95, a.z + sin * p.d - cos * 0.4); wantFov = 48; roll = 0; fresh = true;
      } else if (target) { // follow a thrown rider
        v.set(target.x - sin * 6.2, target.y + 2.3, target.z + cos * 6.2);
        if (fresh) pos.copy(v); else pos.lerp(v, 1 - Math.exp(-4.5 * dt));
        look.lerp(v.set(target.x, target.y + 0.2, target.z), 1 - Math.exp(-11 * dt)); roll = damp(roll, 0, 4, dt); wantFov = 56; crashMix = 1;
      } else if (o.onboard) {
        const yaw = a.th + p.psi, lx = Math.sin(p.lean);
        pos.set(a.x + cos * p.d + Math.cos(yaw) * lx * 1.35 + Math.sin(yaw) * 0.22, p.y + 1.42 * Math.cos(p.lean) + p.squat + 0.04, a.z + sin * p.d + Math.sin(yaw) * lx * 1.35 - Math.cos(yaw) * 0.22);
        track.sample(p.s + 26, b); look.set(b.x + Math.cos(b.th) * p.d, b.y + 1.1, b.z + Math.sin(b.th) * p.d); roll = -p.lean * 0.62;
      } else {
        // Sits behind on the road, so it swings with the bend. Lags in and out with acceleration.
        side = fresh ? p.d : damp(side, p.d, 7.5, dt);
        back = damp(back, o.back + clamp(p.accel * 0.05, -0.7, 0.75) + (p.boosting ? 0.7 : 0), 4, dt);
        lift = damp(lift, p.height * 0.35, 5, dt);
        track.sample(p.s - back, b);
        const roadY = b.y + clamp(side, -10, 10) * b.bank;
        v.set(b.x + Math.cos(b.th) * side * 0.96, Math.max(roadY, p.y - 1.2) + o.up - fast * 0.22 + lift, b.z + Math.sin(b.th) * side * 0.96);
        crashMix = damp(crashMix, 0, 3, dt);
        if (fresh) { pos.copy(v); crashMix = 0; } else if (crashMix > 0.02) pos.lerp(v, 1 - crashMix * 0.9); else { pos.x = v.x; pos.z = v.z; pos.y = damp(pos.y, v.y, 16, dt); }
        track.sample(p.s + 11 + p.v * 0.12, b);
        look.set(b.x + Math.cos(b.th) * side * 0.9, p.y + 1.05 + (b.y - a.y) * 0.55, b.z + Math.sin(b.th) * side * 0.9);
        roll = damp(roll, -p.lean * (calm ? 0.08 : 0.24), 6, dt);
      }
      const wind = (calm ? 0 : fast ** 3 * 0.011) + shake * 0.075, t = clock * 21;
      camera.position.copy(pos); camera.position.y += (noise2(t, 1.5) - 0.5) * wind * 2.4; camera.position.x += (noise2(t, 7.5) - 0.5) * wind * 2;
      if (!orbit) { const at = track.locate(camera.position.x, camera.position.z, p.s); track.place(at.s, at.d, b); camera.position.y = Math.max(camera.position.y, b.y + 0.45); }
      camera.up.copy(UP); camera.lookAt(look);
      camera.rotateZ(roll + (noise2(t, 12.5) - 0.5) * wind * 0.7);
      fov = fresh ? wantFov : damp(fov, wantFov, 4, dt);
      // Menus cover the left side, so slide the picture right and keep the bike in view.
      if (orbit && camera.aspect > 1.1) camera.setViewOffset(1000 * camera.aspect, 1000, -240 * camera.aspect, 0, 1000 * camera.aspect, 1000); else if (camera.view?.enabled) camera.clearViewOffset();
      const narrow = camera.aspect < 1 ? 1.22 : 1;
      camera.fov = Math.min(100, fov * narrow); camera.updateProjectionMatrix();
      fresh = false;
    },
  };
}
