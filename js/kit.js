/* Dead Weight art kit: palette, materials, geometry helpers, lighting, camera and the pixel font.
   Shared by the game and by the model viewer (dev/viewer.html).
   World axes: X right, Y up, +Z toward the camera, -Z into the background. Play happens on the plane Z = 0.
   One unit is one game pixel: the thief is about 70 long, a shark about 140, a coin about 22 across. */
(function () {
'use strict';
const DW = window.DW = window.DW || {}; DW.models = DW.models || {};
const K = DW.K = {};

/* bright tropical day, warm stone, strong accents for anything the player must notice */
K.PAL = {
  sand: 0xf4e2b4, sandWet: 0xdcc48e, rock: 0x8f9aa6, rockDark: 0x66727f,
  stone: 0xefe7d2, stoneShade: 0xd3c8ab, stoneDark: 0xa99f86, moss: 0x7cc36a, mossDark: 0x4f9a55,
  gold: 0xffc62e, goldDeep: 0xe2940f, wood: 0xa9693c, woodDark: 0x74482a, rope: 0xd9c08a,
  skin: 0xf6cda3, mask: 0x1c1c26, white: 0xf7f7f2, black: 0x1c1c26, vest: 0xff7a1a, vestDark: 0xd95c0a,
  flipper: 0x19c48c, sack: 0x9a6a2c, sackDark: 0x6f4a1c,
  shark: 0x5f86ad, sharkDark: 0x45688c, sharkBelly: 0xf2f6f8, gum: 0xc94f5c,
  gem: 0x3fe8f2, gemDeep: 0x16a9c9, ruby: 0xff4f6d,
  coralPink: 0xff6f91, coralOrange: 0xff9a4d, coralPurple: 0xa373e0, coralYellow: 0xffd45e, coralTeal: 0x33d1b5,
  kelp: 0x2fb37a, kelpDark: 0x1f8a63, leaf: 0x58c26a,
  waterTop: 0x58dfe0, waterMid: 0x1fa9c4, waterDeep: 0x0d5f8f, sky: 0x8fd8ff, skyHigh: 0x3fa6f0, cloud: 0xffffff,
  police: 0xf4f7fa, policeBlue: 0x2b5fd9, red: 0xff3b3b, glass: 0x2a4563, steel: 0x9aa7b3, steelDark: 0x66727f
};

const MC = {};
/* a flat-shaded matte material; identical requests share one material */
K.mat = function (color, o) {
  const key = color + '|' + (o ? JSON.stringify(o) : '');
  if (!MC[key]) MC[key] = new THREE.MeshStandardMaterial(Object.assign({ color: color, flatShading: true, roughness: .82, metalness: 0 }, o || {}));
  return MC[key];
};
K.goldMat = function () { return K.mat(K.PAL.gold, { roughness: .34, metalness: .45, emissive: 0x9a5c00, emissiveIntensity: .3 }); };
K.gemMat = function (c) { return K.mat(c || K.PAL.gem, { roughness: .12, metalness: .1, emissive: c || K.PAL.gemDeep, emissiveIntensity: .45 }); };
K.mesh = function (geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, typeof mat === 'number' ? K.mat(mat) : mat);
  m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; return m;
};
K.rng = function (seed) {
  let s = (seed >>> 0) || 1;
  return function () { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
/* nudge every vertex by up to amt, moving coincident vertices together, for hand-cut rocks and coral */
K.jitter = function (geo, amt, rnd) {
  const p = geo.attributes.position, memo = {};
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 50) + ',' + Math.round(p.getY(i) * 50) + ',' + Math.round(p.getZ(i) * 50);
    const d = memo[k] || (memo[k] = [(rnd() - .5) * 2 * amt, (rnd() - .5) * 2 * amt, (rnd() - .5) * 2 * amt]);
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  p.needsUpdate = true; geo.computeVertexNormals(); return geo;
};
/* merge a group of matte meshes into one mesh with vertex colours (one draw call). Use it for scenery that never moves.
   Pass a material to keep a special finish (gold, gems); otherwise each mesh keeps its own colour. */
K.bake = function (root, material) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), P = [], C = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
  root.traverse(function (o) {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, pos = g.attributes.position, vc = g.attributes.color, col = o.material.color;
    m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
      if (vc) C.push(vc.getX(i) * col.r, vc.getY(i) * col.g, vc.getZ(i) * col.b); else C.push(col.r, col.g, col.b);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material || K.bakedMat());
  mesh.position.copy(root.position); mesh.quaternion.copy(root.quaternion); mesh.scale.copy(root.scale); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
};
let BM = null;
K.bakedMat = function () { return BM || (BM = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .85, metalness: 0, side: THREE.DoubleSide })); };

/* ---------- renderer, light and camera ---------- */
K.renderer = function (canvas) {
  const r = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping; return r;
};
/* sunlight through shallow tropical water. cx, cy: centre of the area that needs shadows; span: its half-width */
/* a tiny sky-and-sand environment, so gold and gems have something to reflect */
K.env = function () {
  const mk = function (a, b) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c; };
  const side = mk('#9a968a', '#3f6f78'), t = new THREE.CubeTexture([side, side, mk('#b8b2a0', '#a8a290'), mk('#6f6248', '#6f6248'), side, side]);
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
};
K.stage = function (scene, cx, cy, span) {
  scene.environment = K.env();
  const hemi = new THREE.HemisphereLight(0xd8fbff, 0x2f8fb0, .7); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1cf, 1.9);
  sun.position.set(cx - span * .55, cy + span * 1.5, span * 1.0); sun.target.position.set(cx, cy, 0); scene.add(sun); scene.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = -span * 1.25; c.right = span * 1.25; c.top = span * 1.1; c.bottom = -span * 1.1; c.near = span * .2; c.far = span * 5; c.updateProjectionMatrix();
  sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.2; sun.shadow.radius = 3;
  return { hemi: hemi, sun: sun };
};
K.SURF = 96; K.FLOOR = 508;   // game y of the water surface and of the sand in the swim lane
/* the game camera: a long lens from mid-depth, a little left of centre, pulled back until the 960x540 play area fits */
K.gameCamera = function () {
  const cam = new THREE.PerspectiveCamera(17.2, 16 / 9, 300, 9000), v = new THREE.Vector3();
  for (let D = 1200; D < 6000; D += 10) {
    cam.position.set(385, -205, D); cam.lookAt(497, -292, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let ok = true;
    for (const p of [[-4, -20], [964, -20], [-4, -540], [964, -540]]) { v.set(p[0], p[1], 0).project(cam); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) ok = false; }
    if (ok) break;
  }
  return cam;
};
/* distance haze: scenery behind the swim lane fades into the water colour */
K.fog = function (scene, cam) { const d = cam.position.z; scene.fog = new THREE.Fog(0x3cc4d2, d + 90, d + 1500); };

/* ---------- pixel font (5x7), used flat for the HUD and as real blocks for 3D titles ---------- */
const G = {
  A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110', C: '01110/10001/10000/10000/10000/10001/01110',
  D: '11110/10001/10001/10001/10001/10001/11110', E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001', I: '01110/00100/00100/00100/00100/00100/01110',
  J: '00111/00010/00010/00010/00010/10010/01100', K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001', O: '01110/10001/10001/10001/10001/10001/01110',
  P: '11110/10001/10001/11110/10000/10000/10000', Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100', U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100', W: '10001/10001/10001/10101/10101/11011/10001', X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
  0: '01110/10001/10011/10101/11001/10001/01110', 1: '00100/01100/00100/00100/00100/00100/01110', 2: '01110/10001/00001/00010/00100/01000/11111',
  3: '11110/00001/00001/01110/00001/00001/11110', 4: '00010/00110/01010/10010/11111/00010/00010', 5: '11111/10000/11110/00001/00001/10001/01110',
  6: '00110/01000/10000/11110/10001/10001/01110', 7: '11111/00001/00010/00100/01000/01000/01000', 8: '01110/10001/10001/01110/10001/10001/01110',
  9: '01110/10001/10001/01111/00001/00010/01100',
  '$': '00100/01111/10100/01110/00101/11110/00100', '+': '00000/00100/00100/11111/00100/00100/00000', '-': '00000/00000/00000/11111/00000/00000/00000',
  '.': '00000/00000/00000/00000/00000/01100/01100', ',': '00000/00000/00000/00000/01100/00100/01000', '!': '00100/00100/00100/00100/00100/00000/00100',
  '?': '01110/10001/00001/00010/00100/00000/00100', ':': '00000/01100/01100/00000/01100/01100/00000', '/': '00001/00010/00010/00100/01000/01000/10000',
  "'": '00100/00100/01000/00000/00000/00000/00000', '=': '00000/00000/11111/00000/11111/00000/00000', '(': '00010/00100/01000/01000/01000/00100/00010',
  ')': '01000/00100/00010/00010/00010/00100/01000', '%': '11001/11010/00010/00100/01000/01011/10011',
  '▲': '00000/00100/01110/01110/11111/11111/00000', '▼': '00000/11111/11111/01110/01110/00100/00000',
  '★': '00100/00100/11111/01110/01110/01010/10001', '·': '00000/00000/00000/00100/00000/00000/00000'
};
const GR = {}; for (const k in G) GR[k] = G[k].split('/');
K.glyph = function (ch) { return GR[ch] || GR[ch.toUpperCase()] || null; };
/* Text is drawn as raised block letters: thick strokes, a dark outline, a light top edge and a dark bottom edge. */
const BOLD = 1.34;   // each lit pixel is drawn this many pixels wide
/* width of a string when each font pixel is px wide */
K.textW = function (str, px) { let w = 0; for (const ch of String(str)) w += (K.glyph(ch) ? 5 + BOLD : 3.4) * px; return Math.max(0, w - px); };
function cells(str, fn, adv) { let x = 0; for (const ch of String(str)) { const g = K.glyph(ch); if (!g) { x += adv ? 3.4 : 4; continue; } for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r][c] === '1') fn(x + c, r, g, c); x += adv || 6; } }
function rgb(hex) { let h = String(hex).replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; const n = parseInt(h, 16); return isNaN(n) || h.length !== 6 ? null : [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function mix(c, t, k) { return 'rgb(' + Math.round(c[0] + (t - c[0]) * k) + ',' + Math.round(c[1] + (t - c[1]) * k) + ',' + Math.round(c[2] + (t - c[2]) * k) + ')'; }
const TC = new Map();
/* flat block-letter text. y is the baseline. o: {align: 'left' | 'center' | 'right', plain: true for no outline or bevel} */
K.text2d = function (ctx, str, x, y, px, color, o) {
  o = o || {}; str = String(str); const w = K.textW(str, px), sc = Math.max(1, Math.min(3, ctx.getTransform().a || 1));
  const ol = o.plain ? 0 : Math.max(1, px * .5), dp = o.plain ? 0 : Math.max(1, px * .55), pad = Math.ceil(ol + dp + 2);
  const key = str + '|' + px + '|' + color + '|' + sc + '|' + (o.plain ? 1 : 0); let cv = TC.get(key);
  if (!cv) {
    if (TC.size > 600) TC.clear();
    cv = document.createElement('canvas'); cv.width = Math.ceil((w + pad * 2) * sc); cv.height = Math.ceil((7 * px + pad * 2) * sc);
    const c2 = cv.getContext('2d'), base = rgb(color), cw = px * BOLD + .4, ch = px + .4; c2.scale(sc, sc); c2.translate(pad, pad);
    const draw = function (dx, dy) { cells(str, function (cx, r) { c2.fillRect(cx * px + dx, r * px + dy, cw, ch); }, 5 + BOLD); };
    if (!o.plain) {
      c2.fillStyle = '#04202f';
      for (const d of [[-ol, 0], [ol, 0], [0, -ol], [0, ol], [-ol, -ol], [ol, -ol], [-ol, ol], [ol, ol], [dp, dp + ol], [dp + ol, dp], [dp + ol, dp + ol], [0, dp + ol]]) draw(d[0], d[1]);
    }
    c2.fillStyle = color; draw(0, 0);
    if (!o.plain && base) {
      const hi = mix(base, 255, .55), lo = mix(base, 0, .3), e = Math.max(1, px * .34);
      c2.fillStyle = hi; cells(str, function (cx, r, g, c) { if (r === 0 || g[r - 1][c] !== '1') c2.fillRect(cx * px, r * px, cw, e); }, 5 + BOLD);
      c2.fillStyle = lo; cells(str, function (cx, r, g, c) { if (r === 6 || g[r + 1][c] !== '1') c2.fillRect(cx * px, r * px + px - e, cw, e + .4); }, 5 + BOLD);
    }
    TC.set(key, cv);
  }
  const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  ctx.drawImage(cv, Math.round((x0 - pad) * sc) / sc, Math.round((y - 7 * px - pad) * sc) / sc, cv.width / sc, cv.height / sc);
  return w;
};
/* the same letters as solid blocks: returns one mesh, centred on its middle.
   o: {size: block size, depth, face: colour of the front, side: colour of the edges, material: overrides both} */
K.text3d = function (str, o) {
  o = o || {}; const s = o.size || 6, d = o.depth || s * 2, grp = new THREE.Group(); let n = 0; cells(str, function (c) { n = Math.max(n, c + 1); });
  const w = n * s, box = new THREE.BoxGeometry(s * 1.02, s * 1.02, d).toNonIndexed(), mat = K.mat(0xffffff);
  if (!o.material) {
    const f = new THREE.Color(o.face == null ? 0xffffff : o.face).multiplyScalar(1.5), sd = new THREE.Color(o.side == null ? 0xff5a3c : o.side), top = sd.clone().lerp(new THREE.Color(0xffffff), .35), col = [];
    for (let i = 0; i < 36; i++) { const k = i < 12 ? sd : i < 18 ? top : i < 24 ? sd : i < 30 ? f : sd; col.push(k.r, k.g, k.b); }
    box.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  cells(str, function (c, r) { const m = new THREE.Mesh(box, mat); m.position.set(c * s - w / 2 + s / 2, (3 - r) * s, 0); grp.add(m); });
  return K.bake(grp, o.material || new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .6, emissive: 0xffffff, emissiveIntensity: .1 }));
};
})();
