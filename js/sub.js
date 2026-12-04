/* Dead Weight, submarine level: the thief's mini-sub, the treasure ship seen from below, a loot crate and a depth charge.
   DW.models.sub()          -> { group, update(t, s) }   s = { tanks: 0..1, load: 0..8, grab: 0..1 (optional, arm reach) }
   DW.models.cargoShip()    -> { group, update(t) }
   DW.models.crate()        -> { group }
   DW.models.depthCharge()  -> { group, update(t) }
   Axes: X right, Y up, +Z toward the camera. Units are game pixels. */
(function () {
'use strict';
const K = DW.K, P = K.PAL, PI = Math.PI;
const C = {
  navy: 0x23405f, navyLite: 0x2e5278, hullRed: 0xd9583f, hullRedDark: 0xb24331, deck: 0xdcb884, cabin: 0xf4efe2,
  tankDark: 0x143049, tankLite: 0x8ff4ff, iron: 0x47525f, ironDark: 0x333c47, brass: 0xe9a93a, charge: 0x2f3947, chargeLite: 0x46556a,
  hazard: 0xffc62e, lamp: 0xfff2a8, magnet: 0xf0413f, glassTint: 0xcdf6ff, woodLite: 0xc98a52
};
const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const lerp = function (a, b, t) { return a + (b - a) * t; };
const sm = function (a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const VC = function () { return K.mat(0xffffff, { vertexColors: true }); };
const VC2 = function () { return K.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }); };

/* ---------- geometry helpers ---------- */
/* collects coloured triangles; every triangle is wound to face away from a reference point inside the shape */
function Soup() {
  const Pp = [], Cc = [], col = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  return {
    count: function () { return Pp.length / 9; },
    tri: function (p, q, r, hex, ref) {
      a.fromArray(p); b.fromArray(q); c.fromArray(r);
      n.subVectors(b, a).cross(m.subVectors(c, a)); if (n.lengthSq() < 1e-8) return;
      if (ref) { m.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(c.fromArray(ref)); if (n.dot(m) < 0) { const t = q; q = r; r = t; } }
      col.set(hex); Pp.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]); for (let i = 0; i < 3; i++) Cc.push(col.r, col.g, col.b);
    },
    quad: function (p, q, r, s, hex, ref) { this.tri(p, q, r, hex, ref); this.tri(p, r, s, hex, ref); },
    geo: function () {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.computeVertexNormals(); return g;
    }
  };
}
/* a body lofted through rings set along X. ring: {x, y, z, r | rt, rb, rz, c}. n sides. o: {e: superellipse power, cap0, cap1, zs} */
function loft(rings, n, o) {
  o = o || {}; const e = o.e || 1, S = o.soup || Soup();
  const sp = function (v) { return Math.sign(v) * Math.pow(Math.abs(v), e); };
  const R = rings.map(function (r) {
    const rt = r.rt == null ? r.r : r.rt, rb = r.rb == null ? r.r : r.rb, rz = r.rz == null ? r.r * (o.zs || 1) : r.rz, y = r.y || 0, z = r.z || 0, pts = [];
    for (let k = 0; k < n; k++) { const a = (k + .5) / n * PI * 2, cs = Math.cos(a), sn = Math.sin(a); pts.push([r.x, y + (cs >= 0 ? rt : rb) * sp(cs), z + rz * sp(sn)]); }
    return { pts: pts, c: [r.x, y + (rt - rb) * .3, z], col: r.c };
  });
  for (let i = 0; i < R.length - 1; i++) {
    const A = R[i], B = R[i + 1], ref = [(A.c[0] + B.c[0]) / 2, (A.c[1] + B.c[1]) / 2, (A.c[2] + B.c[2]) / 2];
    for (let k = 0; k < n; k++) { const k2 = (k + 1) % n, hex = o.col ? o.col(i, k) : A.col; S.quad(A.pts[k], B.pts[k], B.pts[k2], A.pts[k2], hex, ref); }
  }
  const mid = R[Math.floor(R.length / 2)].c;
  if (o.cap0) { const A = R[0]; for (let k = 0; k < n; k++) S.tri(A.c, A.pts[k], A.pts[(k + 1) % n], o.cap0 === true ? A.col : o.cap0, mid); }
  if (o.cap1) { const A = R[R.length - 1]; for (let k = 0; k < n; k++) S.tri(A.c, A.pts[k], A.pts[(k + 1) % n], o.cap1 === true ? R[R.length - 2].col : o.cap1, mid); }
  return o.soup ? S : S.geo();
}
/* a flat plate cut from an outline [[x,y],...], th thick, centred on Z, with a small chamfer */
function plate(pts, th, bevel) {
  const s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); s.closePath();
  const b = bevel || 0, g = new THREE.ExtrudeGeometry(s, { depth: th - b * 2, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(th - b * 2) / 2); return g;
}
function tube(pts, r, radial, segs, closed) {
  const c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2] || 0); }), !!closed, 'catmullrom', .5);
  return new THREE.TubeGeometry(c, segs || pts.length * 2, r, radial || 5, !!closed);
}
/* a tapered limb standing on the origin, pointing up +Y */
function limb(rBot, rTop, len, sides) { const g = new THREE.CylinderGeometry(rTop, rBot, len, sides || 6); g.translate(0, len / 2, 0); return g; }
/* a paddle-shaped propeller blade: root on the origin, tip along +Y, pitched about its own length */
function bladeGeo(len, wid, th, pitch) {
  const s = new THREE.Shape(); s.moveTo(-wid * .16, 0);
  s.quadraticCurveTo(-wid * .78, len * .5, -wid * .34, len * .9); s.quadraticCurveTo(wid * .05, len * 1.08, wid * .46, len * .84); s.quadraticCurveTo(wid * .7, len * .4, wid * .16, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 3 }); g.translate(0, 0, -th / 2); g.rotateY(PI / 2 - pitch); return g;
}
/* a rope net bag hanging from an oval rim at the origin. Built at full size; scale the mesh to slacken it. */
function netBag(rx, rz, depth, strands, rr) {
  const grp = new THREE.Group(), rope = K.mat(P.rope), ropeDark = K.mat(0xb89a5e);
  const prof = function (v) { return [Math.pow(Math.cos(v * PI / 2), .62), -depth * Math.sin(v * PI / 2)]; };
  for (let d = -1; d <= 1; d += 2) for (let i = 0; i < strands; i++) {
    const pts = []; for (let j = 0; j <= 6; j++) { const v = j / 6 * .985, pr = prof(v), ph = (i + (d > 0 ? 0 : .5)) / strands * PI * 2 + d * v * 1.25; pts.push([rx * pr[0] * Math.cos(ph), pr[1], rz * pr[0] * Math.sin(ph)]); }
    grp.add(new THREE.Mesh(tube(pts, rr, 3, 5), rope));
  }
  const rim = []; for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; rim.push([rx * Math.cos(a), 0, rz * Math.sin(a)]); }
  grp.add(new THREE.Mesh(tube(rim, rr * 1.7, 3, 12, true), ropeDark));
  const knot = new THREE.Mesh(new THREE.OctahedronGeometry(rr * 2.6, 0), ropeDark); knot.position.y = -depth; grp.add(knot);
  return K.bake(grp);
}

/* ---------- crate ---------- */
let CRATE = null, MINI = null;
function crateGeo() {
  if (CRATE) return CRATE;
  const g = new THREE.Group(), box = function (w, h, d, col, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), K.mat(col)); m.position.set(x || 0, y || 0, z || 0); g.add(m); return m; };
  box(26, 12.5, 26, C.woodLite, 0, -5.25, 0);            // lower planks
  box(26, 6.5, 26, 0xdba668, 0, 8.25, 0);          // upper plank, above the gap
  box(29, 3.4, 29, 0x8a5631, 0, -12.8, 0); box(29, 3.4, 29, 0x96603a, 0, 12.8, 0);   // base and lid rims
  for (let i = 0; i < 4; i++) box(4, 22.4, 4, 0x8a5631, (i & 1 ? 1 : -1) * 12.5, 0, (i & 2 ? 1 : -1) * 12.5);   // corner posts
  /* metal corner protectors: three triangular leaves wrapped round each corner, standing a little proud */
  const S = Soup(), h = 15.1, L = 6.6, d = .65;
  for (let i = 0; i < 8; i++) {
    const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1], A = [h * s[0], h * s[1], h * s[2]], T = [], U = [];
    for (let a = 0; a < 3; a++) { const p = A.slice(); p[a] -= L * s[a]; T.push(p); }
    for (let a = 0; a < 3; a++) {                    // leaf on the face whose normal is axis a
      const b = (a + 1) % 3, c = (a + 2) % 3, ref = [A[0] - s[0] * 4, A[1] - s[1] * 4, A[2] - s[2] * 4];
      S.tri(A, T[b], T[c], a === 1 ? 0xb9c4ce : P.steel, ref);
      const pb = T[b].slice(), pc = T[c].slice(); pb[a] -= d * s[a]; pc[a] -= d * s[a];
      S.quad(T[b], T[c], pc, pb, P.steelDark, ref);
    }
    U.length = 0;
  }
  const wood = K.bake(g).geometry, caps = S.geo();
  const all = K.bake((function () { const r = new THREE.Group(); r.add(new THREE.Mesh(wood, K.bakedMat())); r.add(new THREE.Mesh(caps, K.bakedMat())); return r; })()).geometry;
  const gold = new THREE.BoxGeometry(25, 5.4, 25); gold.translate(0, 2.4, 0);
  CRATE = { body: all, gold: gold, tris: all.attributes.position.count / 3 + 12 };
  return CRATE;
}
function crateMesh() {
  const c = crateGeo(), g = new THREE.Group(), b = new THREE.Mesh(c.body, K.bakedMat()), au = new THREE.Mesh(c.gold, K.mat(P.gold, { roughness: .4, metalness: .2, emissive: 0xc27a00, emissiveIntensity: .6 }));
  b.castShadow = b.receiveShadow = au.castShadow = au.receiveShadow = true; g.add(b); g.add(au); return g;
}
/* a one-mesh crate for piles in nets and on decks */
function miniGeo() {
  if (MINI) return MINI;
  const g = new THREE.Group(), box = function (w, h, d, col, y) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), K.mat(col)); m.position.y = y; g.add(m); };
  box(10.4, 5.6, 10.4, C.woodLite, -2.6); box(9.6, 2.2, 9.6, P.gold, 1.2); box(11, 3.2, 11, P.woodDark, 3.8);
  return (MINI = K.bake(g).geometry);
}
function miniCrate(scale) { const m = new THREE.Mesh(miniGeo(), K.bakedMat()); m.castShadow = m.receiveShadow = true; if (scale) m.scale.setScalar(scale); return m; }

DW.models.crate = function () { return { group: crateMesh() }; };

/* ---------- depth charge ---------- */
DW.models.depthCharge = function () {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const B = C.charge, L = C.chargeLite, Y = C.hazard, I = C.ironDark, H = 0x8996a3;
  /* barrel lofted along X then stood upright: chimes, two rolled hoops, a hazard band round the belly */
  const rings = [
    { x: -11, r: 6.4, c: I }, { x: -9.4, r: 7.7, c: B }, { x: -5, r: 9.3, c: H }, { x: -3.4, r: 10.1, c: Y },
    { x: 3.4, r: 10.1, c: H }, { x: 5, r: 9.3, c: L }, { x: 9.4, r: 7.7, c: I }, { x: 11, r: 6.4, c: I }
  ];
  const barrel = K.mesh(loft(rings, 9, { cap0: I, cap1: C.iron }), VC()); barrel.rotation.z = PI / 2; body.add(barrel);
  /* black hazard slashes on the yellow band */
  const sl = Soup(), n = 9, rr = 10.1 * Math.cos(PI / n) + .12;
  for (let i = 0; i < n; i += 1) { if (i % 3 === 2) continue; const a = (i + 1) / n * PI * 2, t = [Math.sin(a), Math.cos(a)], o = [-Math.cos(a) * rr, Math.sin(a) * rr];
    const pt = function (u, y) { return [o[0] + t[0] * u, y, o[1] + t[1] * u]; };
    sl.quad(pt(-2.9, -3.4), pt(-.5, -3.4), pt(2.9, 3.4), pt(.5, 3.4), P.black, null); }
  body.add(K.mesh(sl.geo(), VC2()));
  /* detonator on top: a stepped pistol with a lamp */
  body.add(K.mesh(new THREE.CylinderGeometry(2.7, 3.9, 2.2, 6), K.mat(P.steel, { roughness: .5, metalness: .3 }), 0, 12, 0));
  body.add(K.mesh(new THREE.OctahedronGeometry(2.2, 0), K.mat(0x7a1420), 0, 13.5, 0));
  const on = K.mesh(new THREE.IcosahedronGeometry(2.6, 0), K.mat(P.red, { emissive: 0xff2a2a, emissiveIntensity: 1.6 }), 0, 13.7, 0); on.castShadow = false; body.add(on);
  /* lifting lug */
  const lugG = new THREE.TorusGeometry(3, .85, 3, 5, PI);
  for (let s = -1; s <= 1; s += 2) { const lug = K.mesh(lugG, H, s * 5.2, 10.3, 0); lug.rotation.z = -s * .3; body.add(lug); }
  return { group: g, update: function (t) {
    const ph = (t * 1.7) % 1, lit = ph < .32, k = lit ? 1 - ph / .32 : 0;
    on.scale.setScalar(lit ? 1 + k * .45 : .001);
    body.rotation.z = Math.sin(t * 1.3) * .14; body.rotation.y = t * .5; body.position.y = Math.sin(t * 2.1) * .6;
  } };
};

/* ---------- submarine ---------- */
DW.models.sub = function () {
  const g = new THREE.Group(), rnd = K.rng(11), W = P.white, Bk = P.black, O = P.vest, OD = P.vestDark;
  /* teardrop hull: blunt orange nose, burglar stripes, tapering to the propeller */
  const prof = [[58.5, 0, O], [57, 6.2, O], [53.5, 12, O], [48.5, 16.6, OD], [45.5, 18.6, W], [36.5, 22.6, Bk], [27.5, 25, W], [18.5, 26.2, Bk], [9.5, 26.2, W], [.5, 25.2, Bk],
    [-8.5, 23.5, W], [-17.5, 21.1, Bk], [-26.5, 18, W], [-35.5, 14.2, OD], [-38, 13.1, O], [-47, 8.6, OD], [-54, 5, OD]];
  const hull = K.mesh(loft(prof.map(function (p) { return { x: p[0], rt: p[1], rb: p[1] * .96, rz: p[1] * .92, c: p[2] }; }), 14, { cap1: OD }), VC()); g.add(hull);

  /* cockpit collar, bubble canopy and the thief */
  const cock = new THREE.Group(); cock.position.set(20, 0, 0); cock.scale.x = 1.1; g.add(cock);
  const collar = K.mesh(new THREE.CylinderGeometry(17.6, 20, 7, 12, 1, true), O, 0, 23.5, 0); cock.add(collar);
  const rim = K.mesh(new THREE.TorusGeometry(17.7, 1.5, 4, 12), OD, 0, 27, 0); rim.rotation.x = PI / 2; cock.add(rim);
  const floor = K.mesh(new THREE.CircleGeometry(17.4, 12), 0x2a2f3a, 0, 25.6, 0); floor.rotation.x = -PI / 2; cock.add(floor);
  const glass = new THREE.MeshStandardMaterial({ color: C.glassTint, transparent: true, opacity: .22, roughness: .06, metalness: 0, flatShading: true, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(17.4, 12, 4, 0, PI * 2, 0, PI / 2), glass); dome.position.y = 27; dome.scale.y = 1.2; dome.renderOrder = 2; cock.add(dome);
  const shine = new THREE.Mesh(new THREE.SphereGeometry(17.7, 3, 2, .35, .75, .5, .55), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false }));
  shine.position.y = 27; shine.scale.y = 1.2; shine.renderOrder = 3; cock.add(shine);

  const head = new THREE.Group(); head.position.set(21.5, 37, 0); head.scale.setScalar(1.22); g.add(head);
  head.add(K.mesh(new THREE.IcosahedronGeometry(7.4, 1), P.skin));
  head.add(K.mesh(new THREE.SphereGeometry(7.8, 10, 2, 0, PI * 2, 1.12, .5), P.mask));                      // bandit mask
  head.add(K.mesh(new THREE.SphereGeometry(8, 10, 3, 0, PI * 2, 0, .8), 0x2a2d3a));                        // beanie
  const fold = K.mesh(new THREE.TorusGeometry(6.2, 1.3, 3, 9), 0x41475a, 0, 5.7, 0); fold.rotation.x = PI / 2; head.add(fold);
  for (let s = -1; s <= 1; s += 2) {
    const eye = K.mesh(new THREE.CylinderGeometry(1.9, 1.9, 1, 6).rotateZ(PI / 2), K.mat(W, { emissive: 0xffffff, emissiveIntensity: .55 }), 7.05, 1.7, s * 3); eye.rotation.y = -s * .38; head.add(eye);
    const pu = K.mesh(new THREE.BoxGeometry(.6, 1.5, 1.3), Bk, 7.5, 1.6, s * 2.75); pu.rotation.y = -s * .38; head.add(pu);
  }
  head.add(K.mesh(new THREE.ConeGeometry(1.3, 2.6, 5).rotateZ(-PI / 2), 0xeab98c, 7.9, -1.6, 0));           // nose
  const neck = new THREE.Group();
  neck.add(K.mesh(new THREE.CylinderGeometry(6.2, 7.2, 2.6, 10, 1, true), W, 0, -7.6, 0)); neck.add(K.mesh(new THREE.CylinderGeometry(7.2, 8, 2.6, 10, 1, true), Bk, 0, -10.2, 0));
  head.add(neck);

  /* ballast tanks: one material of their own, so their colour can show how much air they hold */
  const tankMat = new THREE.MeshStandardMaterial({ color: C.tankDark, flatShading: true, roughness: .35, metalness: .1, emissive: 0x3fd8ee, emissiveIntensity: 0 });
  const capRings = function (s) { return [{ x: s * 17, r: 8.3, c: Bk }, { x: s * 19.5, r: 8.3, c: O }, { x: s * 23, r: 7, c: OD }, { x: s * 26.5, r: 4.2, c: OD }, { x: s * 28, r: 0, c: OD }]; };
  const capG = [loft(capRings(1), 9), loft(capRings(-1), 9)], midG = new THREE.CylinderGeometry(7.7, 7.7, 34, 9, 1, true).rotateY(-PI / 18).rotateZ(PI / 2), strapG = new THREE.CylinderGeometry(8.3, 8.3, 2.4, 9, 1, true).rotateY(-PI / 18).rotateZ(PI / 2);
  const pylG = plate([[-12, -4], [-9, 4], [9, 4], [12, -4]], 7, 0);
  for (let s = -1; s <= 1; s += 2) {
    const tk = new THREE.Group(); tk.position.set(2, -11, s * 24.5); g.add(tk);
    tk.add(K.mesh(midG, tankMat)); tk.add(K.mesh(capG[0], VC())); tk.add(K.mesh(capG[1], VC())); tk.add(K.mesh(strapG, Bk, 0, 0, 0));
    const py = K.mesh(pylG, OD, 0, 7, -s * 3); tk.add(py);
  }

  /* tail: ducted propeller carried on four swept fins */
  const finG = plate([[-30, 11], [-46, 21.5], [-57.5, 21.5], [-55.5, 4], [-38, 4]], 2.4, 0);
  for (let i = 0; i < 4; i++) { const f = K.mesh(finG, i % 2 ? O : O); f.rotation.x = i * PI / 2; g.add(f); }
  const duct = K.mesh(new THREE.LatheGeometry([[11.2, -4.5], [13.4, -2], [13.3, 2.5], [12.2, 4.5], [10.9, 3], [11, -2.5], [11.2, -4.5]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 12).rotateZ(PI / 2), K.mat(Bk, { side: THREE.DoubleSide }), -54, 0, 0); g.add(duct);
  const prop = new THREE.Group(); prop.position.set(-56, 0, 0); g.add(prop);
  const bg = bladeGeo(9.6, 6.4, .9, .65), brass = K.mat(C.brass, { roughness: .4, metalness: .45, emissive: 0x7a4a00, emissiveIntensity: .25 });
  for (let i = 0; i < 3; i++) { const b = K.mesh(bg, brass); b.rotation.x = i * PI * 2 / 3; prop.add(b); }
  prop.add(K.mesh(loft([{ x: 2, r: 3.4, c: C.brass }, { x: -1.5, r: 3, c: C.brass }, { x: -4.5, r: 1.6, c: C.brass }, { x: -6, r: 0, c: C.brass }], 6), brass));

  /* bow planes */
  const bowG = plate([[0, 0], [-3, 10], [-10, 10], [-13, 0]], 1.8, 0).rotateX(PI / 2);
  for (let s = -1; s <= 1; s += 2) { const b = K.mesh(bowG, O, 47, -3, s * 15); b.rotation.x = s > 0 ? 0 : PI; b.rotation.y = s * -.12; g.add(b); }

  /* chin headlight with a soft beam */
  const lamp = new THREE.Group(); lamp.position.set(45, -19.5, 0); lamp.rotation.z = -.16; g.add(lamp);
  lamp.add(K.mesh(loft([{ x: -7, r: 2.4, c: OD }, { x: -3, r: 4.6, c: O }, { x: 4, r: 6.2, c: O }, { x: 5, r: 7, c: Bk }, { x: 7, r: 7, c: Bk }], 8, { cap0: OD }), VC()));
  lamp.add(K.mesh(loft([{ x: 6.6, r: 5.8, c: 0xffffff }, { x: 8.6, r: 3.6, c: 0xffffff }, { x: 9.4, r: 0, c: 0xffffff }], 8), K.mat(C.lamp, { emissive: 0xffe27a, emissiveIntensity: 1.3, roughness: .3 })));
  lamp.add(K.mesh(plate([[-6, 0], [-4, 7], [3, 7], [4, 0]], 3.4, 0), Bk, -1, 2.5, 0));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(15, 5.4, 44, 8, 1, true).rotateZ(-PI / 2).translate(29, 0, 0), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: .15, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.renderOrder = 4; lamp.add(beam);

  /* hatch and grabber arm with a horseshoe magnet, for lifting crates off the ships overhead */
  const hatch = K.mesh(new THREE.CylinderGeometry(6.5, 8, 3.4, 8), OD, -21, 20.6, 0); hatch.rotation.z = .2; g.add(hatch);
  const iron = K.mat(C.iron, { roughness: .55, metalness: .25 });
  const hingeG = new THREE.CylinderGeometry(3.6, 3.6, 6.4, 6).rotateX(PI / 2), a1G = limb(3.1, 2.6, 15, 6), a2G = limb(2.6, 2.1, 16, 6);
  const sh = new THREE.Group(); sh.position.set(-21.5, 23.5, 0); sh.scale.setScalar(1.15); g.add(sh);
  sh.add(K.mesh(hingeG, O)); sh.add(K.mesh(a1G, W)); sh.add(K.mesh(new THREE.CylinderGeometry(3.25, 3.25, 3.4, 6), Bk, 0, 8, 0));
  const el = new THREE.Group(); el.position.y = 15; sh.add(el);
  el.add(K.mesh(hingeG, O)).scale.setScalar(.85); el.add(K.mesh(a2G, W)); el.add(K.mesh(new THREE.CylinderGeometry(2.7, 2.7, 3.4, 6), Bk, 0, 8.5, 0));
  const wr = new THREE.Group(); wr.position.y = 16; el.add(wr);
  wr.add(K.mesh(hingeG, iron)).scale.setScalar(.7);
  const U = tube([[-6, 13], [-6, 7.5], [-4.6, 3.4], [0, 1.4], [4.6, 3.4], [6, 7.5], [6, 13]], 2.9, 5, 8);
  wr.add(K.mesh(U, K.mat(C.magnet, { roughness: .5 }), 0, 1.2, 0));
  const tipG = new THREE.CylinderGeometry(3.15, 3.15, 4, 5);
  for (let s = -1; s <= 1; s += 2) wr.add(K.mesh(tipG, K.mat(0xe9eef2, { roughness: .4, metalness: .3 }), s * 6, 16, 0));

  /* cargo net slung under the belly */
  const sling = new THREE.Group(); sling.position.set(0, -24.5, 0); g.add(sling);
  const NRX = 27, NRZ = 19, ND = 34, net = netBag(NRX, NRZ, ND, 6, .68); sling.add(net);
  const pile = new THREE.Group(); sling.add(pile);
  const spots = [[0, 6, 0], [-10.5, 8.5, 3], [10.5, 8, -3], [-1, 16.6, -4], [-11, 19.5, 3], [10, 19, 4], [0, 27, 2], [11, 28.5, -5]], crates = [];
  spots.forEach(function (p) { const c = miniCrate(); c.position.set(p[0], p[1], p[2]); c.rotation.set((rnd() - .5) * .5, rnd() * 3, (rnd() - .5) * .5); c.visible = false; pile.add(c); crates.push(c); });
  /* four short straps from the rim to the hull */
  const strapMat = K.mat(0xb89a5e), straps = [];
  for (let i = 0; i < 4; i++) { const st = K.mesh(new THREE.CylinderGeometry(.7, .7, 1, 4).translate(0, .5, 0), strapMat); sling.add(st); straps.push(st); }

  const cDark = new THREE.Color(C.tankDark), cLite = new THREE.Color(C.tankLite);
  function update(t, s) {
    s = s || {}; const beamK = s.beam == null ? 1 : clamp(s.beam, 0, 1), tanks = clamp(s.tanks == null ? 0 : s.tanks, 0, 1), load = clamp(s.load == null ? 0 : s.load, 0, 8), grab = clamp(s.grab || 0, 0, 1), f = load / 8;
    prop.rotation.x = t * 16; beam.scale.setScalar(beamK > .01 ? beamK * (1 + Math.sin(t * 9) * .03) : .001);
    tankMat.color.copy(cDark).lerp(cLite, tanks); tankMat.emissiveIntensity = tanks * .55;
    head.rotation.y = -.7 + Math.sin(t * .9) * .22; head.rotation.z = Math.sin(t * 1.7) * .04;
    sh.rotation.z = lerp(.55, .12, grab) + Math.sin(t * 1.1) * .04; el.rotation.z = lerp(-1.25, -.3, grab) + Math.sin(t * 1.4 + 1) * .06; wr.rotation.z = lerp(.75, .18, grab) + Math.sin(t * 2.3) * .05;
    /* the net is a shallow sling when empty and a deep, round bag when full */
    const sx = .5 + .5 * Math.sqrt(f), sy = .3 + .7 * Math.pow(f, .8);
    net.scale.set(sx, sy, sx); pile.position.y = -ND * sy;
    for (let i = 0; i < 8; i++) { const k = clamp(load - i, 0, 1); crates[i].visible = k > .02; crates[i].scale.setScalar(.35 + .65 * k); }
    sling.rotation.z = Math.sin(t * 1.6) * (.07 - .04 * f) - .06 * (1 - f); sling.rotation.x = Math.sin(t * 1.1 + 2) * .03;
    for (let i = 0; i < 4; i++) { const x = (i & 1 ? 1 : -1) * NRX * sx * .8, z = (i & 2 ? 1 : -1) * NRZ * sx * .6; straps[i].position.set(x, 0, z); straps[i].scale.y = 5; }
  }
  update(0, {});
  return { group: g, update: update };
};

/* ---------- treasure ship, seen from below ---------- */
DW.models.cargoShip = function () {
  const g = new THREE.Group(), rnd = K.rng(29);
  /* one cross-section of the hull at station x: half-breadths from the deck edge down to the keel */
  function sect(x) {
    const ub = clamp((x + 182) / 104, 0, 1), bow = Math.sin(ub * PI / 2), st = sm(112, 206, x);
    const Bw = Math.max(.01, 42 * Math.pow(bow, .85) * (1 - .32 * st)), Bd = Math.max(.01, 44 * Math.pow(bow, .5) * (1 - .13 * st));
    const D = 64 - 13 * (1 - sm(-182, -158, x)) - 54 * sm(118, 206, x), H = 29 + 15 * Math.pow(1 - ub, 2) + 5 * st;
    const v = Math.max(1 - sm(-176, -70, x), .75 * sm(120, 200, x)), R = Math.min(22, (D - 4) * .6), pts = [];
    pts.push([Bd, H], [lerp(Bw, Bd, 9 / (H + 4)), 5], [Bw, -4]);
    const box = [[Bw, -4 - (D - R - 4) * .5], [Bw, -(D - R)], [Bw - .29 * R, -(D - .29 * R)], [Bw - R, -(D - 1.4)], [0, -D]], fr = [.22, .45, .68, .87, 1];
    for (let j = 0; j < 5; j++) { const f = fr[j], vz = Bw * Math.pow(1 - f, .75), vy = -4 - (D - 4) * f; pts.push([lerp(box[j][0], vz, v), lerp(box[j][1], vy, v)]); }
    return { pts: pts, Bd: Bd, Bw: Bw, D: D, H: H };
  }
  /* raked stem: the bow leans forward as it rises */
  function rake(x, y) { return x - 30 * Math.pow(clamp((y + 64) / 98, 0, 2), 1.25) * (1 - sm(-182, -96, x)) + 9 * clamp((y + 10) / 45, 0, 1) * sm(150, 206, x); }
  const xs = [-182, -177, -170, -160, -146, -128, -104, -76, -44, -10, 24, 58, 88, 112, 132, 150, 166, 180, 192, 200, 206];
  const S = Soup(), bandCol = [C.navy, P.white, C.hullRed, C.hullRed, C.hullRed, C.hullRed, C.hullRedDark];
  const tint = function (hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); };
  const ringsS = xs.map(function (x) { const s = sect(x); s.x = x; s.p3 = s.pts.map(function (p) { return [[rake(x, p[1]), p[1], p[0]], [rake(x, p[1]), p[1], -p[0]]]; }); return s; });
  for (let i = 0; i < ringsS.length - 1; i++) {
    const A = ringsS[i], B = ringsS[i + 1], ref = [(A.x + B.x) / 2, -20, 0], k = i % 2 ? 1 : .94;
    for (let j = 0; j < 7; j++) for (let sd = 0; sd < 2; sd++) S.quad(A.p3[j][sd], B.p3[j][sd], B.p3[j + 1][sd], A.p3[j + 1][sd], j === 1 ? bandCol[1] : tint(bandCol[j], k), ref);
    S.quad(A.p3[0][0], B.p3[0][0], B.p3[0][1], A.p3[0][1], C.deck, [ref[0], -200, 0]);
  }
  /* transom */
  const T = ringsS[ringsS.length - 1], tc = [T.p3[0][0][0] - 3, 12, 0];
  for (let j = 0; j < 7; j++) for (let sd = 0; sd < 2; sd++) S.tri(tc, T.p3[j][sd], T.p3[j + 1][sd], j < 1 ? C.navyLite : j === 1 ? P.white : C.hullRedDark, [150, 0, 0]);
  S.tri(tc, T.p3[0][0], T.p3[0][1], C.navyLite, [150, 0, 0]);
  /* bulbous bow */
  loft([{ x: -209, r: 0 }, { x: -206.5, r: 6 }, { x: -201, r: 10.5 }, { x: -192, r: 13 }, { x: -180, r: 12.4 }, { x: -166, r: 9.5 }, { x: -152, r: 5 }].map(function (r) { r.y = -49; r.c = C.hullRed; r.rz = r.r * .9; return r; }), 8, { soup: S });
  const hull = K.mesh(S.geo(), VC2()); g.add(hull);

  /* bulwark rail: a gold-capped lip round the deck edge */
  const railS = Soup();
  for (let i = 0; i < ringsS.length - 1; i++) for (let sd = 0; sd < 2; sd++) {
    const a = ringsS[i].p3[0][sd], b = ringsS[i + 1].p3[0][sd], o = sd ? -1 : 1, up = 4.5, w = 1.6;
    const a1 = [a[0], a[1] + up, a[2] + o * w], b1 = [b[0], b[1] + up, b[2] + o * w], a2 = [a[0], a[1] + up, a[2] - o * w], b2 = [b[0], b[1] + up, b[2] - o * w], a0 = [a[0], a[1] - 1.5, a[2] + o * w * .6], b0 = [b[0], b[1] - 1.5, b[2] + o * w * .6];
    railS.quad(a0, b0, b1, a1, C.navyLite, null); railS.quad(a1, b1, b2, a2, P.gold, null); railS.quad(a2, b2, b, a, C.navyLite, null);
  }
  g.add(K.mesh(railS.geo(), VC2()));

  /* keel, deadwood and the shoe that carries the rudder heel */
  const dark = C.hullRedDark;
  g.add(K.mesh(plate([[-160, -58], [-148, -70], [198, -70], [203, -67.4], [199, -64.6], [173, -64.6], [166, -33], [120, -56], [-150, -56]], 7, 1.2), dark));
  /* bilge keels */
  for (let s = -1; s <= 1; s += 2) { const b = K.mesh(plate([[-70, 0], [-58, -5], [72, -5], [84, 0]], 1.6, 0), dark, 0, -55.5, s * 37); b.rotation.x = s * .8; g.add(b); }
  /* shaft boss and propeller */
  g.add(K.mesh(loft([{ x: 146, r: 9, c: dark }, { x: 160, r: 7.4, c: dark }, { x: 170, r: 5.4, c: dark }, { x: 174, r: 4.6, c: C.ironDark }], 8).translate(0, -48, 0), VC()));
  const brass = K.mat(C.brass, { roughness: .38, metalness: .5, emissive: 0x7a4a00, emissiveIntensity: .3 });
  const prop = new THREE.Group(); prop.position.set(177, -48, 0); g.add(prop);
  const bg = bladeGeo(14.5, 10.5, 1.3, .7); for (let i = 0; i < 4; i++) { const b = K.mesh(bg, brass); b.rotation.x = i * PI / 2; prop.add(b); }
  prop.add(K.mesh(loft([{ x: -3, r: 4.4, c: C.brass }, { x: 1.5, r: 4.2, c: C.brass }, { x: 5, r: 2.6, c: C.brass }, { x: 7, r: 0, c: C.brass }], 7), brass));
  /* rudder, hung on its post */
  const rud = new THREE.Group(); rud.position.set(187.5, 0, 0); g.add(rud);
  rud.add(K.mesh(plate([[-1.5, -14], [22, -18], [23.5, -44], [19, -60], [10, -64.4], [-1.5, -64.4]], 5, 1.4), C.hullRed));
  rud.add(K.mesh(new THREE.CylinderGeometry(2, 2, 54, 6), C.ironDark, -1.5, -39, 0));

  /* portholes and the ship's name in block letters */
  const glow = K.mat(0xffe9a0, { emissive: 0xffc24a, emissiveIntensity: .7, roughness: .4 }), ringMat = K.mat(P.gold, { roughness: .4, metalness: .4 });
  const ports = new THREE.Group(), pg = new THREE.CircleGeometry(2.5, 6), prg = new THREE.RingGeometry(2.5, 3.7, 6);
  for (let i = 0; i < 9; i++) for (let s = -1; s <= 1; s += 2) {
    const x = -22 + i * 19, sc = sect(x), z = lerp(sc.Bw, sc.Bd, (19 + 4) / (sc.H + 4)) + .5;
    const a = new THREE.Mesh(pg, glow), b = new THREE.Mesh(prg, ringMat); a.position.set(rake(x, 19), 19, s * z); b.position.copy(a.position); b.position.z += s * .05;
    if (s < 0) a.rotation.y = PI; else ports.add(b); g.add(a);
  }
  g.add(K.bake(ports, ringMat));
  const nameS = Soup(), px = 2.1, str = 'FAT CAT', nx0 = -128, ny0 = 24.5; let cx = 0;
  for (const ch of str) {
    const gl = K.glyph(ch); if (!gl) { cx += 4; continue; }
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (gl[r][c] === '1') {
      const x0 = nx0 + (cx + c) * px, y1 = ny0 - r * px, corner = function (x, y) { const sc = sect(x); return [rake(x, y), y, lerp(sc.Bw, sc.Bd, (y + 4) / (sc.H + 4)) + .7]; };
      nameS.quad(corner(x0, y1), corner(x0 + px, y1), corner(x0 + px, y1 - px), corner(x0, y1 - px), P.gold, null);
    }
    cx += 6;
  }
  g.add(K.mesh(nameS.geo(), K.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, emissive: 0x9a5c00, emissiveIntensity: .25 })));

  /* deck: wheelhouse, funnel, a derrick and a stack of loot */
  const deckY = function (x) { return sect(x).H; }, top = new THREE.Group();
  const wh = new THREE.Mesh(plate([[112, 0], [120, 27], [166, 27], [170, 0]], 50, 0), K.mat(C.cabin)); wh.position.y = deckY(140) - 1; top.add(wh);
  const win = new THREE.Mesh(new THREE.BoxGeometry(41, 6.5, 51), K.mat(0x25435f)); win.position.set(143, deckY(140) + 17.5, 0); top.add(win);
  const roof = new THREE.Mesh(plate([[114, 0], [116, 4.5], [170, 4.5], [173, 0]], 56, 0), K.mat(P.vest)); roof.position.y = deckY(140) + 26; top.add(roof);
  const fun = new THREE.Group(); fun.position.set(150, deckY(140) + 30, 0); fun.rotation.z = -.14; top.add(fun);
  fun.add(new THREE.Mesh(limb(9.5, 8, 15, 8), K.mat(C.navy))); const fb = new THREE.Mesh(limb(8, 7.6, 4, 8), K.mat(P.gold)); fb.position.y = 15; fun.add(fb);
  const ft = new THREE.Mesh(limb(7.6, 7.2, 6, 8), K.mat(P.black)); ft.position.y = 19; fun.add(ft);
  const mast = new THREE.Mesh(limb(3, 1.8, 46, 6), K.mat(C.cabin)); mast.position.set(-30, deckY(-30), 0); top.add(mast);
  const boom = new THREE.Mesh(limb(2, 1.3, 52, 5), K.mat(P.vest)); boom.position.set(-30, deckY(-30) + 10, 0); boom.rotation.z = -1.05; top.add(boom);
  [[30, 0, -8, 2.2], [54, 0, 6, 2.2], [42, 22, 0, 2.2], [78, 0, -4, 1.8], [-70, 0, 6, 2.2], [-92, 0, -8, 1.9]].forEach(function (c) { const m = miniCrate(c[3]); m.position.set(c[0], deckY(c[0]) + 5.4 * c[3] + c[1], c[2]); m.rotation.y = rnd() * .6 - .3; top.add(m); });
  g.add(K.bake(top));

  /* anchor on its chain, swinging from the hawse pipe on the camera side of the bow */
  const hx = -150, hs = sect(hx), hz = lerp(hs.Bw, hs.Bd, 16 / (hs.H + 4)), hawse = K.mesh(new THREE.TorusGeometry(3.6, 1.5, 4, 8), C.ironDark, rake(hx, 12), 12, hz + .6); hawse.rotation.y = .12; g.add(hawse);
  const swing = new THREE.Group(); swing.position.set(rake(hx, 12), 11, hz + 3); g.add(swing);
  const chain = new THREE.Group(), linkG = new THREE.TorusGeometry(2.5, .9, 3, 6), nLinks = 12, pitch = 5.3;
  for (let i = 0; i < nLinks; i++) { const l = new THREE.Mesh(linkG, K.mat(C.iron)); l.scale.y = 1.4; l.position.y = -2 - i * pitch; l.rotation.y = i % 2 ? PI / 2 : 0; chain.add(l); }
  swing.add(K.bake(chain));
  const an = new THREE.Group(), im = K.mat(C.iron, { roughness: .6, metalness: .25 }); an.position.y = -2 - nLinks * pitch - 1.5;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4, 1.15, 4, 8), im); an.add(ring);
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(2, 3, 33, 6), im); shank.position.y = -20; an.add(shank);
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 22, 5).rotateZ(PI / 2), im); stock.position.y = -8.5; an.add(stock);
  for (let s = -1; s <= 1; s += 2) { const b = new THREE.Mesh(new THREE.OctahedronGeometry(2.5, 0), im); b.position.set(s * 11.5, -8.5, 0); an.add(b); }
  an.add(new THREE.Mesh(tube([[-16, -23.5], [-13, -30.5], [-6.5, -35.5], [0, -37.5], [6.5, -35.5], [13, -30.5], [16, -23.5]], 2.3, 5, 8), im));
  const crown = new THREE.Mesh(new THREE.ConeGeometry(3.4, 5, 5).rotateX(PI), im); crown.position.y = -40.5; an.add(crown);
  const flG = plate([[0, 9], [-6.5, -3.5], [0, -1], [5, -3.5]], 2.6, .6);
  for (let s = -1; s <= 1; s += 2) { const f = new THREE.Mesh(flG, im); f.position.set(s * 16.5, -22, 0); f.rotation.z = s * -.42; an.add(f); }
  const anchor = K.bake(an, im); swing.add(anchor);

  /* loot slung under the keel in a cargo net, held by ropes that run up over both sides */
  const NY = -73, NRX = 47, NRZ = 37, ND = 41, sling = new THREE.Group(); sling.position.set(20, NY, 0); g.add(sling);
  sling.add(netBag(NRX, NRZ, ND, 8, 1.05));
  [[0, -29, 3, .2], [-24, -27, -5, -.3], [24, -27.5, 6, .5], [-12, -7.5, 17, .9], [14, -8.5, 19, .3]].forEach(function (c) {
    const m = crateMesh(); m.scale.setScalar(.74); m.position.set(c[0], c[1], c[2]); m.rotation.set((rnd() - .5) * .4, c[3], (rnd() - .5) * .4); sling.add(m);
  });
  const ropes = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, rx = 20 + sx * NRX * .74, s1 = sect(rx);
    ropes.add(new THREE.Mesh(tube([[20 + sx * NRX * .7, NY, sz * NRZ * .72], [rx, -60, sz * 38.5], [rx, -44, sz * (s1.Bw + 1.2)], [rx, -4, sz * (s1.Bw + 1.2)], [rx, s1.H + 4, sz * (s1.Bd + 1.8)]], 1.05, 4, 10), K.mat(P.rope)));
  }
  g.add(K.bake(ropes));

  return { group: g, update: function (t) {
    prop.rotation.x = t * 3.2; rud.rotation.y = Math.sin(t * .6) * .16;
    swing.rotation.z = Math.sin(t * .9) * .07; swing.rotation.x = Math.sin(t * .7 + 1) * .03;
    sling.rotation.z = Math.sin(t * .8 + .5) * .025; sling.position.y = NY + Math.sin(t * 1.3) * .6;
  } };
};
})();
