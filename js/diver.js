/* The thief: a chunky cartoon diver in a horizontal swimming pose, facing +X, origin at the chest.
   DW.models.diver() -> { group, update(t, s) }   s = { vest: 0..1, load: 0..10, speed: 0..1 }
   About 74 long (nose to flipper tips) and about 36 tall with the vest flat. */
(function () {
'use strict';
const K = DW.K, P = K.PAL;
const C = {
  shirtW: 0xf7f7f2, shirtB: 0x23242f, pants: 0x34447a, pantsLt: 0x4a5c9c, belt: 0x74482a,
  beanie: 0x2a2e42, cuff: 0x464d6b, mask: 0x16161d, skin: P.skin, skinShade: 0xe9b287, skinLow: 0xffe2c4, blush: 0xf59a8c,
  vest: 0xff8a1f, vestHi: 0xffa63d, vestSeam: 0xe0640c, jacket: 0xd95c0a, strap: 0x2a2e42,
  fin: 0x19c48c, finDark: 0x0e9c70, finLight: 0x5fe3b4,
  snorkel: 0xffd23c, snorkelTip: 0xff4f4f, rubber: 0x2b2f3d,
  sack: 0xa8742f, sackDark: 0x7a5220, sackLight: 0xc08a3e
};
const WHITE = function () { return K.mat(0xffffff); };

/* A low-poly skin stretched over a row of elliptical rings.
   axis 'x': each station is [x, ry, rz, yOffset, colour]; axis 'y': [y, rx, rz, xOffset, colour].
   The colour of a station paints the band that starts at it (it carries on until the next colour).
   o: { phase: turn the rings by this fraction of a facet, arc: [from, to] in radians for an open strip } */
function loft(axis, st, seg, o) {
  o = o || {};
  const full = !o.arc, a0 = o.arc ? o.arc[0] : 0, a1 = o.arc ? o.arc[1] : Math.PI * 2, n = full ? seg : seg + 1, ph = o.phase || 0;
  const rings = [], cen = [0, 0, 0]; let cnt = 0;
  for (const s of st) {
    const r = [];
    for (let k = 0; k < n; k++) {
      const a = a0 + (k + ph) / seg * (a1 - a0), c = Math.cos(a), sn = Math.sin(a), off = s[3] || 0;
      const p = axis === 'x' ? [s[0], off + s[1] * c, s[2] * sn] : [off + s[1] * c, s[0], s[2] * sn];
      r.push(p); cen[0] += p[0]; cen[1] += p[1]; cen[2] += p[2]; cnt++;
    }
    rings.push(r);
  }
  cen[0] /= cnt; cen[1] /= cnt; cen[2] /= cnt;
  const pos = [], col = [], cc = new THREE.Color(); let cur = 0xffffff;
  function tri(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-8) return;
    const d = nx * ((a[0] + b[0] + c[0]) / 3 - cen[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - cen[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - cen[2]);
    if (d < 0) { const t = b; b = c; c = t; }
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) col.push(cc.r, cc.g, cc.b);
  }
  for (let i = 0; i < st.length - 1; i++) {
    if (st[i][4] != null) cur = st[i][4];
    cc.set(cur);
    for (let k = 0; k < seg; k++) {
      const k2 = full ? (k + 1) % seg : k + 1, a = rings[i][k], b = rings[i][k2], c = rings[i + 1][k2], d = rings[i + 1][k];
      /* alternate the diagonal so facets read as hand-cut rather than as a spiral */
      if ((i + k) % 2) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, WHITE());
}
function at(m, x, y, z, rx, ry, rz) { m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0); return m; }
function grp() { const g = new THREE.Group(); for (let i = 0; i < arguments.length; i++) g.add(arguments[i]); return g; }
function twin(m) { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = true; c.receiveShadow = true; return c; }
/* a flat plate cut from an outline in the XZ plane ([x, z] points), th thick, centred on y = 0 */
function plate(pts, th, colour) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], -pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], -pts[i][1]); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, steps: 1 }); g.translate(0, 0, -th / 2); g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, K.mat(colour));
}
function tris(o) { let n = 0; o.traverse(function (m) { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }); return n; }

DW.models.diver = function () {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  body.scale.setScalar(.9);   // everything below is modelled a touch large, then brought to 74 long

  /* ---------- torso: striped shirt, belt, trousers; the fixed vest jacket sits on top ---------- */
  const W = C.shirtW, B = C.shirtB;
  const torso = loft('x', [
    [12.5, 4.6, 5.0, 1.0, W], [9.5, 8.0, 8.8, .3, B], [6.5, 9.5, 10.3, -.2, W], [3.5, 10.1, 10.9, -.5, B], [.5, 10.3, 11.1, -.7, W],
    [-2.5, 10.4, 11.1, -.8, B], [-5.5, 10.2, 10.9, -.8, W], [-8.5, 9.8, 10.5, -.7, B], [-11.5, 9.2, 9.9, -.5, C.belt],
    [-13.0, 8.8, 9.5, -.4, C.pants], [-16.5, 7.0, 8.3, 0], [-19.3, 3.8, 5.4, .3], [-20.2, 0, 0, .3]
  ], 12);
  const jacket = loft('x', [
    [3.4, 9.9, 10.7, -.5, C.jacket], [3.0, 11.0, 11.8, -.55], [-5.0, 11.2, 11.9, -.8], [-5.4, 10.0, 10.7, -.8]
  ], 12);
  /* shoulder straps of the jacket, running forward over the shoulders */
  const strapG = new THREE.BoxGeometry(6.5, 1.1, 2.6);
  const strapL = at(new THREE.Mesh(strapG, K.mat(C.jacket)), 5.6, 8.3, 4.6, .42, 0, -.2), strapR = at(new THREE.Mesh(strapG, K.mat(C.jacket)), 5.6, 8.3, -4.6, -.42, 0, -.2);
  const strap = loft('x', [[-.2, 11.1, 11.9, -.65, 0xa8470a], [-.3, 11.55, 12.3, -.65], [-1.9, 11.6, 12.35, -.7], [-2.0, 11.15, 11.95, -.7]], 12);
  const clasp = at(new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.0, 1.0), K.mat(P.steel)), -1.1, -.3, 12.2);
  const buckle = at(new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 1.2), K.goldMat()), -12.2, -.6, 9.9);
  body.add(K.bake(grp(torso, jacket, strapL, strapR, strap, clasp)));
  buckle.castShadow = true; body.add(buckle);

  /* ---------- the buoyancy bladder: built fully inflated, squeezed flat by update ---------- */
  const O = C.vest;
  const bladderMesh = K.bake(grp(loft('x', [
    [-4.7, 8.6, 9.2, 0, C.vestSeam], [-4.3, 13.2, 12.8, 0, O], [-2.9, 15.6, 14.8, 0, C.vestHi], [-1.0, 16.2, 15.3, 0, O], [-.35, 14.9, 14.1, 0, C.vestSeam],
    [.35, 14.9, 14.1, 0, O], [1.0, 16.2, 15.3, 0, C.vestHi], [2.9, 15.6, 14.8, 0, O], [4.3, 13.2, 12.8, 0, C.vestSeam], [4.7, 8.6, 9.2, 0]
  ], 12),
    /* the little red inflator valve on top */
    at(loft('y', [[0, 1.5, 1.5, 0, C.rubber], [1.0, 1.5, 1.5, 0, C.snorkelTip], [2.2, 2.1, 2.1, 0], [3.0, 1.6, 1.6, 0], [3.2, 0, 0, 0]], 6), -1.9, 15.2, 4.2, .25, 0, 0)));
  const bladder = grp(bladderMesh); bladder.position.set(-1, -.65, 0); body.add(bladder);

  /* ---------- head ---------- */
  const head = new THREE.Group(), S = C.skin; head.position.set(21.5, 3.6, 0); body.add(head);
  const hb = new THREE.Group(), hs = new THREE.Group();
  hs.add(loft('y', [
    [-11.2, 0, 0, 1.4, C.skinLow], [-10.2, 6.0, 5.6, 1.3, C.skinLow], [-6.8, 10.6, 10.2, .8, S], [-2, 11.8, 11.3, 0], [3, 11.6, 11.1, 0], [7, 9.6, 9.2, -.3], [10, 6, 5.8, -.5], [11.3, 0, 0, -.5]
  ], 12));
  /* burglar mask: a raised band right round the head */
  hb.add(loft('y', [[-1.6, 11.5, 11.0, 0, C.mask], [-.8, 12.3, 11.8, 0], [4.6, 11.7, 11.2, -.1], [6.6, 10.2, 9.8, -.3]], 12));
  /* beanie, pushed back off the forehead, with a rolled cuff and a stubby tip */
  const beanie = grp(loft('y', [
    [3.6, 12.9, 12.4, 0, C.cuff], [7.2, 12.4, 11.9, -.1], [7.6, 11.4, 10.9, -.2, C.beanie],
    [10.6, 9.8, 9.4, -.9], [13.2, 6.8, 6.5, -2.0], [15.0, 3.4, 3.2, -3.1], [15.6, 2.2, 2.1, -3.5, C.cuff], [17.2, 2.4, 2.3, -4.1], [18.0, 0, 0, -4.3]
  ], 12));
  beanie.rotation.z = .17; hb.add(beanie);
  const EY = 2.7;
  /* nose and cheeks */
  hs.add(at(loft('x', [[-1, 2.3, 2.4, 0, S], [.9, 2.2, 2.3, -.1], [2.2, 1.3, 1.4, -.2], [2.5, 0, 0, -.2]], 6), 11.2, -3.6, 0));
  for (const sd of [1, -1]) {
    const a = sd * 1.1;
    hs.add(at(loft('x', [[0, 2.1, 2.4, 0, C.blush], [.35, 1.5, 1.8, 0], [.4, 0, 0, 0]], 6), Math.cos(a) * 11.5, -4.4, Math.sin(a) * 10.9, 0, -a, -.2));
    /* pupils, looking ahead */
    const e = sd * 1.0;
    hb.add(at(grp(at(loft('x', [[0, 1.75, 1.5, 0, C.mask], [.45, 1.5, 1.3, 0], [.6, 0, 0, 0]], 6), .85, .1, -sd * .55)), Math.cos(e) * 12.15, EY, Math.sin(e) * 11.65, 0, -e, 0));
  }
  /* snorkel: mouthpiece, tube round the cheek and up past the ear, red tip */
  const tube = new THREE.CatmullRomCurve3([[11.2, -8.0, 1.0], [10.2, -8.4, 6.2], [5.8, -7.0, 11.4], [1.0, -1.5, 13.6], [-1.4, 7, 14.4], [-2.6, 14.5, 14.0]].map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
  hb.add(new THREE.Mesh(new THREE.TubeGeometry(tube, 9, 1.35, 5, false), K.mat(C.snorkel)));
  hb.add(at(loft('y', [[0, 1.5, 1.5, 0, C.snorkelTip], [.3, 1.9, 1.9, 0], [3.2, 1.9, 1.9, 0], [3.8, 1.2, 1.2, 0], [3.9, 0, 0, 0]], 6), -2.65, 14.2, 14.0, -.04, 0, .14));
  hb.add(at(loft('x', [[-1.5, 2.2, 3.0, 0, C.rubber], [.6, 2.0, 2.8, 0], [1.3, 1.2, 1.8, 0], [1.4, 0, 0, 0]], 6), 10.6, -8.1, .6));
  head.add(K.bake(hb));
  head.add(K.bake(hs, K.mat(0xffffff, { vertexColors: true, emissive: 0xc9713f, emissiveIntensity: .38 })));
  /* the whites of the eyes glow a little so they read at any size */
  const eyeMat = K.mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: .32, roughness: .5 });
  const eyes = new THREE.Group();
  for (const sd of [1, -1]) {
    const e = sd * 1.0;
    eyes.add(at(loft('x', [[-.6, 3.3, 2.9, 0, 0xffffff], [.4, 3.3, 2.9, 0], [.85, 2.4, 2.1, 0], [.95, 0, 0, 0]], 8), Math.cos(e) * 12.15, EY, Math.sin(e) * 11.65, 0, -e, 0));
  }
  head.add(K.bake(eyes, eyeMat));
  /* ---------- arms: striped sleeve, mitten hand; built hanging down from the shoulder ---------- */
  const armMesh = K.bake(grp(loft('y', [
    [1.6, 0, 0, 0, W], [1.0, 3.3, 3.3, 0, W], [-2.2, 4.0, 3.9, 0, B], [-5.2, 3.8, 3.7, 0, W], [-8.0, 3.5, 3.4, 0, B], [-8.8, 3.1, 3.0, .1, S],
    [-11.6, 4.1, 3.5, .5], [-14.2, 3.4, 2.9, .8], [-15.6, 0, 0, .9]
  ], 8), at(loft('y', [[.5, 1.3, 1.3, 0, S], [-1.6, 1.5, 1.4, .3], [-2.8, .9, .9, .5], [-3.0, 0, 0, .5]], 5), 3.4, -10.6, 0, 0, 0, .5)));
  const arms = [];
  for (const sd of [1, -1]) {
    const m = sd > 0 ? armMesh : twin(armMesh), swing = grp(m), splay = grp(swing);
    splay.position.set(7.0, -4.2, sd * 9.6); splay.rotation.x = -sd * .3; body.add(splay); arms.push(swing);
  }

  /* ---------- legs and flippers ---------- */
  const legMesh = K.bake(grp(loft('x', [[2.2, 0, 0, 0, C.pants], [1.2, 4.7, 4.5, 0, C.pants], [-4.2, 4.3, 4.1, 0], [-8.2, 3.5, 3.4, 0, C.pantsLt], [-9.2, 3.6, 3.5, 0, S], [-9.5, 2.7, 2.7, 0]], 8)));
  const D = C.finDark;
  const finBase = K.bake(grp(
    loft('x', [[1.9, 0, 0, 0, D], [1.5, 3.2, 3.5, 0, D], [-1.5, 3.3, 3.9, 0], [-4.8, 2.0, 4.4, -.2], [-6.9, 0, 0, -.3]], 8),
    plate([[-3.2, -3.9], [-9.4, -5.6], [-9.4, 5.6], [-3.2, 3.9]], 2.0, C.fin)));
  const finTip = K.bake(grp(
    plate([[.2, -5.6], [-7.0, -7.2], [-10.6, -6.4], [-9.4, -3.0], [-8.2, 0], [-9.4, 3.0], [-10.6, 6.4], [-7.0, 7.2], [.2, 5.6]], 1.5, C.fin),
    plate([[.3, -1.3], [-6.4, -.8], [-6.4, .8], [.3, 1.3]], 2.3, C.finLight),
    plate([[.3, -5.75], [-6.9, -7.35], [-7.1, -6.2], [.3, -4.7]], 2.2, D), plate([[.3, 4.7], [-7.1, 6.2], [-6.9, 7.35], [.3, 5.75]], 2.2, D)));
  const legs = [];
  for (const sd of [1, -1]) {
    const first = sd > 0, leg = grp(first ? legMesh : twin(legMesh)), fin = grp(first ? finBase : twin(finBase)), tip = grp(first ? finTip : twin(finTip));
    tip.position.set(-9.2, 0, 0); fin.add(tip); fin.position.set(-10.2, 0, 0); fin.rotation.x = -sd * .42; leg.add(fin);
    const out = grp(leg); out.position.set(-16.2, -.4, sd * 4.9); out.rotation.y = -sd * .2; body.add(out);
    legs.push({ leg: leg, fin: fin, tip: tip, sd: sd });
  }

  /* ---------- loot sack on a short rope under the belt ---------- */
  const sackPivot = new THREE.Group(); sackPivot.position.set(-10.5, -9.4, 0); body.add(sackPivot);
  const rope = K.mesh(new THREE.CylinderGeometry(.75, .75, 5.4, 5), P.rope, 0, -2.4, 0); sackPivot.add(rope);
  const sack = new THREE.Group(); sack.position.set(0, -4.6, 0); sackPivot.add(sack);
  const sk = loft('y', [
    [2.3, 0, 0, 0, C.sackLight], [2.9, 3.9, 3.9, 0, C.sackLight], [.7, 1.9, 1.9, 0, P.rope], [-.5, 2.1, 2.1, 0, C.sackLight], [-3.2, 6.2, 5.9, 0, C.sack],
    [-7.4, 9.3, 8.8, .2], [-11.2, 10.2, 9.6, .1], [-14.4, 8.8, 8.3, 0, C.sackDark], [-16.6, 5.0, 4.8, 0], [-17.3, 0, 0, 0]
  ], 8, { phase: .5 });
  K.jitter(sk.geometry, .55, K.rng(11));
  sack.add(K.bake(grp(sk)));
  const dollar = K.text3d('$', { size: 1.5, depth: 1.6 }); dollar.position.set(.1, -9.3, 8.7); dollar.rotation.x = .05; sack.add(dollar);

  root.userData.triangles = tris(root);

  /* ---------- animation ---------- */
  let last = null, ph = 0;
  function update(t, s) {
    s = s || {};
    const vest = Math.min(1, Math.max(0, +s.vest || 0)), load = Math.min(10, Math.max(0, +s.load || 0)), speed = Math.min(1, Math.max(0, s.speed == null ? .5 : +s.speed));
    const rate = 2.6 + 7.4 * speed;
    if (last == null || t < last) ph = t * rate; else ph += (t - last) * rate;
    last = t;
    const sn = Math.sin(ph), amp = .55 + .45 * speed;

    /* vest: flat at 0, a fat two-lobed ring at 1, with a soft wobble while it is full of air */
    const puff = vest * vest * (3 - 2 * vest), wob = 1 + Math.sin(t * 7) * .018 * puff;
    bladder.scale.set(.9 + .75 * puff, (.66 + .34 * puff) * wob, (.72 + .28 * puff) * (2 - wob));
    bladder.position.y = -.65 + puff * .8;

    /* a gentle roll of the whole body, the head steadies itself */
    body.rotation.z = sn * .028 * amp; body.position.y = Math.sin(ph * .5) * .5;
    head.rotation.z = .07 - sn * .035 * amp + puff * .05;
    
    /* doggy paddle: the arms move out of the way of the vest as it swells */
    for (let i = 0; i < 2; i++) {
      const a = arms[i], sd = i ? -1 : 1;
      a.rotation.z = .5 + Math.sin(ph + (i ? Math.PI : 0)) * .7 * amp + puff * .25;
      a.parent.position.z = sd * (9.6 + puff * 1.6); a.parent.rotation.x = -sd * (.3 + puff * .32);
    }
    /* flutter kick: each joint lags the one before it, so the blade whips */
    for (const L of legs) {
      const p = ph + (L.sd > 0 ? 0 : Math.PI);
      L.leg.rotation.z = Math.sin(p) * .42 * amp;
      L.fin.rotation.z = Math.sin(p - .9) * .34 * amp - .05;
      L.tip.rotation.z = Math.sin(p - 1.7) * .5 * amp;
    }
    /* the sack: hidden when empty, heavier and rounder with every piece of loot; it trails behind and swings */
    if (load <= 0) sackPivot.visible = false;
    else {
      const k = load / 10, sc = .44 + .56 * Math.pow(k, .65), fat = .9 + .18 * k;
      sackPivot.visible = true; sack.scale.set(sc * fat, sc, sc * fat);
      sackPivot.rotation.z = -.1 - .22 * speed + Math.sin(ph * .5 + .6) * (.16 - .08 * k);
      sack.rotation.z = Math.sin(ph * .5 - .5) * .1;
    }
  }
  update(0, { vest: 0, load: 0, speed: .5 }); last = null;
  return { group: root, update: update, triangles: root.userData.triangles };
};
})();
