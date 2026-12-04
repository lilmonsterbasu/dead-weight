/* Dead Weight reef: the living seabed strip (coral, sponges, kelp, clams, sand detail) and a school of small fish.
   DW.models.reefStrip(length) -> { group, update(t) }     tiles end to end; nothing leaves 0..length
   DW.models.school(count, seed) -> { group, update(t) }   faces -X, origin at the school centre */
(function () {
'use strict';
const K = DW.K, P = K.PAL, V3 = THREE.Vector3, PI = Math.PI;
const WHITE = K.mat(0xffffff), CA = new THREE.Color(), CB = new THREE.Color(), CT = new THREE.Color();
let RM = null;
/* the reef's own baked material: each facet keeps a little of its own colour in shadow, so yellows and pinks stay clean
   under the blue fill light instead of going olive */
function reefMat() {
  if (RM) return RM;
  RM = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .8, metalness: 0, side: THREE.DoubleSide });
  RM.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * 0.2;'); };
  return RM;
}
const cl = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const v3 = function (x, y, z) { return new V3(x, y, z); };

/* colour families: [deep, body, tip]. A cluster of coral draws from one family only. */
const TH = [
  { a: [0xd93f7a, 0xff86a6, 0xffdbe2], b: [0xee5f2c, 0xffa25c, 0xffe3b8], c: [0xf5a623, 0xffdc7a, 0xfff6d6], fan: [0xc22f68, 0xff9db6], sponge: [0xe85a2a, 0xffc873], pop: 0x2fd0c0, star: 0xff7043 },
  { a: [0x6a45c8, 0xa97df0, 0xe6d6ff], b: [0x1596a2, 0x3ad6c0, 0xc8f8ea], c: [0x3668dc, 0x6fb4ff, 0xd6eeff], fan: [0x7438c0, 0xc9a0f7], sponge: [0x7a4fd0, 0xd6b0ff], pop: 0xff7fa0, star: 0xb06cf0 },
  { a: [0xe5820f, 0xffc247, 0xfff1bd], b: [0x86b82c, 0xcde76a, 0xf5fbc8], c: [0xf96a4c, 0xffab8c, 0xffe8da], fan: [0xdd5f25, 0xffb866], sponge: [0xe09a10, 0xffe680], pop: 0xa373e0, star: 0xffc62e }
];
const ROCK = [0x5d6b7a, 0x8794a1, 0xb3bcc2, 0xd2d6d3], SANDHI = 0xfbecc6, SANDLO = 0xe6d2a0, HAZE = 0x58c8d2;

/* ---------- geometry helpers ---------- */
function tri(out, a, b, c) { out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); }
function geo(arr) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return g; }
function mixc(h1, h2, t) { return CA.set(h1).lerp(CB.set(h2), cl(t, 0, 1)); }
/* three-stop ramp */
function hz(c, f) { return c.map(function (h) { return mixc(h, HAZE, f).getHex(); }); }
function ramp(c, t) { t = cl(t, 0, 1); return t < .5 ? mixc(c[0], c[1], t * 2) : mixc(c[1], c[2], t * 2 - 1); }
/* give every triangle one colour: fn(centroid, normal, index) returns a hex number or a THREE.Color */
function paint(g, fn) {
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), a = new V3(), b = new V3(), c = new V3(), ce = new V3(), no = new V3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    ce.copy(a).add(b).add(c).multiplyScalar(1 / 3); no.subVectors(b, a).cross(c.sub(a)).normalize();
    const k = fn(ce, no, i / 3); if (typeof k === 'number') CT.set(k); else CT.copy(k);
    for (let j = 0; j < 3; j++) { col[(i + j) * 3] = CT.r; col[(i + j) * 3 + 1] = CT.g; col[(i + j) * 3 + 2] = CT.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
function vm(arr, fn) { return K.mesh(paint(Array.isArray(arr) ? geo(arr) : arr, fn), WHITE); }
function xf(px, py, pz, ry, rz, s) { return new THREE.Matrix4().compose(v3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, rz || 0, 'YZX')), v3(s || 1, s || 1, s || 1)); }
/* a tapered tube through pts with one radius per point. Radius 0 closes to a point. A point that doubles back keeps the
   previous ring direction, so a profile can fold inward (sponge mouths, table-coral dishes). rf: per-side radius factors. */
function tube(out, pts, rad, sides, rf) {
  const n = pts.length, rings = [], T = new V3(), pT = new V3(0, 1, 0), N = new V3(), B = new V3(), ov = new V3().subVectors(pts[n - 1], pts[0]);
  if (ov.lengthSq() < 1e-8) ov.set(0, 1, 0); ov.normalize();
  const ref = Math.abs(ov.z) > .75 ? v3(1, 0, 0) : v3(0, 0, 1);
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]);
    if (T.lengthSq() < 1e-10) T.copy(pT); else T.normalize();
    if (i > 0 && T.dot(pT) < 0) T.copy(pT);
    pT.copy(T); N.crossVectors(ref, T); if (N.lengthSq() < 1e-6) N.set(1, 0, 0); N.normalize(); B.crossVectors(T, N);
    const ring = [];
    for (let s = 0; s < sides; s++) { const a = s / sides * PI * 2, r = rad[i] * (rf ? rf[s] : 1); ring.push(v3().copy(pts[i]).addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r)); }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    const z0 = rad[i] <= 0, z1 = rad[i + 1] <= 0; if (z0 && z1) continue;
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides, a = rings[i][s], b = rings[i][s1], c = rings[i + 1][s], d = rings[i + 1][s1];
      if (z1) tri(out, a, b, c); else if (z0) tri(out, a, d, c); else { tri(out, a, b, c); tri(out, b, d, c); }
    }
  }
  return out;
}
/* a pointed, creased blade: starts at the origin heading +Y, curls toward +X by `bend` radians, transformed by M */
function leaf(out, M, len, w, bend, segs, fold) {
  let x = 0, y = 0; const Lf = [], Rt = [], Ce = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs, ang = bend * s;
    if (i > 0) { const am = bend * (s - .5 / segs); x += Math.sin(am) * len / segs; y += Math.cos(am) * len / segs; }
    const ww = i === segs ? 0 : w * Math.pow(Math.sin(PI * (.14 + .86 * s)), .8), nx = Math.cos(ang), ny = -Math.sin(ang);
    Lf.push(v3(x - nx * ww, y - ny * ww, 0).applyMatrix4(M)); Rt.push(v3(x + nx * ww, y + ny * ww, 0).applyMatrix4(M)); Ce.push(v3(x, y, (fold || 0) * ww).applyMatrix4(M));
  }
  for (let i = 0; i < segs; i++) {
    if (i === segs - 1) { tri(out, Lf[i], Ce[i], Ce[i + 1]); tri(out, Ce[i], Rt[i], Ce[i + 1]); }
    else { tri(out, Lf[i], Ce[i], Lf[i + 1]); tri(out, Ce[i], Ce[i + 1], Lf[i + 1]); tri(out, Ce[i], Rt[i], Ce[i + 1]); tri(out, Rt[i], Rt[i + 1], Ce[i + 1]); }
  }
  return out;
}
/* wind every triangle toward the sun, so the kit's shadow normal-bias never pushes a thin sheet into its own shadow.
   ry: the object's own turn about Y, so the test is made in world space */
function faceSun(g, ry) {
  const p = g.attributes.position, c = g.attributes.color, a = new V3(), b = new V3(), d = new V3(), sun = v3(-.29, .79, .53).applyAxisAngle(v3(0, 1, 0), -(ry || 0));
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
    const bx = b.x, by = b.y, bz = b.z, dx = d.x, dy = d.y, dz = d.z;
    if (b.sub(a).cross(d.sub(a)).dot(sun) < 0) {
      p.setXYZ(i + 1, dx, dy, dz); p.setXYZ(i + 2, bx, by, bz);
      if (c) { const r = c.getX(i + 1), gg = c.getY(i + 1), bb = c.getZ(i + 1); c.setXYZ(i + 1, c.getX(i + 2), c.getY(i + 2), c.getZ(i + 2)); c.setXYZ(i + 2, r, gg, bb); }
    }
  }
  g.computeVertexNormals(); return g;
}
function sunBake(o, ry) { const m = K.bake(o, reefMat()); faceSun(m.geometry, ry); return m; }
function fitHeight(arr, h) { let m = 1e-6; for (let i = 1; i < arr.length; i += 3) if (arr[i] > m) m = arr[i]; const s = h / m; for (let i = 0; i < arr.length; i++) arr[i] *= s; return s; }

/* ---------- the reef kit ---------- */
/* a smooth, sun-bleached boulder sitting on the sand; crust: optional colour of the growth on its crown */
function boulder(rnd, r, crust) {
  const g = K.jitter(new THREE.IcosahedronGeometry(r, r > 30 ? 2 : 1), r * (r > 30 ? .05 : .09), rnd), p = g.attributes.position;
  const sx = 1.05 + rnd() * .35, sy = .66 + rnd() * .2, sz = .85 + rnd() * .25, cut = -r * .42 * sy, lump = rnd() * 6, la = .25 + rnd() * .2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + la * Math.sin(x / r * 2.1 + lump) * Math.cos(z / r * 1.7 + lump * 2) * (y > 0 ? 1 : .3);
    x *= sx * k; z *= sz * k; y *= sy * (1 + .12 * Math.sin(x / r * 2.4 + lump * 3));
    if (y < cut) { y = cut; x *= .93; z *= .93; }
    p.setXYZ(i, x, y - cut, z);
  }
  const top = r * sy - cut, cn = rnd() * 9;
  const m = vm(g, function (c, n, i) {
    const t = cl(n.y * .55 + .42 + (c.y / top - .5) * .25, 0, 1), f = ((i * 7919) % 13) / 13;
    if (crust && n.y > .45 && Math.sin(c.x * .16 + cn) * Math.cos(c.z * .19 + cn * 2) > .3) return mixc(crust, ROCK[2], .35 + f * .2);
    const col = t < .4 ? mixc(ROCK[0], ROCK[1], t / .4) : t < .8 ? mixc(ROCK[1], ROCK[2], (t - .4) / .4) : mixc(ROCK[2], ROCK[3], (t - .8) / .2);
    return col.offsetHSL(0, 0, (f - .5) * .03);
  });
  m.rotation.y = rnd() * 6.3; m.userData.top = top; return m;
}
/* staghorn / finger coral: stems that fork, taper and end in rounded pale tips. o: {h, c:[deep, body, tip], stems, depth, thick, spread, lean} */
function branchCoral(rnd, o) {
  const out = [], up = v3(0, 1, 0), spread = o.spread || .6, depth = o.depth == null ? 2 : o.depth;
  function grow(p, dir, len, r, d) {
    const side = v3(rnd() - .5, rnd() - .5, rnd() - .5).cross(dir).normalize(), sides = o.thick > .13 ? 6 : d > 0 ? 5 : 4;
    const p1 = p.clone().addScaledVector(dir, len * .5).addScaledVector(side, len * .1), d2 = dir.clone().addScaledVector(side, -.28).addScaledVector(up, .3).normalize();
    const p2 = p1.clone().addScaledVector(d2, len * .5), r1 = r * .9, r2 = r * .8;
    if (d > 0) tube(out, [p, p1, p2, p2.clone().addScaledVector(d2, r2 * .9)], [r, r1, r2, 0], sides);
    else { tube(out, [p, p1, p2, p2.clone().addScaledVector(d2, r2 * .75), p2.clone().addScaledVector(d2, r2 * 1.3)], [r, r1, r2, r2 * .7, 0], sides); return; }
    const k = d >= 2 && rnd() < .45 ? 3 : 2, az0 = rnd() * 6.3, u = v3().crossVectors(d2, Math.abs(d2.y) > .9 ? v3(1, 0, 0) : up).normalize(), w = v3().crossVectors(d2, u);
    for (let j = 0; j < k; j++) {
      const az = az0 + j * PI * 2 / k + (rnd() - .5) * .7, tl = spread * (.7 + rnd() * .6), nd = d2.clone().multiplyScalar(Math.cos(tl)).addScaledVector(u, Math.cos(az) * Math.sin(tl)).addScaledVector(w, Math.sin(az) * Math.sin(tl));
      nd.y += .28; nd.z *= .8; nd.normalize();
      grow(p2.clone().addScaledVector(d2, -r2 * .3), nd, len * (.6 + rnd() * .2), r2 * .9, d - 1);
    }
  }
  const stems = o.stems || 3, r0 = o.thick || .1, lean = o.lean == null ? .45 : o.lean, a0 = rnd() * 6.3;
  for (let s = 0; s < stems; s++) {
    const a = a0 + s / stems * PI * 2 + (rnd() - .5) * .5, l = stems === 1 ? .05 : lean * (.6 + rnd() * .6);
    grow(v3(Math.cos(a) * r0 * .9, 0, Math.sin(a) * r0 * .7), v3(Math.cos(a) * l, 1, Math.sin(a) * l * .7).normalize(), .52 + rnd() * .16, r0 * (.85 + rnd() * .3), depth);
  }
  tube(out, [v3(0, 0, 0), v3(0, r0 * .7, 0), v3(0, r0 * 1.3, 0)], [r0 * 2.7, r0 * 2.1, 0], 7);
  fitHeight(out, o.h);
  const c = o.c, h = o.h;
  return vm(out, function (ce, n, i) { const t = Math.pow(cl(ce.y / h, 0, 1), 1.25); return ramp(c, t * .92 + (((i * 31) % 7) / 7 - .5) * .1); });
}
/* table coral: a short trunk flaring into a wide, slightly dished plate with an uneven rim; stacked in shelves */
function tableCoral(rnd, R, h, c, tiers) {
  const g = new THREE.Group(), n = tiers || 1, lay = [[0, 0, 1, 1], [-.92, .3, .6, .6], [.86, -.3, .66, .78], [.5, .5, .4, .42]];
  for (let k = 0; k < n; k++) {
    const out = [], sides = 13, rf = [], q = lay[k % 4], RR = R * q[2], hh = h * q[3], t = RR * .07 + 2.2, tr = Math.min(RR * .3, R * .2) + 2;
    for (let s = 0; s < sides; s++) rf.push(.86 + rnd() * .28 + (s % 2 ? .05 : -.05));
    tube(out, [v3(0, 0, 0), v3(0, hh * .12, 0), v3(0, hh * .5, 0), v3(0, hh * .8, 0), v3(0, hh, 0), v3(0, hh + t, 0), v3(0, hh + t * .7, 0), v3(0, hh + t * .2, 0)], [tr * 1.5, tr * 1.05, tr * .8, RR * .46, RR, RR * .97, RR * .55, 0], sides, rf);
    const m = vm(out, function (ce, no, i) {
      const f = ((i * 53) % 11) / 11, rr = Math.hypot(ce.x, ce.z) / RR;
      if (ce.y > hh + t * .15 && no.y > .25) return rr > .68 ? mixc(c[1], c[2], .55 + f * .25) : mixc(c[1], c[2], f * .3);
      if (ce.y > hh * .995) return mixc(c[2], 0xffffff, .3);
      return mixc(c[0], c[1], cl(ce.y / hh, 0, 1) * .7 + f * .1).offsetHSL(0, -.04, -.03);
    });
    m.position.set(q[0] * R * (.95 + rnd() * .15), 0, q[1] * R); m.scale.z = .84; m.rotation.y = rnd() * 6.3; g.add(m);
  }
  return g;
}
/* brain coral: a low dome with meandering two-tone ridges */
function brainCoral(rnd, R, c) {
  const nu = 20, nv = 5, zig = [0, 0, 1, 1, 0, -1, -1, 0], out = [], V = [], Gv = [], gcol = [], off = Math.floor(rnd() * 4), ex = 1.08 + rnd() * .14, lump = rnd() * 6;
  for (let v = 0; v <= nv; v++) {
    const row = [], grow = [], ph = PI * .5 * (1 - v / (nv + .6)) - .12;
    for (let u = 0; u < nu; u++) {
      const th = u / nu * PI * 2, gr = ((u + zig[v] + off + (u > nu / 2 ? 1 : 0) * (v > 2 ? 1 : 0)) % 4) === 0, k = (gr ? .9 : 1.03) * (1 + .06 * Math.sin(th * 2 + lump) + .04 * Math.sin(th * 3 + lump * 2));
      row.push(v3(Math.cos(th) * Math.cos(ph) * R * k * ex, Math.max(0, Math.sin(ph) * R * .8 * k + R * .08), Math.sin(th) * Math.cos(ph) * R * k)); grow.push(gr);
    }
    V.push(row); Gv.push(grow);
  }
  const top = v3(0, R * .9, 0), f = function (a, b, d, n) { tri(out, a, b, d); gcol.push(n); };
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
    const u1 = (u + 1) % nu, a = Gv[v][u], b = Gv[v][u1], d = Gv[v + 1][u], e = Gv[v + 1][u1];
    f(V[v][u], V[v][u1], V[v + 1][u], (a ? 1 : 0) + (b ? 1 : 0) + (d ? 1 : 0)); f(V[v][u1], V[v + 1][u1], V[v + 1][u], (b ? 1 : 0) + (e ? 1 : 0) + (d ? 1 : 0));
  }
  for (let u = 0; u < nu; u++) f(V[0][u], V[0][(u + 1) % nu], top, (Gv[0][u] ? 1 : 0) + (Gv[0][(u + 1) % nu] ? 1 : 0) + 1);
  return vm(out, function (ce, no, i) { const sh = cl(ce.y / (R * .85), 0, 1); return gcol[i] >= 2 ? mixc(c[0], c[1], sh * .2) : gcol[i] === 1 ? mixc(c[0], c[1], .75 + sh * .25) : mixc(c[1], c[2], .1 + sh * .4); });
}
/* sea fan: a flat lace of forking ribs over a paler web. Built in the XY plane with its foot at the origin. */
function seaFan(rnd, h, c) {
  const ribs = [], web = [], tips = [];
  function twig(x, y, ang, len, w, d) {
    ang = cl(ang, -1.2, 1.2); const x2 = x + Math.sin(ang) * len, y2 = y + Math.cos(ang) * len;
    tube(ribs, [v3(x, y, 0), v3(x2, y2, 0)], [w, w * .72], 4); tips.push([x2, y2]);
    if (d <= 0) { tube(ribs, [v3(x2, y2, 0), v3(x2 + Math.sin(ang) * w * 2, y2 + Math.cos(ang) * w * 2, 0)], [w * .72, 0], 4); return; }
    twig(x2, y2, ang - (.3 + rnd() * .22), len * (.7 + rnd() * .12), w * .72, d - 1); twig(x2, y2, ang + (.3 + rnd() * .22), len * (.7 + rnd() * .12), w * .72, d - 1);
    if (d >= 2 && rnd() < .55) twig(x2, y2, ang + (rnd() - .5) * .2, len * .8, w * .7, d - 1);
  }
  twig(0, 0, (rnd() - .5) * .16, .26, .036, 4);
  const nb = 14, A = 1.32, oy = .16, rad = []; for (let i = 0; i <= nb; i++) rad.push(.2);
  for (const tp of tips) { const a = Math.atan2(tp[0], tp[1] - oy), r = Math.hypot(tp[0], tp[1] - oy), bi = (a + A) / (2 * A) * nb; for (let i = 0; i <= nb; i++) if (Math.abs(i - bi) < 1.6) rad[i] = Math.max(rad[i], r * (1 - Math.abs(i - bi) * .07)); }
  for (let i = 0; i < nb; i++) { const a0 = -A + i / nb * 2 * A, a1 = -A + (i + 1) / nb * 2 * A; tri(web, v3(0, oy, -.004), v3(Math.sin(a0) * rad[i] * .97, oy + Math.cos(a0) * rad[i] * .97, -.004), v3(Math.sin(a1) * rad[i + 1] * .97, oy + Math.cos(a1) * rad[i + 1] * .97, -.004)); }
  let m = 1e-6; for (let i = 1; i < ribs.length; i += 3) m = Math.max(m, ribs[i]); const s = h / m;
  for (let i = 0; i < ribs.length; i++) ribs[i] *= s; for (let i = 0; i < web.length; i++) web[i] *= s;
  const g = new THREE.Group();
  g.add(vm(ribs, function (ce) { return mixc(c[0], c[1], cl(ce.y / h, 0, 1) * .5); }));
  g.add(vm(web, function (ce, n, i) { return mixc(c[1], 0xffffff, .3 + (i % 2) * .14); }));
  return g;
}
/* tube sponges: a clump of leaning, fluted chimneys with dark open mouths */
function tubeSponge(rnd, h, c, n) {
  const g = new THREE.Group(), a0 = rnd() * 6.3;
  for (let i = 0; i < n; i++) {
    const hh = h * (i === 0 ? 1 : .42 + rnd() * .45), r = hh * .1 + 2.6, a = a0 + i / n * PI * 2 + (rnd() - .5) * .6, ln = i === 0 ? .1 : .22 + rnd() * .2, lx = Math.cos(a) * ln * hh, lz = Math.sin(a) * ln * hh * .6;
    const bx = i === 0 ? 0 : Math.cos(a) * r * 1.2, bz = i === 0 ? 0 : Math.sin(a) * r * .9, top = v3(bx + lx, hh, bz + lz), pre = v3(bx + lx * .62, hh * .7, bz + lz * .62), T = top.clone().sub(pre).normalize();
    const out = [], rf = [1.06, .93, 1.05, .94, 1.07, .92, 1.04, .95];
    tube(out, [v3(bx, 0, bz), v3(bx + lx * .08, hh * .16, bz + lz * .08), v3(bx + lx * .26, hh * .4, bz + lz * .26), pre, top.clone().addScaledVector(T, -r * .9), top, top.clone()], [r * .7, r * .6, r * .92, r * .86, r * 1.1, r * 1.0, r * .7], 8, rf);
    g.add(vm(out, function (ce, no, k) { const t = cl(ce.y / hh, 0, 1); return ce.y > hh * .97 ? mixc(c[1], 0xffffff, .35) : mixc(c[0], c[1], t * .9 + ((k % 4) < 2 ? .1 : 0)); }));
    const hole = []; tube(hole, [top.clone().addScaledVector(T, -.2), top.clone().addScaledVector(T, -r * 1.5)], [r * .71, 0], 8, rf);
    g.add(vm(hole, function () { return mixc(c[0], 0x241a3a, .62); }));
  }
  return g;
}
/* one fluted clam valve point. u: 0..nu across the fan, s: 0 hinge .. 1 lip, sg: which side */
function clamPt(u, s, sg, R, nu, open) {
  const a = (u / nu * 2 - 1) * 1.2, zig = u % 2 === 0 ? 1 : .8, rad = R * s * (1 - (1 - zig) * s) * (1 - .16 * (a / 1.2) * (a / 1.2));
  const p = v3(Math.sin(a) * rad * 1.22, (Math.cos(a) * .72 + .28) * rad * .86, sg * (Math.sin(s * 2.5) * R * .36 * (Math.cos(a) * .6 + .4) + (u % 2 ? -1 : 1) * s * R * .04));
  return p.applyAxisAngle(v3(1, 0, 0), sg * open);
}
/* giant clam: two thick fluted valves gaping upward around a bright, frilled mantle */
function clam(rnd, R, mantle, shell) {
  const g = new THREE.Group(), nu = 10, nv = 4, open = .36 + rnd() * .1, sh = [], mt = [], sl = [];
  shell = shell || [0xdcc7a2, 0xf8edd6, 0xffffff];
  for (const sg of [1, -1]) for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) {
    const a = clamPt(u, v / nv, sg, R, nu, open), b = clamPt(u + 1, v / nv, sg, R, nu, open), c = clamPt(u, (v + 1) / nv, sg, R, nu, open), d = clamPt(u + 1, (v + 1) / nv, sg, R, nu, open);
    if (v > 0) tri(sh, a, b, c); tri(sh, b, d, c);
  }
  for (let u = 0; u < nu; u++) {
    const P0 = [], P1 = [];
    for (const uu of [u, u + 1]) {
      const A = clamPt(uu, .97, 1, R, nu, open), Bp = clamPt(uu, .97, -1, R, nu, open), M = A.clone().add(Bp).multiplyScalar(.5); M.y -= R * (.1 + (uu % 2 ? .05 : 0));
      const QA = A.clone().lerp(M, .55), QB = Bp.clone().lerp(M, .55); QA.y += R * .05; QB.y += R * .05; (uu === u ? P0 : P1).push(A, QA, M, QB, Bp);
    }
    tri(mt, P0[0], P1[0], P0[1]); tri(mt, P1[0], P1[1], P0[1]); tri(mt, P0[4], P1[4], P0[3]); tri(mt, P1[4], P1[3], P0[3]);
    tri(sl, P0[1], P1[1], P0[2]); tri(sl, P1[1], P1[2], P0[2]); tri(sl, P0[3], P1[3], P0[2]); tri(sl, P1[3], P1[2], P0[2]);
  }
  g.add(vm(sh, function (ce, n, i) { const t = cl(ce.length() / R, 0, 1); return ramp(shell, t * .8 + ((i >> 1) % 2) * .2); }));
  g.add(vm(mt, function (ce, n, i) { return mixc(mantle, 0xffffff, ((i >> 1) % 2) * .28); }));
  g.add(vm(sl, function (ce, n, i) { return mixc(mantle, 0x1a1040, .45 + ((i >> 1) % 2) * .15); }));
  g.rotation.set(.62, (rnd() - .5) * .7, 0, 'YXZ'); g.position.y = R * .04; const w = new THREE.Group(); w.add(g); return w;
}
/* anemone: a stout column (static) and a crown of curling tentacles (returned separately so it can pulse) */
function anemone(rnd, r, c, tip) {
  const col = [], cr = [], H = r * 1.25;
  tube(col, [v3(0, 0, 0), v3(0, H * .4, 0), v3(0, H * .85, 0), v3(0, H, 0), v3(0, H, 0)], [r * .9, r * .72, r * .8, r * 1.08, 0], 9);
  const rings = [[9, .82, .95], [6, .45, .45]];
  for (const rg of rings) for (let i = 0; i < rg[0]; i++) {
    const a = i / rg[0] * PI * 2 + rnd() * .4 + rg[1], ox = Math.cos(a), oz = Math.sin(a), L = r * (1.25 + rnd() * .45), w = r * .17, ln = rg[2];
    tube(cr, [v3(ox * r * rg[1], -r * .1, oz * r * rg[1]), v3(ox * (r * rg[1] + L * .28 * ln), L * .45, oz * (r * rg[1] + L * .28 * ln)), v3(ox * (r * rg[1] + L * .62 * ln), L * .82, oz * (r * rg[1] + L * .62 * ln)), v3(ox * (r * rg[1] + L * .66 * ln), L * 1.02, oz * (r * rg[1] + L * .6 * ln)), v3(ox * (r * rg[1] + L * .6 * ln), L * 1.14, oz * (r * rg[1] + L * .55 * ln))], [w, w * .8, w * .62, w * .95, 0], 4);
  }
  const base = vm(col, function (ce, n) { return ce.y > H * .97 ? mixc(c[1], c[2], .3) : mixc(c[0], c[1], cl(ce.y / H, 0, 1) * .6); });
  const crown = vm(cr, function (ce) { const t = cl(ce.y / (r * 1.5), 0, 1); return t > .62 ? mixc(tip, 0xffffff, .15) : mixc(c[1], c[2], t * 1.1); });
  crown.position.y = H; return { base: base, crown: crown, h: H };
}
/* sea urchin: a dark bead bristling with fine spines */
function urchin(rnd, r) {
  const out = [], sp = [], core = new THREE.IcosahedronGeometry(r, 0), d = new V3();
  for (let i = 0; i < 16; i++) {
    const y = .05 + rnd() * .95, a = i * 2.4 + rnd() * .5, q = Math.sqrt(1 - y * y * .8); d.set(Math.cos(a) * q, y, Math.sin(a) * q).normalize();
    tube(sp, [d.clone().multiplyScalar(r * .7).setY(d.y * r * .7 + r * .7), d.clone().multiplyScalar(r * (2.3 + rnd() * .7)).setY(d.y * r * 2.6 + r * .7)], [r * .16, 0], 3);
  }
  const g = new THREE.Group(), c = vm(core, function (ce, n) { return mixc(0x2b1d4a, 0x5a3f8c, cl(n.y * .5 + .5, 0, 1)); }); c.position.y = r * .7; c.scale.y = .8; g.add(c);
  g.add(vm(sp, function (ce) { return mixc(0x3a2763, 0xc9a8ff, cl((ce.y - r) / (r * 2.4), 0, 1)); })); return g;
}
/* sea grass: a fan of creased ribbons */
function grassTuft(rnd, h, n, c) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : i / (n - 1) * 2 - 1, lean = f * .5 + (rnd() - .5) * .25, len = h * (.62 + rnd() * .38) * (1 - Math.abs(f) * .18);
    leaf(out, xf(f * h * .07, 0, (rnd() - .5) * h * .1, (rnd() - .5) * 1.3, -lean), len, h * .035 + 1.3, lean * .9 + (rnd() - .5) * .3, 3, .45);
  }
  return vm(out, function (ce, no, i) { return ramp(c, cl(ce.y / h, 0, 1) * .85 + ((i * 17) % 5) / 5 * .15); });
}
/* one third of a kelp plant: a length of stipe with float bulbs and blades. Segments are stacked so the plant can bend. */
function kelpSeg(rnd, h, r, lv, nSeg, c, bl) {
  const st = [], bd = [], fl = [], top = lv === nSeg - 1, y0 = lv * h, H = nSeg * h + bl, wob = (lv % 2 ? 1 : -1) * r * 1.4;
  tube(st, top ? [v3(0, 0, 0), v3(wob, h * .5, 0), v3(0, h, 0), v3(0, h + r * 2, 0)] : [v3(0, 0, 0), v3(wob, h * .5, 0), v3(0, h, 0)], top ? [r, r * .9, r * .8, 0] : [r, r * .95, r * .9], 4);
  const nb = top ? 6 : 4;
  for (let j = 0; j < nb; j++) {
    const side = (lv + j) % 2 ? 1 : -1, tipB = top && j >= 4, s = tipB ? 1 : .1 + .8 * j / 4, y = h * s, sx = wob * Math.sin(PI * s), k = (y0 + y) / (nSeg * h);
    const len = bl * (tipB ? 1.1 : .95 + rnd() * .4) * (1.15 - .4 * k), lean = tipB ? .2 + rnd() * .15 : .8 + rnd() * .3, bx = sx + side * r * 1.7, by = y + r * .8;
    if (!tipB) tube(fl, [v3(sx + side * r * .4, y - r * .4, 0), v3(bx, by, 0), v3(bx + side * r * 1.7, by + r * 1.5, 0)], [0, r * 1.2, 0], 4);
    leaf(bd, xf(tipB ? 0 : bx + side * r * 1.3, tipB ? y : by + r * 1.1, (rnd() - .5) * 2, (rnd() - .5) * 1.2, -side * lean), len, len * .125 + 1, side * (tipB ? .3 : -.45 - rnd() * .3), 4, .5);
  }
  const g = new THREE.Group();
  g.add(vm(st, function (ce) { return mixc(c[0], 0x143f3a, .35); }));
  g.add(vm(bd, function (ce, no, i) { return ramp(c, cl((y0 + ce.y) / H, 0, 1) * .75 + ((i * 13) % 4) / 4 * .25); }));
  if (fl.length) g.add(vm(fl, function () { return mixc(c[2], 0xfff3a0, .35); }));
  return g;
}
function kelp(rnd, H, c) {
  const n = 3, bl = H * .24, h = (H - bl) / n, r = 1.5 + H * .008, segs = [];
  for (let i = 0; i < n; i++) { const m = sunBake(kelpSeg(rnd, h, r * (1 - i * .15), i, n, c, bl)); if (i) { m.position.y = h; segs[i - 1].add(m); } segs.push(m); }
  return segs;
}
/* flat things for the swim lane */
function starfish(rnd, R, col) {
  const out = [], o = [], c = v3(0, R * .26, 0), a0 = rnd() * 6;
  for (let i = 0; i < 10; i++) { const a = a0 + i / 10 * PI * 2, r = i % 2 ? R * .36 : R * (.9 + rnd() * .2); o.push(v3(Math.cos(a) * r, i % 2 ? 0 : R * .05, Math.sin(a) * r)); }
  for (let i = 0; i < 10; i++) tri(out, c, o[i], o[(i + 1) % 10]);
  return vm(out, function (ce, n, i) { return mixc(col, i % 2 ? 0xffffff : 0x7a1f10, i % 2 ? .22 : .12); });
}
function scallop(rnd, R, c) {
  const out = [], nu = 8, nv = 2;
  for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) { const a = clamPt(u, v / nv, 1, R, nu, 0), b = clamPt(u + 1, v / nv, 1, R, nu, 0), cc = clamPt(u, (v + 1) / nv, 1, R, nu, 0), d = clamPt(u + 1, (v + 1) / nv, 1, R, nu, 0); if (v > 0) tri(out, a, b, cc); tri(out, b, d, cc); }
  const m = vm(out, function (ce, n, i) { return ramp(c, cl(ce.length() / R, 0, 1) * .7 + ((i >> 1) % 2) * .3); });
  m.rotation.set(-PI / 2 + .12, 0, rnd() * 6.3, 'YXZ'); m.rotation.y = rnd() * 6.3; return m;
}
function pebble(rnd, r) {
  const g = K.jitter(new THREE.IcosahedronGeometry(r, 0), r * .18, rnd), m = vm(g, function (ce, n) { return mixc(ROCK[1], ROCK[3], cl(n.y * .6 + .5, 0, 1)); });
  m.scale.set(1.2 + rnd() * .5, .5, 1); m.rotation.y = rnd() * 6.3; m.position.y = r * .22; return m;
}
/* a long, low wind-row of sand */
function ripple(rnd, len, wid) {
  const out = [], n = 6, F = [], Cr = [], Bk = [], cv = (rnd() - .5) * wid * 2.4;
  for (let i = 0; i <= n; i++) { const s = i / n, x = (s - .5) * len, e = Math.pow(Math.sin(PI * s), .6), z = cv * (1 - (2 * s - 1) * (2 * s - 1)); F.push(v3(x, 0, z + wid * e)); Cr.push(v3(x, 1.5 * e, z - wid * .2 * e)); Bk.push(v3(x, 0, z - wid * .7 * e)); }
  for (let i = 0; i < n; i++) { tri(out, F[i], F[i + 1], Cr[i]); tri(out, F[i + 1], Cr[i + 1], Cr[i]); tri(out, Cr[i], Cr[i + 1], Bk[i]); tri(out, Cr[i + 1], Bk[i + 1], Bk[i]); }
  return vm(out, function (ce, no, i) { return (i % 4) < 2 ? SANDHI : SANDLO; });
}

/* ---------- the strip ---------- */
DW.models.reefStrip = function (length) {
  const L = length || 2400, rnd = K.rng(90210), root = new THREE.Group(), FY = -K.FLOOR, nCh = Math.max(1, Math.round(L / 600)), chunks = [], anim = [], box = new THREE.Box3();
  for (let i = 0; i < nCh; i++) chunks.push(new THREE.Group());
  /* place an object on the sand, then nudge it back inside the strip if any part pokes past an end */
  function seat(o, x, z, y, pad) {
    o.position.set(x, FY + (y || 0), z); o.updateMatrixWorld(true); box.setFromObject(o); pad = pad || 3;
    if (box.min.x < pad) o.position.x += pad - box.min.x; else if (box.max.x > L - pad) o.position.x -= box.max.x - (L - pad);
    if (box.min.z < -646) o.position.z += -646 - box.min.z; else if (box.max.z > 117) o.position.z -= box.max.z - 117;
    return o;
  }
  function put(o, x, z, y) { seat(o, x, z, y); chunks[cl(Math.floor(o.position.x / L * nCh), 0, nCh - 1)].add(o); return o; }
  let liveN = 0;
  /* a swaying object; past the budget of 70 moving meshes it is simply baked in with the rest */
  function live(o, x, z, y, a) {
    let n = 0; o.traverse(function (q) { if (q.isMesh) n++; }); if (liveN + n > 70) return put(o, x, z, y); liveN += n;
    seat(o, x, z, y, 16); root.add(o); a.o = o; a.ph = o.position.x * .009 + rnd() * 1.2; anim.push(a); return o;
  }
  const G = { kelp: [[0x1b7f63, 0x2fb37a, 0x8fdc6a], [0x2a8a4c, 0x58c26a, 0xc6e86a], [0x157a78, 0x2bb7a0, 0x8be8c0]], grass: [[0x1f8a55, 0x45c070, 0xb4ea78], [0x1c8f7c, 0x3fd0a6, 0xb6f5cf]] };
  /* shorthand builders */
  const rock = function (x, z, r, crust, y) { return put(boulder(rnd, r, crust), x, z, y); };
  const bran = function (x, z, h, c, o, y) { return put(branchCoral(rnd, Object.assign({ h: h, c: c }, o || {})), x, z, y); };
  const tabl = function (x, z, R, h, c, tiers) { return put(tableCoral(rnd, R, h, c, tiers), x, z); };
  const brai = function (x, z, R, c, y) { const m = brainCoral(rnd, R, c); m.rotation.y = rnd() * 6.3; return put(m, x, z, y); };
  const spon = function (x, z, h, c, n) { return put(tubeSponge(rnd, h, c, n), x, z); };
  const clm = function (x, z, R, col) { return put(clam(rnd, R, col), x, z); };
  const urc = function (x, z, r) { return put(urchin(rnd, r), x, z); };
  const fanS = function (x, z, h, c) { const f = seaFan(rnd, h, c); f.rotation.y = (rnd() - .5) * .9; f.rotation.z = (rnd() - .5) * .2; return put(f, x, z); };
  const fanL = function (x, z, h, c) { const ry = (rnd() - .5) * .9, f = sunBake(seaFan(rnd, h, c), ry); f.rotation.y = ry; return live(f, x, z, 0, { kind: 0, base: (rnd() - .5) * .16, amp: .055, sp: 1.1 }); };
  const grsS = function (x, z, h, n, c) { return put(grassTuft(rnd, h, n || 7, c || G.grass[0]), x, z); };
  const grsL = function (x, z, h, n, c) { return live(sunBake(grassTuft(rnd, h, n || 7, c || G.grass[0])), x, z, 0, { kind: 0, base: 0, amp: .1, sp: 1.5 }); };
  const klpS = function (x, z, H, c) { const s = kelp(rnd, H, c || G.kelp[0]), b = (rnd() - .5) * .16; for (let i = 0; i < s.length; i++) s[i].rotation.z = b * (i + 1) * (i === 2 ? -.6 : 1); return put(s[0], x, z); };
  const klpL = function (x, z, H, c) { const s = kelp(rnd, H, c || G.kelp[0]); return live(s[0], x, z, 0, { kind: 1, segs: s, base: (rnd() - .5) * .06, amp: .05, sp: .85 }); };
  const anm = function (x, z, r, c, tip, alive) { const a = anemone(rnd, r, c, tip); put(a.base, x, z); if (alive) live(sunBake(a.crown), x, z, a.h, { kind: 2, amp: .09, sp: 1.7 }); else put(a.crown, x, z, a.h); };

  /* --- far row: big, simple shapes, pre-faded toward the water colour so they sit back (z -430 .. -620).
         They stand in the gaps between the hero clusters; the pair at the two ends shares one gap across the seam. --- */
  const NM = Math.max(2, Math.round(L / 400)), SP = L / NM, HF = .22;
  const farK = G.kelp.map(function (c) { return hz(c, HF); }), farG = G.grass.map(function (c) { return hz(c, HF); });
  for (let k = 0; k <= NM; k++) {
    const end = k === 0 || k === NM, th = TH[(k + 2) % 3], cx = k === 0 ? 120 : k === NM ? L - 120 : k * SP + (rnd() - .5) * 60, cz = -450 - rnd() * 60, tp = k % 3;
    const A = hz(th.a, HF), B = hz(th.b, HF), C = hz(th.c, HF), F = hz(th.fan, HF), S = hz(th.sponge, HF);
    if (end) {
      const d = k === 0 ? 1 : -1;
      rock(cx, cz - 30, 64, null); rock(cx + d * 80, cz + 10, 30, null);
      for (let i = 0; i < 3; i++) klpS(cx + d * (i * 44 - 30) + (rnd() - .5) * 20, cz - 50 - rnd() * 50, 150 + rnd() * 36, farK[i % 3]);
      grsS(cx + d * 120, cz + 60, 56, 9, farG[0]);
      continue;
    }
    rock(cx - 20, cz - 40, 72 + rnd() * 14, A[1]); rock(cx + 96, cz - 10, 28, null); rock(cx - 122, cz + 10, 26, B[1]);
    if (tp === 0) { tabl(cx + 30, cz + 44, 88, 96, B, 3); bran(cx - 118, cz + 54, 124, A, { stems: 3, depth: 2, thick: .1 }); fanS(cx + 160, cz + 20, 124, F); }
    else if (tp === 1) { bran(cx + 24, cz + 54, 168, A, { stems: 4, depth: 2, thick: .1, spread: .55 }); spon(cx - 104, cz + 58, 124, S, 5); tabl(cx + 150, cz + 40, 66, 64, B, 2); }
    else { spon(cx + 44, cz + 54, 152, S, 6); fanS(cx - 74, cz + 58, 154, F); fanS(cx - 160, cz + 44, 104, F); bran(cx + 150, cz + 48, 104, C, { stems: 4, depth: 2, thick: .11 }); }
    for (let i = 0; i < 3; i++) klpS(cx + (i - 1) * 50 + (rnd() - .5) * 30 + (tp === 1 ? -180 : 70), cz - 50 - rnd() * 60, 150 + rnd() * 38, farK[(k + i) % 3]);
    grsS(cx - 176, cz + 74, 60, 9, farG[k % 2]); grsS(cx + 190, cz + 64, 52, 8, farG[(k + 1) % 2]);
  }
  /* --- middle row: the hero clusters (z -130 .. -300), one colour family each, bare sand between --- */
  for (let k = 0; k < NM; k++) {
    const th = TH[k % 3], cx = (k + .5) * SP + (rnd() - .5) * 50, cz = -180 - rnd() * 80, tp = k % 4, gk = G.kelp[k % 3], gg = G.grass[k % 2];
    if (tp === 0) {                       /* table terrace */
      const b = rock(cx - 66, cz - 34, 47, th.c[1]); rock(cx + 84, cz - 12, 25);
      tabl(cx + 6, cz + 10, 60, 78, th.b, 3); bran(cx + 84, cz + 26, 60, th.a, { stems: 3, depth: 2 });
      brai(cx - 66, cz - 30, 23, th.c, b.userData.top * .78); brai(cx - 74, cz + 38, 17, th.c);
      fanL(cx + 50, cz - 46, 104, th.fan); grsL(cx - 122, cz + 22, 44, 8, gg); grsL(cx + 126, cz + 16, 36, 7, gg); klpL(cx - 104, cz - 56, 176, gk);
      urc(cx + 36, cz + 62, 4.2); urc(cx + 50, cz + 54, 3.2);
    } else if (tp === 1) {                /* staghorn thicket */
      bran(cx - 6, cz, 128, th.a, { stems: 3, depth: 3, thick: .085 }); bran(cx - 82, cz + 24, 70, th.b, { stems: 4, depth: 2, thick: .11 });
      const b = rock(cx + 78, cz - 8, 40, th.b[1]); brai(cx + 76, cz - 4, 24, th.c, b.userData.top * .8);
      spon(cx + 50, cz + 44, 58, th.sponge, 4); bran(cx - 36, cz + 50, 38, th.c, { stems: 5, depth: 1, thick: .16, spread: .4, lean: .55 });
      grsL(cx - 128, cz + 30, 40, 8, gg); grsL(cx + 126, cz + 34, 34, 7, gg); clm(cx + 4, cz + 74, 22, th.pop); rock(cx - 118, cz - 10, 18);
    } else if (tp === 2) {                /* sponge garden */
      const b = rock(cx - 24, cz - 30, 52, th.a[1]); rock(cx + 56, cz - 18, 32); rock(cx - 86, cz + 6, 20);
      spon(cx + 14, cz + 22, 104, th.sponge, 6); fanL(cx - 78, cz - 4, 112, th.fan); fanL(cx + 96, cz + 6, 84, th.fan);
      tabl(cx - 64, cz + 46, 34, 40, th.b, 2); bran(cx + 74, cz + 44, 44, th.a, { stems: 5, depth: 1, thick: .17, spread: .4, lean: .5 });
      brai(cx - 30, cz - 28, 20, th.c, b.userData.top * .8); urc(cx + 120, cz + 50, 4); urc(cx - 112, cz + 54, 3.4); grsL(cx + 132, cz + 20, 38, 7, gg);
    } else {                              /* kelp grove */
      rock(cx + 6, cz - 30, 44, th.b[1]); rock(cx - 70, cz - 6, 24);
      klpL(cx - 38, cz - 50, 186, gk); klpL(cx + 44, cz - 62, 168, G.kelp[(k + 1) % 3]); klpL(cx + 104, cz - 28, 140, gk);
      brai(cx - 22, cz + 34, 36, th.c); bran(cx + 62, cz + 30, 66, th.a, { stems: 3, depth: 2 }); bran(cx - 96, cz + 34, 46, th.b, { stems: 4, depth: 1, thick: .15, spread: .45 });
      grsL(cx - 136, cz + 14, 46, 9, gg); grsL(cx + 128, cz + 40, 36, 7, gg); grsL(cx + 18, cz + 66, 28, 6, gg); clm(cx + 104, cz + 62, 20, th.pop);
    }
  }
  /* --- just behind the lane: small accents so the lane does not feel fenced off (z -74 .. -110) --- */
  const NB = Math.max(3, Math.round(L / 400));
  for (let k = 0; k < NB; k++) {
    const cx = (k + .12) * L / NB + (rnd() - .5) * 60 + 40, th = TH[cl(Math.floor(cx / SP), 0, NM - 1) % 3], cz = -104 - rnd() * 16, tp = k % 3;
    if (tp === 0) { rock(cx, cz - 6, 20, th.a[1]); bran(cx + 30, cz, 40, th.a, { stems: 4, depth: 1, thick: .15, spread: .45 }); grsL(cx - 34, cz + 2, 34, 7, G.grass[k % 2]); }
    else if (tp === 1) { clm(cx, cz, 24, th.pop); grsL(cx + 44, cz - 4, 30, 6, G.grass[k % 2]); rock(cx - 40, cz - 8, 13); urc(cx + 22, cz + 6, 3.4); }
    else { brai(cx, cz - 4, 19, th.c); spon(cx - 40, cz - 6, 42, th.sponge, 3); grsL(cx + 40, cz, 32, 7, G.grass[k % 2]); }
  }
  /* --- front apron: low growth only (z 42 .. 112, under 30 tall) --- */
  const NA = Math.max(3, Math.round(L / 300));
  for (let k = 0; k < NA; k++) {
    const cx = (k + .5) * L / NA + (rnd() - .5) * 80, th = TH[cl(Math.floor(cx / SP), 0, NM - 1) % 3], cz = 64 + rnd() * 22, tp = k % 4;
    if (tp === 0) { anm(cx, cz, 8.5, th.a, th.pop, true); anm(cx + 30, cz + 14, 6.5, th.a, th.pop, false); grsL(cx - 34, cz + 6, 24, 7, G.grass[k % 2]); put(pebble(rnd, 6), cx + 54, cz - 6); put(pebble(rnd, 4), cx + 64, cz + 8); }
    else if (tp === 1) { brai(cx, cz, 17, th.c); urc(cx + 34, cz + 8, 3.6); urc(cx - 30, cz + 16, 3); bran(cx + 52, cz - 4, 24, th.a, { stems: 4, depth: 1, thick: .16, spread: .45, lean: .6 }); grsL(cx - 52, cz, 20, 6, G.grass[k % 2]); }
    else if (tp === 2) { clm(cx, cz, 23, th.pop); grsL(cx + 40, cz + 4, 26, 8, G.grass[k % 2]); bran(cx - 40, cz + 4, 22, th.b, { stems: 5, depth: 1, thick: .17, spread: .4, lean: .6 }); put(pebble(rnd, 5), cx - 64, cz + 14); }
    else { rock(cx, cz + 4, 13, th.b[1]); bran(cx + 28, cz, 27, th.a, { stems: 4, depth: 1, thick: .15, spread: .5 }); anm(cx - 30, cz + 10, 7.5, th.c, th.pop, true); put(scallop(rnd, 7, [0xff9a7a, 0xffd2b8, 0xfff3e6]), cx + 58, cz + 16, 1.2); }
  }
  /* --- the swim lane: flat detail only (z -58 .. 28, under 6 tall) --- */
  const shells = [[0xff9a7a, 0xffd2b8, 0xfff3e6], [0xc9a0f7, 0xe9d8ff, 0xffffff], [0xf5c04a, 0xffe6a0, 0xfffbe6]];
  for (let i = 0, n = Math.round(L / 300); i < n; i++) put(starfish(rnd, 9 + rnd() * 4, TH[i % 3].star), (i + .2 + rnd() * .6) * L / n, -50 + rnd() * 70);
  for (let i = 0, n = Math.round(L / 220); i < n; i++) put(scallop(rnd, 5 + rnd() * 3, shells[i % 3]), (i + .1 + rnd() * .8) * L / n, -54 + rnd() * 78, 1.1);
  for (let i = 0, n = Math.round(L / 260); i < n; i++) { const x = (i + .1 + rnd() * .8) * L / n, z = -52 + rnd() * 72; for (let j = 0; j < 3; j++) put(pebble(rnd, 2.5 + rnd() * 3.5), x + (rnd() - .5) * 40, z + (rnd() - .5) * 16); }
  for (let i = 0, n = Math.round(L / 62); i < n; i++) put(ripple(rnd, 60 + rnd() * 110, 5 + rnd() * 4), (i + rnd()) * L / n, -64 + rnd() * 166, .02);
  for (let i = 0, n = Math.round(L / 46); i < n; i++) put(ripple(rnd, 90 + rnd() * 170, 7 + rnd() * 6), (i + rnd()) * L / n, -90 - rnd() * 500, .02);

  let tris = 0;
  for (const c of chunks) { if (!c.children.length) continue; const m = sunBake(c); root.add(m); tris += m.geometry.attributes.position.count / 3; }
    let nodes = 0; for (const a of anim) { a.o.traverse(function (o) { if (o.isMesh) { tris += o.geometry.attributes.position.count / 3; nodes++; } }); }
  root.userData = { tris: Math.round(tris), animated: nodes, length: L };
  function update(t) {
    for (let i = 0; i < anim.length; i++) {
      const a = anim[i], w = Math.sin(t * a.sp + a.ph), gust = Math.sin(t * .42 - a.ph * .6) * .5;
      if (a.kind === 0) a.o.rotation.z = a.base + (w + gust) * a.amp;
      else if (a.kind === 1) { for (let j = 0; j < a.segs.length; j++) a.segs[j].rotation.z = a.base + (Math.sin(t * a.sp + a.ph - j * .75) + gust) * a.amp * (.7 + j * .45); }
      else { a.o.rotation.z = (w + gust) * a.amp; const s = 1 + Math.sin(t * 2.1 + a.ph * 3) * .05; a.o.scale.set(s, 2 - s, s); }
    }
  }
  update(0);
  return { group: root, update: update };
};

/* ---------- a school of small fish ---------- */
const SCHEMES = [
  { back: 0xffa41f, belly: 0xffe36e, rear: 0xfff6cf, fin: 0xff6f3c, eye: 0x1c1c26 },   /* golden */
  { back: 0x2a63e6, belly: 0xa9e2ff, rear: 0xffd94a, fin: 0xffd94a, eye: 0x10162e },   /* blue chromis, yellow tail */
  { back: 0xff5a7d, belly: 0xff9a62, rear: 0xffd9a8, fin: 0xa55cf0, eye: 0x2a1030 },   /* anthias */
  { back: 0x1f6fd6, belly: 0xffffff, rear: 0xffe14a, fin: 0xffe14a, eye: 0x10262e }    /* fusilier */
];
function fishGeos(sc) {
  const N = v3(-7.8, -.2, 0), At = v3(-4.2, 3.5, 0), Ab = v3(-3.9, -3.3, 0), Al = v3(-4.4, .3, 2.1), Ar = v3(-4.4, .3, -2.1), Bt = v3(1.8, 2.5, 0), Bb = v3(1.8, -2.3, 0), Bl = v3(1.6, .2, 1.45), Br = v3(1.6, .2, -1.45), Pt = v3(4.7, .95, 0), Pb = v3(4.7, -.85, 0);
  const b = [], cols = [], f = function (a, bb, c, k) { tri(b, a, bb, c); cols.push(k); };
  f(N, Al, At, 'back'); f(N, At, Ar, 'back'); f(N, Ab, Al, 'belly'); f(N, Ar, Ab, 'belly');
  f(At, Al, Bt, 'back'); f(Al, Bl, Bt, 'back'); f(At, Bt, Ar, 'back'); f(Ar, Bt, Br, 'back');
  f(Al, Ab, Bl, 'belly'); f(Ab, Bb, Bl, 'belly'); f(Ar, Br, Ab, 'belly'); f(Ab, Br, Bb, 'belly');
  f(Bt, Bl, Pt, 'rear'); f(Bl, Pb, Pt, 'rear'); f(Bl, Bb, Pb, 'rear'); f(Bt, Pt, Br, 'rear'); f(Br, Pt, Pb, 'rear'); f(Br, Pb, Bb, 'rear');
  f(v3(-3.0, 3.1, 0), v3(.9, 5.5, 0), v3(1.9, 2.4, 0), 'fin'); f(v3(-.4, -2.8, 0), v3(2.4, -4.5, 0), v3(2.2, -2.1, 0), 'fin');
  f(v3(-3.4, -.7, 1.9), v3(-.4, -2.3, 3.6), v3(-1.8, -.4, 1.9), 'fin'); f(v3(-3.4, -.7, -1.9), v3(-.4, -2.3, -3.6), v3(-1.8, -.4, -1.9), 'fin');
  for (const s of [1, -1]) { const z = s * 1.62; f(v3(-6.3, .8, z * .7), v3(-5.5, 1.6, z * .93), v3(-4.8, .8, z * 1.1), 'eye'); f(v3(-6.3, .8, z * .7), v3(-4.8, .8, z * 1.1), v3(-5.55, .0, z * .92), 'eye'); }
  const t = []; tri(t, v3(0, .9, 0), v3(3.7, 3.8, 0), v3(2.1, 0, 0)); tri(t, v3(0, -.8, 0), v3(2.1, 0, 0), v3(3.7, -3.7, 0)); tri(t, v3(0, .9, 0), v3(2.1, 0, 0), v3(0, -.8, 0));
  return { body: faceSun(paint(geo(b), function (ce, n, i) { return sc[cols[i]]; })), tail: faceSun(paint(geo(t), function (ce, n, i) { return i === 2 ? mixc(sc.fin, sc.rear, .5) : sc.fin; })) };
}
DW.models.school = function (count, seed) {
  count = count || 24; seed = seed || 1;
  const rnd = K.rng(seed * 7 + 3), g = new THREE.Group(), gs = fishGeos(SCHEMES[Math.abs(seed) % SCHEMES.length]), mat = reefMat();
  const body = new THREE.InstancedMesh(gs.body, mat, count), tail = new THREE.InstancedMesh(gs.tail, mat, count), fish = [];
  const kx = Math.sqrt(count / 24), RX = 100 * kx, RY = 40 * Math.min(1, kx * 1.4), RZ = RY;
  for (let i = 0; i < count; i++) {
    let p = null;
    for (let tr = 0; tr < 40; tr++) {
      const x = (rnd() * 2 - 1), a = rnd() * 6.283, q = Math.sqrt(rnd()) * Math.sqrt(Math.max(0, 1 - x * x * .8)), c = v3(x * RX * (x < 0 ? .92 : 1), Math.cos(a) * q * RY, Math.sin(a) * q * RZ);
      let ok = true; for (const o of fish) if (Math.abs(o.h.x - c.x) < 20 && Math.abs(o.h.y - c.y) < 9 && Math.abs(o.h.z - c.z) < 12) { ok = false; break; }
      p = c; if (ok) break;
    }
    fish.push({ h: p, ph: rnd() * 6.283, ph2: rnd() * 6.283, s: .82 + rnd() * .36, sp: .9 + rnd() * .3 });
  }
  for (const m of [body, tail]) { m.castShadow = true; m.receiveShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.boundingSphere = new THREE.Sphere(v3(0, 0, 0), RX + 30); m.boundingBox = new THREE.Box3(v3(-RX - 14, -RY - 12, -RZ - 10), v3(RX + 14, RY + 12, RZ + 10)); g.add(m); }
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), pos = new V3(), sc = new V3(), TP = new THREE.Matrix4();
  function update(t) {
    for (let i = 0; i < count; i++) {
      const f = fish[i], wv = t * 1.25 + f.h.x * .028, bob = Math.sin(wv + f.ph2 * .35), sw = t * 9 * f.sp + f.ph;
      pos.set(f.h.x + Math.sin(t * .6 + f.ph) * 6, f.h.y + bob * 6 + Math.sin(t * .47 + f.ph) * 2.5, f.h.z + Math.cos(t * .53 + f.ph2) * 5);
      e.set(0, Math.sin(sw) * .1 + Math.sin(t * .53 + f.ph2) * .12, Math.cos(wv + f.ph2 * .35) * .12);
      q.setFromEuler(e); sc.set(f.s, f.s, f.s); M.compose(pos, q, sc); body.setMatrixAt(i, M);
      TP.makeRotationY(Math.sin(sw - 1.1) * .55); TP.setPosition(4.6, .05, 0); M2.multiplyMatrices(M, TP); tail.setMatrixAt(i, M2);
    }
    body.instanceMatrix.needsUpdate = true; tail.instanceMatrix.needsUpdate = true;
  }
  update(0); g.userData = { tris: count * 29 };
  return { group: g, update: update };
};
/* single pieces, exposed for the model viewer */
DW.models.reefKit = function (what, a, b, sp) {
  const rnd = K.rng(a || 5), th = TH[(b || 0) % 3], g = new THREE.Group();
  if (what === 'seam') { const A = DW.models.reefStrip(a), B = DW.models.reefStrip(a); B.group.position.x = a || 2400; g.add(A.group); g.add(B.group); return { group: g, update: function (t) { A.update(t); B.update(t); } }; }
  if (what.indexOf(',') > 0) {
    what.split(',').forEach(function (w, i) { const o = DW.models.reefKit(w, (a || 5) + i, (b || 0) + i).group; o.position.x = i * (sp || 150); g.add(o); });
    return { group: g };
  }
  if (what === 'branch') g.add(branchCoral(rnd, { h: 120, c: th.a, stems: 3, depth: 3, thick: .085 }));
  else if (what === 'finger') g.add(branchCoral(rnd, { h: 40, c: th.c, stems: 5, depth: 1, thick: .16, spread: .4, lean: .55 }));
  else if (what === 'table') g.add(tableCoral(rnd, 60, 78, th.b, 3));
  else if (what === 'brain') g.add(brainCoral(rnd, 30, th.c));
  else if (what === 'fan') g.add(seaFan(rnd, 110, th.fan));
  else if (what === 'sponge') g.add(tubeSponge(rnd, 100, th.sponge, 6));
  else if (what === 'clam') g.add(clam(rnd, 26, th.pop));
  else if (what === 'anemone') { const an = anemone(rnd, 9, th.a, th.pop); g.add(an.base); g.add(an.crown); }
  else if (what === 'urchin') g.add(urchin(rnd, 4));
  else if (what === 'kelp') g.add(kelp(rnd, 180, [0x1b7f63, 0x2fb37a, 0x8fdc6a])[0]);
  else if (what === 'grass') g.add(grassTuft(rnd, 44, 8, [0x1f8a55, 0x45c070, 0xb4ea78]));
  else if (what === 'star') { g.add(starfish(rnd, 11, th.star)); const s = scallop(rnd, 7, [0xff9a7a, 0xffd2b8, 0xfff3e6]); s.position.set(24, 1.2, 0); g.add(s); const p = pebble(rnd, 5); p.position.x = -22; g.add(p); }
  else g.add(boulder(rnd, 46, th.a[1]));
  return { group: sunBake(g) };
};
})();
