import * as THREE from 'three';
import { clamp, fbm, noise2, seededRandom, smoothstep } from '../util.js';
import { at, ball, box, merge, rod, V } from './geometry.js';
import { bushCardTexture, grassTexture, groundTextures, roadTextures, signTexture } from './textures.js';

// The scenery: road, desert, plants, rocks, rails, signs and the start gantry.

// Adds sand, rock and layered cliff colours to a standard material, by slope and height.
function groundMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.97, normalMap: tex.normal, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detail = { value: tex.detail };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position,1.0)).xyz; vN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN; uniform sampler2D detail;')
      .replace('#include <color_fragment>', `
        float big = texture2D(detail, vW.xz * 0.0031).r, mid = texture2D(detail, vW.xz * 0.034).r, fine = texture2D(detail, vW.xz * 0.31).r;
        float steep = 1.0 - normalize(vN).y;
        vec3 sand = mix(vec3(0.46, 0.235, 0.12), vec3(0.67, 0.4, 0.215), big * 0.7 + mid * 0.5 - 0.1);
        sand = mix(sand, vec3(0.34, 0.2, 0.11), smoothstep(0.6, 0.8, mid) * 0.55);
        float lay = vW.y + big * 9.0 + (mid - 0.5) * 3.0; float band = texture2D(detail, vec2(lay * 0.011, 0.37)).r, thin = texture2D(detail, vec2(lay * 0.05, 0.71)).r; band = smoothstep(0.35, 0.8, band); thin = smoothstep(0.3, 0.85, thin);
        vec3 rock = mix(vec3(0.3, 0.105, 0.065), vec3(0.58, 0.27, 0.15), band * 0.6 + thin * 0.3 + (mid - 0.5) * 0.4);
        diffuseColor.rgb = mix(sand, rock, smoothstep(0.1, 0.32, steep + (mid - 0.5) * 0.14)) * (0.62 + fine * 0.66);`);
  };
  return m;
}

const rows = (cols, n, fn, material) => { // a strip of quads along the track, closed into a loop
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j < cols; j++) fn(i, j, pos, uv);
  for (let i = 0; i < n; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, material);
};

export function buildWorld(track, scene) {
  const world = new THREE.Group();
  scene.add(world);
  const tex = groundTextures(), ground = groundMaterial(tex);
  const p = {}, at0 = {};

  // Road surface. The far end repeats the first row so the loop closes without a seam.
  const road = roadTextures();
  road.normalMap.repeat.set(6, 14);
  const repeats = Math.round(track.length / 36);
  const tarmac = new THREE.MeshStandardMaterial({ ...road, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 1, envMapIntensity: 1.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const hw = track.halfWidth;
  const surface = rows(5, track.n, (i, j, pos, uv) => {
    const d = (j / 4 - 0.5) * 2 * hw;
    track.sample((i % track.n) * track.ds, at0);
    pos.push(at0.x + Math.cos(at0.th) * d, at0.y + d * at0.bank + 0.02, at0.z + Math.sin(at0.th) * d);
    uv.push(j / 4, (i / track.n) * repeats);
  }, tarmac);
  surface.receiveShadow = true;
  world.add(surface);

  // Detailed ground beside the road, out to 78 m, with a skirt that tucks into the far desert.
  const offs = [-78, -78, -62, -48, -36, -27, -20, -15, -12, -10, -8.8, -7.7, -7.2, 7.2, 7.7, 8.8, 10, 12, 15, 20, 27, 36, 48, 62, 78, 78];
  const verge = rows(offs.length, track.n, (i, j, pos, uv) => {
    const d = offs[j], s = (i % track.n) * track.ds;
    track.place(s, d, p);
    const y = Math.abs(d) < 7.5 ? p.y - 0.3 : Math.abs(d) < 8 ? p.y - 0.02 : j === 0 || j === offs.length - 1 ? p.y - 9 : p.y;
    pos.push(p.x, y, p.z); uv.push(p.x / 5, p.z / 5);
  }, ground);
  verge.receiveShadow = true;
  world.add(verge, farDesert(track, ground));

  const detail = { grass: [], bushes: [], rocks: [], lods: [] };
  addProps(world, track, tex, detail);
  addRails(world, track);
  addGantry(world, track);
  addWires(world, track);
  // Quality: how many grass blades, bushes and rocks are drawn (a fraction of the full count).
  const setDetail = (p) => { for (const k of ['grass', 'bushes', 'rocks']) for (const m of detail[k]) m.count = Math.round(m.userData.full * p[k]); };
  // Each bush patch shows its leaves up close and crossed cards beyond 60 m.
  const update = (cam) => {
    for (const [leaves, cards] of detail.lods) {
      const s = leaves.boundingSphere, far = cam.position.distanceTo(s.center) - s.radius > 60;
      leaves.visible = !far; cards.visible = far;
    }
  };
  return { world, road: surface, setDetail, update };
}

// The desert beyond the verge, split into tiles so each one is culled on its own when off screen.
// Same vertex density as one big plane, so it looks the same up close.
function farDesert(track, material) {
  const SIZE = 5600, TILES = 8, TILE = SIZE / TILES, N = 29;
  const group = new THREE.Group();
  for (let ty = 0; ty < TILES; ty++) for (let tx = 0; tx < TILES; tx++) {
    const cx = -SIZE / 2 + (tx + 0.5) * TILE, cz = -SIZE / 2 + (ty + 0.5) * TILE;
    const g = new THREE.PlaneGeometry(TILE, TILE, N, N).rotateX(-Math.PI / 2).translate(cx, 0, cz);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      // Finer squares near the middle, where the road is.
      const x = pos.getX(i), z = pos.getZ(i);
      const far = Math.hypot(x, z) / (SIZE / 2);
      let best = Infinity, b = 0;
      for (let j = 0; j < track.n; j += 3) { const dd = (track.x[j] - x) ** 2 + (track.z[j] - z) ** 2; if (dd < best) { best = dd; b = j; } }
      const dist = Math.sqrt(best);
      const y = track.ground(x, z, dist, track.y[b]) - 7 * (1 - smoothstep(48, 76, dist))
        + smoothstep(0.62, 1.0, far) * (40 + 230 * fbm(x / 640 + 5, z / 640, 4) ** 2); // mountains at the edge
      pos.setY(i, y); uv.setXY(i, x / 5, z / 5);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// --- Plants, rocks and signs -------------------------------------------------------------

function cactusGeometry(arms) {
  const ribbed = (a, b, r) => { // a ribbed column
    const len = a.distanceTo(b), g = new THREE.CapsuleGeometry(r, len, 5, 22), q = g.attributes.position;
    for (let i = 0; i < q.count; i++) { const an = Math.atan2(q.getZ(i), q.getX(i)), f = 1 + Math.cos(an * 11) * 0.085; q.setX(i, q.getX(i) * f); q.setZ(i, q.getZ(i) * f); }
    g.computeVertexNormals();
    return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1)));
  };
  const parts = [ribbed(V(0, -0.4, 0), V(0, 4.4, 0), 0.3)];
  for (const [side, h, up] of arms) parts.push(ribbed(V(side * 0.2, h, 0), V(side * 0.85, h + 0.12, 0), 0.18), ribbed(V(side * 0.88, h + 0.1, 0), V(side * 0.9, h + up, 0), 0.19));
  return merge(parts);
}
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2), q = g.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    const n = fbm(v.x * 1.5 + seed * 9 + 20, v.y * 1.5 + v.z * 1.9 + 20, 3), chip = noise2(v.x * 4 + v.y * 3 + 30, v.z * 4 + seed + 30);
    v.multiplyScalar(0.62 + n * 0.72 + chip * 0.12); v.y = Math.max(v.y * 0.72, -0.35);
    q.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function bushGeometry() {
  const rng = seededRandom(31), parts = [];
  for (let i = 0; i < 10; i++) { // thin curved leaves from one root
    const a = rng() * 6.28, up = 0.35 + rng() * 0.9, l = 0.45 + rng() * 0.5;
    const tip = V(Math.cos(a) * Math.cos(up) * l, Math.sin(up) * l, Math.sin(a) * Math.cos(up) * l);
    parts.push(rod(V(0, -0.04, 0), tip, 0.032, 0.004, 3));
  }
  return merge(parts);
}

// Draws many copies cheaply, split into stretches of road so only nearby ones are drawn.
function scatter(world, track, list, geometry, material, { shadow = true, chunks = 16, tint, pose } = {}) {
  const groups = Array.from({ length: chunks }, () => []);
  for (const o of list) groups[Math.min(chunks - 1, Math.floor((o.s / track.length) * chunks))].push(o);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), p = {}, at0 = {};
  const made = [];
  for (const g of groups) {
    if (!g.length) continue;
    const mesh = new THREE.InstancedMesh(geometry, material, g.length);
    mesh.userData.full = g.length; made.push(mesh);
    g.forEach((o, i) => {
      track.place(o.s, o.d, p); track.sample(o.s, at0);
      const r = pose ? pose(o, at0) : { ry: o.turn, scale: V(o.size, o.size, o.size), y: 0 };
      q.setFromEuler(e.set(r.rx || 0, r.ry, 0, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(V(p.x, p.y + (r.y || 0), p.z), q, r.scale));
      if (tint) mesh.setColorAt(i, tint(o, c));
    });
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    world.add(mesh);
  }
  return made;
}

function addProps(world, track, tex, detail) {
  const of = (type) => track.props.list.filter((o) => o.type === type);
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.7, ...o });

  const cacti = of('cactus'), cactus = std({ color: '#56703f', roughness: 0.8 });
  [[[1, 1.7, 1.5], [-1, 2.3, 1.1]], [[1, 2.2, 1.3]], [], [[-1, 1.5, 1.9], [1, 2.6, 0.9]]].forEach((arms, i) =>
    scatter(world, track, cacti.filter((_, j) => j % 4 === i), cactusGeometry(arms), cactus, { tint: (o, c) => c.setHSL(0.2 + (o.turn % 0.06), 0.22, 0.75 + (o.size - 0.75) * 0.3) }));

  const rocks = of('rock'), stone = std({ map: tex.detail, normalMap: tex.normal });
  [1, 2, 3].forEach((seed, i) => detail.rocks.push(...scatter(world, track, rocks.filter((_, j) => j % 3 === i), rockGeometry(seed), stone,
    { tint: (o, c) => c.setHSL(0.045, 0.5, 0.36 + (o.turn % 0.14)), pose: (o) => ({ ry: o.turn, scale: V(o.size * 1.15, o.size, o.size), y: -o.size * 0.08 }) })));

  // Bushes: the same patches twice, as leaves and as cards. Both lists group identically, so they pair up.
  const bushes = of('bush'), tintBush = (o, c) => c.setHSL(0.13 + (o.turn % 0.08), 0.28, 0.32 + (o.size - 0.5) * 0.14);
  const leaves = scatter(world, track, bushes, bushGeometry(), std({ side: THREE.DoubleSide }), { chunks: 32, tint: tintBush });
  const cards = scatter(world, track, bushes, merge([at(new THREE.PlaneGeometry(1.8, 1.5), 0, 0.75, 0), at(new THREE.PlaneGeometry(1.8, 1.5), 0, 0.75, 0, 0, Math.PI / 2)]),
    std({ map: bushCardTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }), { chunks: 32, tint: tintBush, shadow: false });
  detail.bushes.push(...leaves, ...cards);
  leaves.forEach((m, i) => detail.lods.push([m, cards[i]]));

  const blade = merge([0, 1, 2].map((i) => at(new THREE.PlaneGeometry(1, 0.8), 0, 0.36, 0, 0, (i * Math.PI) / 3)));
  const up = blade.attributes.normal; for (let i = 0; i < up.count; i++) up.setXYZ(i, 0, 1, 0); // light grass like the ground it grows from
  const grass = std({ map: grassTexture(), alphaTest: 0.4, side: THREE.DoubleSide });
  grass.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
  detail.grass.push(...scatter(world, track, of('grass'), blade, grass, { shadow: false, chunks: 28 }));

  // Signs face riders coming toward them.
  const facing = (o, t) => ({ ry: -t.th, scale: V(1, 1, 1) });
  const metal = std({ color: '#777a80', metalness: 0.8, roughness: 0.45 });
  const chev = of('chevron');
  for (const right of [true, false]) {
    const face = at(new THREE.PlaneGeometry(1, 1), 0, 1.35, 0.03);
    if (!right) { const u = face.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); }
    const some = chev.filter((o) => o.right === right), t = signTexture('chevron');
    scatter(world, track, some, face, std({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.28, roughness: 0.5 }), { pose: facing });
    scatter(world, track, some, merge([box(0.07, 1.5, 0.05, 0, 0.6, 0), box(1.04, 1.04, 0.03, 0, 1.35, 0)]), metal, { pose: facing });
  }
  const boards = of('billboard');
  for (const ad of [0, 1, 2]) {
    const some = boards.filter((o) => o.ad === ad), t = signTexture(ad), turned = (o, a) => ({ ry: -a.th - 0.32, scale: V(1, 1, 1) });
    scatter(world, track, some, at(new THREE.PlaneGeometry(11, 4.1), 0, 6.2, 0.14), std({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.7 }), { pose: turned });
    scatter(world, track, some, merge([box(11.4, 4.5, 0.22, 0, 6.2, 0), box(0.3, 6, 0.3, -3.6, 2, -0.2), box(0.3, 6, 0.3, 3.6, 2, -0.2), box(10, 0.12, 0.9, 0, 3.85, 0.4)]), std({ color: '#3c2f28' }), { pose: turned });
  }
  scatter(world, track, of('pole'), merge([rod(V(0, -1, 0), V(0, 8.4, 0), 0.16, 0.11), box(2.5, 0.14, 0.14, 0, 7.8, 0), box(1.7, 0.12, 0.12, 0, 7.1, 0), ...[-1.1, -0.5, 0.5, 1.1].map((x) => rod(V(x, 7.86, 0), V(x, 8.05, 0), 0.05))]), std({ color: '#4b362a' }), { pose: facing });

  // Reflector posts pick out the edge of the road in the distance.
  const posts = [];
  for (let s = 12; s < track.length; s += 26) for (const side of [-1, 1]) if (track.sample(s, {}).rail !== side) posts.push({ s, d: side * (track.halfWidth + 1.1), side, size: 1 });
  scatter(world, track, posts, box(0.09, 0.95, 0.05, 0, 0.4, 0), std({ color: '#d9d6cf' }), { pose: facing });
  for (const side of [-1, 1]) scatter(world, track, posts.filter((o) => o.side === side), box(0.07, 0.13, 0.02, 0, 0.74, 0.035),
    new THREE.MeshBasicMaterial({ color: side < 0 ? new THREE.Color(2.6, 1.5, 0.35) : new THREE.Color(2.4, 0.35, 0.2) }), { pose: facing, shadow: false });
}

function addRails(world, track) {
  const profile = [[0, 0.42], [0.07, 0.47], [0.07, 0.53], [0, 0.585], [0.07, 0.64], [0.07, 0.7], [0, 0.76]];
  const steel = new THREE.MeshStandardMaterial({ color: '#a9adb3', metalness: 0.85, roughness: 0.42, side: THREE.DoubleSide });
  const posts = [], at0 = {};
  let i = 0;
  while (i < track.n) {
    const side = track.rail[i];
    if (!side) { i++; continue; }
    let end = i;
    while (end < track.n && track.rail[end] === side) end++;
    const from = i, len = end - i - 1;
    if (len > 2) {
      const d = side * (track.railAt + 0.1), p = {};
      const mesh = rows(profile.length, len, (a, j, pos, uv) => {
        const s = (from + a) * track.ds, tuck = a === 0 || a === len ? -0.6 : 0; // ends dip into the ground
        track.place(s, d, p); track.sample(s, at0);
        const o = -side * profile[j][0];
        pos.push(p.x + Math.cos(at0.th) * o, p.y + profile[j][1] + tuck, p.z + Math.sin(at0.th) * o); uv.push(0, 0);
      }, steel);
      mesh.castShadow = mesh.receiveShadow = true;
      world.add(mesh);
      for (let a = 1; a < len; a++) posts.push({ s: (from + a) * track.ds, d: d + side * 0.09, size: 1 });
    }
    i = end;
  }
  scatter(world, track, posts, box(0.1, 1, 0.14, 0, 0.28, 0), steel, { pose: (o, t) => ({ ry: -t.th, scale: V(1, 1, 1) }) });
}

function addWires(world, track) {
  const poles = track.props.list.filter((o) => o.type === 'pole'), pos = [], a = {}, b = {}, ta = {}, tb = {};
  for (let i = 0; i < poles.length - 1; i++) {
    track.place(poles[i].s, poles[i].d, a); track.place(poles[i + 1].s, poles[i + 1].d, b);
    track.sample(poles[i].s, ta); track.sample(poles[i + 1].s, tb);
    for (const x of [-1.1, -0.5, 0.5, 1.1]) {
      const pt = (t) => [a.x + Math.cos(ta.th) * x + (b.x + Math.cos(tb.th) * x - a.x - Math.cos(ta.th) * x) * t, a.y + (b.y - a.y) * t + 8.05 - Math.sin(t * Math.PI) * 1.3, a.z + Math.sin(ta.th) * x + (b.z + Math.sin(tb.th) * x - a.z - Math.sin(ta.th) * x) * t];
      for (let j = 0; j < 8; j++) pos.push(...pt(j / 8), ...pt((j + 1) / 8));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  world.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1b1413' })));
}

function addGantry(world, track) {
  const t = track.sample(0, {}), g = new THREE.Group(), hw = track.halfWidth;
  const steel = new THREE.MeshStandardMaterial({ color: '#2b2e35', metalness: 0.7, roughness: 0.45 });
  const parts = [];
  for (const x of [-hw - 2.6, hw + 2.6]) for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
    parts.push(box(0.12, 9.4, 0.12, x + dx, 3.7, dz));
    for (let y = 0; y < 8; y++) parts.push(box(0.05, 1.28, 0.05, dx < 0 ? x : x + dx, y + 0.5, dx < 0 ? dz : 0, dx < 0 ? 0 : 0.7, 0, dx < 0 ? 0.7 : 0));
  }
  parts.push(box(hw * 2 + 6.2, 0.16, 1, 0, 8.4, 0), box(hw * 2 + 6.2, 0.16, 1, 0, 5.8, 0));
  const sign = signTexture('gantry');
  const face = new THREE.Mesh(merge([at(new THREE.PlaneGeometry(hw * 2 + 3, 2.4), 0, 7.1, 0.56), at(new THREE.PlaneGeometry(hw * 2 + 3, 2.4), 0, 7.1, -0.56, 0, Math.PI)]), new THREE.MeshStandardMaterial({ map: sign, emissive: '#ffffff', emissiveMap: sign, emissiveIntensity: 0.9 }));
  const lamps = new THREE.Mesh(merge([-6, -3, 0, 3, 6].map((x) => box(0.7, 0.14, 0.3, x, 5.66, 0.3))), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5, 3.6) }));
  const frame = new THREE.Mesh(merge(parts), steel);
  frame.castShadow = face.castShadow = true;
  const check = signTexture('checker');
  const line = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 1.9).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: check, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  line.position.y = 0.035; line.rotation.set(Math.atan(t.slope), 0, Math.atan(t.bank)); line.receiveShadow = true;
  g.add(frame, face, lamps, line);
  g.position.set(t.x, t.y, t.z); g.rotation.y = -t.th;
  world.add(g);
}
