/* Dead Weight boats: the thief's wooden getaway dinghy and the coast guard patrol boat.
   Both are seen mostly from the side and from below, so the hulls are lofted from real cross-sections
   (keel, bilge or chine, sheer) and painted strake by strake.
     DW.models.boat()    -> { group, update(t, { loot: 0..14, flash: 0..1 }) }   about 130 long, bow toward +X
     DW.models.police()  -> { group, update(t, { on: 0 or 1 }) }                 about 165 long, bow toward -X
   Origin of each: on the waterline, amidships. */
(function () {
'use strict';
const K = DW.K, P = K.PAL;
const V = function (x, y, z) { return new THREE.Vector3(x, y, z); };
const CC = {};
function col(h) { return h && h.isColor ? h : CC[h] || (CC[h] = new THREE.Color(h)); }
/* a colour brighter than its swatch: side and under faces get little sun, so pale paint needs the help to read as pale */
function boost(h, g) { const k = h + '*' + g; return CC[k] || (CC[k] = new THREE.Color(h).multiplyScalar(g)); }
function smooth(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
function lerp(a, b, t) { return a + (b - a) * t; }

/* own colours, chosen to sit with K.PAL */
const C = {
  antifoul: 0xc2493d, antifoulDark: 0xa83d36, plankA: 0xc47c42, plankB: 0xd8935a, plankShade: 0x7d4d2c, cream: 0xf6eed8, creamShade: 0xd9cdb0,
  rail: 0x5c3822, deckWood: 0xc9955c, deckWoodB: 0xb98450, mast: 0xcf9a62, iron: 0x2b2d38, lamp: 0xffd98a,
  navy: 0x1d2c48, navyLight: 0x2c4068, hullRed: 0xc9483f, hullRedDark: 0xa63a35, deck: 0xc5d0d9, deckDark: 0xa9b6c2, cabinShade: 0xdfe6ec,
  glassHi: 0x5f86ad, lifeRing: 0xff7a1a
};

/* ---------- a small triangle builder: everything static ends up in one vertex-coloured mesh ---------- */
function Builder() { this.P = []; this.C = []; this.M = null; }
Builder.prototype.tri = function (a, b, c, h) {
  const k = col(h), M = this.M, P_ = this.P;
  for (const p of [a, b, c]) { if (M) { const q = p.clone().applyMatrix4(M); P_.push(q.x, q.y, q.z); } else P_.push(p.x, p.y, p.z); this.C.push(k.r, k.g, k.b); }
};
Builder.prototype.quad = function (a, b, c, d, h) { this.tri(a, b, c, h); this.tri(a, c, d, h); };
Builder.prototype.poly = function (pts, h) {
  const c = V(0, 0, 0); for (const p of pts) c.add(p); c.multiplyScalar(1 / pts.length);
  for (let i = 0; i < pts.length; i++) this.tri(c, pts[i], pts[(i + 1) % pts.length], h);
};
/* a profile in the XY plane, [x, y, halfWidth] per corner, extruded across Z */
Builder.prototype.prism = function (prof, h, capH, z0) {
  z0 = z0 || 0; const n = prof.length, A = [], B = [];
  for (const p of prof) { A.push(V(p[0], p[1], z0 + p[2])); B.push(V(p[0], p[1], z0 - p[2])); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(A[i], A[j], B[j], B[i], h); }
  this.poly(A, capH == null ? h : capH); this.poly(B, capH == null ? h : capH);
};
Builder.prototype.geo = function (g, h, m) {
  const src = g.index ? g.toNonIndexed() : g, p = src.attributes.position, k = col(h), v = V(0, 0, 0), M = this.M;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); if (M) v.applyMatrix4(M); this.P.push(v.x, v.y, v.z); this.C.push(k.r, k.g, k.b); }
};
/* a tapered rod from a to b */
Builder.prototype.rod = function (a, b, r0, r1, sides, h, caps) {
  const d = b.clone().sub(a), len = d.length(), g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, !caps);
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1));
  this.geo(g, h, m);
};
Builder.prototype.geometry = function () {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.computeVertexNormals(); return g;
};
Builder.prototype.mesh = function (mat) { const m = new THREE.Mesh(this.geometry(), mat || K.bakedMat()); m.castShadow = true; m.receiveShadow = true; return m; };
Builder.prototype.tris = function () { return this.P.length / 9; };

/* ---------- hull lofting ---------- */
/* S: stations from stern to bow; each is the starboard half-section, keel first, sheer last. */
function secNormal(sec, j) {
  const a = sec[Math.max(0, j - 1)], c = sec[Math.min(sec.length - 1, j + 1)], dy = c.y - a.y, dz = c.z - a.z, l = Math.hypot(dy, dz);
  return l < 1e-4 ? V(0, 0, 1) : V(0, -dz / l, dy / l);
}
function cx_(x, a, c) { return Math.max(0, Math.min(1, (x - a) / (c - a))); }
function mz(p) { return V(p.x, p.y, -p.z); }
function loft(b, S, cols, o) {
  o = o || {}; const n = S[0].length, lap = o.lap || 0;
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const c = typeof cols[j] === 'function' ? cols[j](i) : cols[j];
    let a0 = S[i][j], a1 = S[i + 1][j]; const t0 = S[i][j + 1], t1 = S[i + 1][j + 1];
    if (lap && j > 0) {           // clinker planking: the lower edge of each strake stands proud of the one below
      const l0 = lap * (o.lapScale ? o.lapScale(i) : 1), l1 = lap * (o.lapScale ? o.lapScale(i + 1) : 1);
      const b0 = a0.clone().addScaledVector(secNormal(S[i], j), l0), b1 = a1.clone().addScaledVector(secNormal(S[i + 1], j), l1);
      b.quad(a0, a1, b1, b0, o.lapCol); b.quad(mz(a0), mz(a1), mz(b1), mz(b0), o.lapCol); a0 = b0; a1 = b1;
    }
    b.quad(a0, a1, t1, t0, c); b.quad(mz(a0), mz(a1), mz(t1), mz(t0), c);
  }
}
function secZ(sec, y) {
  if (y <= sec[0].y) return 0;
  for (let j = 0; j < sec.length - 1; j++) { const a = sec[j], c = sec[j + 1]; if (y >= a.y && y <= c.y) return c.y - a.y < 1e-5 ? c.z : lerp(a.z, c.z, (y - a.y) / (c.y - a.y)); }
  return sec[sec.length - 1].z;
}
/* half-breadth of the hull at (x, y) */
function sideZ(S, x, y) {
  let i = 0; while (i < S.length - 2 && S[i + 1][0].x < x) i++;
  const xa = S[i][0].x, xb = S[i + 1][0].x, t = Math.max(0, Math.min(1, (x - xa) / (xb - xa)));
  return lerp(secZ(S[i], y), secZ(S[i + 1], y), t);
}
/* a rectangular rail swept along the sheer, both sides */
function rail(b, pts, zin, zout, ylo, yhi, h, hTop) {
  const R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], t = V(c.x - a.x, 0, c.z - a.z).normalize(), out = V(-t.z, 0, t.x), p = pts[i];
    R.push([p.clone().addScaledVector(out, zin).setY(p.y + ylo), p.clone().addScaledVector(out, zout).setY(p.y + ylo), p.clone().addScaledVector(out, zout).setY(p.y + yhi), p.clone().addScaledVector(out, zin).setY(p.y + yhi)]);
  }
  for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < 4; k++) {
    const a = R[i][k], c = R[i][(k + 1) % 4], d = R[i + 1][(k + 1) % 4], e = R[i + 1][k], hh = k === 2 && hTop != null ? hTop : h;
    b.quad(a, c, d, e, hh); b.quad(mz(a), mz(c), mz(d), mz(e), hh);
  }
  b.quad(R[0][0], R[0][1], R[0][2], R[0][3], h); b.quad(mz(R[0][0]), mz(R[0][1]), mz(R[0][2]), mz(R[0][3]), h);
}
/* a thin slab following a path in the XY plane (keel, stem): path [x, y, depth] */
function slab(b, path, w, h) {
  const I = [], O = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = (c[1] - a[1]) / l, ny = -(c[0] - a[0]) / l, p = path[i];
    I.push([p[0] - nx * .6, p[1] - ny * .6]); O.push([p[0] + nx * p[2], p[1] + ny * p[2]]);
  }
  for (let i = 0; i < path.length - 1; i++) for (const s of [1, -1]) {
    b.quad(V(I[i][0], I[i][1], s * w), V(I[i + 1][0], I[i + 1][1], s * w), V(O[i + 1][0], O[i + 1][1], s * w * .6), V(O[i][0], O[i][1], s * w * .6), h);
    if (s === 1) b.quad(V(O[i][0], O[i][1], w * .6), V(O[i + 1][0], O[i + 1][1], w * .6), V(O[i + 1][0], O[i + 1][1], -w * .6), V(O[i][0], O[i][1], -w * .6), h);
  }
  const e = path.length - 1;
  b.quad(V(I[e][0], I[e][1], w), V(O[e][0], O[e][1], w * .6), V(O[e][0], O[e][1], -w * .6), V(I[e][0], I[e][1], -w), h);
  b.quad(V(I[0][0], I[0][1], w), V(O[0][0], O[0][1], w * .6), V(O[0][0], O[0][1], -w * .6), V(I[0][0], I[0][1], -w), h);
}

/* =====================================================================================
   The getaway dinghy
   ===================================================================================== */
function dinghySections() {
  const us = [0, .1, .22, .34, .46, .58, .68, .77, .85, .92, .97, 1], n = 8, S = [];
  for (const u of us) {
    const bw = 21 * (u > .42 ? 1 - Math.pow((u - .42) / .58, 2.2) : 1 - .34 * Math.pow((.42 - u) / .42, 2));
    const yk = -12.5 + (u > .55 ? 12.5 * Math.pow((u - .55) / .45, 2.4) : 0) + (u < .3 ? 4.5 * Math.pow((.3 - u) / .3, 2) : 0);
    const ys = 12 + (u > .4 ? 30 * Math.pow(u - .4, 2) : 22 * Math.pow(.4 - u, 2));
    const x0 = -62 + 124 * u, lean = 10 * smooth((u - .6) / .4) - 3 * smooth((.2 - u) / .2), sec = [];
    for (let j = 0; j < n; j++) { const tt = j / (n - 1), f = Math.pow(tt, 1.5); sec.push(V(x0 + lean * f, yk + (ys - yk) * f, bw * (1 - Math.pow(1 - tt, 2.4)))); }
    sec.bw = bw; S.push(sec);
  }
  return S;
}

function coinGeo() {
  const b = new Builder(), n = 7, T = [], B = [];
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; T.push(V(Math.cos(a) * 3.3, .55, Math.sin(a) * 3.3)); B.push(V(Math.cos(a) * 3.3, -.55, Math.sin(a) * 3.3)); }
  for (let k = 0; k < n; k++) { const j = (k + 1) % n; b.quad(T[k], T[j], B[j], B[k], 0xffffff); if (k > 0 && k < n - 1) { b.tri(T[0], T[k], T[k + 1], 0xffffff); b.tri(B[0], B[k], B[k + 1], 0xffffff); } }
  return b.geometry();
}
function ingotGeo() { const b = new Builder(); b.prism([[-2.3, 0, 4.2], [2.3, 0, 4.2], [1.5, 2.1, 3.5], [-1.5, 2.1, 3.5]], 0xffffff); return b.geometry(); }
function gobletGeo() {
  const pr = [[0, 0], [2.1, 0], [1.8, .6], [.55, 1.1], [.5, 3.2], [1.3, 4], [2.7, 7.2], [2.3, 7.2], [1, 4.6], [0, 4.4]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
  return new THREE.LatheGeometry(pr, 6);
}
function crownGeo() {
  const b = new Builder(), n = 12, R = [];
  for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, top = k % 2 ? 2.6 : 5.2, r1 = k % 2 ? 3.7 : 4.3; R.push([V(Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4), V(Math.cos(a) * r1, top, Math.sin(a) * r1)]); }
  for (let k = 0; k < n; k++) b.quad(R[k][0], R[k + 1][0], R[k + 1][1], R[k][1], 0xffffff);
  return b.geometry();
}
function sparkGeo() {
  const b = new Builder();
  b.quad(V(-3.4, 0, 0), V(0, -.42, 0), V(3.4, 0, 0), V(0, .42, 0), 0xffffff); b.quad(V(0, -3.4, .01), V(.42, 0, .01), V(0, 3.4, .01), V(-.42, 0, .01), 0xffffff); return b.geometry();
}

DW.models.boat = function () {
  const g = new THREE.Group(), rock = new THREE.Group(); g.add(rock);
  const b = new Builder(), S = dinghySections(), last = S.length - 1, top = S[0].length - 1;

  /* planked shell: oxblood below the waterline, varnished wood, a cream sheer strake */
  const AF = boost(C.antifoul, 1.5), AFD = boost(C.antifoulDark, 1.5);
  loft(b, S, [AFD, AF, AFD, AF, boost(C.plankA, 1.3), boost(C.plankB, 1.3), boost(C.cream, 1.5)], { lap: .95, lapCol: C.plankShade, lapScale: function (i) { return Math.max(.25, Math.min(1, S[i].bw / 12)); } });
  /* inner skin */
  const Sin = S.map(function (sec) { return sec.map(function (p, j) { const q = p.clone().addScaledVector(secNormal(sec, j), -1.3); q.z = Math.max(0, q.z); if (j === top) q.y = p.y; return q; }); });
  loft(b, Sin.map(function (q) { return [q[0], q[2], q[5], q[7]]; }), [C.plankShade, C.plankA, C.plankB]);
  /* transom */
  b.poly(S[0].concat(S[0].slice(1).reverse().map(mz)), C.plankA);
  const tr = S[0].map(function (p) { return V(p.x - .5, p.y, p.z * .82); }); tr[top].y -= 2.2; tr[0].y += 1.8;
  b.poly(tr.concat(tr.slice(1).reverse().map(mz)).map(function (p) { return V(p.x - .4, p.y, p.z); }), C.plankB);
  /* gunwale, keel and stem */
  rail(b, S.map(function (s) { return s[top]; }), -1.9, 1.7, -.5, 1.5, C.rail, 0x6e452a);
  rail(b, S.map(function (s) { return s[top - 1].clone().addScaledVector(secNormal(s, top - 1), .95); }), -.2, .9, -.55, .55, C.rail);   // rubbing strake
  const kp = [];
  for (let i = 0; i <= last; i++) kp.push([S[i][0].x, S[i][0].y, i === 0 ? 3 : 2.1]);
  for (let j = 1; j <= top; j++) kp.push([S[last][j].x, S[last][j].y, 1.9]);
  kp.push([S[last][top].x + 1.4, S[last][top].y + 4.2, 1.5]);
  slab(b, kp, 1.25, C.rail);

  /* cargo boards (the gold sits on these), stern sheets, mast thwart, foredeck */
  const DY = 9, xs = [-50, -42, -32, -22, -12, -2, 5];
  for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < 5; k++) {
    const f0 = -1 + k * .4 + .02, f1 = f0 + .36, w0 = sideZ(Sin, xs[i], DY), w1 = sideZ(Sin, xs[i + 1], DY);
    b.quad(V(xs[i], DY, f0 * w0), V(xs[i + 1], DY, f0 * w1), V(xs[i + 1], DY, f1 * w1), V(xs[i], DY, f1 * w0), k % 2 ? C.deckWoodB : C.deckWood);
  }
  const strip = function (x0, x1, y, h, hSide) {
    const w0 = sideZ(Sin, x0, y), w1 = sideZ(Sin, x1, y);
    b.quad(V(x0, y, -w0), V(x1, y, -w1), V(x1, y, w1), V(x0, y, w0), h);
    b.quad(V(x0, y, -w0), V(x0, y - 1.6, -w0), V(x0, y - 1.6, w0), V(x0, y, w0), hSide); b.quad(V(x1, y, -w1), V(x1, y - 1.6, -w1), V(x1, y - 1.6, w1), V(x1, y, w1), hSide);
  };
  strip(-63.5, -52, 10.5, C.plankB, C.plankShade); strip(9.5, 18.5, 10, C.plankB, C.plankShade);
  for (let i = 7; i < last; i++) { const a = Sin[i][top], c = Sin[i + 1][top]; b.quad(V(a.x, a.y - .6, a.z), V(c.x, c.y - .6, c.z), V(c.x, c.y - .6, -c.z), V(a.x, a.y - .6, -a.z), i % 2 ? C.deckWood : C.deckWoodB); }

  /* rudder and tiller */
  const tx = S[0][top].x;
  b.prism([[tx + 1.2, 16, .9], [tx - 2.2, 16, .9], [tx - 5.2, 2, .9], [tx - 6.6, -8, .8], [tx - 5, -13.8, .6], [tx + 1.5, -13.4, .6], [tx + 3.2, -8.4, .9]], C.rail, boost(C.plankShade, 1.35));
  b.rod(V(tx - .5, 16.8, 0), V(tx + 15, 20, 0), .95, .6, 5, C.rail, true);
  b.prism([[tx + 1.6, 9, 1.5], [tx - 1, 9, 1.5], [tx - 1, 11, 1.5], [tx + 1.6, 11, 1.5]], C.iron); b.prism([[tx + 2.6, -2, 1.5], [tx - 1, -2, 1.5], [tx - 1, 0, 1.5], [tx + 2.6, 0, 1.5]], C.iron);

  /* mast, stays, masthead */
  const MX = 14, MT = 70;
  b.geo(new THREE.CylinderGeometry(1.15, 2.1, MT - 8, 6), C.mast, new THREE.Matrix4().makeTranslation(MX, (MT + 8) / 2, 0));
  b.geo(new THREE.CylinderGeometry(2.7, 2.9, 2.2, 6), C.rail, new THREE.Matrix4().makeTranslation(MX, 11.2, 0));
  b.geo(new THREE.CylinderGeometry(1.7, 1.8, 1.4, 6), C.iron, new THREE.Matrix4().makeTranslation(MX, 46, 0));
  b.geo(new THREE.OctahedronGeometry(2.2, 0), P.gold, new THREE.Matrix4().compose(V(MX, MT + 1.8, 0), new THREE.Quaternion(), V(.9, 1.35, .9)));
  const head = S[last][top];
  b.rod(V(MX, MT - 3, 0), V(head.x + .8, head.y + 3.4, 0), .32, .32, 3, P.rope);
  b.rod(V(MX, MT - 3, 0), V(tx + .5, S[0][top].y + .8, 0), .32, .32, 3, P.rope);

  /* coiled rope on the foredeck, with the painter running over the bow */
  const cx = 45.5, cy = lerp(S[7][top].y, S[8][top].y, (cx_(45.5, S[7][top].x, S[8][top].x))) - .4, tilt = new THREE.Matrix4().makeRotationZ(.14);
  [[4.3, 0], [3.7, 1.55], [3.0, 3.0]].forEach(function (r, i) {
    const m = new THREE.Matrix4().makeTranslation(cx, cy + .9 + r[1], 0).multiply(tilt).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationZ(i * .5));
    b.geo(new THREE.TorusGeometry(r[0], 1.15, 4, 8), i === 1 ? 0xc9ae78 : P.rope, m);
  });
  b.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(cx + 3, cy + 1.2, 1.5), V(56, cy + 3.4, 2.2), V(64, head.y + 1.2, 1.9), V(69.5, head.y - 1.5, 2.6), V(70.5, head.y - 9, 2.2)]), 6, .55, 3, false), P.rope);

  /* lantern bracket on the mast */
  const LX = MX + 9.5, LY = 45;
  b.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(MX + 1, 40, 0), V(MX + 5, 44.5, 0), V(MX + 8.6, 47.2, 0), V(LX, LY, 0)]), 6, .5, 3, false), C.iron);
  rock.add(b.mesh());

  const lamp = new THREE.Group(); lamp.position.set(LX, LY, 0); rock.add(lamp);
  const lb = new Builder(), lv = function (pts) { return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 5); };
  lb.geo(lv([[.01, -1], [1.3, -1.6], [2.9, -3], [3.1, -3.6], [2.2, -3.6]]), C.iron); lb.geo(lv([[2.2, -9.6], [3, -9.6], [3, -10.6], [1.6, -11.4], [.01, -11.4]]), C.iron);
  lb.geo(new THREE.TorusGeometry(1, .28, 3, 6), C.iron, new THREE.Matrix4().makeTranslation(0, -.4, 0));
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + .5; lb.rod(V(Math.cos(a) * 2.5, -9.6, Math.sin(a) * 2.5), V(Math.cos(a) * 2.5, -3.6, Math.sin(a) * 2.5), .26, .26, 3, C.iron); }
  lamp.add(lb.mesh());
  const glow = new THREE.Mesh(lv([[.01, -3.7], [2.1, -3.7], [2.5, -6.6], [2.1, -9.5], [.01, -9.5]]), new THREE.MeshStandardMaterial({ color: C.lamp, flatShading: true, roughness: .4, emissive: 0xffb23e, emissiveIntensity: 1.1 })); lamp.add(glow);

  /* the black flag: hinged panels so it can ripple */
  const flag = new THREE.Group(); flag.position.set(MX - 1.2, MT - 12.5, 0); rock.add(flag);
  const FW = [6, 6, 13, 6, 8], FH = [17, 16.6, 16.2, 15.6, 15.2, 14.6], segs = [], BK = 0x23232e;
  let parent = flag, px = 0;
  for (let i = 0; i < FW.length; i++) {
    const fb = new Builder(), w = FW[i], h0 = FH[i] / 2, h1 = FH[i + 1] / 2;
    if (i < FW.length - 1) fb.quad(V(0, h0, 0), V(-w, h1, 0), V(-w, -h1, 0), V(0, -h0, 0), BK);
    else { fb.quad(V(0, h0, 0), V(-w, h1 + .4, 0), V(-w + 3.6, 0, 0), V(0, 0, 0), BK); fb.quad(V(0, -h0, 0), V(-w, -h1 - .4, 0), V(-w + 3.6, 0, 0), V(0, 0, 0), BK); }
    if (i === 2) for (const s of [1, -1]) {      // skull and crossbones, on both faces
      const z1 = s * .16, z2 = s * .3, z3 = s * .44, c = -6.5, W = P.white;
      for (const a of [.6, -.6]) { const ca = Math.cos(a), sa = Math.sin(a), q = function (u, v) { return V(c + u * ca - v * sa, -.6 + u * sa + v * ca, z1); }; fb.quad(q(-5.6, -.7), q(5.6, -.7), q(5.6, .7), q(-5.6, .7), W); fb.quad(q(-6.3, -1.2), q(-5, -1.2), q(-5, 1.2), q(-6.3, 1.2), W); fb.quad(q(6.3, -1.2), q(5, -1.2), q(5, 1.2), q(6.3, 1.2), W); }
      const sk = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + Math.PI / 8; sk.push(V(c + Math.cos(a) * 3.5, 1.3 + Math.sin(a) * 3.3, z2)); } fb.poly(sk, W);
      fb.quad(V(c - 2, -1.4, z2), V(c + 2, -1.4, z2), V(c + 1.7, -3.6, z2), V(c - 1.7, -3.6, z2), W);
      fb.quad(V(c - 2.3, .4, z3), V(c - .6, .4, z3), V(c - .6, 2, z3), V(c - 2.3, 2, z3), BK); fb.quad(V(c + 2.3, .4, z3), V(c + .6, .4, z3), V(c + .6, 2, z3), V(c + 2.3, 2, z3), BK);
      fb.tri(V(c, -.2, z3), V(c - .6, -1.3, z3), V(c + .6, -1.3, z3), BK);
    }
    const m = fb.mesh(); m.position.x = px; parent.add(m); segs.push(m); parent = m; px = -w;
  }

  /* ---------- the loot ---------- */
  const goldM = new THREE.MeshStandardMaterial({ color: 0xffd23f, flatShading: true, roughness: .34, metalness: .35, emissive: 0xb86a00, emissiveIntensity: .5, side: THREE.DoubleSide });
  const heapM = new THREE.MeshStandardMaterial({ color: 0xf7ad1e, flatShading: true, roughness: .45, metalness: .3, emissive: 0xa85a00, emissiveIntensity: .5 });
  const pile = new THREE.Group(); pile.position.set(-22, DY, 0); rock.add(pile);
  const rnd = K.rng(77);
  const dg = new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), dp = dg.attributes.position;
  for (let i = 0; i < dp.count; i++) dp.setY(i, 1 - Math.pow(Math.min(1, Math.hypot(dp.getX(i), dp.getZ(i))), 1.4));     // a heap, not a dome
  const dome = new THREE.Mesh(K.jitter(dg, .085, rnd), heapM); dome.castShadow = true; dome.receiveShadow = true; pile.add(dome);
  const pieces = [], cg = coinGeo(), ig = ingotGeo(), og = new THREE.OctahedronGeometry(2.6, 0), Y = V(0, 1, 0);
  function piece(geo, mat, thr, th, ph, lift, tiltAmt, fixed) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; pile.add(m);
    const ax = V(rnd() - .5, rnd() - .5, rnd() - .5).normalize();
    pieces.push({ m: m, thr: thr, th: th, ph: ph, lift: lift || 0, q: new THREE.Quaternion().setFromAxisAngle(ax, (rnd() - .5) * 2 * (tiltAmt == null ? .5 : tiltAmt)), fixed: fixed || null, s: -1 });
    return m;
  }
  const NC = 20;
  for (let i = 0; i < NC; i++) { const k = (i * 7) % NC; piece(cg, goldM, 1 + Math.floor(i * 14 / NC), i * 2.4 + .7, Math.acos(1 - (k + .5) / NC * .93), .2, i % 5 === 3 ? 1.3 : .45); }
  piece(ig, goldM, 3, 1.1, 1.2, .2, .25); piece(ig, goldM, 5, 2.5, 1.05, .2, .25); piece(ig, goldM, 8, .2, .85, .2, .3); piece(ig, goldM, 11, 4.4, 1.15, .2, .3);
  piece(og, K.gemMat(P.ruby), 4, 1.9, .75, 1.2, 1); piece(og, K.gemMat(), 7, .9, .55, 1.2, 1); piece(og, K.gemMat(P.ruby), 12, 2.9, .5, 1.2, 1); piece(og, K.gemMat(), 13, .1, 1.2, 1.2, 1);
  piece(gobletGeo(), goldM, 6, 1.35, .62, -.6, .28);
  piece(crownGeo(), goldM, 10, 0, 0, -.5, .16);
  /* the spill: coins on the rail and sliding down the side, a chain over the gunwale */
  const fx = function (geo, mat, thr, x, y, z, rx, rz) { const m = piece(geo, mat, thr, 0, 0, 0, 0, V(x, y, z)); m.rotation.set(rx, 0, rz); return m; };
  fx(cg, goldM, 11, -6, 4.9, 20.7, .25, .1); fx(cg, goldM, 12, 5, 4.9, 20.9, -.2, -.3); fx(cg, goldM, 12, 1, 4.6, -20.6, .2, .2);
  fx(cg, goldM, 13, -1, 1.0, 22.6, 1.45, .3); fx(cg, goldM, 14, 9, -3.6, 22.9, 1.5, -.5); fx(cg, goldM, 14, -9, 4.8, -20.7, -.2, .1); fx(cg, goldM, 14, -13, 5.6, 19.8, .5, .6);
  const chain = fx(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-3, 5, 13), V(-2.4, 5.4, 18.5), V(-2, 4.6, 22.4), V(-1.6, -1, 23.2), V(-1.2, -6, 22.9)]), 7, .62, 3, false), goldM, 12, 6, 0, 0, 0, 0);
  const pend = new THREE.Mesh(og, K.gemMat(P.ruby)); pend.position.set(-1.2, -8, 23); pend.scale.set(.8, 1.1, .6); pend.castShadow = true; chain.add(pend);
  /* glints */
  const sg = sparkGeo(), sm = new THREE.MeshBasicMaterial({ color: 0xfffbe0, toneMapped: false, side: THREE.DoubleSide }), sparks = [];
  [[.4, .3, 1], [1.5, .8, 3], [2.6, .6, 5], [.9, 1.15, 8], [2.1, 1.1, 10], [3.6, .35, 12]].forEach(function (d, i) { const m = new THREE.Mesh(sg, sm); pile.add(m); sparks.push({ m: m, th: d[0], ph: d[1], thr: d[2], k: i }); });

  let cur = -1, lastT = null, shown = -1;
  const nrm = V(0, 0, 0), qn = new THREE.Quaternion();
  function layout() {
    const f = Math.min(1, cur / 14), k = Math.min(1, cur), a = (8 + 17 * Math.pow(f, .75)) * k, c = (5 + 11 * Math.pow(f, .75)) * k, h = (3 + 23 * Math.pow(f, .85)) * k;
    pile.visible = cur > .01; dome.scale.set(Math.max(a, .01), Math.max(h, .01), Math.max(c, .01));
    for (const p of pieces) {
      const s = smooth(cur - (p.thr - 1)); p.m.visible = s > .01; if (!p.m.visible) continue;
      if (p.fixed) { p.m.position.copy(p.fixed); p.m.scale.setScalar(s); continue; }
      const sp = Math.sin(p.ph), gr = 1.4 * Math.pow(sp, .4) * h, x = a * sp * Math.cos(p.th), y = h * (1 - Math.pow(sp, 1.4)), z = c * sp * Math.sin(p.th);
      nrm.set(Math.cos(p.th) * gr / a, 1, Math.sin(p.th) * gr / c).normalize(); qn.setFromUnitVectors(Y, nrm);
      p.m.position.set(x * .97 + nrm.x * p.lift, y * .97 + nrm.y * p.lift, z * .97 + nrm.z * p.lift); p.m.quaternion.copy(qn).multiply(p.q); p.m.scale.setScalar(s);
    }
    for (const p of sparks) { const sp = Math.sin(p.ph); p.m.position.set(a * sp * Math.cos(p.th) * 1.02, h * (1 - Math.pow(sp, 1.4)) * 1.02 + 1.5, c * Math.abs(sp * Math.sin(p.th)) * 1.02 + 2.5); }
    shown = cur;
  }
  function update(t, s) {
    s = s || {}; const target = Math.max(0, Math.min(14, +s.loot || 0)), flash = Math.max(0, Math.min(1, +s.flash || 0));
    const dt = lastT == null ? 1e9 : t - lastT; lastT = t;
    if (cur < 0 || dt < 0 || dt > .5) cur = target; else cur += (target - cur) * Math.min(1, dt * 9);
    if (Math.abs(cur - target) < .004) cur = target;
    if (cur !== shown) layout();
    goldM.emissiveIntensity = .5 + 1.6 * flash; heapM.emissiveIntensity = .5 + 1.6 * flash; pile.scale.setScalar(1 + .07 * flash);
    for (const p of sparks) { const w = Math.pow(Math.max(0, Math.sin(t * 2.6 + p.k * 2.1)), 8), on = cur >= p.thr ? 1 : 0; p.m.scale.setScalar(on * Math.max(w, flash) * (1 + .5 * flash) + .0001); p.m.rotation.z = t * .7 + p.k; }
    /* the boat rides the swell; flag and lantern answer */
    rock.rotation.z = Math.sin(t * 1.25) * .028; rock.rotation.x = Math.sin(t * .9 + 1) * .022; rock.position.y = Math.sin(t * 1.6 + .5) * .7;
    flag.rotation.y = Math.sin(t * 2.3) * .12;
    for (let i = 1; i < segs.length; i++) { segs[i].rotation.y = Math.sin(t * 6.2 - i * 1.25) * (.34 + i * .1); segs[i].rotation.z = Math.sin(t * 4.1 - i * .9) * .035 - .012; }
    lamp.rotation.z = Math.sin(t * 1.25 + .6) * .12; glow.material.emissiveIntensity = 1.05 + Math.sin(t * 9) * .08 + Math.sin(t * 23) * .05;
  }
  update(0, {});
  return { group: g, update: update };
};

/* =====================================================================================
   The coast guard patrol boat (built bow toward +X, then turned to face -X)
   ===================================================================================== */
function patrolSections() {
  const us = [0, .08, .17, .27, .38, .5, .61, .71, .8, .87, .93, .975, 1], S = [];
  for (const u of us) {
    const bw = 23 * (u > .38 ? 1 - Math.pow((u - .38) / .62, 2.1) : 1 - .08 * Math.pow((.38 - u) / .38, 2));
    const yk = -11 + (u > .5 ? 14 * Math.pow((u - .5) / .5, 2.2) : 0), ys = 15 + 9 * Math.pow(u, 2.5);
    const yc = Math.min(ys - 3, -2.5 + 14 * Math.pow(Math.max(0, u - .3) / .7, 2)), zc = bw * .84, x0 = -74 + 146 * u, lean = 9 * smooth((u - .55) / .45);
    const sp = Math.min(1, bw / 8), z1 = zc + 1.1 * sp, y1 = yc + .35, sec = [], X = function (y) { return x0 + lean * (y - yk) / (ys - yk); };
    sec.push(V(X(yk), yk, 0), V(X(yc), yc, zc), V(X(y1), y1, z1));
    for (const f of [.1, .6, .78, 1]) { const y = lerp(y1, ys, f); sec.push(V(X(y), y, lerp(z1, bw, Math.pow(f, .8)))); }
    sec.bw = bw; sec.u = u; S.push(sec);
  }
  return S;
}
/* pixel-font lettering laid onto the hull side. side: +1 or -1 (which side of the hull) */
function hullText(b, S, str, xa, yTop, px, side, h) {
  const w = K.textW(str, px); let cx = 0;
  const put = function (c0, c1, r) {
    const xl = side > 0 ? xa + c0 * px : xa + w - c0 * px, xr = side > 0 ? xa + c1 * px : xa + w - c1 * px, y0 = yTop - r * px, y1 = y0 - px;
    const pt = function (x, y) { return V(x, y, side * (sideZ(S, x, y) + .45)); };
    b.quad(pt(xl, y0), pt(xr, y0), pt(xr, y1), pt(xl, y1), h);
  };
  for (const ch of str) {
    const gl = K.glyph(ch); if (!gl) { cx += 4; continue; }
    for (let r = 0; r < 7; r++) { let c = 0; while (c < 5) { if (gl[r][c] !== '1') { c++; continue; } let e = c; while (e < 5 && gl[r][e] === '1') e++; put(cx + c, cx + e, r); c = e; } }
    cx += 6;
  }
}

DW.models.police = function () {
  const g = new THREE.Group(), rock = new THREE.Group(), flip = new THREE.Group(); g.add(rock); rock.add(flip); flip.rotation.y = Math.PI;
  const b = new Builder(), S = patrolSections(), last = S.length - 1, top = S[0].length - 1, WH = boost(P.police, 1.7), BL = boost(P.policeBlue, 1.25), RD = boost(0xd9534a, 1.5), RDD = boost(0xc2463f, 1.5);

  loft(b, S, [function (i) { return i % 2 ? RD : RDD; }, RDD, C.navy, WH, BL, WH]);
  b.poly(S[0].concat(S[0].slice(1).reverse().map(mz)), C.cabinShade);
  slab(b, S.map(function (s, i) { return [s[0].x, s[0].y, i > last - 2 ? .8 : 1.4]; }).slice(0, last + 1), 1, C.hullRedDark);
  /* deck with a little camber, and the rubber collar around the sheer */
  for (let i = 0; i < last; i++) {
    const a = S[i][top], c = S[i + 1][top], ya = a.y - .4, yc = c.y - .4, h = i % 2 ? C.deck : C.deckDark;
    b.quad(V(a.x, ya, a.z), V(c.x, yc, c.z), V(c.x, yc + 1.1, 0), V(a.x, ya + 1.1, 0), h); b.quad(V(a.x, ya, -a.z), V(c.x, yc, -c.z), V(c.x, yc + 1.1, 0), V(a.x, ya + 1.1, 0), h);
  }
  rail(b, S.map(function (s) { return s[top]; }), -1.2, 2.3, -2.6, .9, C.navy, C.navyLight);
  /* livery: POLICE in pixel letters and the forward-leaning slashes */
  for (const side of [1, -1]) {
    hullText(b, S, 'POLICE', -52, 8.1, 1, side, BL);
    const slash = function (x0, wd, h) {
      const ys = [3.4, 7, 10.6, 13.6, 16.2];
      for (let k = 0; k < ys.length - 1; k++) {
        const pt = function (x, y) { return V(x + (y - 3.4) * .55, y, side * (sideZ(S, x + (y - 3.4) * .55, y) + .55)); };
        b.quad(pt(x0, ys[k]), pt(x0 + wd, ys[k]), pt(x0 + wd, ys[k + 1]), pt(x0, ys[k + 1]), h);
      }
    };
    slash(7, 7.5, BL); slash(16.2, 2.6, P.red);
  }

  /* trunk cabin and wheelhouse */
  b.prism([[28, 16.5, 11], [57, 18.6, 6.5], [55.5, 24.2, 5.4], [30, 27.6, 9.6]], WH, C.cabinShade);
  b.prism([[-27, 15, 14.6], [31, 15, 14.6], [31, 25.2, 14.6], [-27.6, 25.2, 14.6]], WH);
  b.prism([[-27.6, 25.2, 14.6], [31, 25.2, 14.6], [35.6, 36.6, 12.4], [-25, 36.6, 12.4]], WH);
  b.prism([[-28, 24.4, 15.1], [31.6, 24.4, 15.1], [31.9, 25.8, 15.1], [-28.2, 25.8, 15.1]], BL);           // belt line
  b.prism([[-28, 36.6, 13.6], [38.4, 36.6, 13.6], [40, 37.7, 13], [37.6, 39.4, 12.4], [-25.5, 39.4, 12.4], [-29.2, 38, 13.2]], BL, BL);   // roof with a brow
  /* aft deck: engine box and a bench locker */
  b.prism([[-64, 15, 9.5], [-44, 15, 9.5], [-44.6, 20.4, 9], [-49, 22.6, 8.4], [-60, 22.6, 8.4], [-63.4, 20.4, 9]], WH, C.cabinShade);
  b.prism([[-58.5, 22.6, 6.5], [-50.5, 22.6, 6.5], [-51, 23.6, 6], [-58, 23.6, 6]], C.navy);
  b.geo(new THREE.LatheGeometry([[.01, -4.2], [2.3, -4.2], [3, -3.2], [3, 3.2], [2.3, 4.2], [.01, 4.2]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 7), C.lifeRing, new THREE.Matrix4().makeTranslation(-36, 19.4, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
  b.prism([[-38.6, 15, 3.4], [-33.4, 15, 3.4], [-34, 17.4, 3.4], [-38, 17.4, 3.4]], P.steelDark);
  /* outboards */
  for (const z of [7.5, -7.5]) {
    b.prism([[-73, 9, 3.3], [-81.5, 10, 3.3], [-84.6, 15.5, 2.9], [-83.4, 22.4, 2.3], [-76.5, 24, 2.3], [-72.6, 20, 3]], C.navy, C.navyLight, z);
    b.prism([[-74.4, 16.4, 3.5], [-83.6, 17.4, 3.1], [-83.5, 19, 3], [-74.2, 18, 3.4]], WH, null, z);
    b.prism([[-73.5, 13, 2.6], [-73.5, 18, 2.6], [-70.5, 18, 2.6], [-70.5, 13, 2.6]], P.steelDark, null, z);
    b.prism([[-76.2, 10, 1.5], [-81.4, 10, 1.5], [-80.6, -8.4, 1.1], [-77.2, -8.4, 1.1]], P.steel, null, z);
    b.prism([[-74.6, -2.6, 2.9], [-84, -2.2, 2.4], [-84, -3.2, 2.4], [-74.6, -3.6, 2.9]], P.steelDark, null, z);
    b.prism([[-73.6, -9.6, .6], [-76, -8, 1.7], [-82.6, -8.2, 1.7], [-84.2, -10.4, 1.2], [-82.6, -12.6, 1.5], [-76, -12.6, 1.5]], P.steel, null, z);
    b.prism([[-77, -12.4, .45], [-81.6, -12.4, .45], [-82.4, -17, .3], [-80.6, -17, .3]], P.steelDark, null, z);
  }
  /* bow rail */
  const rp = []; for (let i = 6; i <= last - 1; i++) { const p = S[i][top]; rp.push(V(p.x - 1, p.y + 7.2, Math.max(.8, p.z - 2.4))); }
  const tip = S[last][top], path = rp.concat([V(tip.x - 2.5, tip.y + 7.6, 0)]).concat(rp.slice().reverse().map(mz));
  b.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 18, .55, 3, false), P.steel);
  for (const i of [0, 2, 4]) for (const s of [1, -1]) { const p = rp[i]; b.rod(V(p.x, p.y - 7.4, p.z * s), V(p.x, p.y, p.z * s), .45, .45, 3, P.steel); }
  b.rod(V(tip.x - 2.5, tip.y - .4, 0), V(tip.x - 2.5, tip.y + 7.6, 0), .45, .45, 3, P.steel);
  /* radar mast: an A-frame aft on the roof, a whip aerial, a small dome */
  const RY = 39.4;
  for (const s of [1, -1]) { b.rod(V(-23, RY, 9 * s), V(-15, RY + 13, 4.6 * s), .9, .7, 4, WH); b.rod(V(-9, RY, 9 * s), V(-13.5, RY + 13, 4.6 * s), .8, .6, 4, WH); }
  b.prism([[-18, RY + 12.6, 6], [-10.5, RY + 12.6, 6], [-11.5, RY + 14.2, 5.4], [-17, RY + 14.2, 5.4]], WH, C.cabinShade);
  b.rod(V(-14.2, RY + 14.2, 0), V(-14.2, RY + 17, 0), 1.3, .9, 6, P.steelDark, true);
  b.rod(V(-17, RY + 14, -4.4), V(-25, RY + 39, -4.4), .42, .16, 3, C.iron);
  b.rod(V(-11.5, RY + 14, 4.4), V(-11.5, RY + 21, 4.4), .35, .35, 3, C.iron); b.geo(new THREE.OctahedronGeometry(1, 0), P.red, new THREE.Matrix4().makeTranslation(-11.5, RY + 21.6, 4.4));
  b.geo(new THREE.LatheGeometry([[.01, 4.6], [1.6, 4.2], [2.9, 2.8], [3.2, .9], [2.8, 0]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 7), WH, new THREE.Matrix4().makeTranslation(1, RY, -5));
  /* light bar base, searchlight, life rings */
  b.prism([[9, RY, 3], [29, RY, 3], [28.4, RY + 1.5, 2.7], [9.6, RY + 1.5, 2.7]], C.iron);
  b.prism([[18.2, RY + 1.5, 2.5], [19.8, RY + 1.5, 2.5], [19.6, RY + 4.4, 2], [18.4, RY + 4.4, 2]], P.steel);
  b.rod(V(34, RY, 7.5), V(34, RY + 2.2, 7.5), .6, .6, 4, P.steelDark); b.geo(new THREE.CylinderGeometry(1.9, 1.3, 3, 6), P.steel, new THREE.Matrix4().makeTranslation(34.6, RY + 3.4, 7.5).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)));
  for (const s of [1, -1]) b.geo(new THREE.TorusGeometry(3.3, 1.15, 4, 10), C.lifeRing, new THREE.Matrix4().makeTranslation(-20.5, 30.6, s * 14.2));
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; b.geo(new THREE.BoxGeometry(1.5, 2.7, 2.7), P.white, new THREE.Matrix4().makeTranslation(-20.5 + Math.cos(a) * 3.3, 30.6 + Math.sin(a) * 3.3, s * 14.2).multiply(new THREE.Matrix4().makeRotationZ(a + Math.PI / 2))); }
  flip.add(b.mesh());

  /* glass */
  const gb = new Builder(), wz = function (y) { return y <= 25.2 ? 14.6 : lerp(14.6, 12.4, (y - 25.2) / 11.4); }, fx = function (y) { return 31 + (y - 25.2) / 11.4 * 4.6; };
  const Y0 = 27.2, Y1 = 34.8;
  for (const s of [1, -1]) {
    [[-13.5, .5], [3, 15.5], [18, 29.4]].forEach(function (r, k) {
      const sh = k === 2 ? 1 : 0, q = function (x, y) { return V(x + (sh && x > 20 ? (fx(y) - fx(Y0)) : 0), y, s * (wz(y) + .4)); };
      gb.quad(q(r[0], Y0), q(r[1], Y0), q(r[1], Y1), q(r[0], Y1), P.glass);
      const hq = function (x, y) { return V(x, y, s * (wz(y) + .55)); };
      gb.quad(hq(r[0] + 2.5, Y0), hq(r[0] + 5, Y0), hq(r[0] + 9.5, Y1), hq(r[0] + 7, Y1), C.glassHi);
    });
    const f = function (z, y) { return V(fx(y) + .45, y, s * z * wz(y) / 14.6); };
    gb.quad(f(.9, Y0), f(12.4, Y0), f(12.4, Y1), f(.9, Y1), P.glass);
    gb.quad(V(35, 20.4, s * 7.4), V(48, 21.3, s * 5.6), V(47.6, 23.6, s * 5.3), V(35, 24.4, s * 7.1), P.glass);        // trunk cabin ports
  }
  gb.quad(V(-27.9, 17, -5), V(-27.9, 17, 5), V(-26.6, 34.5, 5), V(-26.6, 34.5, -5), P.glass);                               // aft door
  const glass = gb.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .25, metalness: .35, side: THREE.DoubleSide })); glass.castShadow = false; flip.add(glass);

  /* the lights */
  const lens = function (c, x0, x1) {
    const lb = new Builder(); lb.prism([[x0, RY + 1.5, 2.6], [x1, RY + 1.5, 2.6], [x1 - .9, RY + 4.9, 1.9], [x0 + .9, RY + 4.9, 1.9]], 0xffffff);
    const m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: .3, emissive: c, emissiveIntensity: .12 }), mesh = new THREE.Mesh(lb.geometry(), m); flip.add(mesh);
    const hm = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .36, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), hm); halo.position.set((x0 + x1) / 2, RY + 3.4, 0); flip.add(halo);
    const core = new THREE.Mesh(halo.geometry, hm); core.scale.setScalar(.55); halo.add(core);
    const flare = new THREE.Mesh(sparkGeo(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide })); flare.scale.setScalar(.42); halo.add(flare);
    return { m: m, halo: halo };
  };
  const red = lens(P.red, 19.9, 28), blue = lens(BL, 10, 18.1);
  /* radar scanner */
  const radar = new THREE.Group(); radar.position.set(-14.2, RY + 17, 0); flip.add(radar);
  const rb = new Builder(); rb.prism([[-7.5, 0, 1.1], [7.5, 0, 1.1], [7, 2, .8], [-7, 2, .8]], P.white, C.cabinShade); radar.add(rb.mesh());
  /* propellers */
  const props = [];
  for (const z of [7.5, -7.5]) {
    const pg = new THREE.Group(); pg.position.set(-85, -10.4, z); flip.add(pg); const pb = new Builder();
    for (let k = 0; k < 3; k++) { pb.M = new THREE.Matrix4().makeRotationX(k * Math.PI * 2 / 3); pb.quad(V(0, .4, -.5), V(.9, 3.6, -1.5), V(-.3, 4, .6), V(-.9, .5, .5), P.steelDark); }
    pb.M = null; pb.geo(new THREE.ConeGeometry(1, 2.4, 5), P.steel, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-.6, 0, 0));
    pg.add(pb.mesh()); props.push(pg);
  }

  function update(t, s) {
    const on = s && s.on ? 1 : 0, p = (t * 1.6) % 1, strobe = Math.floor(p * 8) % 2 === 0;
    const r = on && p < .5 && strobe ? 1 : 0, bl = on && p >= .5 && strobe ? 1 : 0;
    red.m.emissiveIntensity = r ? 2.6 : .12; blue.m.emissiveIntensity = bl ? 2.8 : .12;
    red.halo.visible = !!r; blue.halo.visible = !!bl; red.halo.scale.setScalar(6.2); blue.halo.scale.setScalar(6.2);
    radar.rotation.y = t * 2.4;
    for (const pg of props) pg.rotation.x = t * (on ? 26 : 5);
    rock.rotation.z = Math.sin(t * 1.1 + 2) * .022; rock.rotation.x = Math.sin(t * .85) * .02; rock.position.y = Math.sin(t * 1.45 + 1.3) * .8;
  }
  update(0, {});
  return { group: g, update: update };
};
})();
