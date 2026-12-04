/* Dead Weight loot: coin, gem, bar (a stack of three ingots) and the treasure chest.
   Each DW.models.<name>() returns { group, update(t) } with the origin at the centre of the model.
   Everything is cut by hand from triangles (see Geo below) so every facet can carry its own tone of gold:
   the colour blocking is in the vertex colours, the sparkle is in the flat shading. Geometry is built once and shared. */
(function () {
'use strict';
const K = DW.K, P = K.PAL, PI = Math.PI;

/* ---------- colours ---------- */
/* K.goldMat reads a little olive under the grey-teal environment map (metalness .45), so loot uses its own gold:
   less metal, warmer glow, and four hand-picked tones painted per facet. */
const G = { hi: 0xffea78, lite: 0xffd83a, gold: 0xffc21f, deep: 0xf79f0c, dark: 0xd97a06 };
const BR = { hi: 0xffd070, lite: 0xeeaa3c, mid: 0xcf8424, dark: 0x9a5a14 };            // brass trim on the chest
const WD = { a: 0xb5623a, b: 0x9c4f2e, dark: 0x6e351f, end: 0x87432a, in: 0x4a2216 };                 // warm red-brown planks
const LN = { a: 0xc7305a, b: 0xa82249, dark: 0x7d1838 };                               // crimson velvet lining
const GEM = { pale: 0xe2ffff, mid: 0x86f3fa, deep: P.gem };   // all three sit well above the water colour

let _gold = null, _matte = null, _glint = null;
function goldMat() {
  return _gold || (_gold = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .38, metalness: .08, envMapIntensity: .5,
    emissive: 0xd07800, emissiveIntensity: .4, side: THREE.DoubleSide }));
}
function matteMat() {
  return _matte || (_matte = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .8, metalness: 0, side: THREE.DoubleSide }));
}
function glintMat() { return _glint || (_glint = new THREE.MeshBasicMaterial({ color: 0xffffff })); }

/* ---------- a tiny triangle builder with a colour per facet ---------- */
const CC = {};
function col(h) { return CC[h] || (CC[h] = new THREE.Color(h).multiplyScalar(GAIN)); }
const GAIN = 1.4;   // vertex colours may exceed 1: this lifts loot above the scenery under the same sun
function Geo() { this.p = []; this.c = []; }
Geo.prototype.tri = function (a, b, c, h) {
  if (this.out) {   // keep the facet facing away from a point inside the solid (needed by single-sided materials)
    const o = this.out, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * (a[0] - o[0]) + (uz * vx - ux * vz) * (a[1] - o[1]) + (ux * vy - uy * vx) * (a[2] - o[2]);
    if (d < 0) { const s = b; b = c; c = s; }
  }
  const k = col(h); this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); this.c.push(k.r, k.g, k.b, k.r, k.g, k.b, k.r, k.g, k.b); return this;
};
Geo.prototype.quad = function (a, b, c, d, h) { return this.tri(a, b, c, h).tri(a, c, d, h); };
/* join two loops of equal length. h: one colour, or an array cycled per segment */
Geo.prototype.loft = function (A, B, h, open) {
  const n = A.length, m = open ? n - 1 : n;
  for (let i = 0; i < m; i++) { const j = (i + 1) % n; this.quad(A[i], A[j], B[j], B[i], Array.isArray(h) ? h[i % h.length] : h); }
  return this;
};
Geo.prototype.fan = function (L, c, h, open) {
  const n = L.length, m = open ? n - 1 : n;
  for (let i = 0; i < m; i++) this.tri(c, L[i], L[(i + 1) % n], Array.isArray(h) ? h[i % h.length] : h);
  return this;
};
Geo.prototype.poly = function (L, h) { for (let i = 1; i < L.length - 1; i++) this.tri(L[0], L[i], L[i + 1], h); return this; };
/* a closed box-like solid between two loops, capped at both ends */
Geo.prototype.prism = function (A, B, h, hCap) { return this.loft(A, B, h).poly(A, hCap || h).poly(B, hCap || h); };
Geo.prototype.add = function (g, m) {
  const v = new THREE.Vector3();
  for (let i = 0; i < g.p.length; i += 3) { v.set(g.p[i], g.p[i + 1], g.p[i + 2]); if (m) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z); }
  for (let i = 0; i < g.c.length; i++) this.c.push(g.c[i]);
  return this;
};
Geo.prototype.build = function () {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
};
function xf(px, py, pz, rx, ry, rz, s) {
  return new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(s || 1, s || 1, s || 1));
}
function ringXY(r, z, n, ph) { const o = []; for (let i = 0; i < n; i++) { const a = (ph || 0) + i * 2 * PI / n; o.push([Math.cos(a) * r, Math.sin(a) * r, z]); } return o; }
function ringXZ(r, y, n, ph) { const o = []; for (let i = 0; i < n; i++) { const a = (ph || 0) + i * 2 * PI / n; o.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return o; }
function rect(y, hx, hz, cx, cz) { cx = cx || 0; cz = cz || 0; return [[cx - hx, y, cz - hz], [cx + hx, y, cz - hz], [cx + hx, y, cz + hz], [cx - hx, y, cz + hz]]; }
/* loot casts shadows but does not receive them: it is small, its form is in the facet tones, and it should stay bright in the shade */
function mesh(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = false; return m; }

const cache = {};
function once(k, f) { return cache[k] || (cache[k] = f()); }

/* a four-point glint that lives in the picture plane and twinkles */
function glintGeo() {
  return once('glint', function () {
    const g = new Geo(), L = [];
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, r = i % 2 ? .16 : (i % 4 ? .62 : 1); L.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
    g.fan(L, [0, 0, 0], 0xffffff); return g.build();
  });
}
function glint(x, y, z, size) {
  const m = new THREE.Mesh(glintGeo(), glintMat()); m.position.set(x, y, z); m.userData.size = size; m.scale.setScalar(.001); m.rotation.z = .2; return m;
}
function twinkle(m, t, speed, phase) {
  const w = Math.sin(t * speed + phase), s = w > 0 ? Math.pow(w, 6) : 0;
  m.scale.setScalar(Math.max(.001, s * m.userData.size)); m.rotation.z = .2 + t * .6;
}

/* =====================================================================================================
   COIN: 22 across, 5 thick. Raised rim, sunk field, a faceted compass star struck on both faces, reeded edge.
   ===================================================================================================== */
function coinGeo() {
  return once('coin', function () {
    const g = new Geo(), n = 20, f = 1.25, R = 11;
    for (const s of [1, -1]) {
      const A = ringXY(8.1, f * s, n), B = ringXY(8.9, 2.5 * s, n), C = ringXY(10.3, 2.5 * s, n), D = ringXY(R, 1.7 * s, n);
      g.fan(A, [0, 0, f * s], G.deep);            // sunk field
      g.loft(A, B, G.gold);                       // inner slope of the rim
      g.loft(B, C, G.lite);                       // the rim's flat crest catches the light
      g.loft(C, D, G.gold);                       // outer chamfer
      /* compass star: eight facets rising to a point */
      const S = [];
      for (let i = 0; i < 8; i++) { const a = PI / 2 + i * PI / 4, r = i % 2 ? 2.7 : (i % 4 ? 5.6 : 6.9); S.push([Math.cos(a) * r, Math.sin(a) * r, (f + .05) * s]); }
      g.fan(S, [0, 0, (f + 1.25) * s], [G.hi, G.gold]);
      /* four pips between the star's arms */
      for (let i = 0; i < 4; i++) {
        const a = PI / 4 + i * PI / 2, cx = Math.cos(a) * 5.9, cy = Math.sin(a) * 5.9, d = .95;
        g.fan([[cx + d, cy, f * s], [cx, cy + d, f * s], [cx - d, cy, f * s], [cx, cy - d, f * s]], [cx, cy, (f + .7) * s], [G.lite, G.hi]);
      }
    }
    g.loft(ringXY(R, 1.7, n), ringXY(R, -1.7, n), [G.deep, G.gold]);   // reeded edge
    return g.build();
  });
}
DW.models.coin = function () {
  const group = new THREE.Group(), spin = new THREE.Group(); group.add(spin);
  spin.add(mesh(coinGeo(), goldMat()));
  const gl = glint(-6.5, 7.5, 6, 6.5); group.add(gl);
  return { group: group, update: function (t) {
    const a = t * 2.6; spin.rotation.y = a;
    const face = Math.abs(Math.cos(a)); gl.scale.setScalar(Math.max(.001, Math.pow(face, 10) * gl.userData.size)); gl.rotation.z = .2 + Math.sin(a) * .5;
  } };
};

/* =====================================================================================================
   GEM: a brilliant cut. Flat table, a crown of sixteen facets, a thin girdle and a long pointed pavilion.
   Three tints of K.gemMat so neighbouring facets never match.
   ===================================================================================================== */
function gemParts() {
  return once('gem', function () {
    const pale = new Geo(), mid = new Geo(), deep = new Geo(), n = 8; pale.out = mid.out = deep.out = [0, 0, 0];
    const yT = 9.5, yG = 4.3, yg = 3.1, yM = -4.6, yC = -16.5;
    const T = ringXZ(6.9, yT, n, 0), Gu = ringXZ(12, yG, n, PI / n), Gl = ringXZ(12, yg, n, PI / n), M = ringXZ(8.1, yM, n, 0), cu = [0, yC, 0];
    pale.poly(T, GEM.pale);                                           // table
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      (i % 2 ? pale : mid).tri(T[i], Gu[i], T[j], 0xffffff);          // crown facets hanging from the table edge
      (i % 2 ? mid : deep).tri(Gu[i], Gu[j], T[j], 0xffffff);         // crown facets standing on the girdle
      deep.quad(Gu[i], Gu[j], Gl[j], Gl[i], 0xffffff);                // girdle
      (i % 2 ? deep : mid).tri(Gl[i], M[j], M[i], 0xffffff);          // upper pavilion
      (i % 2 ? mid : pale).tri(Gl[i], Gl[j], M[j], 0xffffff);
      (i % 2 ? mid : deep).tri(M[i], M[j], cu, 0xffffff);             // lower pavilion down to the culet
    }
    const all = new Geo().add(pale).add(mid).add(deep);
    return { pale: pale.build(), mid: mid.build(), deep: deep.build(), all: all.build(), tris: all.p.length / 9 };
  });
}
function gemMesh(parent) {
  const g = gemParts();
  parent.add(mesh(g.pale, K.gemMat(GEM.pale))); parent.add(mesh(g.mid, K.gemMat(GEM.mid))); parent.add(mesh(g.deep, K.gemMat(GEM.deep)));
}
DW.models.gem = function () {
  const group = new THREE.Group(), tilt = new THREE.Group(), spin = new THREE.Group(); group.add(tilt); tilt.add(spin); tilt.rotation.z = -.1;
  gemMesh(spin);
  const g1 = glint(-7.5, 9.5, 13, 7), g2 = glint(8.5, 2, 13, 4.5); group.add(g1); group.add(g2);
  return { group: group, update: function (t) { spin.rotation.y = t * .9; twinkle(g1, t, 2.1, 0); twinkle(g2, t, 2.1, 2.3); } };
};

/* =====================================================================================================
   BAR: three cast ingots, two below and one on top, 42 x 15 x 20. Sloped sides, a bright chamfer,
   a sunk panel on top with a struck lozenge and two pips.
   ===================================================================================================== */
function ingot(g) {
  const h = 7.3, r0 = rect(0, 20.6, 4.9), r1 = rect(.9, 20.8, 5.0), r2 = rect(h - .8, 17.9, 3.5), r3 = rect(h, 17.3, 3.0), r4 = rect(h, 15.9, 1.9), r5 = rect(h - .7, 15.4, 1.5);
  g.poly(r0, G.dark);
  g.loft(r0, r1, G.dark);                                  // the foot
  const rm = rect(3.3, 19.9, 4.55);
  g.loft(r1, rm, [G.gold, G.deep, G.gold, G.deep]);        // sloped sides in two facets: long faces brighter than the ends
  g.loft(rm, r2, [G.lite, G.gold, G.lite, G.gold]);
  for (const s of [1, -1]) {                               // a struck lozenge and two pips on each long face
    const at = function (x, y, o) { const k = (y - .9) / (h - 1.7); return [x, y, s * (5.0 - k * 1.5 + (y > 3.3 ? .12 : 0) + (o || 0))]; };
    g.fan([at(3.4, 3.6), at(0, 5.4), at(-3.4, 3.6), at(0, 1.8)], at(0, 3.6, .75), [G.hi, G.hi, G.deep, G.deep]);
    for (const cx of [-9.5, 9.5]) g.fan([at(cx + 1.2, 3.6), at(cx, 4.8), at(cx - 1.2, 3.6), at(cx, 2.4)], at(cx, 3.6, .6), [G.hi, G.hi, G.deep, G.deep]);
  }
  g.loft(r2, r3, G.hi);                                    // chamfer
  g.loft(r3, r4, G.lite);                                  // top frame
  g.loft(r4, r5, G.deep);                                  // walls of the stamp
  g.poly(r5, G.gold);
  const y = h - .7, yt = h + .05;
  g.fan([[4.2, y, 0], [0, y, 1.3], [-4.2, y, 0], [0, y, -1.3]], [0, yt, 0], [G.hi, G.lite]);
  for (const cx of [-10.2, 10.2]) g.fan([[cx + 1.4, y, 0], [cx, y, 1], [cx - 1.4, y, 0], [cx, y, -1]], [cx, yt - .15, 0], [G.lite, G.hi]);
  return g;
}
function barGeo() {
  return once('bar', function () {
    const one = ingot(new Geo()), g = new Geo();
    g.add(one, xf(0, -7.3, 5.05)); g.add(one, xf(0, -7.3, -5.05)); g.add(one, xf(0, 0, 0));
    return g.build();
  });
}
DW.models.bar = function () {
  const group = new THREE.Group(), sway = new THREE.Group(); group.add(sway);
  sway.add(mesh(barGeo(), goldMat()));
  const gl = glint(-13, 8.5, 12, 7); group.add(gl);
  return { group: group, update: function (t) { sway.rotation.y = -.62 + Math.sin(t * .9) * .3; sway.rotation.z = Math.sin(t * .9 + 1) * .03; twinkle(gl, t, 1.7, .6); } };
};

/* =====================================================================================================
   CHEST: 48 wide, about 38 tall with the lid standing open, base at y = -19.
   Flared plank body on a dark plinth, brass rim, straps, corner irons and a shield lock; a barrel lid
   lined in crimson; a heap of coins, a diamond and a ruby inside, and two coins spilled on the sand.
   ===================================================================================================== */
function smallCoin(r) {
  const g = new Geo(), n = 8, A = ringXY(r * .7, .55, n), B = ringXY(r, .55, n), C = ringXY(r, -.55, n);
  g.fan(A, [0, 0, .55], G.deep); g.loft(A, B, G.hi); g.loft(B, C, [G.gold, G.deep]); g.poly(C, G.gold);
  return g;
}
function chestParts() {
  return once('chest', function () {
    const wood = new Geo(), gold = new Geo(), rnd = K.rng(11);
    const yB = -19, yP = -15.8, yR = -1.6;                      // base, top of plinth, top of rim
    const HX = 24.2, HZ = 12.3;                                  // rim half-size
    /* body half-size at height y (it flares a little toward the top) */
    function bx(y) { return 22.4 + (y - yP) / (yR - yP) * 1.2; }
    function bz(y) { return 10.7 + (y - yP) / (yR - yP) * 1.0; }
    function body(y, out) { return rect(y, bx(y) + (out || 0), bz(y) + (out || 0)); }

    /* plinth */
    const p0 = rect(yB, 24, 12.2), p1 = rect(yP - .9, 24, 12.2), p2 = rect(yP, 22.9, 11.2);
    wood.poly(p0, WD.dark).loft(p0, p1, WD.dark).loft(p1, p2, WD.b);
    /* three planks a side, each a slightly different tone, with a dark seam between */
    const ys = [yP, -11.4, -6.8, -4.6];
    for (let i = 0; i < 3; i++) {
      const a = body(ys[i] + (i ? .25 : 0)), b = body(ys[i + 1] - (i < 2 ? .25 : 0));
      wood.loft(a, b, i === 1 ? [WD.b, WD.end, WD.b, WD.end] : [WD.a, WD.b, WD.a, WD.b]);
      if (i < 2) wood.loft(b, body(ys[i + 1] + .25, -.01), WD.dark);
    }
    /* brass rim */
    const r0 = body(-4.6), r1 = rect(-4.0, HX, HZ), r2 = rect(yR - .5, HX, HZ), r3 = rect(yR, HX - .5, HZ - .5), r4 = rect(yR, HX - 2.4, HZ - 2.4), r5 = rect(-7, HX - 2.6, HZ - 2.6);
    gold.loft(r0, r1, BR.dark).loft(r1, r2, [BR.mid, BR.dark, BR.lite, BR.dark]).loft(r2, r3, BR.hi).loft(r3, r4, BR.lite);
    wood.loft(r4, r5, WD.in);
    /* straps on the front and back, and corner irons, standing proud of the planks */
    function strap(x0, w, front) {
      const s = front ? 1 : -1, A = [], B = [], ya = yP - .9, yb = -4.0;
      const za = 12.2, zb = bz(yb);
      A.push([x0 - w, ya, s * (za - .6)], [x0 + w, ya, s * (za - .6)], [x0 + w, ya, s * (za + .75)], [x0 - w, ya, s * (za + .75)]);
      const ym = yP + .2, zm = bz(ym);
      const Mi = [[x0 - w, ym, s * (zm - .6)], [x0 + w, ym, s * (zm - .6)], [x0 + w, ym, s * (zm + .8)], [x0 - w, ym, s * (zm + .8)]];
      B.push([x0 - w, yb, s * (zb - .6)], [x0 + w, yb, s * (zb - .6)], [x0 + w, yb, s * (zb + .8)], [x0 - w, yb, s * (zb + .8)]);
      const lo = rect(yB, w, .7, x0, s * (za + .05));
      gold.loft(lo, A, [BR.dark, BR.dark, BR.mid, BR.dark]).loft(A, Mi, [BR.dark, BR.dark, BR.lite, BR.dark]).loft(Mi, B, [BR.dark, BR.dark, BR.mid, BR.dark]);
      if (front) for (const ry of [-13.2, -8.2]) {           // rivets
        const z = bz(ry) + .8, d = 1.05;
        gold.fan([[x0 + d, ry, z], [x0, ry + d, z], [x0 - d, ry, z], [x0, ry - d, z]], [x0, ry, z + .8], [BR.hi, BR.lite, BR.mid, BR.lite]);
      }
    }
    for (const x0 of [-13.5, 13.5]) { strap(x0, 2.2, true); strap(x0, 2.2, false); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {      // corner irons
      const w = 2.0;
      function cr(y, hx, hz) { return rect(y, w, w, sx * (hx + .7 - w), sz * (hz + .7 - w)); }
      const c0 = cr(yB, 24, 12.2), c1 = cr(yP - .9, 24, 12.2), c2 = cr(yP + .2, bx(yP + .2), bz(yP + .2)), c3 = cr(-4.0, bx(-4), bz(-4));
      gold.loft(c0, c1, BR.mid).loft(c1, c2, BR.lite).loft(c2, c3, sz > 0 ? [BR.dark, BR.mid, BR.lite, BR.mid] : BR.dark);
    }
    /* shield lock with a dark keyhole */
    (function () {
      const zf = HZ + 1.5, zb = HZ - .4, S = [[-4.3, -.9], [4.3, -.9], [4.3, -7.6], [0, -11.6], [-4.3, -7.6]];
      const F = S.map(function (p) { return [p[0] * .82, p[1] * .86 - .8, zf]; }), Bk = S.map(function (p) { return [p[0], p[1], zb]; }), Mid = S.map(function (p) { return [p[0], p[1], zf - .6]; });
      gold.loft(Bk, Mid, BR.mid).loft(Mid, F, [BR.hi, BR.lite, BR.mid, BR.mid, BR.lite]).poly(F, BR.lite);
      const k = ringXY(1.25, zf + .08, 6, PI / 6).map(function (p) { return [p[0], p[1] - 4.6, p[2]]; });
      wood.poly(k, WD.in).quad([-.55, -5, zf + .08], [.55, -5, zf + .08], [1.0, -8.2, zf + .08], [-1.0, -8.2, zf + .08], WD.in);
    })();

    /* ----- the lid: built closed, then swung open about the hinge at the back of the rim ----- */
    const TH = 114 * PI / 180, fy = Math.sin(TH), fz = Math.cos(TH), ny = Math.cos(TH), nz = -Math.sin(TH), hy = yR + .1, hz = -HZ;
    function L(x, u, v) { return [x, hy + v * fy + u * ny, hz + v * fz + u * nz]; }
    const RZ = HZ, LH = 8.6, TK = 1.7, NS = 7, XO = HX, XI = HX - TK;
    function arc(off, k) { const a = PI * k / NS; return [(LH + off) * Math.sin(a), RZ + (RZ + off) * Math.cos(a)]; }   // [u, v]
    const plank = [WD.a, WD.b, WD.a, WD.dark, WD.a, WD.b, WD.a], velvet = [LN.b, LN.a, LN.b, LN.a, LN.b, LN.a, LN.b];
    for (let k = 0; k < NS; k++) {
      const o0 = arc(0, k), o1 = arc(0, k + 1), i0 = arc(-TK, k), i1 = arc(-TK, k + 1);
      wood.quad(L(-XO, o0[0], o0[1]), L(XO, o0[0], o0[1]), L(XO, o1[0], o1[1]), L(-XO, o1[0], o1[1]), plank[k]);         // outside planks
      wood.quad(L(-XI, i0[0], i0[1]), L(XI, i0[0], i0[1]), L(XI, i1[0], i1[1]), L(-XI, i1[0], i1[1]), velvet[k]);        // lining
      for (const s of [-1, 1]) {
        wood.tri(L(s * XO, 0, RZ), L(s * XO, o0[0], o0[1]), L(s * XO, o1[0], o1[1]), k % 2 ? WD.b : WD.dark);             // end walls outside
        wood.tri(L(s * XI, 0, RZ), L(s * XI, i0[0], i0[1]), L(s * XI, i1[0], i1[1]), LN.dark);                           // end walls inside
      }
      /* straps over the lid, and a brass edge at each end */
      const b0 = arc(.75, k), b1 = arc(.75, k + 1);
      for (const x0 of [-13.5, 13.5]) {
        const xa = x0 - 2.2, xb = x0 + 2.2;
        gold.quad(L(xa, b0[0], b0[1]), L(xb, b0[0], b0[1]), L(xb, b1[0], b1[1]), L(xa, b1[0], b1[1]), k % 2 ? BR.mid : BR.lite);
        gold.quad(L(xa, o0[0], o0[1]), L(xa, b0[0], b0[1]), L(xa, b1[0], b1[1]), L(xa, o1[0], o1[1]), BR.dark);
        gold.quad(L(xb, o0[0], o0[1]), L(xb, b0[0], b0[1]), L(xb, b1[0], b1[1]), L(xb, o1[0], o1[1]), BR.dark);
      }
      for (const s of [-1, 1]) {
        const xa = s * (XO - 2.6), xb = s * (XO + .5);
        gold.quad(L(xa, b0[0], b0[1]), L(xb, b0[0], b0[1]), L(xb, b1[0], b1[1]), L(xa, b1[0], b1[1]), k % 2 ? BR.mid : BR.lite);
        gold.quad(L(xa, o0[0], o0[1]), L(xa, b0[0], b0[1]), L(xa, b1[0], b1[1]), L(xa, o1[0], o1[1]), BR.dark);
        gold.tri(L(xb, 0, RZ), L(xb, b0[0], b0[1]), L(xb, b1[0], b1[1]), BR.mid);
      }
    }
    /* the brass frame round the mouth of the lid: this is the face the player sees */
    const D2 = 2 * RZ;
    gold.quad(L(-XO - .5, 0, D2 + .75), L(XO + .5, 0, D2 + .75), L(XI, 0, D2 - TK), L(-XI, 0, D2 - TK), BR.hi);
    gold.quad(L(-XO - .5, 0, -.75), L(XO + .5, 0, -.75), L(XI, 0, TK), L(-XI, 0, TK), BR.mid);
    for (const s of [-1, 1]) gold.quad(L(s * (XO + .5), 0, -.75), L(s * (XO + .5), 0, D2 + .75), L(s * XI, 0, D2 - TK), L(s * XI, 0, TK), BR.lite);
    /* hasp on the lid's front edge */
    (function () {
      const A = [L(-2.7, 2.2, D2 + .2), L(2.7, 2.2, D2 + .2), L(2.7, 2.2, D2 + 1.5), L(-2.7, 2.2, D2 + 1.5)];
      const B = [L(-2.7, -2.2, D2 + .2), L(2.7, -2.2, D2 + .2), L(2.7, -2.2, D2 + 1.5), L(-2.7, -2.2, D2 + 1.5)];
      const C = [L(-1.3, -5.2, D2 + .5), L(1.3, -5.2, D2 + .5), L(1.3, -5.2, D2 + 1.3), L(-1.3, -5.2, D2 + 1.3)];
      gold.poly(A, BR.hi).loft(A, B, [BR.hi, BR.lite, BR.hi, BR.lite]).loft(B, C, [BR.hi, BR.lite, BR.hi, BR.lite]).poly(C, BR.hi);
    })();

    /* ----- treasure: a faceted mound of gold, loose coins on top ----- */
    const ix = HX - 2.6, iz = HZ - 2.6, tone = [G.gold, G.deep, G.lite, G.deep, G.gold, G.dark, G.lite, G.deep];
    function heap(y, s, j) {
      const o = [], pts = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      for (const p of pts) { const d = (p[0] && p[1]) ? .86 : 1; o.push([p[0] * ix * s * d + (rnd() - .5) * j, y + (rnd() - .5) * j, p[1] * iz * s * d + (rnd() - .5) * j * .6]); }
      return o;
    }
    const h0 = heap(-5.5, 1, 0); for (const p of h0) { p[0] = Math.sign(p[0]) * (Math.abs(p[0]) > 1 ? ix : 0); p[2] = Math.sign(p[2]) * (Math.abs(p[2]) > 1 ? iz : 0); }
    const h1 = heap(-.2, .78, 1.6), h2 = heap(3.6, .42, 1.4);
    gold.loft(h0, h1, tone).loft(h1, h2, [G.lite, G.gold, G.deep, G.gold, G.deep, G.dark, G.deep, G.gold]).fan(h2, [1, 5.6, .5], [G.hi, G.lite, G.gold, G.deep]);
    const c = smallCoin(4.4);
    const coins = [
      [-15.5, .9, 5.2, -.9, .3, .2], [-8.5, 3.2, 5.4, -1.15, -.2, .1], [-1.5, 5.4, 4.6, -.75, .35, 0], [6.5, 5.0, 5.6, -1.2, -.3, -.2], [14.5, 2.0, 5.6, -.85, .15, .3],
      [-12, 4.6, -1.5, -.4, .5, 0], [-3.5, 7.6, -1.2, -.2, -.35, .1], [12.5, 5.6, -2, -.35, -.5, 0], [19, .4, 2.5, -1.3, .9, 0],
      [-19.5, -.2, 1, -1.25, -.8, 0], [2, 1.2, 8.6, -1.05, 0, .15], [-6, .2, 8.4, -.95, .4, -.1]
    ];
    for (const q of coins) gold.add(c, xf(q[0], q[1], q[2], q[3], q[4], q[5]));
    /* spilled on the sand */
    gold.add(c, xf(28.6, yB + .6, 9.5, -PI / 2, 0, 0));
    gold.add(c, xf(-27.8, yB + 2.6, 10.5, -1.0, .5, .1));
    gold.add(c, xf(-23, yB + .6, 15.5, -PI / 2, 0, 0));
    return { wood: wood.build(), gold: gold.build(), tris: (wood.p.length + gold.p.length) / 9 };
  });
}
DW.models.chest = function () {
  const group = new THREE.Group(), parts = chestParts();
  group.add(mesh(parts.wood, matteMat())); group.add(mesh(parts.gold, goldMat()));
  /* the diamond and a ruby, bedded in the gold */
  const dia = new THREE.Group(); gemMesh(dia); dia.position.set(5.5, 9.8, .8); dia.rotation.set(.25, .4, -.42); dia.scale.setScalar(.52); group.add(dia);
  const ruby = mesh(gemParts().all, K.gemMat(P.ruby)); ruby.position.set(-9.5, 7.4, 1.6); ruby.rotation.set(.5, .2, .5); ruby.scale.setScalar(.36); group.add(ruby);
  const g1 = glint(1.5, 13.5, 14, 6), g2 = glint(-15, 5, 14, 4.5), g3 = glint(15.5, 6.5, 14, 4); group.add(g1); group.add(g2); group.add(g3);
  return { group: group, update: function (t) { twinkle(g1, t, 1.9, 0); twinkle(g2, t, 1.9, 2.1); twinkle(g3, t, 1.9, 4.2); dia.rotation.y = .4 + Math.sin(t * 1.3) * .12; } };
};

})();
