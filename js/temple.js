/* Dead Weight scenery: the sunken temple city behind the swim lane.
   DW.models.templeStrip(length = 2400) -> { group, update(t), tris }
   A strip from x = 0 to x = length that tiles end to end (the layout is drawn for 2400 and spreads out for longer strips; do not go shorter). Sand is at y = -508; nothing rises above y = -135; everything sits at z <= -80.
   Everything static is merged into three meshes (painted stone, unpainted trim, gold); kelp clusters sway in update().
   Dev only: templeStrip(length, 'colossus') builds one piece at the origin for the model viewer (names are the keys of PIECES). */
(function () {
'use strict';
const K = DW.K, P = K.PAL, PI = Math.PI;
const C = {
  ivory: 0xf6e7c3, light: 0xfff3d6, shade: 0xdec9a0, dark: 0xb5a07c, deep: 0x8a7a5e,
  hollow: 0x1d4a5e, door: 0x3b5f7a, doorLight: 0x53809b, terra: 0xe08a5f, terraDark: 0xbd6a47,
  sand: 0xe6d2a0, moss: P.moss, mossDark: P.mossDark
};
const FLOOR = -508, CEIL = 373;      // sand level, and the tallest anything may stand above it

/* ---------------- geometry helpers (all origin at bottom centre unless noted) ---------------- */
function geoFrom(pos) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
/* loft: skin a stack of rings. rings = [{y, p: [[x, z, dy?], ...]}], every ring with the same point count, points in order of increasing angle from +X toward +Z */
function loft(rings, noCaps) {
  const pos = [], n = rings[0].p.length, last = rings.length - 1;
  const V = function (k, i) { const r = rings[k], q = r.p[i % n]; return [q[0], r.y + (q[2] || 0), q[1]]; };
  const tri = function (a, b, c) { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  for (let k = 0; k < last; k++) for (let i = 0; i < n; i++) { const A = V(k, i), B = V(k, i + 1), Cc = V(k + 1, i + 1), D = V(k + 1, i); tri(A, Cc, B); tri(A, D, Cc); }
  if (!noCaps) for (const k of [0, last]) {
    const c = [0, 0, 0]; for (let i = 0; i < n; i++) { const v = V(k, i); c[0] += v[0] / n; c[1] += v[1] / n; c[2] += v[2] / n; }
    for (let i = 0; i < n; i++) { if (k === 0) tri(c, V(k, i), V(k, i + 1)); else tri(c, V(k, i + 1), V(k, i)); }
  }
  return geoFrom(pos);
}
function circ(r, n, ph, sz, ox, oz) { const p = []; for (let i = 0; i < n; i++) { const a = (ph || 0) + i * 2 * PI / n; p.push([Math.cos(a) * r + (ox || 0), Math.sin(a) * r * (sz || 1) + (oz || 0)]); } return p; }
function flute(r, n, depth, sz) { const p = []; for (let i = 0; i < n * 2; i++) { const a = i * PI / n, rr = i % 2 ? r * (1 - depth) : r; p.push([Math.cos(a) * rr, Math.sin(a) * rr * (sz || 1)]); } return p; }
function rect(w, d, ox, oz) { const a = w / 2, b = d / 2, x = ox || 0, z = oz || 0; return [[x + a, z - b], [x + a, z + b], [x - a, z + b], [x - a, z - b]]; }
/* a block with a bevelled top edge, and optionally a batter (top smaller than bottom by `taper` on each axis) */
function block(w, h, d, bev, taper) {
  bev = bev || 0; taper = taper || 0;
  const r = [{ y: 0, p: rect(w, d) }, { y: h - bev, p: rect(w - taper, d - taper) }];
  if (bev) r.push({ y: h, p: rect(w - taper - bev * 2, d - taper - bev * 2) });
  return loft(r);
}
/* convex polygon in XY (counter-clockwise) pushed through `depth` along Z, centred on z = 0 */
function prism(pts, depth) {
  const pos = [], n = pts.length, f = depth / 2;
  const tri = function (a, b, c) { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  for (let i = 1; i < n - 1; i++) { tri([pts[0][0], pts[0][1], f], [pts[i][0], pts[i][1], f], [pts[i + 1][0], pts[i + 1][1], f]); tri([pts[0][0], pts[0][1], -f], [pts[i + 1][0], pts[i + 1][1], -f], [pts[i][0], pts[i][1], -f]); }
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; tri([a[0], a[1], f], [a[0], a[1], -f], [b[0], b[1], -f]); tri([a[0], a[1], f], [b[0], b[1], -f], [b[0], b[1], f]); }
  return geoFrom(pos);
}
/* a moulding: profile [[z, y], ...] swept along X, centred on x = 0 */
function sweepX(profile, len) {
  const sh = new THREE.Shape(); profile.forEach(function (q, i) { if (i) sh.lineTo(-q[0], q[1]); else sh.moveTo(-q[0], q[1]); });
  const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, steps: 1 }); g.rotateY(PI / 2); g.translate(-len / 2, 0, 0); return g;
}
function lathe(profile, seg) { return new THREE.LatheGeometry(profile.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), seg); }

/* ---------------- scene-graph helpers ---------------- */
function grp(par, x, y, z, ry) { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); if (ry) g.rotation.y = ry; par.add(g); return g; }
function add(layer, par, geo, col, x, y, z) { const m = new THREE.Mesh(geo, K.mat(col)); m.position.set(x || 0, y || 0, z || 0); m.userData.L = layer; par.add(m); return m; }
const S = function (par, geo, col, x, y, z) { return add(0, par, geo, col, x, y, z); };   // stone: gets weathering, moss and ground shading painted on
const D = function (par, geo, col, x, y, z) { return add(1, par, geo, col, x, y, z); };   // trim: keeps its own colour
const G = function (par, geo, x, y, z) { return add(2, par, geo, P.gold, x, y, z); };     // gold
const UP = new THREE.Vector3(0, 1, 0);
/* a tapered limb between two points */
function limb(layer, par, a, b, r0, r1, col, seg) {
  const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]), d = vb.clone().sub(va), len = d.length();
  const m = add(layer, par, new THREE.CylinderGeometry(r1, r0, len, seg || 6), col); m.position.copy(va).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(UP, d.normalize()); return m;
}

/* ---------------- architectural parts ---------------- */
/* a fluted column with base and capital. o: {broken: 0..1 fraction of shaft left standing, flutes, plain: no base plinth} */
function column(par, x, z, h, r, o, rnd) {
  o = o || {}; const g = grp(par, x, 0, z), nf = o.flutes || 10, seg = 12, rT = r * .84;
  if (!o.plain) S(g, block(r * 3, r * .55, r * 3, r * .12), C.ivory);
  S(g, loft([{ y: r * .55, p: circ(r * 1.3, seg) }, { y: r * .72, p: circ(r * 1.46, seg) }, { y: r * .92, p: circ(r * 1.34, seg) }, { y: r * 1.0, p: circ(r * 1.12, seg) }, { y: r * 1.12, p: circ(r * 1.16, seg) }], true), C.light);
  const y0 = r * 1.1, yTop = h - r * 1.3, frac = o.broken || 1, rings = [], N = 4;
  for (let k = 0; k <= N; k++) {
    const t = k / N * frac, rr = r * (1 - .16 * t + .04 * Math.sin(PI * Math.min(1, t * 1.1)));
    const p = flute(rr, nf, .13);
    if (frac < 1 && k === N) { const ax = (rnd() - .5) * .9, az = (rnd() - .5) * .9; p.forEach(function (q) { q[2] = q[0] * ax + q[1] * az + (rnd() - .5) * r * .5; }); }
    rings.push({ y: y0 + (yTop - y0) * t, p: p });
  }
  S(g, loft(rings), C.ivory);
  if (frac >= 1) {
    S(g, loft([{ y: yTop - r * .05, p: circ(rT * 1.12, seg) }, { y: yTop + r * .12, p: circ(rT * 1.16, seg) }, { y: yTop + r * .26, p: circ(rT * 1.04, seg) }, { y: yTop + r * .8, p: circ(r * 1.5, seg) }, { y: yTop + r * .88, p: circ(r * 1.5, seg) }], true), C.light);
    S(g, block(r * 3.15, r * .46, r * 3.15, 0), C.ivory, 0, h - r * .46, 0);
  }
  return g;
}
/* a fluted drum lying on its side along X */
function drum(par, x, z, len, r, ry, rnd, sink) {
  const g = grp(par, x, r * (1 - (sink || .22)), z, ry), q = new THREE.Group(); q.rotation.z = PI / 2; q.position.x = len / 2; g.add(q);
  S(q, loft([{ y: 0, p: flute(r, 10, .13) }, { y: len * .5, p: flute(r * .97, 10, .13) }, { y: len, p: flute(r * .94, 10, .13) }]), C.ivory);
  S(q, loft([{ y: -1.5, p: circ(r * .55, 8) }, { y: 0, p: circ(r * .55, 8) }]), C.shade);
  return g;
}
const ENT_H = 48;
/* entablature: architrave with two fasciae, recessed frieze, projecting cornice. Sits with its bottom at y, centred. s scales the section. */
function entablature(par, x, y, z, len, dep, s, o) {
  o = o || {}; s = s || 1; const h = dep / 2, half = [[h, 0], [h, 10], [h + 2, 10], [h + 2, 19], [h - 1, 19], [h - 1, 33], [h + 3, 35], [h + 9, 41], [h + 9, 45], [h + 11, 45], [h + 11, 48]];
  const prof = half.map(function (q) { return [h + (q[0] - h) * s, q[1] * s]; });
  const full = prof.concat(prof.slice().reverse().map(function (q) { return [-q[0], q[1]]; }));
  const g = grp(par, x, y, z);
  S(g, sweepX(full, len), C.ivory);
  const n = Math.max(2, Math.round(len / (o.tri || 26 * s)));
  for (let i = 0; i < n; i++) { const tx = -len / 2 + (i + .5) * len / n; S(g, block(7 * s, 13 * s, 3 * s, 0), C.shade, tx, 19.5 * s, h - 1 + 1 * s); }
  if (o.gold) for (let i = 0; i < n - 1; i += o.gold) { const tx = -len / 2 + (i + 1) * len / n; const d = G(g, new THREE.CylinderGeometry(4.6 * s, 4.6 * s, 2.4 * s, 8), tx, 26 * s, h); d.rotation.x = PI / 2; }
  return g;
}
/* pediment: recessed tympanum, raking cornices, acroteria, optional gold emblem */
function pediment(par, x, y, z, w, hgt, dep, o) {
  o = o || {}; const g = grp(par, x, y, z), t = o.t || 9, e = t * (w / 2) / hgt;
  S(g, prism([[-w / 2, 0], [w / 2, 0], [0, hgt]], dep - 10), C.shade);
  S(g, prism([[-w / 2 - e, 0], [-w / 2, 0], [0, hgt], [0, hgt + t]], dep + 12), C.ivory);
  S(g, prism([[w / 2, 0], [w / 2 + e, 0], [0, hgt + t], [0, hgt]], dep + 12), C.ivory);
  S(g, block(w + e * 2, 4, dep + 12, 0), C.light, 0, -2, 0);
  if (o.emblem) {
    const r = hgt * .3, cy = hgt * .36, zf = dep / 2 - 5;
    const d = G(g, new THREE.CylinderGeometry(r, r, 4, 12), 0, cy, zf); d.rotation.x = PI / 2;
    const d2 = S(g, new THREE.CylinderGeometry(r * .55, r * .55, 6, 12), C.light, 0, cy, zf + 1); d2.rotation.x = PI / 2;
  }
  if (o.acro !== false) {
    const a = o.acro || 1;
    G(g, loft([{ y: 0, p: circ(4 * a, 6) }, { y: 5 * a, p: circ(6.5 * a, 6) }, { y: 12 * a, p: circ(3.2 * a, 6) }, { y: 20 * a, p: circ(.5, 6) }]), 0, hgt + t - 1, dep / 2 - 2);
    for (const sx of [-1, 1]) S(g, loft([{ y: 0, p: rect(9 * a, 9 * a) }, { y: 6 * a, p: rect(7 * a, 7 * a) }, { y: 15 * a, p: rect(1, 1) }]), C.light, sx * (w / 2 + e * .4), 2, dep / 2 - 2);
  }
  return g;
}
/* a ring (or part of one) of wedge-shaped voussoirs in the XY plane. from/to: block indices kept (for ruins) */
function voussoirs(par, cx, cy, z, R, thick, dep, n, o) {
  o = o || {}; const a0 = o.a0 == null ? 0 : o.a0, a1 = o.a1 == null ? PI : o.a1, g = grp(par, cx, cy, z), from = o.from || 0, to = o.to == null ? n : o.to, key = o.key ? Math.floor(n / 2) : -1;
  for (let i = from; i < to; i++) {
    const b0 = a0 + (a1 - a0) * i / n, b1 = a0 + (a1 - a0) * (i + 1) / n, k = i === key, T = thick + (k ? thick * .35 : 0), Ri = R - (k ? 2 : 0);
    const pts = [[Math.cos(b0) * Ri, Math.sin(b0) * Ri], [Math.cos(b0) * (R + T), Math.sin(b0) * (R + T)], [Math.cos(b1) * (R + T), Math.sin(b1) * (R + T)], [Math.cos(b1) * Ri, Math.sin(b1) * Ri]];
    if (k && o.goldKey) G(g, prism(pts, dep + 6)); else S(g, prism(pts, dep + (k ? 6 : (i % 2 ? 0 : 2))), k ? C.light : (i % 2 ? C.ivory : C.shade));
  }
  return g;
}
/* a flight of steps rising toward -Z: profile swept along X. Bottom front edge at z = +run */
function stair(par, x, y, z, w, rise, run, n) {
  const pr = [[run, 0]], sr = rise / n, sz = run / n;
  for (let i = 0; i < n; i++) { pr.push([run - i * sz, (i + 1) * sr]); pr.push([run - (i + 1) * sz, (i + 1) * sr]); }
  pr.push([0, 0]);
  return S(par, sweepX(pr, w), C.ivory, x, y, z);
}
function steppedBase(par, x, z, w, d, n, sh, grow, col) {
  for (let i = 0; i < n; i++) { const k = n - 1 - i; S(par, block(w + k * grow * 2, sh, d + k * grow * 2, 1.2), i % 2 ? C.ivory : (col || C.light), x, i * sh, z); }
  return n * sh;
}

/* ---------------- growth and small dressing ---------------- */
const CORAL = [P.coralPink, P.coralOrange, P.coralPurple, P.coralYellow, P.coralTeal];
function moss(par, x, y, z, w, d, rnd) {
  const n = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const m = D(par, K.jitter(new THREE.IcosahedronGeometry(1, 0), .16, rnd), rnd() < .5 ? C.moss : C.mossDark, x + (rnd() - .5) * w * .7, y - .5, z + (rnd() - .5) * d * .7);
    const s = (.35 + rnd() * .3); m.scale.set(w * s, 2.2 + rnd() * 2.5, d * s); m.rotation.y = rnd() * 6;
  }
}
/* moss draping over an edge that faces the camera */
function drape(par, x, y, z, w, rnd) {
  const n = Math.max(2, Math.round(w / 9)), pts = [[-w / 2, 0], [-w / 2, -3]];
  for (let i = 0; i <= n; i++) pts.push([-w / 2 + i * w / n, -(3 + rnd() * 13) * (i % 2 ? 1 : .35)]);
  pts.push([w / 2, -3], [w / 2, 0]);
  const sh = new THREE.Shape(); pts.forEach(function (q, i) { if (i) sh.lineTo(q[0], q[1]); else sh.moveTo(q[0], q[1]); });
  D(par, new THREE.ExtrudeGeometry(sh, { depth: 2.5, bevelEnabled: false }), rnd() < .5 ? C.moss : C.mossDark, x, y, z);
}
function coralBranch(par, x, y, z, s, col, rnd) {
  const g = grp(par, x, y, z, rnd() * 6), n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = i / n * 2 * PI + rnd(), lean = .25 + rnd() * .45, h = s * (.6 + rnd() * .5), mid = [Math.cos(a) * h * lean * .6, h * .55, Math.sin(a) * h * lean * .6], tip = [Math.cos(a) * h * lean * 1.2, h, Math.sin(a) * h * lean * 1.2];
    limb(1, g, [0, 0, 0], mid, s * .13, s * .1, col, 5); limb(1, g, mid, tip, s * .1, s * .03, col, 5);
    const b2 = [mid[0] + Math.cos(a + 1.4) * h * .28, mid[1] + h * .3, mid[2] + Math.sin(a + 1.4) * h * .28]; limb(1, g, mid, b2, s * .075, s * .025, col, 4);
  }
}
function coralFan(par, x, y, z, s, col, rnd) {
  const g = grp(par, x, y, z, (rnd() - .5) * 1.2);
  limb(1, g, [0, 0, 0], [0, s * .35, 0], s * .07, s * .05, col, 4);
  const pts = []; for (let i = 0; i <= 8; i++) { const a = -.25 + i / 8 * (PI + .5), r = s * (.52 + (i % 2) * .1 + rnd() * .08); pts.push([Math.cos(a) * r, Math.sin(a) * r * 1.1]); }
  D(g, prism(pts.concat([[0, -s * .12]]), s * .05), col, 0, s * .62, 0);
}
function coralBrain(par, x, y, z, s, col, rnd) { const m = D(par, K.jitter(new THREE.IcosahedronGeometry(s, 1), s * .07, rnd), col, x, y + s * .25, z); m.scale.set(1, .62, .9); }
function coralTube(par, x, y, z, s, col, rnd) {
  const g = grp(par, x, y, z);
  for (let i = 0; i < 4; i++) { const h = s * (.5 + rnd() * .6), r = s * (.13 + rnd() * .06), a = rnd() * 6, d = i ? s * .26 : 0; D(g, loft([{ y: 0, p: circ(r * .7, 6) }, { y: h * .8, p: circ(r, 6) }, { y: h, p: circ(r * 1.25, 6) }, { y: h - r * .5, p: circ(r * .7, 6) }], true), col, Math.cos(a) * d, 0, Math.sin(a) * d).rotation.z = (rnd() - .5) * .3; }
}
function coral(par, x, y, z, s, rnd) {
  const col = CORAL[Math.floor(rnd() * CORAL.length)], k = rnd();
  if (k < .36) coralBranch(par, x, y, z, s, col, rnd); else if (k < .58) coralFan(par, x, y, z, s, col, rnd); else if (k < .8) coralTube(par, x, y, z, s, col, rnd); else coralBrain(par, x, y, z, s * .5, col, rnd);
}
function rock(par, x, z, s, rnd, col) { const m = S(par, K.jitter(new THREE.IcosahedronGeometry(s, 1), s * .2, rnd), col || C.dark, x, s * .25, z); m.scale.set(1 + rnd() * .5, .55 + rnd() * .3, .9 + rnd() * .3); m.rotation.y = rnd() * 6; return m; }
function rubble(par, x, z, s, rnd) { const m = S(par, K.jitter(new THREE.BoxGeometry(s * (1 + rnd()), s * (.5 + rnd() * .4), s * (.7 + rnd() * .5)), s * .09, rnd), rnd() < .5 ? C.ivory : C.shade, x, s * .2, z); m.rotation.set((rnd() - .5) * .5, rnd() * 6, (rnd() - .5) * .5); return m; }
/* a low drift of sand banked against a base, so ruins look settled into the seabed */
function drift(par, x, z, w, d, h, rnd) { const m = D(par, K.jitter(new THREE.IcosahedronGeometry(1, 1), .07, rnd), C.sand, x, -h * .25, z); m.scale.set(w, h, d); m.receiveShadow = true; }
function urn(par, x, z, s, rnd, tip) {
  const g = grp(par, x, 0, z, rnd() * 6), q = new THREE.Group(); g.add(q);
  D(q, lathe([[0, 0], [5, 0], [5.5, 2], [4, 4], [9, 14], [12, 26], [11, 36], [6, 44], [5, 50], [7.5, 54], [7.5, 56], [5, 56]], 9), C.terra);
  D(q, lathe([[11.6, 30], [12.4, 31.5], [11.8, 33.5]], 9), C.light);
  D(q, lathe([[9.6, 15], [10.4, 16.5], [10.6, 18]], 9), C.terraDark);
  for (const sx of [-1, 1]) { const t = D(q, new THREE.TorusGeometry(6, 1.4, 4, 6, PI), C.terraDark, sx * 8.5, 44, 0); t.rotation.z = -sx * PI / 2; }
  q.scale.setScalar(s); if (tip) { q.rotation.z = 1.25; q.position.y = 9 * s; }
  return g;
}
/* generic dressing along a ledge: moss blobs, a drape, a coral or two */
function dress(par, x, y, z, w, d, rnd, o) {
  o = o || {};
  if (o.moss !== 0) for (let i = 0; i < (o.moss || 2); i++) moss(par, x + (rnd() - .5) * w * .8, y, z + (rnd() - .5) * d * .5, 14 + rnd() * 16, 8 + rnd() * 8, rnd);
  for (let i = 0; i < (o.drape || 0); i++) drape(par, x + (rnd() - .5) * w * .7, y + .5, z + d / 2 + .5, 16 + rnd() * 22, rnd);
  for (let i = 0; i < (o.coral || 0); i++) coral(par, x + (rnd() - .5) * w * .85, y, z + (rnd() - .2) * d * .5, (o.cs || 14) * (.7 + rnd() * .6), rnd);
}

/* ---------------- figures ---------------- */
/* a robed guardian with spear and shield, about 112 tall at s = 1 (plus the spear tip) */
function figure(par, x, y, z, s, rnd) {
  const g = grp(par, x, y, z); g.scale.setScalar(s);
  S(g, loft([{ y: 0, p: flute(17, 8, .16, .78) }, { y: 5, p: flute(16, 8, .16, .78) }, { y: 34, p: flute(11.5, 8, .2, .78) }, { y: 56, p: flute(9.5, 8, .12, .78) }]), C.ivory);
  S(g, loft([{ y: 55, p: circ(10, 10, 0, .72) }, { y: 60, p: circ(10.4, 10, 0, .72) }, { y: 74, p: circ(13.5, 10, 0, .66) }, { y: 83, p: circ(15, 10, 0, .58) }, { y: 88, p: circ(8, 10, 0, .7) }, { y: 91, p: circ(4.4, 10) }, { y: 95, p: circ(4.2, 10) }]), C.light);
  G(g, loft([{ y: 55, p: circ(10.6, 10, 0, .74) }, { y: 59.5, p: circ(11, 10, 0, .74) }], true));
  /* sash across the chest */
  const head = S(g, K.jitter(new THREE.IcosahedronGeometry(7.2, 1), .25, rnd), C.light, 0, 101, .6); head.scale.set(.92, 1.12, .98);
  S(g, lathe([[0, 9.5], [4, 9], [7.4, 5.6], [8.3, 1.5], [8.4, -1]], 8), C.ivory, 0, 102.5, -.4);
  S(g, prism([[-1, 0], [9, -3], [12, 4], [9, 11], [2, 14], [-6, 12], [-10, 6]], 2.4), C.shade, 0, 109, -1).rotation.y = PI / 2;
  /* arms: the right holds a spear upright, the left carries a round shield */
  limb(0, g, [13.5, 82, 0], [19, 68, 4], 3.6, 3, C.light, 6); limb(0, g, [19, 68, 4], [22, 79, 9], 3, 2.5, C.light, 6);
  limb(0, g, [-13.5, 82, 0], [-17, 67, 3], 3.6, 3, C.light, 6); limb(0, g, [-17, 67, 3], [-15, 58, 10], 3, 2.5, C.light, 6);
  limb(2, g, [22.5, 0, 9.5], [22.5, 124, 9.5], 1.1, 1.1, P.gold, 5);
  G(g, loft([{ y: 0, p: circ(1.4, 4) }, { y: 3, p: circ(3.6, 4, 0, .5) }, { y: 15, p: circ(.3, 4) }]), 22.5, 123, 9.5);
  const sh = S(g, lathe([[0, 3.4], [5, 3], [12, 1.4], [14.5, 0], [14.5, -1.5]], 10), C.shade, -16, 60, 13.5); sh.rotation.x = PI / 2;
  const boss = G(g, lathe([[0, 3], [2.6, 2.2], [4.2, 0]], 8), -16, 60, 16.6); boss.rotation.x = PI / 2;
  const rim = G(g, new THREE.TorusGeometry(14, 1.1, 4, 12), -16, 60, 13.2);
  return g;
}
/* a statue on a stepped plinth */
function statue(par, x, z, rnd, s) {
  const g = grp(par, x, 0, z); s = s || 1;
  S(g, block(74, 12, 60, 2), C.light); S(g, block(58, 12, 46, 2), C.ivory, 0, 12, 0);
  S(g, block(44, 36, 34, 0, 4), C.ivory, 0, 24, 0); S(g, block(52, 7, 42, 2), C.light, 0, 60, 0);
  D(g, block(26, 20, 1.5, 0), C.shade, 0, 32, 16.4);
  figure(g, 0, 67, 0, 1.12 * s, rnd);
  dress(g, 0, 12, 0, 60, 50, rnd, { moss: 1, coral: 2, cs: 15 }); dress(g, 0, 67, 0, 46, 36, rnd, { moss: 1, drape: 1 });
  drift(g, -26, 24, 40, 20, 9, rnd);
  return g;
}
/* the colossus: a helmeted giant leaning on a grounded sword, about 352 tall */
function colossus(par, x, z, rnd) {
  const g = grp(par, x, 0, z);
  S(g, block(196, 16, 140, 3), C.light); S(g, block(168, 16, 116, 3), C.ivory, 0, 16, 0);
  const B = 32;
  /* pleated robe */
  S(g, loft([{ y: B, p: flute(66, 11, .13, .74) }, { y: B + 8, p: flute(62, 11, .14, .74) }, { y: B + 70, p: flute(49, 11, .18, .74) }, { y: B + 150, p: flute(42, 11, .1, .72) }]), C.ivory);
  /* long tabard panel down the front */
  G(g, loft([{ y: B + 148, p: circ(44, 12, 0, .74) }, { y: B + 160, p: circ(45, 12, 0, .74) }], true));
  const bk = G(g, new THREE.CylinderGeometry(9, 9, 5, 8), 0, B + 154, 34); bk.rotation.x = PI / 2;
  /* torso */
  S(g, loft([{ y: B + 158, p: circ(43, 12, 0, .72) }, { y: B + 186, p: circ(50, 12, 0, .64) }, { y: B + 214, p: circ(60, 12, 0, .56) }, { y: B + 232, p: circ(58, 12, 0, .5) }, { y: B + 242, p: circ(24, 12, 0, .8) }, { y: B + 248, p: circ(15, 12) }, { y: B + 258, p: circ(14, 12) }]), C.light);
  /* collar and pauldrons */
  S(g, loft([{ y: B + 236, p: circ(30, 10, 0, .8) }, { y: B + 244, p: circ(22, 10, 0, .85) }], true), C.shade);
  for (const sx of [-1, 1]) {
    const p = S(g, lathe([[0, 16], [12, 14], [22, 6], [25, -2], [23, -6]], 8), C.ivory, sx * 60, B + 226, 0); p.scale.set(1, 1, .9); p.rotation.z = -sx * .35;
    G(g, lathe([[24.4, -3], [26, -5], [24, -8]], 8), sx * 60, B + 226, 0).rotation.z = -sx * .35;
    limb(0, g, [sx * 62, B + 220, 2], [sx * 56, B + 172, 20], 13, 11, C.light, 7);
    limb(0, g, [sx * 56, B + 172, 20], [sx * 10, B + 164, 50], 11, 8.5, C.light, 7);
    S(g, loft([{ y: 0, p: circ(11.5, 7) }, { y: 14, p: circ(12.5, 7) }], true), C.shade, sx * 56, B + 172, 20).quaternion.setFromUnitVectors(UP, new THREE.Vector3(-sx * 46, -8, 30).normalize());
  }
  const hands = S(g, K.jitter(new THREE.IcosahedronGeometry(12, 1), .5, rnd), C.light, 0, B + 163, 52); hands.scale.set(1.5, .85, .9);
  /* the sword: blade down into the plinth, gold hilt */
  S(g, loft([{ y: 0, p: [[3, 0], [0, 1.5], [-3, 0], [0, -1.5]] }, { y: 22, p: [[12, 0], [0, 5], [-12, 0], [0, -5]] }, { y: 128, p: [[15, 0], [0, 6.5], [-15, 0], [0, -6.5]] }]), C.shade, 0, B + 6, 55);
  G(g, loft([{ y: 0, p: rect(64, 9) }, { y: 4, p: rect(70, 11) }, { y: 9, p: rect(64, 9) }]), 0, B + 134, 54);
  G(g, loft([{ y: 0, p: circ(5, 6) }, { y: 36, p: circ(4.4, 6) }]), 0, B + 143, 54);
  G(g, K.jitter(new THREE.IcosahedronGeometry(8, 0), .2, rnd), 0, B + 185, 54);
  /* head and helmet */
  const HY = B + 284;
  const head = S(g, loft([{ y: -26, p: circ(13, 10, 0, 1.05) }, { y: -19, p: circ(18, 10, 0, 1.06) }, { y: -6, p: circ(21.5, 10, 0, 1.08) }, { y: 8, p: circ(22, 10, 0, 1.08) }, { y: 20, p: circ(18, 10, 0, 1.05) }, { y: 26, p: circ(9, 10) }]), C.light, 0, HY, 0);
  S(g, lathe([[0, 31], [10, 29], [19, 22], [24.5, 10], [25.5, 0], [26.5, -3]], 10), C.ivory, 0, HY, -1.5);
  G(g, lathe([[25.6, .5], [27.6, -1.5], [26.2, -4.5]], 10), 0, HY, -1.5);
  /* cheek guards, nose guard, brow, eyes */
  for (const sx of [-1, 1]) S(g, prism([[0, 0], [9, -4], [10, -24], [3, -30], [-3, -14]], 4), C.ivory, sx * 21.5, HY - 1, 8).rotation.y = -(PI / 2 + sx * .35);
  S(g, loft([{ y: 0, p: rect(4, 4) }, { y: 20, p: rect(6.5, 5) }]), C.ivory, 0, HY - 18, 23.5);
  for (const sx of [-1, 1]) D(g, block(8.5, 3.6, 2, 0), C.hollow, sx * 9.5, HY - 6.5, 22.2);
  D(g, block(11, 2, 2, 0), C.deep, 0, HY - 21.5, 20.2);
  /* crest: a fan along the helmet's ridge */
  const cr = []; for (let i = 0; i <= 8; i++) { const a = -.5 + i / 8 * (PI + .75); cr.push([Math.cos(a) * 31, Math.sin(a) * 31]); }
  S(g, prism(cr.concat([[-22, -18]]), 5), C.shade, 0, HY + 10, -3).rotation.y = PI / 2;
  const cg = []; for (let i = 0; i <= 8; i++) { const a = -.5 + i / 8 * (PI + .75); cg.push([Math.cos(a) * 36, Math.sin(a) * 36]); }
  G(g, prism(cg.concat([[-22, -14]]), 2.4), 0, HY + 10, -3).rotation.y = PI / 2;
  /* growth and age */
  dress(g, 0, 32, 30, 150, 60, rnd, { moss: 3, coral: 4, cs: 24, drape: 2 });
  moss(g, -58, B + 242, 0, 34, 24, rnd); moss(g, 60, B + 242, -4, 26, 20, rnd); moss(g, 0, HY + 30, -6, 24, 20, rnd);
  drape(g, -60, B + 236, 20, 30, rnd); drape(g, 40, B + 160, 40, 26, rnd);
  coral(g, -84, 16, 50, 26, rnd); coral(g, 86, 16, 44, 22, rnd);
  drift(g, -70, 66, 90, 34, 16, rnd); drift(g, 84, 60, 70, 30, 12, rnd);
  return g;
}
/* a giant toppled statue head for the near row; about 100 across. tilt in radians about Z */
function fallenHead(par, x, z, rnd, sc) {
  const g = grp(par, x, 0, z), q = new THREE.Group(); g.add(q); sc = sc || 1;
  const fz = function (r, s) { return circ(r, 12, PI / 12, s); };
  S(q, loft([{ y: 0, p: fz(17, 1) }, { y: 8, p: fz(19, 1) }, { y: 14, p: fz(27, 1.08) }, { y: 30, p: fz(34, 1.1) }, { y: 52, p: fz(36, 1.1) }, { y: 70, p: fz(33, 1.08) }, { y: 84, p: fz(24, 1.05) }, { y: 91, p: fz(10, 1) }]), C.light);
  /* helmet cap with gold band */
  S(q, lathe([[0, 38], [14, 35], [27, 26], [36, 12], [39.5, 0], [40.5, -4]], 12), C.ivory, 0, 58, -2).scale.z = 1.08;
  G(q, lathe([[39.8, .5], [42, -2], [40.4, -6]], 12), 0, 58, -2).scale.z = 1.08;
  /* brow, nose, eyes, lips, chin */
  S(q, sweepX([[0, 0], [4, 1], [5, 5], [0, 7]], 48), C.light, 0, 49, 33.5);
  S(q, loft([{ y: 0, p: [[7, 0], [0, 9], [-7, 0]] }, { y: 26, p: [[4, 0], [0, 3], [-4, 0]] }]), C.light, 0, 27, 36);
  for (const sx of [-1, 1]) { D(q, prism([[-7, 0], [-3, -3.2], [4, -3.2], [7, 0], [3, 2.6], [-3, 2.6]], 3), C.hollow, sx * 15, 43.5, 35.6); S(q, prism([[-8, -4.2], [8, -4.2], [6, -6.5], [-6, -6.5]], 4), C.ivory, sx * 15, 43.5, 35.2); }
  S(q, block(20, 3.2, 5, 1), C.ivory, 0, 19.5, 33.5); D(q, block(16, 1.6, 3, 0), C.deep, 0, 17.8, 35); S(q, block(15, 3, 5, 1), C.ivory, 0, 14.6, 33);
  for (const sx of [-1, 1]) S(q, prism([[0, 0], [8, -4], [9, -30], [3, -38], [-3, -18]], 5), C.ivory, sx * 36, 57, 12).rotation.y = -(PI / 2 + sx * .3);
  /* a crack of missing stone at the neck */
  q.scale.setScalar(sc); q.rotation.z = -1.02; q.rotation.x = -.12; q.position.set(-18 * sc, 20 * sc, 0);
  drift(g, 6, 20, 78 * sc, 34 * sc, 14 * sc, rnd);
  moss(g, 8 * sc, 71 * sc, 4, 34, 22, rnd); coral(g, 52 * sc, 0, 24, 18, rnd); coral(g, -50 * sc, 0, 20, 14, rnd);
  return g;
}

/* ---------------- buildings ---------------- */
/* a run of columns on a stylobate with an entablature over part of it. o: {n, sp, h, r, cover: columns under the beam, brokenAt: {index: fraction}} */
function colonnade(par, x, z, o, rnd) {
  const g = grp(par, x, 0, z), n = o.n, sp = o.sp, h = o.h, r = o.r, w = (n - 1) * sp, dep = r * 3.6, s = o.es || .8;
  const by = steppedBase(g, 0, 0, w + r * 5, dep + 8, 2, 9, 9);
  for (let i = 0; i < n; i++) { const b = o.brokenAt && o.brokenAt[i]; column(g, -w / 2 + i * sp, 0, h, r, b ? { broken: b } : null, rnd).position.y = by; }
  const cover = o.cover == null ? n : o.cover, from = o.from || 0;
  if (cover > 1) {
    const len = (cover - 1) * sp + r * 3.4, ex = -w / 2 + from * sp + (cover - 1) * sp / 2;
    entablature(g, ex, by + h, 0, len, dep - 6, s, { gold: o.gold });
    dress(g, ex, by + h + ENT_H * s, 0, len, dep, rnd, { moss: Math.round(len / 60), drape: Math.round(len / 70), coral: 1, cs: 12 });
  }
  dress(g, 0, by, dep / 2, w, 10, rnd, { moss: 2, coral: 3, cs: 15 });
  drift(g, -w / 2 - 10, dep / 2 + 4, 50, 18, 9, rnd); drift(g, w / 2, dep / 2 + 6, 44, 16, 8, rnd);
  return g;
}
/* a temple: stepped podium with front stair, column front, cella with doorway, entablature, roof with pediment */
function temple(par, x, z, o, rnd) {
  const g = grp(par, x, 0, z), n = o.n, sp = o.sp, h = o.h, r = o.r, s = o.es || 1, w = (n - 1) * sp, W = w + r * 5, dep = o.dep, ps = o.steps || 3, sh = o.sh || 11;
  const by = steppedBase(g, 0, 0, W, dep, ps, sh, 9), zf = dep / 2 - r * 2;
  const sw = o.stairW || W * .42, run = ps * sh * 1.15;
  stair(g, 0, 0, dep / 2 + (ps - 1) * 9 - 1, sw, by, run, ps * 2);
  for (const sx of [-1, 1]) { S(g, block(13, by + 6, run + 8, 2), C.light, sx * (sw / 2 + 6.5), 0, dep / 2 + (ps - 1) * 9 + run / 2 - 2); if (o.braziers) brazier(g, sx * (sw / 2 + 6.5), by + 6, dep / 2 + (ps - 1) * 9 + run - 10, o.braziers); }
  for (let i = 0; i < n; i++) column(g, -w / 2 + i * sp, zf, h, r, o.brokenAt && o.brokenAt[i] ? { broken: o.brokenAt[i] } : null, rnd).position.y = by;
  const side = o.side || 0;
  for (let j = 1; j <= side; j++) for (const sx of [-1, 1]) column(g, sx * w / 2, zf - j * (dep - r * 4) / side, h, r, { flutes: 8 }, rnd).position.y = by;
  /* cella */
  const cw = w - sp * .9, cd = dep - r * 9;
  S(g, block(cw, h, cd, 0), C.shade, 0, by, -r * 2.5);
  const dw = sp * .95, dh = h * .68, cz = -r * 2.5 + cd / 2;
  D(g, block(dw, dh, 3, 0), C.hollow, 0, by, cz);
  S(g, block(dw + 12, 6, 6, 1), C.light, 0, by + dh, cz + 1); for (const sx of [-1, 1]) S(g, block(6, dh, 5, 0), C.light, sx * (dw / 2 + 3), by, cz + 1);
  if (o.goldDoor) { const d = G(g, new THREE.CylinderGeometry(dw * .2, dw * .2, 3, 10), 0, by + dh + 6 + dw * .28, cz + 1); d.rotation.x = PI / 2; }
  /* beam all round, roof and pediments */
  const eh = ENT_H * s, ed = r * 3;
  entablature(g, 0, by + h, zf, W - r * 1.4, ed, s, { gold: o.gold });
  entablature(g, 0, by + h, -zf, W - r * 1.4, ed, s, {});
  for (const sx of [-1, 1]) S(g, block(ed, eh, dep - r * 4, 0), C.ivory, sx * (W / 2 - r * .7 - ed / 2), by + h, 0);
  const ph = o.ph || W * .17, pw = W - r * 1.4 + 6 * s, ry = by + h + eh;
  if (!o.ruined) {
    S(g, prism([[-pw / 2, 0], [pw / 2, 0], [0, ph]], dep - r * 4), C.terra, 0, ry, 0);
    /* roof tile ridges */
    const nr = Math.round((dep - r * 4) / 22);
    for (let i = 0; i <= nr; i++) { const rz = -(dep - r * 4) / 2 + i * (dep - r * 4) / nr; D(g, prism([[-pw / 2 - 4, 0], [-pw / 2 + 3, 0], [0, ph + 3.5], [0, ph + 6.5]], 5), C.terraDark, 0, ry, rz); D(g, prism([[pw / 2 - 3, 0], [pw / 2 + 4, 0], [0, ph + 6.5], [0, ph + 3.5]], 5), C.terraDark, 0, ry, rz); }
    pediment(g, 0, ry, zf, pw, ph, ed, { emblem: o.emblem, acro: o.acro || 1 });
    pediment(g, 0, ry, -zf, pw, ph, ed, { acro: false });
    dress(g, -pw * .22, ry + ph * .55, 0, pw * .3, dep * .5, rnd, { moss: 2 });
  } else {
    dress(g, 0, ry, zf, W * .8, ed, rnd, { moss: 4, drape: 3, coral: 2 });
  }
  dress(g, 0, ry, zf, W * .8, ed + 20, rnd, { moss: 0, drape: Math.round(W / 90) });
  dress(g, -W * .32, by, dep / 2 - 6, W * .3, 12, rnd, { moss: 1, coral: 2, cs: o.cs || 16 }); dress(g, W * .32, by, dep / 2 - 6, W * .3, 12, rnd, { moss: 1, coral: 2, cs: o.cs || 16 });
  drift(g, -W / 2 - 8, dep / 2 + 10, W * .2, 26, 12, rnd); drift(g, W / 2 + 4, dep / 2 + 4, W * .16, 22, 10, rnd);
  return g;
}
/* a gold fire bowl on a stone stand */
function brazier(par, x, y, z, s) {
  const g = grp(par, x, y, z); g.scale.setScalar(s);
  S(g, loft([{ y: 0, p: circ(7, 8) }, { y: 3, p: circ(5, 8) }, { y: 20, p: circ(3.2, 8) }, { y: 24, p: circ(5, 8) }]), C.light);
  G(g, lathe([[0, 24], [5, 24], [10, 29], [12.5, 35], [11.5, 36], [9, 31], [0, 28]], 8));
  return g;
}
/* round temple with a ribbed dome */
function tholos(par, x, z, rnd) {
  const g = grp(par, x, 0, z), R = 60, n = 8, h = 112;
  let y = 0; for (const r of [96, 86, 76]) { S(g, loft([{ y: 0, p: circ(r, 20) }, { y: 7, p: circ(r, 20) }, { y: 9, p: circ(r - 2, 20) }]), r === 86 ? C.ivory : C.light, 0, y, 0); y += 9; }
  for (let i = 0; i < n; i++) { const a = (i + .5) / n * 2 * PI; if (i === 6) { column(g, Math.cos(a) * R, Math.sin(a) * R, h, 7.4, { broken: .42 }, rnd).position.y = y; continue; } column(g, Math.cos(a) * R, Math.sin(a) * R, h, 7.4, null, rnd).position.y = y; }
  S(g, loft([{ y: 0, p: circ(40, 14) }, { y: h, p: circ(38, 14) }]), C.shade, 0, y, 0);
  D(g, block(22, 66, 4, 0), C.hollow, 0, y, 37.5); S(g, block(32, 5, 7, 1), C.light, 0, y + 66, 37.5);
  for (const sx of [-1, 1]) S(g, block(5, 66, 6, 0), C.light, sx * 13.5, y, 37.5);
  y += h;
  S(g, loft([{ y: 0, p: circ(68, 20) }, { y: 8, p: circ(68, 20) }, { y: 8, p: circ(70, 20) }, { y: 16, p: circ(70, 20) }, { y: 16, p: circ(67, 20) }, { y: 27, p: circ(67, 20) }, { y: 29, p: circ(72, 20) }, { y: 33, p: circ(77, 20) }, { y: 37, p: circ(77, 20) }]), C.ivory, 0, y, 0);
  for (let i = 0; i < 20; i++) { const a = (i + .5) / 20 * 2 * PI; const t = S(g, block(6, 10, 3, 0), C.shade, Math.cos(a) * 68, y + 16.5, Math.sin(a) * 68); t.rotation.y = PI / 2 - a; }
  y += 37;
  /* dome: ribbed, terracotta, with a gold lantern */
  const prof = []; for (let i = 0; i <= 6; i++) { const a = i / 6 * PI / 2; prof.push({ y: Math.sin(a) * 56, p: flute(70 * Math.cos(a) * .94 + 3, 10, .07) }); }
  D(g, loft(prof), C.terra, 0, y, 0);
  S(g, loft([{ y: 0, p: circ(72, 20) }, { y: 4, p: circ(70, 20) }], true), C.light, 0, y, 0);
  G(g, lathe([[0, 30], [1, 24], [5, 18], [6.5, 12], [4, 7], [8, 4], [9, 0]], 8), 0, y + 54, 0);
  moss(g, -30, y + 44, 20, 40, 30, rnd); moss(g, 36, y + 30, 30, 30, 22, rnd); drape(g, -20, y + 1, 72, 40, rnd); drape(g, 44, y + 1, 56, 26, rnd);
  dress(g, 0, 9, 84, 120, 12, rnd, { moss: 2, coral: 3, cs: 16 }); dress(g, 0, 27, 70, 100, 8, rnd, { moss: 1, coral: 1, cs: 13 });
  drift(g, -84, 44, 54, 30, 12, rnd); drift(g, 80, 50, 46, 24, 10, rnd);
  return g;
}
/* an arcade of voussoir arches on piers carrying a moulded deck. o: {n, span, pierH, pierW, dep, gone: index of a collapsed arch, goldKey} */
function arcade(par, x, z, o, rnd) {
  const g = grp(par, x, 0, z), n = o.n, sp = o.span, pw = o.pierW, ph = o.pierH, dep = o.dep, R = sp / 2, th = o.thick || 13, pitch = sp + pw, W = n * pitch + pw, gone = o.gone == null ? -1 : o.gone;
  const top = ph + R + th + 4;
  for (let i = 0; i <= n; i++) {
    const px = -W / 2 + pw / 2 + i * pitch, lost = (i === gone + 1 && gone === n - 1);
    S(g, block(pw + 12, 9, dep + 12, 2), C.light, px, 0, 0); S(g, block(pw + 5, 7, dep + 5, 1), C.ivory, px, 9, 0);
    if (lost) { S(g, K.jitter(block(pw, ph * .45, dep, 0, 2), 1.6, rnd), C.ivory, px, 16, 0); continue; }
    S(g, block(pw, ph - 16 - 8, dep, 0, 2), C.ivory, px, 16, 0);
    S(g, block(pw + 7, 8, dep + 7, 1.5), C.light, px, ph - 8, 0);
  }
  for (let i = 0; i < n; i++) {
    const cx = -W / 2 + pw + sp / 2 + i * pitch, nv = o.nv || 11;
    if (i === gone) { voussoirs(g, cx, ph, 0, R, th, dep, nv, { from: nv - 3, to: nv }); if (i < n - 1) voussoirs(g, cx, ph, 0, R, th, dep, nv, { from: 0, to: 2 }); continue; }
    voussoirs(g, cx, ph, 0, R, th, dep, nv, { key: true, goldKey: o.goldKey && i === o.goldKey - 1 });
    /* spandrel infill up to the deck */
    for (const sx of [-1, 1]) { const pts = [[0, 0]]; for (let k = 0; k <= 5; k++) { const a = k / 5 * PI / 2; pts.push([(R + th) * (1 - Math.cos(a)) , (R + th) * Math.sin(a)]); } pts.push([0, R + th + 4]);
      const poly = sx > 0 ? pts.map(function (q) { return [-q[0], q[1]]; }).reverse() : pts;
      /* fan triangulation needs a convex-from-corner polygon: corner first */
      const first = sx > 0 ? poly.length - 1 : 0; const ordered = poly.slice(first).concat(poly.slice(0, first));
      S(g, prism(sx > 0 ? [[0, R + th + 4]].concat(poly.slice(0, poly.length - 1)) : ordered.slice(0, 1).concat(ordered.slice(1)), dep - 4), C.shade, cx + sx * (R + th + pw / 2 - (R + th + pw / 2)) + (sx > 0 ? (R + th) : -(R + th)), ph, 0); }
  }
  /* deck over the surviving arches */
  const keep = gone < 0 ? n : gone, dl = keep * pitch + pw + (gone >= 0 ? 4 : 0);
  if (keep > 0) {
    const dx = -W / 2 + dl / 2, h2 = dep / 2;
    S(g, sweepX([[h2, 0], [h2 + 3, 3], [h2 + 3, 9], [h2 + 7, 13], [h2 + 7, 17], [-h2 - 7, 17], [-h2 - 7, 13], [-h2 - 3, 9], [-h2 - 3, 3], [-h2, 0]], dl + 8), C.ivory, dx, top, 0);
    const np = Math.round(dl / 22);
    for (let i = 0; i <= np; i++) S(g, block(8, 12, 6, 1.2), C.light, dx - dl / 2 + i * dl / np, top + 17, h2 + 2);
    S(g, block(dl + 4, 4, 5, 0), C.shade, dx, top + 17, h2 + 2);
    dress(g, dx, top + 17, 0, dl, dep, rnd, { moss: Math.round(dl / 70), drape: Math.round(dl / 80), coral: 2, cs: 14 });
  }
  for (let i = 0; i <= n; i++) { const px = -W / 2 + pw / 2 + i * pitch; if (rnd() < .7) coral(g, px + (rnd() - .5) * 20, 9, dep / 2 + 6, 13 + rnd() * 8, rnd); if (rnd() < .5) drift(g, px, dep / 2 + 8, 30, 16, 8, rnd); }
  return { g: g, W: W, top: top + 30 };
}
function obelisk(par, x, z, h, w, rnd) {
  const g = grp(par, x, 0, z);
  S(g, block(w * 2.5, 9, w * 2.5, 2), C.light); S(g, block(w * 1.9, 9, w * 1.9, 2), C.ivory, 0, 9, 0); S(g, block(w * 1.45, 16, w * 1.45, 1.5), C.light, 0, 18, 0);
  S(g, loft([{ y: 0, p: rect(w, w) }, { y: h - 34 - w * 1.3, p: rect(w * .62, w * .62) }]), C.ivory, 0, 34, 0);
  for (let i = 0; i < 4; i++) { const t = .18 + i * .2, ww = w * (1 - .38 * t); D(g, block(ww * .5, (h - 60) * .1, 1.6, 0), C.shade, 0, 34 + (h - 60) * t, ww / 2 - .2 - (h - 60) * .1 * .19 * w / (h - 34) ); }
  G(g, loft([{ y: 0, p: rect(w * .66, w * .66) }, { y: 2, p: rect(w * .66, w * .66) }, { y: w * 1.3, p: rect(.6, .6) }]), 0, h - w * 1.3, 0);
  moss(g, 0, 18, w * .6, w * 1.6, w, rnd); coral(g, w * 1.2, 0, w, 12, rnd);
  return g;
}
/* an octagonal tower: flared foot, tapering shaft with string courses and slit windows, corbelled gallery and a roof. o: {broken, roof: 'cone'|'dome'} */
function tower(par, x, z, h, r, o, rnd) {
  o = o || {}; const g = grp(par, x, 0, z), ph = PI / 8, oc = function (rr) { return circ(rr, 8, ph); };
  const bh = o.broken ? h : h * (o.roof === 'dome' ? .8 : .7), rt = r * .8;
  S(g, loft([{ y: 0, p: oc(r * 1.42) }, { y: 12, p: oc(r * 1.42) }, { y: 16, p: oc(r * 1.3) }, { y: 30, p: oc(r * 1.3) }, { y: 40, p: oc(r * 1.04) }]), C.light);
  const rAt = function (y) { return r * 1.02 + (rt - r * 1.02) * (y - 40) / (bh - 40); };
  if (o.broken) {
    const top = oc(rAt(bh)); top.forEach(function (q, i) { q[2] = -[0, 26, 58, 74, 60, 44, 16, 6][i] * h / 250; });
    S(g, loft([{ y: 40, p: oc(r * 1.02) }, { y: bh * .5, p: oc(rAt(bh * .5)) }, { y: bh, p: top }]), C.ivory);
  } else {
    S(g, loft([{ y: 40, p: oc(r * 1.02) }, { y: bh, p: oc(rt) }]), C.ivory);
    /* gallery */
    S(g, loft([{ y: 0, p: oc(rt * 1.02) }, { y: 8, p: oc(rt * 1.3) }, { y: 12, p: oc(rt * 1.36) }, { y: 24, p: oc(rt * 1.36) }]), C.light, 0, bh - 4, 0);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; const m = S(g, block(rt * .62, 11, 6, 1.2), C.ivory, Math.cos(a) * rt * 1.27, bh + 20, Math.sin(a) * rt * 1.27); m.rotation.y = PI / 2 - a; }
    if (o.roof === 'dome') {
      S(g, loft([{ y: 0, p: oc(rt * .98) }, { y: 14, p: oc(rt * .94) }]), C.ivory, 0, bh + 18, 0);
      const pr = []; for (let i = 0; i <= 5; i++) { const a = i / 5 * PI / 2; pr.push({ y: Math.sin(a) * (h - bh - 44), p: oc((rt * 1.04) * Math.cos(a) * .96 + 1.5) }); }
      D(g, loft(pr), C.terra, 0, bh + 32, 0);
      G(g, lathe([[0, 22], [.8, 16], [4, 11], [4.6, 7], [2, 4], [5.5, 0]], 6), 0, h - 14, 0);
    } else {
      S(g, loft([{ y: 0, p: oc(rt * .96) }, { y: 16, p: oc(rt * .92) }]), C.ivory, 0, bh + 18, 0);
      D(g, loft([{ y: 0, p: oc(rt * 1.22) }, { y: 5, p: oc(rt * 1.1) }, { y: (h - bh - 50) * .55, p: oc(rt * .5) }, { y: h - bh - 50, p: oc(1.2) }]), C.terra, 0, bh + 34, 0);
      G(g, lathe([[0, 20], [.8, 14], [3.6, 9], [1.6, 5], [3, 0]], 6), 0, h - 20, 0);
    }
  }
  /* string courses */
  for (const t of [.38, .68]) { const y = 40 + (bh - 40) * t; if (o.broken && t > .5) continue; S(g, loft([{ y: 0, p: oc(rAt(y) * 1.0) }, { y: 2, p: oc(rAt(y) * 1.09) }, { y: 6, p: oc(rAt(y) * 1.09) }, { y: 8, p: oc(rAt(y) * 1.0) }], true), C.light, 0, y, 0); }
  /* slit windows with sills on the facets that face the camera */
  const wins = o.broken ? [[0, .2], [-1, .42]] : [[0, .16], [1, .3], [0, .5], [-1, .56], [0, .84]];
  for (const w of wins) {
    const y = 40 + (bh - 40) * w[1], rr = rAt(y) * Math.cos(PI / 8), a = PI / 2 - w[0] * PI / 4, wg = grp(g, Math.cos(a) * rr, y, Math.sin(a) * rr, PI / 2 - a);
    D(wg, block(r * .2, r * .58, 2, 0), C.hollow, 0, 0, -.6); D(wg, new THREE.CylinderGeometry(r * .1, r * .1, 2, 8, 1, false, PI / 2, PI), C.hollow, 0, r * .58, .4).rotation.x = PI / 2;
    S(wg, block(r * .36, 3, 4, 0), C.light, 0, -3, .6);
  }
  moss(g, 0, bh + (o.broken ? -h * .2 : 31), rt, rt * 1.4, rt, rnd); if (!o.broken) drape(g, (rnd() - .5) * rt, bh + 20, rt * 1.3, rt * 1.1, rnd);
  drape(g, (rnd() - .5) * r, 40, r * 1.25, r * .9, rnd);
  coral(g, r * 1.3, 0, r, r * .5, rnd); coral(g, -r * 1.1, 12, r * 1.25, r * .4, rnd);
  drift(g, -r * 1.2, r * 1.2, r * 1.3, r * .7, r * .3, rnd);
  return g;
}
/* the stepped pyramid: battered tiers with pilasters, a grand stair between balustrades, and a gold-capped shrine */
function ziggurat(par, x, z, rnd) {
  const g = grp(par, x, 0, z), Ws = [500, 418, 338, 262, 192], th = 50, dk = .68, stW = 78;
  Ws.forEach(function (w, i) {
    const d = w * dk, y = i * th;
    S(g, loft([{ y: 0, p: rect(w, d) }, { y: th - 7, p: rect(w - 14, d - 14) }, { y: th - 7, p: rect(w - 6, d - 6) }, { y: th, p: rect(w - 8, d - 8) }]), i % 2 ? C.ivory : C.light, 0, y, 0);
    /* pilasters on the front face, clear of the stair */
    const x0 = stW / 2 + 30, x1 = w / 2 - 20, np = Math.max(2, Math.round((x1 - x0) / 44) + 1), gap = (x1 - x0) / (np - 1);
    for (let k = 0; k < np; k++) for (const sx of [-1, 1]) {
      S(g, block(13, th - 8, 9, 0, 2), C.ivory, sx * (x0 + k * gap), y, d / 2 - 3.2).rotation.x = -.14;
      if (k < np - 1) D(g, block(gap - 22, th - 24, 3, 0), C.shade, sx * (x0 + (k + .5) * gap), y + 8, d / 2 - 4.4).rotation.x = -.14;
    }
    if (i < 4) { dress(g, -w * .3, y + th, d / 2 - 14, w * .3, 20, rnd, { moss: 2, drape: 1, coral: i < 2 ? 2 : 1, cs: 22 }); dress(g, w * .3, y + th, d / 2 - 14, w * .3, 20, rnd, { moss: 2, drape: 1, coral: 1, cs: 20 }); }
  });
  /* grand stair */
  const H = th * 5, zTop = Ws[4] * dk / 2 - 14, zBot = Ws[0] * dk / 2 + 62, run = zBot - zTop;
  stair(g, 0, 0, zTop, stW, H, run, 20);
  for (const sx of [-1, 1]) {
    const bal = S(g, sweepX([[run + 10, 0], [run + 10, 20], [run - 4, 20], [0, H + 14], [-8, H + 14], [-8, 0]], 13), C.light, sx * (stW / 2 + 6.5), 0, zTop);
    S(g, block(19, 26, 22, 2), C.ivory, sx * (stW / 2 + 6.5), 0, zBot + 2); brazier(g, sx * (stW / 2 + 6.5), 26, zBot + 2, 1.5);
  }
  /* shrine */
  const sy = H;
  S(g, block(150, 9, 104, 2), C.light, 0, sy, 0);
  S(g, block(104, 46, 64, 0, 4), C.shade, 0, sy + 9, -8);
  D(g, block(24, 34, 3, 0), C.hollow, 0, sy + 9, 23);
  for (const cx of [-56, -24, 24, 56]) column(g, cx, 38, 46, 5.6, { flutes: 8 }, rnd).position.y = sy + 9;
  S(g, loft([{ y: 0, p: rect(140, 96) }, { y: 6, p: rect(146, 100) }, { y: 10, p: rect(146, 100) }, { y: 10, p: rect(120, 80) }, { y: 20, p: rect(112, 74) }, { y: 20, p: rect(86, 56) }, { y: 29, p: rect(78, 50) }]), C.ivory, 0, sy + 55, 0);
  G(g, loft([{ y: 0, p: rect(60, 40) }, { y: 3, p: rect(60, 40) }, { y: 30, p: rect(1, 1) }]), 0, sy + 84, 0);
  moss(g, -40, sy + 66, 30, 40, 24, rnd); drape(g, 36, sy + 65, 50, 34, rnd);
  drift(g, -200, Ws[0] * dk / 2 + 10, 120, 40, 18, rnd); drift(g, 190, Ws[0] * dk / 2 + 6, 100, 34, 14, rnd);
  return g;
}
/* the vault: a battered pylon gate between two towers, with a giant round door, gold ring and wheel */
function vault(par, x, z, rnd) {
  const g = grp(par, x, 0, z), W = 250, H = 292, dep = 110, zf = dep / 2, DR = 100, cy = 152;
  const cav = function (len, d, par2, px, py, pz) { const h2 = d / 2; S(par2, sweepX([[h2, 0], [h2 + 2, 6], [h2 + 2, 10], [h2 + 5, 20], [h2 + 13, 30], [h2 + 13, 36], [-h2 - 13, 36], [-h2 - 13, 30], [-h2 - 5, 20], [-h2 - 2, 10], [-h2 - 2, 6], [-h2, 0]], len), C.light, px, py, pz); };
  /* centre wall */
  S(g, loft([{ y: 0, p: rect(W + 40, dep) }, { y: H, p: rect(W + 40, dep - 22) }]), C.ivory, 0, 0, -4);
  cav(W + 20, dep - 26, g, 0, H, -4);
  /* flanking towers */
  for (const sx of [-1, 1]) {
    const tg = grp(g, sx * (W / 2 + 46), 0, 6);
    S(tg, loft([{ y: 0, p: rect(118, dep + 34) }, { y: 14, p: rect(118, dep + 34) }, { y: 20, p: rect(108, dep + 26) }, { y: 322, p: rect(86, dep + 2) }]), C.light);
    cav(86 + 6, dep + 2, tg, 0, 322, 0);
    S(tg, sweepX([[0, 0], [0, 36], [-13, 36], [-13, 0]], 8), C.light, 0, 322, 0).scale.set(1, 1, 1);
    /* tall niche with a gold-topped pilaster */
    D(tg, block(36, 170, 4, 0), C.shade, 0, 76, 64.6).rotation.x = -.04;
    S(tg, loft([{ y: 0, p: rect(18, 8) }, { y: 6, p: rect(14, 7) }, { y: 138, p: rect(10, 6) }]), C.light, 0, 80, 67.5).rotation.x = -.04;
    G(tg, loft([{ y: 0, p: rect(11, 6.5) }, { y: 14, p: rect(.6, .6) }]), 0, 217.6, 62);
    dress(tg, 0, 358, 0, 80, dep, rnd, { moss: 2, drape: 2 }); drift(tg, sx * 40, 80, 70, 30, 16, rnd);
    coral(tg, sx * 30, 20, (dep + 26) / 2, 26, rnd); coral(tg, -sx * 20, 0, (dep + 34) / 2 + 6, 22, rnd);
  }
  /* stepped round recess: ring of voussoirs, inner ring, then the door */
  voussoirs(g, 0, cy, zf - 8, DR + 6, 26, 14, 28, { a0: 0, a1: 2 * PI });
  const ring2 = S(g, lathe([[DR + 8, 0], [DR + 8, 9], [DR, 9], [DR - 3, 6]], 28), C.shade, 0, cy, zf - 9); ring2.rotation.x = PI / 2;
  const door = D(g, lathe([[0, 15], [16, 15], [20, 11], [44, 11], [48, 8], [82, 8], [86, 5], [DR - 2, 5], [DR - 2, -4]], 28), C.door, 0, cy, zf - 8); door.rotation.x = PI / 2;
  const plate = D(g, lathe([[48, 8.4], [82, 8.4], [82, 6], [48, 6]], 28), C.doorLight, 0, cy, zf - 8); plate.rotation.x = PI / 2;
  /* gold: outer ring, wheel with spokes, hub, bolts */
  G(g, new THREE.TorusGeometry(86, 5.5, 6, 28), 0, cy, zf + 0);
  G(g, new THREE.TorusGeometry(46, 6.5, 6, 20), 0, cy, zf + 12);
  for (let i = 0; i < 5; i++) { const a = PI / 2 + i * 2 * PI / 5; limb(2, g, [Math.cos(a) * 10, cy + Math.sin(a) * 10, zf + 10], [Math.cos(a) * 46, cy + Math.sin(a) * 46, zf + 12], 4.5, 3.4, P.gold, 6); }
  const hub = G(g, lathe([[0, 12], [7, 11], [12, 6], [14, 0]], 10), 0, cy, zf + 7); hub.rotation.x = PI / 2;
  for (let i = 0; i < 12; i++) { const a = i * PI / 6 + PI / 12; const b = G(g, lathe([[0, 4], [3.4, 3], [4.6, 0]], 6), Math.cos(a) * 67, cy + Math.sin(a) * 67, zf + .4); b.rotation.x = PI / 2; }
  /* landing and steps up to the door */
  S(g, block(230, 14, 60, 2), C.light, 0, 0, zf + 26); S(g, block(190, 12, 46, 2), C.ivory, 0, 14, zf + 20); S(g, block(150, 12, 32, 2), C.light, 0, 26, zf + 13);
  for (const sx of [-1, 1]) { S(g, block(22, 44, 22, 2, 3), C.ivory, sx * 96, 14, zf + 30); brazier(g, sx * 96, 58, zf + 30, 1.7); }
  dress(g, 0, 26, zf + 24, 170, 20, rnd, { moss: 2, coral: 3, cs: 24 }); dress(g, 0, H + 36, 0, W, dep - 30, rnd, { moss: 3, drape: 3 });
  drape(g, -70, cy + 96, zf + 1, 40, rnd); drape(g, 86, cy + 60, zf + 1, 30, rnd); moss(g, -20, cy + DR + 30, zf - 2, 50, 12, rnd);
  return g;
}

/* ---------------- near-row ruins (all under 130 tall) ---------------- */
function stumps(par, x, z, rnd, o) {
  o = o || {}; const g = grp(par, x, 0, z), hs = o.hs || [.62, .3, .46], sp = o.sp || 52, r = o.r || 12;
  S(g, K.jitter(block(sp * hs.length + 20, 9, r * 4.2, 2), 1.2, rnd), C.light, 0, -1, 0);
  hs.forEach(function (f, i) { column(g, (i - (hs.length - 1) / 2) * sp, 0, 170, r, { broken: f }, rnd).position.y = 8; });
  dress(g, 0, 8, r * 1.4, sp * hs.length, 10, rnd, { moss: 2, coral: 3, cs: 16 });
  drift(g, -sp * hs.length / 2, r * 2, 50, 20, 10, rnd); drift(g, sp * hs.length / 2 - 6, r * 2.4, 40, 16, 8, rnd);
  return g;
}
function fallenColumn(par, x, z, rnd, r) {
  const g = grp(par, x, 0, z); r = r || 13;
  drum(g, -70, 0, 54, r, .12, rnd); drum(g, -8, 6, 46, r * .95, -.1, rnd, .3); drum(g, 52, -6, 40, r * .9, .34, rnd, .18);
  /* the capital, tipped on its edge */
  const c = grp(g, 112, r * .9, 10); c.rotation.set(.2, .5, 1.2);
  S(c, loft([{ y: 0, p: circ(r * .9, 12) }, { y: r * .7, p: circ(r * 1.5, 12) }, { y: r * .8, p: circ(r * 1.5, 12) }]), C.light); S(c, block(r * 3.1, r * .46, r * 3.1, 0), C.ivory, 0, r * .8, 0);
  moss(g, -44, r * 1.62, 0, 28, 14, rnd); moss(g, 18, r * 1.42, 6, 20, 12, rnd);
  coral(g, -92, 0, 16, 16, rnd); coral(g, 30, 0, 22, 14, rnd); coral(g, 84, 0, 18, 12, rnd);
  drift(g, -40, 16, 70, 18, 8, rnd); drift(g, 70, 18, 50, 16, 7, rnd);
  rubble(g, -110, 12, 9, rnd); rubble(g, 140, -4, 7, rnd);
  return g;
}
function stepsAndUrns(par, x, z, rnd) {
  const g = grp(par, x, 0, z);
  S(g, block(150, 14, 70, 2), C.light, 0, -2, 0); S(g, block(118, 13, 52, 2), C.ivory, -8, 12, -6); S(g, block(84, 13, 34, 2), C.light, -14, 25, -12);
  /* an altar block with a gold bowl */
  S(g, loft([{ y: 0, p: rect(40, 24) }, { y: 4, p: rect(40, 24) }, { y: 7, p: rect(32, 18) }, { y: 30, p: rect(32, 18) }, { y: 34, p: rect(42, 26) }, { y: 39, p: rect(42, 26) }]), C.ivory, -14, 38, -12);
  G(g, lathe([[0, 2], [4, 0], [5, 2], [12, 9], [13.5, 10], [11, 10], [4, 5], [0, 5]], 9), -14, 77, -12);
  urn(g, 46, 14, 1, rnd); urn(g, 70, 30, .78, rnd, true); urn(g, -62, 20, .86, rnd);
  dress(g, -10, 12, 22, 110, 10, rnd, { moss: 2, coral: 2, cs: 14 }); drape(g, -30, 39, 5.5, 26, rnd); moss(g, 20, 25, -4, 26, 12, rnd);
  drift(g, 76, 34, 54, 20, 9, rnd); drift(g, -80, 30, 44, 18, 8, rnd);
  return g;
}
/* a pier with the first few stones of its arch, and the rest of the arch lying in the sand */
function archStump(par, x, z, rnd) {
  const g = grp(par, x, 0, z), dep = 30;
  S(g, block(50, 9, dep + 14, 2), C.light); S(g, block(40, 7, dep + 7, 1), C.ivory, 0, 9, 0);
  S(g, block(34, 52, dep, 0, 2), C.ivory, 0, 16, 0); S(g, block(41, 8, dep + 7, 1.5), C.light, 0, 68, 0);
  voussoirs(g, 54, 76, 0, 37, 13, dep, 11, { from: 7, to: 11 }); voussoirs(g, -54, 76, 0, 37, 13, dep, 11, { from: 0, to: 1 });
  const f = grp(g, 104, 4, 16); f.rotation.set(-1.25, .3, .25); voussoirs(f, 0, 0, 0, 37, 13, dep, 11, { from: 3, to: 8, key: true });
  rubble(g, 60, 26, 11, rnd); rubble(g, 150, 20, 8, rnd); rubble(g, -40, 28, 9, rnd);
  moss(g, 0, 76, 0, 30, 20, rnd); drape(g, 2, 68, dep / 2 + 4, 26, rnd); coral(g, -30, 0, 22, 18, rnd); coral(g, 76, 0, 30, 14, rnd);
  drift(g, 100, 26, 70, 22, 9, rnd); drift(g, -20, 24, 40, 16, 7, rnd);
  return g;
}
function rockGarden(par, x, z, rnd, s) {
  const g = grp(par, x, 0, z); s = s || 1;
  rock(g, 0, 0, 22 * s, rnd, P.rock); rock(g, 30 * s, 8, 13 * s, rnd, P.rockDark); rock(g, -26 * s, 10, 10 * s, rnd, P.rock);
  coral(g, 6, 12 * s, 6, 20 * s, rnd); coral(g, -16 * s, 4, 16, 16 * s, rnd); coral(g, 36 * s, 4, 14, 14 * s, rnd); coral(g, 18 * s, 0, 24, 12 * s, rnd);
  return g;
}

/* ---------------- kelp (the only moving part) ---------------- */
function kelp(x, z, h, rnd) {
  const g = new THREE.Group(), n = 3 + Math.floor(rnd() * 3);
  for (let b = 0; b < n; b++) {
    const bh = h * (.55 + rnd() * .45), w = 5 + rnd() * 4, lean = (rnd() - .5) * .5, ph = rnd() * 6, N = 6, L = [], Rr = [];
    for (let i = 0; i <= N; i++) { const t = i / N, cx = lean * bh * t + Math.sin(t * 5 + ph) * w * .9, hw = w * (.35 + .65 * Math.sin(Math.min(1, t * 1.6 + .25) * PI * .6)) * (1 - t * .75); L.push([cx - hw, t * bh]); Rr.push([cx + hw, t * bh]); }
    const pos = []; for (let i = 0; i < N; i++) { const a = L[i], c = Rr[i], d = L[i + 1], e = Rr[i + 1], zz = (i % 2) * 1.5; pos.push(a[0], a[1], zz, c[0], c[1], zz, e[0], e[1], 1.5 - zz, a[0], a[1], zz, e[0], e[1], 1.5 - zz, d[0], d[1], 1.5 - zz); }
    const m = new THREE.Mesh(geoFrom(pos), K.mat(b % 2 ? P.kelp : P.kelpDark)); m.position.set((b - n / 2) * 7, 0, (rnd() - .5) * 10); g.add(m);
  }
  const mesh = K.bake(g); mesh.position.set(x, FLOOR, z); mesh.castShadow = false; mesh.userData.ph = rnd() * 6; mesh.userData.sp = .7 + rnd() * .5; return mesh;
}

/* ---------------- weathering: painted onto the merged stone ---------------- */
function vnoise(x, y) {
  const h = function (i, j) { let n = (i * 374761393 + j * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy;
}
function weather(mesh, rnd) {
  const p = mesh.geometry.attributes.position, c = mesh.geometry.attributes.color, a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  const moss = new THREE.Color(P.moss), mossD = new THREE.Color(P.mossDark), grime = new THREE.Color(0xb7b98c), foot = new THREE.Color(0xc9a878), sun = new THREE.Color(0xfffbee), col = new THREE.Color();
  const sm = function (t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(d.clone().sub(a)); const ar = n.length(); n.normalize(); const up = Math.abs(n.y), jit = .965 + rnd() * .07;
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k), h = y - FLOOR;
      col.setRGB(c.getX(i + k), c.getY(i + k), c.getZ(i + k)).multiplyScalar(jit);
      if (up > .55) {                                   // ledges and tops: sun-bleached, with soft patches of moss
        col.lerp(sun, .22);
        const m = vnoise(x * .016 + 3.1, z * .021 + h * .013), kk = sm((m - .46) * 3.4) * .82 * sm((up - .55) / .25);
        col.lerp(vnoise(x * .05, z * .05 + 9) > .5 ? moss : mossD, kk);
      } else {                                          // walls: faint green-grey streaks running down, warmer and darker toward the sand
        const st = vnoise(x * .045 + z * .03, y * .009 + 5.5); col.lerp(grime, sm((st - .5) * 2.6) * .2);
      }
      const ao = sm(h / 70); col.lerp(foot, (1 - ao) * .3); col.multiplyScalar(.86 + .14 * ao + .05 * sm((h - 120) / 220));
      c.setXYZ(i + k, col.r, col.g, col.b);
    }
  }
  c.needsUpdate = true;
}

/* ---------------- pieces by name (for the viewer) and the layout ---------------- */
const PIECES = {
  colossus: function (g, r) { colossus(g, 0, 0, r); }, ziggurat: function (g, r) { ziggurat(g, 0, 0, r); }, vault: function (g, r) { vault(g, 0, 0, r); },
  tower: function (g, r) { tower(g, -60, 0, 335, 38, { roof: 'cone' }, r); tower(g, 50, 0, 270, 31, { roof: 'dome' }, r); tower(g, 140, 0, 190, 30, { broken: true }, r); },
  temple: function (g, r) { temple(g, 0, 0, { n: 6, sp: 52, h: 150, r: 11, dep: 190, emblem: true, gold: 2, braziers: 1.2, goldDoor: true, side: 3 }, r); },
  tholos: function (g, r) { tholos(g, 0, 0, r); }, statue: function (g, r) { statue(g, 0, 0, r); }, head: function (g, r) { fallenHead(g, 0, 0, r, 1.15); },
  colonnade: function (g, r) { colonnade(g, 0, 0, { n: 6, sp: 50, h: 150, r: 10, cover: 4, brokenAt: { 4: .5, 5: .22 } }, r); },
  arcade: function (g, r) { arcade(g, 0, 0, { n: 3, span: 84, pierW: 30, pierH: 96, dep: 44, gone: 2, goldKey: 1 }, r); },
  near: function (g, r) { stumps(g, -260, 0, r); fallenColumn(g, -40, 0, r); stepsAndUrns(g, 220, 0, r); archStump(g, 430, 0, r); },
  obelisk: function (g, r) { obelisk(g, 0, 0, 210, 26, r); }, column: function (g, r) { column(g, 0, 0, 150, 11, null, r); }
};

DW.models.templeStrip = function (length, part) {
  const L = Math.max(2400, length || 2400), f = L / 2400, rnd = K.rng(20261), root = new THREE.Group(), kelps = [];
  const X = function (x) { return x * f; };
  if (part && part !== 'x2') PIECES[part](root, rnd);
  else {
    root.position.y = FLOOR;
    /* ---- far row: the landmarks ---- */
    ziggurat(root, X(392), -760, rnd);
    tower(root, X(800), -640, 338, 38, { roof: 'cone' }, rnd);
    tower(root, X(884), -720, 262, 31, { roof: 'dome' }, rnd);
    tower(root, X(730), -900, 196, 33, { broken: true }, rnd);
    vault(root, X(1300), -790, rnd);
    colossus(root, X(1752), -640, rnd);
    temple(root, X(2146), -800, { n: 6, sp: 54, h: 156, r: 11.5, dep: 200, steps: 4, sh: 12, es: 1, emblem: true, gold: 2, braziers: 1.3, goldDoor: true, side: 3, cs: 22 }, rnd);
    /* ---- middle row: the streets of the city ---- */
    colonnade(root, X(170), -330, { n: 5, sp: 50, h: 142, r: 10, cover: 3, brokenAt: { 3: .52, 4: .2 }, gold: 2 }, rnd);
    obelisk(root, X(452), -430, 200, 24, rnd);
    arcade(root, X(690), -400, { n: 3, span: 80, pierW: 28, pierH: 92, dep: 44, gone: 2, goldKey: 1 }, rnd);
    statue(root, X(980), -300, rnd);
    temple(root, X(1150), -430, { n: 4, sp: 46, h: 118, r: 9.5, dep: 130, steps: 3, sh: 10, es: .8, emblem: true, acro: .8, side: 2 }, rnd);
    tholos(root, X(1530), -360, rnd);
    obelisk(root, X(1888), -470, 176, 22, rnd);
    colonnade(root, X(1990), -300, { n: 4, sp: 48, h: 124, r: 9.5, cover: 2, from: 2, brokenAt: { 0: .34, 1: .62 } }, rnd);
    statue(root, X(2290), -400, rnd, .92);
    /* ---- near row: low ruins beside the swim lane ---- */
    stumps(root, X(150), -160, rnd, { hs: [.5, .22, .36] });
    rockGarden(root, X(350), -140, rnd, .9);
    fallenColumn(root, X(600), -170, rnd);
    fallenHead(root, X(892), -160, rnd, 1.18);
    rockGarden(root, X(1090), -200, rnd, .7);
    stepsAndUrns(root, X(1296), -170, rnd);
    stumps(root, X(1560), -140, rnd, { hs: [.3, .56], sp: 58, r: 13 });
    archStump(root, X(1800), -180, rnd);
    rockGarden(root, X(2060), -140, rnd, 1);
    fallenColumn(root, X(2240), -200, rnd, 11);
    /* loose stones, corals and kelp scattered between the groups */
    for (let i = 0; i < 46; i++) { const x = 40 + rnd() * (L - 80), z = -115 - rnd() * 500; if (rnd() < .5) rubble(root, x, z, 5 + rnd() * 7, rnd); else coral(root, x, 0, z, 10 + rnd() * 12, rnd); }
    for (let i = 0; i < 12; i++) rock(root, 40 + rnd() * (L - 80), -240 - rnd() * 600, 10 + rnd() * 16, rnd, rnd() < .5 ? P.rock : P.rockDark);
    for (let i = 0; i < 20; i++) { const far = i % 3 === 0, z = far ? -500 - rnd() * 300 : -110 - rnd() * 320; kelps.push(kelp(40 + (i + rnd() * .8) * (L - 80) / 20, z, far ? 110 + rnd() * 90 : 46 + rnd() * 70, rnd)); }
  }
  /* split by layer and merge */
  root.updateMatrixWorld(true);
  const lay = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  root.traverse(function (o) { if (!o.isMesh) return; const m = new THREE.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); lay[o.userData.L || 0].add(m); });
  const group = new THREE.Group(), stone = K.bake(lay[0]), trim = K.bake(lay[1]), gold = K.bake(lay[2], K.goldMat());
  weather(stone, K.rng(77));
  group.add(stone, trim, gold); kelps.forEach(function (k) { group.add(k); });
  let tris = 0; group.traverse(function (o) { if (o.isMesh) tris += o.geometry.attributes.position.count / 3; });
  group.userData.tris = tris;
  if (part === 'x2') group.children.slice().forEach(function (m) { const c = m.clone(); c.position.x += L; group.add(c); });   // dev: a second tile, to inspect the seam
  return {
    group: group, tris: tris,
    update: function (t) { for (const k of kelps) { k.rotation.z = Math.sin(t * k.userData.sp + k.userData.ph) * .09; k.scale.x = 1 + Math.sin(t * k.userData.sp * 1.7 + k.userData.ph) * .04; } }
  };
};
DW.models.templeStrip.pieces = Object.keys(PIECES);
})();
