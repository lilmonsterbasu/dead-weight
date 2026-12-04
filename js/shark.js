/* Dead Weight: the shark and the small reef fish.
   DW.models.shark()      -> { group, update(t, {phase}) }   faces -X, about 142 long, origin mid-body
   DW.models.fish(kind)   -> { group, update(t) }            kind 0..3, about 20 long, faces -X
   The shark is one skinned mesh (a spine of five bones plus a jaw), so the swim bend is smooth and costs one draw call. */
(function () {
'use strict';
const K = DW.K, P = K.PAL;
const col = function (hex, gain) { const c = new THREE.Color(hex); return gain ? c.multiplyScalar(gain) : c; };
/* the belly and teeth are over-bright on purpose: they face away from the sun, and must still read as clean white */
const C = {
  top: col(0x3f6a9c), back: col(0x5b90c6), belly: col(0xf4f8fa, 1.75), bellyShade: col(0xe2ecf4, 1.45), fin: col(0x4673a6), finTip: col(0x2f5380),
  gum: col(0xd9566a, 1.3), throat: col(0x5a1426), tooth: col(0xffffff, 1.9), gill: col(0x2f4d70), brow: col(0x3a5b80)
};
const lerp = function (a, b, t) { return a + (b - a) * t; };
const sstep = function (a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* a triangle soup with per-face colour and (optionally) skin weights */
function Soup(skin) {
  const pos = [], colr = [], si = [], sw = [];
  const JOINT = [8, 26, 42, 54], SPINE = [0, 2, 3, 4, 5];
  function weights(x, bone) {
    if (bone != null) { si.push(bone, 0, 0, 0); sw.push(1, 0, 0, 0); return; }
    let f = 0; for (let k = 0; k < 4; k++) f += sstep(JOINT[k] - 7, JOINT[k] + 7, x);
    const i = Math.min(3, Math.floor(f)), fr = Math.min(1, f - i);
    si.push(SPINE[i], SPINE[i + 1], 0, 0); sw.push(1 - fr, fr, 0, 0);
  }
  const s = {
    count: 0,
    hint: null,                                   // function(cx, cy, cz) -> rough outward direction, used to fix the winding
    tri: function (a, b, c, hex, bone, h) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-6) return;
      if (!h && s.hint) h = s.hint((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3);
      if (h && nx * h[0] + ny * h[1] + nz * h[2] < 0) { const q = b; b = c; c = q; }
      const cc = typeof hex === 'number' ? col(hex) : hex;
      for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); colr.push(cc.r, cc.g, cc.b); if (skin) weights(p[0], bone); }
      s.count++;
    },
    quad: function (a, b, c, d, hex, bone, h) { s.tri(a, b, c, hex, bone, h); s.tri(a, c, d, hex, bone, h); },
    geo: function () {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
      if (skin) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); }
      g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
    }
  };
  return s;
}
/* a thin blade from a 2D outline [[u, v, halfThickness], ...] laid in the plane (U, V) at origin O. hexFn(u, v) picks a colour per face. */
function blade(S, outline, O, U, V, hex, bone) {
  const N = new THREE.Vector3().crossVectors(U, V).normalize();
  const at = function (p, sgn) { return [O.x + U.x * p[0] + V.x * p[1] + N.x * p[2] * sgn, O.y + U.y * p[0] + V.y * p[1] + N.y * p[2] * sgn, O.z + U.z * p[0] + V.z * p[1] + N.z * p[2] * sgn]; };
  const tris = THREE.ShapeUtils.triangulateShape(outline.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), []);
  const pick = typeof hex === 'function' ? hex : function () { return hex; };
  for (const t of tris) {
    const a = outline[t[0]], b = outline[t[1]], c = outline[t[2]], h = pick((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
    S.tri(at(a, 1), at(b, 1), at(c, 1), h, bone, [N.x, N.y, N.z]); S.tri(at(a, -1), at(c, -1), at(b, -1), h, bone, [-N.x, -N.y, -N.z]);
  }
  let mu = 0, mv = 0; for (const p of outline) { mu += p[0] / outline.length; mv += p[1] / outline.length; }
  const keep = S.hint; S.hint = null;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const du = (a[0] + b[0]) / 2 - mu, dv = (a[1] + b[1]) / 2 - mv;
    if (a[2] > .01 || b[2] > .01) S.quad(at(a, 1), at(b, 1), at(b, -1), at(a, -1), pick((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), bone, [U.x * du + V.x * dv, U.y * du + V.y * dv, U.z * du + V.z * dv]);
  }
  S.hint = keep;
}

/* ================= shark ================= */
/* body profile: x, top y, bottom y, half-width */
const T = [
  [-70, 2.2, 0.6, 0.5], [-66.5, 5.8, -2, 5], [-61, 9.4, -4.4, 8.6], [-52, 13, -8, 11.6], [-37, 18.2, -13.8, 15.4],
  [-29, 20.2, -16.6, 16.6], [-16, 21.6, -19.4, 17.2], [-3, 21, -19.8, 16.2], [11, 18.8, -17.4, 13.8], [25, 15.4, -13, 10.2],
  [37, 12, -8, 6.9], [47, 9.2, -3.6, 4.3], [55, 7.6, -0.6, 2.9], [61, 7.2, 1.2, 1.6]
];
const MOUTH_X = -37, ROOF = function (x) { return -6 + (MOUTH_X - x) * (2.4 / 27); };
function prof(x) {
  let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++;
  const a = T[i], b = T[i + 1], t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
const LINE = 96;                                  // angle (from straight up) of the countershading line
const ANG = [0, 30, 62, LINE, 128, 156, 180];
/* a point on the body skin: angle a in degrees from the top, side +1 (toward the camera) or -1 */
function skin(x, a, side, mouth, out) {
  const p = prof(x), r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), cy = (p[0] + p[1]) / 2, h = (p[0] - p[1]) / 2;
  let y = cy + h * Math.sign(c) * Math.pow(Math.abs(c), .86), z = side * p[2] * Math.pow(Math.abs(s), .86);
  if (mouth && x < MOUTH_X + .01 && x > -66) y = Math.max(y, ROOF(x));
  if (out) { const l = Math.hypot((y - cy) / h, z / p[2]) || 1; y += out * (y - cy) / h / l; z += out * z / p[2] / l; }
  return [x, y, z];
}
function ring(x, mouth) {
  const r = []; for (let j = 0; j < 7; j++) r.push(skin(x, ANG[j], 1, mouth)); for (let j = 5; j >= 1; j--) r.push(skin(x, ANG[j], -1, mouth)); return r;
}
/* lower jaw: u forward from the hinge, depth below the rim, half-width */
const JT = [[0, 8.6, 12.6], [7, 8, 11.8], [13, 6.8, 10], [18, 5, 7.2], [21, 3, 3.8]];
function jawRing(k) {
  const u = JT[k][0], d = JT[k][1], w = JT[k][2], x = MOUTH_X - u, ry = ROOF(x), r = [];
  for (const b of [0, 42, 90, 138, 180]) { const q = b * Math.PI / 180, c = Math.cos(q); r.push([x, ry - d * Math.pow(Math.sin(q), .8), w * Math.sign(c) * Math.pow(Math.abs(c), .8)]); }
  return r;
}
function tooth(S, b, tan, inw, dir, len, r, bone) {
  const p1 = [b[0] + tan[0] * r, b[1] + tan[1] * r, b[2] + tan[2] * r], p2 = [b[0] - tan[0] * r, b[1] - tan[1] * r, b[2] - tan[2] * r];
  const p3 = [b[0] + inw[0] * r, b[1] + inw[1] * r, b[2] + inw[2] * r], ap = [b[0] + dir[0] * len, b[1] + dir[1] * len, b[2] + dir[2] * len];
  const cx = b[0] + dir[0] * len * .3 + inw[0] * r * .3, cy = b[1] + dir[1] * len * .3, cz = b[2] + dir[2] * len * .3 + inw[2] * r * .3, keep = S.hint;
  S.hint = function (x, y, z) { return [x - cx, y - cy, z - cz]; };
  S.tri(p1, p2, ap, C.tooth, bone); S.tri(p2, p3, ap, C.tooth, bone); S.tri(p3, p1, ap, C.tooth, bone); S.hint = keep;
}
let SHARK = null;
function sharkGeo() {
  if (SHARK) return SHARK;
  const S = Soup(true), V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };
  /* --- body --- */
  const axis = function (x, y, z) { const p = prof(x); return [x < -67 ? -6 : x > 61 ? 6 : 0, y - (p[0] + p[1]) / 2, z]; };
  S.hint = axis;
  const st = [];
  for (let i = T.length - 1; i >= 1; i--) { const x = T[i][0]; if (x === MOUTH_X) st.push({ x: x, r: ring(x, false), m: false }); st.push({ x: x, r: ring(x, true), m: x <= MOUTH_X }); }
  const bandHex = function (j, mouth) {
    if (j === 0 || j === 11) return C.top; if (j <= 2 || j >= 9) return C.back;
    if (mouth && j >= 4 && j <= 7) return C.throat; return (j === 5 || j === 6) ? C.bellyShade : C.belly;
  };
  for (let i = 0; i < st.length - 1; i++) {
    const A = st[i], B = st[i + 1], wall = A.x === B.x;
    for (let j = 0; j < 12; j++) { const k = (j + 1) % 12; S.quad(A.r[j], A.r[k], B.r[k], B.r[j], wall ? C.throat : bandHex(j, A.m && B.m), null, wall ? [-1, 0, 0] : null); }
  }
  const tail0 = st[0].r, endP = [T[T.length - 1][0] + 2, 4.4, 0]; for (let j = 0; j < 12; j++) S.tri(endP, tail0[(j + 1) % 12], tail0[j], C.back);
  const nose = st[st.length - 1].r, tip = [-70.6, 1.5, 0]; for (let j = 0; j < 12; j++) S.tri(nose[j], nose[(j + 1) % 12], tip, bandHex(j, false));
  /* --- lower jaw (bone 1) --- */
  const jr = JT.map(function (_, k) { return jawRing(k); }), UP = [0, 1, 0];
  S.hint = function (x, y, z) { return [x < MOUTH_X - 21 ? -4 : 0, y - (ROOF(x) - 2.5), z]; };
  for (let k = 0; k < JT.length - 1; k++) {
    const A = jr[k], B = jr[k + 1];
    for (let j = 0; j < 4; j++) S.quad(A[j], B[j], B[j + 1], A[j + 1], (j === 1 || j === 2) ? C.bellyShade : C.belly, 1);
    const ca = [A[0][0], A[0][1] - 1.6, 0], cb = [B[0][0], B[0][1] - 1.6, 0];
    S.quad(A[0], ca, cb, B[0], C.gum, 1, UP); S.quad(ca, A[4], B[4], cb, C.gum, 1, UP);
  }
  const jl = jr[JT.length - 1], jt = [MOUTH_X - 22.8, ROOF(MOUTH_X - 22.8) - .6, 0];
  for (let j = 0; j < 4; j++) S.tri(jl[j], jt, jl[j + 1], C.belly, 1); S.tri(jl[0], jl[4], jt, C.gum, 1, UP);
  const j0 = jr[0]; for (let j = 1; j < 4; j++) S.tri(j0[0], j0[j + 1], j0[j], C.throat, 1, [1, 0, 0]);
  S.hint = axis;
  /* --- teeth --- */
  for (const side of [1, -1]) {
    for (let n = 0; n < 9; n++) {                  // upper row, along the lip
      const x = -41 - n * 2.6, b = skin(x, 128, side, true); b[2] -= side * .5; b[1] += .2;
      tooth(S, b, [1, 0, 0], [0, 0, -side], [.24, -1, 0], n < 7 ? 3.2 : 2.3, 1.15);
    }
    for (let n = 0; n < 7; n++) {                  // lower row, on the jaw rim
      const u = 4.4 + n * 2.6; let k = 0; while (k < JT.length - 2 && u > JT[k + 1][0]) k++;
      const w = lerp(JT[k][2], JT[k + 1][2], (u - JT[k][0]) / (JT[k + 1][0] - JT[k][0])), x = MOUTH_X - u;
      tooth(S, [x, ROOF(x) - .3, side * (w - .6)], [1, 0, 0], [0, 0, -side], [.15, 1, 0], 2.7, 1.1, 1);
    }
  }
  /* --- fins --- */
  const dark = function (lim) { return function (u, v) { return v > lim ? C.finTip : C.fin; }; };
  // first dorsal: tall, swept, with a free rear tip
  blade(S, [[-20, -3, 1.6], [-12.5, 6, 1.4], [-5, 14.5, 1.1], [3, 21.6, .7], [8.4, 25.4, 0], [10.6, 25.8, 0], [11, 23.8, 0], [9.2, 16.4, 0], [8.6, 9.4, 0], [10.2, 4.2, 0], [14.2, .6, 0], [9, -3, 1.2]],
    V3(0, 20.6, 0), V3(1, 0, 0), V3(0, 1, 0), dark(17));
  // second dorsal and anal fin
  blade(S, [[-5, -2, 1], [-1, 2.6, .7], [3.4, 5.6, 0], [4.6, 5.2, 0], [4.2, 2, 0], [6.8, -.2, 0], [3, -2, .8]], V3(34, 12.4, 0), V3(1, 0, 0), V3(0, 1, 0), C.fin);
  blade(S, [[-4.5, -2, 1], [-.5, 2.4, .7], [3.6, 5, 0], [4.6, 4.5, 0], [4, 1.6, 0], [6.4, -.4, 0], [3, -2, .8]], V3(37, -7.4, 0), V3(1, 0, 0), V3(0, -1, 0), C.fin);
  // crescent tail (bone 5 via x weights)
  blade(S, [[53, 8.4, 2.2], [58.5, 14.5, 1.7], [64, 23, 1.1], [69, 31.5, .5], [72, 36, 0], [73.4, 36.4, 0], [73, 33.5, 0], [70.6, 26, 0], [67.4, 17.5, 0], [64.6, 10.4, 0], [63.4, 4.6, 0],
    [64, -1.6, 0], [66, -9, 0], [69, -18.4, 0], [69, -20.6, 0], [67, -20.4, 0], [61.8, -12, .8], [57, -4.6, 1.5], [53, -.6, 2.2]],
    V3(0, 0, 0), V3(1, 0, 0), V3(0, 1, 0), function (u, v) { return (v > 22 || v < -11) ? C.finTip : C.fin; });
  for (const side of [1, -1]) {
    // pectorals: long swept blades, drooping so they read from the side
    const d = 40 * Math.PI / 180, o = skin(-25, 126, side, false);
    blade(S, [[-4, -3, 2.2], [1.5, 6, 1.9], [8.5, 16, 1.4], [16, 25.5, .8], [22.5, 32.5, 0], [24.6, 33.6, 0], [24.8, 31, 0], [21, 22, 0], [18, 13.4, 0], [17.4, 6.6, 0], [19.6, 1.6, 0], [14, -3, 1.4]],
      V3(o[0], o[1] + 1, o[2] - side * 2), V3(1, 0, 0), V3(0, -Math.sin(d), side * Math.cos(d)), function (u, v) { return v > 23 ? C.finTip : C.fin; });
    // pelvics
    const e = 58 * Math.PI / 180, q = skin(20, 150, side, false);
    blade(S, [[-4, -2, 1], [0, 3, .8], [5.4, 8, 0], [6.6, 7.6, 0], [6.2, 3.6, 0], [8, .6, 0], [4, -2, .8]], V3(q[0], q[1] + .6, q[2] - side * .6), V3(1, 0, 0), V3(0, -Math.sin(e), side * Math.cos(e)), C.fin);
    /* --- gill slits: five slanted slivers lying on the skin --- */
    for (let n = 0; n < 5; n++) {
      const x0 = -34 + n * 3.5, a0 = 66 + n * 1.5, a1 = 97 - (n === 4 ? 4 : 0), sl = 2.4, w = .62;
      const p = function (a, dx) { return skin(x0 + sl * (LINE - a) / 34 + dx, a, side, false, .45); };
      const am = (a0 + a1) / 2;
      S.quad(p(a0, -w * .4), p(a0, w * .4), p(am, w), p(am, -w), C.gill); S.quad(p(am, -w), p(am, w), p(a1, w * .5), p(a1, -w * .5), C.gill);
    }
    /* --- brow ridge: a wedge over the eye, tilted down toward the snout --- */
    const b0 = skin(-58.6, 60, side, false, .2), b1 = skin(-49.6, 44, side, false, .2), b2 = skin(-48.8, 56, side, false, 1.9), b3 = skin(-57.6, 68, side, false, 1.3);
    S.tri(b0, b1, b2, C.brow); S.tri(b0, b2, b3, C.brow);
    const b4 = skin(-48.6, 61, side, false, .2), b5 = skin(-57.6, 72, side, false, .2);
    S.tri(b3, b2, b4, C.top); S.tri(b3, b4, b5, C.top); S.tri(b1, b4, b2, C.top); S.tri(b0, b3, b5, C.top);
    /* nostril */
    const n0 = skin(-64.4, 84, side, false, .3), n1 = skin(-62.6, 80, side, false, .3), n2 = skin(-62.8, 92, side, false, .3);
    S.tri(n0, n1, n2, C.gill);
  }
  SHARK = { geo: S.geo(), tris: S.count, eye: [skin(-53.4, 81, 1, false, 0), skin(-53.4, 81, -1, false, 0)] };
  return SHARK;
}
let EYE = null, GLINT = null;
DW.models.shark = function () {
  const G = sharkGeo(), group = new THREE.Group();
  const mesh = new THREE.SkinnedMesh(G.geo, K.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: .7 }));
  mesh.castShadow = true; mesh.receiveShadow = true;
  const mk = function (x, y) { const b = new THREE.Bone(); b.position.set(x, y, 0); return b; };
  const s0 = mk(-10, 0), jaw = mk(MOUTH_X + 10, -6), s1 = mk(18, 0), s2 = mk(18, 0), s3 = mk(16, 0), s4 = mk(12, 0);
  s0.add(jaw); s0.add(s1); s1.add(s2); s2.add(s3); s3.add(s4); mesh.add(s0); group.add(mesh);
  group.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton([s0, jaw, s1, s2, s3, s4]));
  /* eyes: glossy black beads with a white glint, riding on the head bone */
  if (!EYE) { EYE = new THREE.IcosahedronGeometry(2.7, 1); GLINT = new THREE.OctahedronGeometry(.8, 0); }
  for (const e of G.eye) {
    const side = Math.sign(e[2]), eye = K.mesh(EYE, K.mat(0x10131c, { roughness: .2 }), e[0] + 10, e[1], e[2] - side * .9); eye.scale.set(1, 1.06, .62); eye.castShadow = false; s0.add(eye);
    const gl = K.mesh(GLINT, K.mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: .9 }), e[0] + 10 - .9, e[1] + 1, e[2] + side * .75); gl.castShadow = false; gl.scale.set(1, 1, .5); s0.add(gl);
  }
  const spine = [s1, s2, s3, s4], AMP = [.085, .13, .17, .25];
  function update(t, s) {
    const ph = (s && s.phase) || 0, w = t * 5.2 + ph;
    s0.rotation.y = -.045 * Math.sin(w + .5);
    for (let k = 0; k < 4; k++) spine[k].rotation.y = AMP[k] * Math.sin(w - (k + 1) * .62);
    jaw.rotation.z = .31 + .07 * Math.sin(t * 2.3 + ph * 1.7);
  }
  update(0, null);
  return { group: group, update: update, tris: G.tris + 2 * (80 + 8) };
};

/* ================= reef fish ================= */
/* body = a string of diamond cross-sections (top, near side, bottom, far side), so each section can carry its own colour band */
const FISH = [
  { // 0 yellow tang: a tall disc with a little snout and sail fins
    nose: [-10.2, -.6], end: [7.4, 0], st: [[-7.4, 2.6, -2.8, 1.2], [-4.6, 5.9, -5.5, 2], [-.6, 7.2, -6.8, 2.3], [3.2, 6, -5.6, 1.8], [6.2, 1.9, -1.8, .7]],
    up: [0xffd21f, 0xffd21f, 0xffd21f, 0xffd21f, 0xffd21f, 0xfff6d0], lo: [0xffc41a, 0xffc41a, 0xffc41a, 0xffc41a, 0xffc41a, 0xfff6d0],
    fins: [[[-4.8, 5.5], [-.4, 10], [4.4, 8.6], 0xffa800], [[-4.8, 5.5], [4.4, 8.6], [5.2, 3.4], 0xffa800], [[-3.4, -5.6], [5.2, -3.2], [4.4, -8.2], 0xffa800], [[-3.4, -5.6], [4.4, -8.2], [.2, -9.6], 0xffa800]],
    pect: 0xffa800, tail: [[[0, 0], [3.4, 4], [2.5, 0], 0xffd21f], [[0, 0], [2.5, 0], [3.4, -4], 0xffb400]], tx: 7
  },
  { // 1 clownfish: plump, orange with three white bands
    nose: [-10, -.2], end: [7.2, 0], st: [[-7.2, 3.2, -3, 1.8], [-5, 4.5, -4.1, 2.4], [-.8, 5.1, -4.7, 2.7], [1.6, 4.7, -4.3, 2.4], [5.2, 2.6, -2.4, 1.3]],
    up: [0xff7a1a, 0xffffff, 0xff7a1a, 0xffffff, 0xff7a1a, 0xffffff], lo: [0xff8f2e, 0xffffff, 0xff8f2e, 0xffffff, 0xff8f2e, 0xffffff],
    fins: [[[-4.6, 4.3], [-2.2, 7], [.4, 4.9], 0xe2560a], [[.6, 4.8], [3.2, 6.6], [5.2, 2.4], 0xe2560a], [[-1, -4.5], [2.2, -6.8], [4.6, -2.8], 0xe2560a]],
    pect: 0xe2560a, tail: [[[0, 0], [3, 3.3], [3.9, 0], 0xff7a1a], [[0, 0], [3.9, 0], [3, -3.3], 0xe2560a]], tx: 7
  },
  { // 2 yellowtail damsel: slim royal-blue dart with a forked yellow tail
    nose: [-10, -.2], end: [7.4, 0], st: [[-7.2, 2.4, -2.2, 1.3], [-3.8, 3.8, -3.3, 1.9], [.4, 3.9, -3.4, 2], [4.2, 2.7, -2.3, 1.3], [6.6, 1.1, -1, .6]],
    up: [0x2f58ff, 0x2f58ff, 0x2f58ff, 0x2f58ff, 0x2f58ff, 0xffd21f], lo: [0x5b8cff, 0x5b8cff, 0x5b8cff, 0x5b8cff, 0x5b8cff, 0xffd21f],
    fins: [[[-4, 3.6], [1.8, 5.9], [4.8, 2.4], 0x1f3fd0], [[-.4, -3.4], [3.2, -5], [4.8, -2], 0x1f3fd0]],
    pect: 0x8fb8ff, tail: [[[0, 0], [5, 4.6], [2.2, 0], 0xffd21f], [[0, 0], [2.2, 0], [5, -4.6], 0xffb400]], tx: 7
  },
  { // 3 angelfish: tall pearl body, navy bands, long trailing yellow fins
    nose: [-9.8, -.8], end: [6.6, 0], st: [[-6.8, 3, -3.2, 1.1], [-4.2, 6.2, -6.2, 1.6], [-.8, 7.6, -7.4, 1.8], [2.8, 5.8, -5.6, 1.4], [5.6, 1.7, -1.6, .6]],
    up: [0xffe08a, 0xfffaf0, 0x2e3478, 0xfffaf0, 0x2e3478, 0xffc62e], lo: [0xffd66e, 0xf6f0e4, 0x2e3478, 0xf6f0e4, 0x2e3478, 0xffc62e],
    fins: [[[-3, 6.6], [6.8, 12.6], [2.8, 5.6], 0xffc62e], [[-3, -6.6], [2.8, -5.4], [6.8, -12.6], 0xffc62e]],
    pect: 0xffc62e, tail: [[[0, 0], [3.6, 3.6], [3, 0], 0xffc62e], [[0, 0], [3, 0], [3.6, -3.6], 0xf2a81a]], tx: 6.4
  }
];
const FG = {}, UPG = 1.18, LOG = 1.8;              // gains: the sun-side and the shaded belly side both stay vivid
function fishGeo(kind) {
  if (FG[kind]) return FG[kind];
  const F = FISH[kind], B = Soup(false), Tl = Soup(false), mid = function (s) { return lerp(s[2], s[1], .22); };
  const R = F.st.map(function (s) { return [[s[0], s[1], 0], [s[0], mid(s), s[3]], [s[0], s[2], 0], [s[0], mid(s), -s[3]]]; });
  const nose = [F.nose[0], F.nose[1], 0], end = [F.end[0], F.end[1], 0], n = R.length;
  const hue = function (seg, j) { return (j === 0 || j === 3) ? col(F.up[seg], UPG) : col(F.lo[seg], LOG); };
  for (let j = 0; j < 4; j++) { B.tri(nose, R[0][(j + 1) % 4], R[0][j], hue(0, j)); B.tri(end, R[n - 1][j], R[n - 1][(j + 1) % 4], hue(n, j)); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; B.quad(R[i][j], R[i][k], R[i + 1][k], R[i + 1][j], hue(i + 1, j)); }
  for (const f of F.fins) B.tri([f[0][0], f[0][1], 0], [f[1][0], f[1][1], 0], [f[2][0], f[2][1], 0], col(f[3], UPG));
  /* eye on the head wedge: white diamond, dark pupil */
  const s0 = F.st[0], s1 = F.st[1], e = .8, ex = lerp(nose[0], s0[0], e), et = lerp(nose[1], s0[1], e), em = lerp(nose[1], mid(s0), e), ew = s0[3] * e;
  const ey = em + (et - em) * .42, ez = ew * (et - ey) / (et - em) + .3;
  const px = lerp(s1[0], F.st[2][0], .2), pw = lerp(s1[3], F.st[2][3], .2), py = lerp(mid(s1), mid(F.st[2]), .2);
  for (const side of [1, -1]) {
    const dia = function (r, z, hex) { B.quad([ex - r, ey, z], [ex, ey - r, z], [ex + r, ey, z], [ex, ey + r, z], hex); };
    dia(1.2, side * ez, col(0xffffff, 1.3)); dia(.7, side * (ez + .12), 0x10131c);
    B.tri([px, py + .5, side * pw * .96], [px + 2.6, py + .6, side * (pw + .9)], [px + 2, py - 1.6, side * (pw + .5)], col(F.pect, UPG));
  }
  for (const f of F.tail) Tl.tri([f[0][0], f[0][1], 0], [f[1][0], f[1][1], 0], [f[2][0], f[2][1], 0], col(f[3], UPG));
  return (FG[kind] = { body: B.geo(), tail: Tl.geo(), tris: B.count + Tl.count, tx: F.tx });
}
let fishN = 0;
DW.models.fish = function (kind) {
  kind = ((kind | 0) % 4 + 4) % 4;
  const G = fishGeo(kind), group = new THREE.Group(), inner = new THREE.Group(), mat = K.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: .6 });
  const body = K.mesh(G.body, mat), tail = K.mesh(G.tail, mat, G.tx, 0, 0), ph = (fishN++ * 2.399) % 6.283;
  body.receiveShadow = false; tail.receiveShadow = false;
  inner.add(body); inner.add(tail); group.add(inner);
  function update(t) { const w = t * 13 + ph; tail.rotation.y = .6 * Math.sin(w); inner.rotation.y = -.13 * Math.sin(w + .9); inner.rotation.z = .04 * Math.sin(t * 2.1 + ph); }
  update(0);
  return { group: group, update: update, tris: G.tris };
};
})();
