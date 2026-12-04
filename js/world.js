/* Dead Weight: the 3D world. Builds the sea once, then poses it from the game state every frame.
   The game keeps its own rules in 2D (x right, y down); here game (x, y) becomes world (x, -y, 0). */
(function () {
'use strict';
if (!window.THREE || !window.DW || !DW.K) return;
const K = DW.K, P = K.PAL, W = 960, H = 540, SURF = 96, FLOOR = 508, DX = 250, LEN = 2400;
const Wd = DW.world = {};
let R = null, canvas, scene, cam, camBase, scroller, water, wBase, rays = [], clouds = [], bub, bits, lastW = 0, lastH = 0;
const schools = [], strips = [];
const dummy = new THREE.Object3D(), v3 = new THREE.Vector3(), TAU = Math.PI * 2;

/* a model by name, or a loud placeholder if its file is missing or broken, so one bad model never stops the game */
function make(name, args) {
  const f = DW.models[name];
  if (f) { try { const m = f.apply(null, args || []); return m.isObject3D ? { group: m, update: function () {} } : { group: m.group, update: m.update || function () {} }; } catch (e) { console.error('model ' + name, e); } }
  const g = new THREE.Group(); g.add(K.mesh(new THREE.IcosahedronGeometry(12, 0), 0xff00ff)); return { group: g, update: function () {}, missing: true };
}
function gradientPlane(w, y0, y1, z, stops) {   // stops: [[t, hex], ...] from bottom (t = 0) to top (t = 1)
  const P3 = [], C3 = [], c = new THREE.Color(), row = function (k) { const yy = y0 + stops[k][0] * (y1 - y0); c.set(stops[k][1]); return [[-w / 2, yy, c.r, c.g, c.b], [w / 2, yy, c.r, c.g, c.b]]; };
  for (let k = 0; k < stops.length - 1; k++) { const a = row(k), b = row(k + 1); for (const q of [a[0], a[1], b[1], a[0], b[1], b[0]]) { P3.push(q[0], q[1], 0); C3.push(q[2], q[3], q[4]); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C3, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, side: THREE.DoubleSide })); m.position.set(480, 0, z); m.renderOrder = -10; m.frustumCulled = false; return m;
}
function buildSand() {
  let geo = new THREE.PlaneGeometry(LEN * 2, 2500, 120, 50); geo.rotateX(-Math.PI / 2); geo.translate(LEN, 0, -1250 + 430);
  const p = geo.attributes.position, kx = TAU / LEN;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), f = Math.max(0, Math.min(1, (Math.abs(z + 15) - 80) / 150));
    const h = (Math.sin(x * kx * 3 + z * .013) * 15 + Math.sin(x * kx * 7 + 1.3 + z * .021) * 7 + Math.sin(z * .017 + x * kx * 2) * 11) * f + (z < -250 ? (-z - 250) * .03 : 0) + (z > 120 ? -(z - 120) * .12 : 0);
    p.setY(i, -FLOOR + h); }
  geo = geo.toNonIndexed(); const q = geo.attributes.position, col = [], a = new THREE.Color(P.sand), b = new THREE.Color(P.sandWet), c = new THREE.Color();
  for (let i = 0; i < q.count; i += 3) { const cx = (q.getX(i) + q.getX(i + 1) + q.getX(i + 2)) / 3, cz = (q.getZ(i) + q.getZ(i + 1) + q.getZ(i + 2)) / 3;
    const n = .5 + .5 * Math.sin(cx * kx * 11 + cz * .05) * Math.sin(cz * .031 + cx * kx * 5); c.copy(a).lerp(b, n * .55 + (Math.abs(cz + 15) < 70 ? -.12 : .1)); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .95 })); m.receiveShadow = true; return m;
}
function buildWater() {
  let geo = new THREE.PlaneGeometry(5200, 3000, 52, 30); geo.rotateX(-Math.PI / 2); geo.translate(480, -SURF, -1500 + 130); geo = geo.toNonIndexed();
  const n = geo.attributes.position.count; geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); wBase = geo.attributes.position.array.slice();
  water = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false })); water.renderOrder = 5; return water;
}
function waveWater(t, sc) {
  const p = water.geometry.attributes.position.array, c = water.geometry.attributes.color.array;
  for (let i = 0; i < p.length; i += 3) { const x = wBase[i] + sc, z = wBase[i + 2]; p[i + 1] = -SURF + Math.sin(x * .011 + t * 1.5) * 3.2 + Math.sin(z * .019 + t * 1.1 + x * .004) * 2.6; }
  for (let i = 0; i < p.length; i += 9) { const s = (p[i + 4] - p[i + 1]) + (p[i + 7] - p[i + 1]), b = Math.max(0, Math.min(1, .42 + s * .11)), r = .30 + .66 * b, g = .82 + .18 * b, bl = .88 + .12 * b;
    for (let k = 0; k < 9; k += 3) { c[i + k] = r; c[i + k + 1] = g; c[i + k + 2] = bl; } }
  water.geometry.attributes.position.needsUpdate = true; water.geometry.attributes.color.needsUpdate = true;
}
function buildSky() {
  const g = new THREE.Group();
  g.add(gradientPlane(12000, -SURF, 1500, -2900, [[0, 0xd9f6ff], [.25, 0x9fdcff], [1, 0x3f9ff0]]));
  g.add(gradientPlane(12000, -2300, -SURF, -2895, [[0, 0x0f6a9c], [.72, 0x2aaec8], [.9, 0x3cc4d2], [1, 0x8cebec]]));
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), shade = new THREE.MeshBasicMaterial({ color: 0xdff1fb, fog: false }), rnd = K.rng(11);
  for (let i = 0; i < 7; i++) { const c = new THREE.Group(), n = 3 + Math.floor(rnd() * 3);
    for (let j = 0; j < n; j++) { const s = 40 + rnd() * 50, m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), j % 2 ? shade : white); m.position.set((j - n / 2) * s * .9, rnd() * 18, rnd() * 20); m.scale.y = .55; c.add(m); }
    c.position.set(-1500 + i * 620 + rnd() * 200, 120 + rnd() * 360, -2700); c.userData.v = 4 + rnd() * 6; clouds.push(c); g.add(c); }
  /* a far island with palms on the horizon */
  const isle = new THREE.Group(), green = new THREE.MeshBasicMaterial({ color: 0x7fcf9a, fog: false }), sandM = new THREE.MeshBasicMaterial({ color: 0xf2e6c2, fog: false }), trunk = new THREE.MeshBasicMaterial({ color: 0xa98a66, fog: false });
  const hill = new THREE.Mesh(new THREE.SphereGeometry(300, 10, 6, 0, TAU, 0, Math.PI / 2), green); hill.scale.set(1.5, .42, .6); isle.add(hill);
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(520, 560, 14, 14), sandM); beach.position.y = 4; beach.scale.z = .5; isle.add(beach);
  for (let i = 0; i < 5; i++) { const px = -300 + i * 150 + rnd() * 60, h = 150 + rnd() * 80, tr = new THREE.Mesh(new THREE.CylinderGeometry(7, 11, h, 5), trunk); tr.position.set(px, 70 + h / 2, 0); tr.rotation.z = (rnd() - .5) * .3; isle.add(tr);
    for (let k = 0; k < 6; k++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(16, 110, 4), green); lf.position.set(px + Math.cos(k * 1.05) * 46, 70 + h + 6, Math.sin(k * 1.05) * 20); lf.rotation.z = Math.PI / 2 - Math.cos(k * 1.05) * 1.1 + (k % 2 ? .3 : -.3); isle.add(lf); } }
  isle.position.set(1750, -SURF, -2600); g.add(isle);
  return g;
}
function build() {
  scene.add(buildSky());
  scroller = new THREE.Group(); scene.add(scroller); scroller.add(buildSand());
  for (const name of ['templeStrip', 'reefStrip']) for (let k = 0; k < 2; k++) { const m = make(name, [LEN]); if (m.missing) { strips.push(m); continue; }
    m.group.position.x += k * LEN; m.group.traverse(function (o) { if (o.isMesh) { o.castShadow = false; } }); scroller.add(m.group); strips.push(m); }
  scene.add(buildWater());
  const foam = new THREE.Mesh(new THREE.BoxGeometry(5200, 2.5, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8, fog: false })); foam.position.set(480, -SURF + 1, 131); scene.add(foam);
  const rayM = new THREE.MeshBasicMaterial({ color: 0xfff6cf, transparent: true, opacity: .075, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  for (let i = 0; i < 8; i++) { const r = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), rayM); r.scale.set(50 + (i * 37) % 90, 520, 1); r.position.set(i * 170 - 80, -SURF - 240, -30 - i * 55); r.rotation.z = .34; r.renderOrder = 6; rays.push(r); scene.add(r); }
  for (let i = 0; i < 3; i++) { const s = make('school', [22, 5 + i]); if (!s.missing) { s.z = -190 - i * 170; s.y = -230 - i * 70; s.v = 26 + i * 9; schools.push(s); scene.add(s.group); } }
  bub = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false }), 90); bub.frustumCulled = false; bub.renderOrder = 7; scene.add(bub);
  bits = new THREE.InstancedMesh(new THREE.OctahedronGeometry(5, 0), K.goldMat(), 48); bits.frustumCulled = false; scene.add(bits);
}
/* big block-letter words that float in the water: the title and the result of a round */
const words = {};
function word(txt, face, side) {
  const key = txt + face + side;
  if (!words[key]) {
    const n = txt.length, m = K.text3d(txt, { size: Math.min(10.5, 560 / (n * 6)), depth: 30, face: face, side: side }), g = new THREE.Group();
    const back = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ color: 0x04202f })); back.position.set(4, -4, -12); back.scale.setScalar(1.03);   // a dark copy behind keeps the word readable on any background
    g.add(back, m); g.visible = false; scene.add(g); words[key] = g;
  }
  return words[key];
}
/* each level keeps its own models in its own group, built the first time the level is shown */
const groups = {}, api = { THREE: THREE, K: K, make: make, C: { W: W, H: H, SURF: SURF, FLOOR: FLOOR, DX: DX, LEN: LEN } };
function levelGroup(n, L) {
  if (!groups[n]) { const g = new THREE.Group(); scene.add(g); groups[n] = g; try { if (L.build) L.build(Object.assign({ group: g, scene: scene, cam: cam, project: Wd.project }, api)); } catch (e) { console.error('level ' + n + ' build', e); } }
  return groups[n];
}

Wd.init = function (cv) {
  try { canvas = cv; R = K.renderer(cv); } catch (e) { console.error(e); R = null; return false; }
  scene = new THREE.Scene(); cam = K.gameCamera(); camBase = cam.position.clone(); K.stage(scene, 480, -300, 720); K.fog(scene, cam);
  try { build(); } catch (e) { console.error(e); R = null; return false; }
  return true;
};
Wd.info = function () { return R ? { calls: R.info.render.calls, triangles: R.info.render.triangles, geometries: R.info.memory.geometries } : null; };
/* where a game point (x, y down, depth z toward the camera) lands on the 960x540 text layer */
Wd.project = function (x, y, z) { v3.set(x, -y, z || 0).project(cam); return [(v3.x * .5 + .5) * W, (1 - (v3.y * .5 + .5)) * H]; };

/* st: {G, L (the level object), n (its number), shx, shy, title: text or null, result: {text, side} or null} */
Wd.render = function (st) {
  const G = st.G, t = G.t, sc = G.scroll, L = st.L, up = L.camDy || 0;
  if (canvas.width !== lastW || canvas.height !== lastH) { lastW = canvas.width; lastH = canvas.height; R.setSize(lastW, lastH, false); }
  cam.position.set(camBase.x + st.shx, camBase.y + up - st.shy, camBase.z); cam.lookAt(497 + st.shx, -292 + up - st.shy, 0); cam.updateMatrixWorld();
  scroller.position.x = -600 - (((sc % LEN) + LEN) % LEN);
  for (const s of strips) s.update(t);
  waveWater(t, sc);
  for (let i = 0; i < rays.length; i++) rays[i].position.x = ((i * 170 - sc * .2 + Math.sin(t * .4 + i) * 20) % 1500 + 1500) % 1500 - 200;
  for (const c of clouds) { c.position.x -= c.userData.v * .016; if (c.position.x < -2600) c.position.x += 5200; }
  for (const s of schools) { s.group.position.set((((1400 - t * s.v - sc * .6 + s.z * 3) % 2200) + 2200) % 2200 - 500, s.y + Math.sin(t * .5 + s.z) * 14, s.z); s.update(t); }

  /* the level's own actors */
  const g = levelGroup(st.n, L); for (const k in groups) groups[k].visible = groups[k] === g;
  try { if (L.pose) L.pose(G, t, api, g); } catch (e) { if (!L._warned) { L._warned = true; console.error('level ' + st.n + ' pose', e); } }

  /* bubbles, and gold flying to its target or scattering */
  let b = 0;
  for (const u of G.bub) { if (b >= 90) break; dummy.position.set(u.x, -u.y, Math.sin(u.ph * 7) * 16); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(u.r * 1.25); dummy.updateMatrix(); bub.setMatrixAt(b++, dummy.matrix); }
  bub.count = b; bub.instanceMatrix.needsUpdate = true;
  let n = 0;
  for (const p of G.parts) { if (n >= 48) break; const s = Math.max(0, 1 - p.t / 1.6); dummy.position.set(p.x, -p.y, 0); dummy.rotation.set(p.t * 5, p.t * 7, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); bits.setMatrixAt(n++, dummy.matrix); }
  for (const f of G.fly) { if (f.t < f.d || n >= 48) continue; const u = Math.max(0, Math.min(1, (f.t - f.d) / .5)), e = u * u * (3 - 2 * u);
    dummy.position.set(f.x + (f.tx - f.x) * e, -(f.y + (f.ty - f.y) * e - Math.sin(u * Math.PI) * 46), 14); dummy.rotation.set(u * 6, u * 9, 0); dummy.scale.setScalar(1.1); dummy.updateMatrix(); bits.setMatrixAt(n++, dummy.matrix); }
  bits.count = n; bits.instanceMatrix.needsUpdate = true;

  /* block-letter words */
  for (const k in words) words[k].visible = false;
  const show = st.title ? { m: word(st.title, 0xffffff, 0xff5a3c), k: Math.min(1, t / .6) } : st.result ? { m: word(st.result.text, st.result.face, st.result.side), k: Math.min(1, (G.overT - .3) / .45) } : null;
  if (show && show.k > 0) { const e = 1 - Math.pow(1 - show.k, 3); show.m.visible = true; show.m.position.set(500, -158 + up + Math.sin(t * 1.3) * 5, 40); show.m.rotation.set(.16 + Math.sin(t * .8) * .04, -.3 + Math.sin(t * .6) * .1, 0); show.m.scale.setScalar(.2 + .8 * e); }
  R.render(scene, cam);
};
})();
