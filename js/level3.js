/* Level 3, The Getaway. The thief races home on the surface with the cops behind him.
   The boat starts full of gold. Gold is weight: a heavy boat rides low and slow, so the cops gain,
   waves swamp it and rocks under the surface catch its keel. One tap throws one bar overboard.
   The score is what is still aboard at the hideout.
   Same pattern as level1.js: rules in fresh/update/idle, 3D actors in build/pose, flat labels in ui, autopilot in bot.
   Game coordinates: x right, y DOWN, 960x540. Waterline y = 96. */
(function () {
'use strict';
const LV = DW.levels = DW.levels || [], W = 960, SURF = 96, DX = 280;
const BAR = 500, START = 14, MAXLOAD = 14, ROUND = 50;
const BOTSAFE = .06;               // the autopilot wants this much lead left at the hideout
const HINTLEAD = .25;             // below this lead the hint pill says to throw, if the cops would win the race
const BS = 1.25;                 // size of the getaway boat
const SINK = 1.6;                // how far one bar pushes the boat down
const CAM_PLAY = 215, CAM_OVER = 126;
let M = null;                    // this level's 3D actors, made in build()
let cur = null;                  // the state last seen, for the camera and the result title
const clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
const smooth = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/* the load at which the cops neither gain nor fall back: generous at the start, tight near home.
   The sea sets one limit (see plan) and the cops set this one. In the first half the sea is the stricter of the two;
   in the second half the cops are, so a boat that only just clears the waves and rocks is slowly being caught. */
const B0 = 12.3, B1 = 4.6;
function balance(t) { return B0 - B1 * clamp(t / ROUND, 0, 1); }
const LEAD0 = .72, LOSEK = .03, GAINK = .012;   // the lead at the start; lead lost per second for each bar over the balance, and won for each bar under it
function leadRate(trend) { return trend * (trend < 0 ? LOSEK : GAINK); }   // the cops close fast on a heavy boat; a light boat only edges away
/* the lead at the hideout if the load stays as it is from now on */
function leadAtHome(G) { let l = G.lead; for (let t = G.t; t < ROUND; t += .5) l = Math.min(1, l + leadRate(balance(t + .25) - G.load) * Math.min(.5, ROUND - t)); return l; }
function copsX(px, lead) { return px - 190 - lead * 150; }               // where the police boat sits: always in the picture, alongside at zero
function boatSpeed(load) { return 430 - 13 * load; }
function rideY(load) { return (load - 4) * SINK; }                       // how far below its marks the boat sits
function waveH(max) { return 27 + (14 - max) * 3; }
function rockDepth(max) { return 14.6 * BS + rideY(max + .5) + 6; }       // the keel of a boat carrying max just clears it

/* the whole run is laid out at the start: a hazard about every 4.6 seconds, floating gold in the gaps */
function plan(G) {
  const R = Math.random, ev = [], maxes = [11, 10, 10, 9, 10, 9, 9, 10, 9];
  for (let i = 0; i < maxes.length; i++) {
    const t = 4.6 + i * 4.6 + (i ? (R() - .5) * .7 : 0);
    let mx = maxes[i]; if (i > 1 && R() < .3) mx++;
    ev.push({ t: t, haz: i % 2 ? 'rock' : 'wave', max: mx });
    if (i < maxes.length - 1 && R() < .68) ev.push({ t: t + 2.1 + R() * .7, n: R() < .25 ? 2 : 1 });
  }
  ev.push({ t: 43.7, n: 1 }, { t: 45.3, n: R() < .35 ? 2 : 1 });
  ev.sort(function (a, b) { return a.t - b.t; }); G.ev = ev; G.evi = 0;
}

function splash(G, x, n, power, io) {
  for (let i = 0; i < n; i++) G.spl.push({ x: x + io.rnd(-12, 12), y: SURF - 2, vx: io.rnd(-90, 90) * power - 60, vy: -io.rnd(120, 300) * power, t: 0, life: io.rnd(.5, .95), s: io.rnd(2.2, 4.6) * (.7 + power * .4) });
}
function throwBar(G, io, quiet) {
  if (G.load <= 0) return;
  G.load--; G.banked = G.load * BAR; G.thrownN++;
  G.thrown.push({ x: G.px - 26, y: SURF - 26 + G.ride, vx: -io.rnd(95, 135), vy: -io.rnd(300, 350), t: 0, wet: false, sp: io.rnd(-7, 7) });
  if (!quiet) { io.pop(G.px - 30, SURF - 74, '-' + io.money(BAR), '#ff8a7a', 18, 34); io.tone(560, .12, 'square', .05, 250); }
}
/* things that keep moving whether or not a round is on: thrown bars, spray, the boat settling on its marks */
function stepFx(G, dt, io, v) {
  G.ride += (rideY(G.load) - G.ride) * Math.min(1, dt * 6);
  for (const b of G.thrown) {
    b.t += dt;
    if (!b.wet) { b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y > SURF && b.vy > 0) { b.wet = true; b.y = SURF; splash(G, b.x, 7, .75, io); if (G.mode === 'play') io.noise(.14, .05); } }
    else { b.x -= v * .85 * dt; b.y += 80 * dt; }
  }
  G.thrown = G.thrown.filter(function (b) { return b.x > -60 && b.y < SURF + 300; });
  for (const p of G.spl) { p.t += dt; p.vy += 620 * dt; p.x += (p.vx - v * .25) * dt; p.y += p.vy * dt; }
  G.spl = G.spl.filter(function (p) { return p.t < p.life && p.y < SURF + 4; });
}
function hit(G, io, h) {
  const lost = Math.min(2, G.load); G.load -= lost; G.banked = G.load * BAR; G.lead = Math.max(0, G.lead - .18); G.hull--; G.inv = 1.3; G.shake = .45; G.jolt = 1;
  io.pop(G.px + 10, SURF - 84, (h.haz === 'wave' ? 'SWAMPED! -' : 'CRUNCH! -') + io.money(lost * BAR), '#ff6b5e', 24);
  if (G.hull > 0) io.pop(G.px + 170, SURF - 40, 'HULL ' + G.hull + ' OF 3', '#ffd0d0', 15, 30);
  for (let i = 0; i < 5 * lost; i++) G.parts.push({ x: G.px - 20, y: SURF - 20, vx: io.rnd(-260, 60), vy: io.rnd(-260, -60), t: 0 });
  splash(G, G.px + 30, h.haz === 'wave' ? 26 : 12, 1.25, io);
  io.tone(200, .35, 'sawtooth', .11, 55); io.noise(.3, .13);
}

LV[3] = {
  name: 'THE GETAWAY', vehicle: 'BOAT', goal: 4000, round: ROUND, timer: 'HOME IN (SEC)', stash: 'ABOARD',
  control: { tap: 'THROW ONE GOLD BAR OVERBOARD' },
  howto: ['Gold is heavy. A heavy boat is low and slow.', 'Slow boats get caught. Low boats get hit.', 'You only keep the gold still aboard at home.'],
  vignette: 'COPS ON YOUR TAIL!',
  results: {
    win: { title: 'ESCAPED', sub: function (G, io) { return 'You reached the hideout with ' + io.money(G.banked) + ' still aboard.'; } },
    busted: { get title() { return cur && cur.why === 'broke' ? 'BROKE' : 'BUSTED'; },
      sub: function (G, io) { return G.why === 'broke' ? 'You got home, but ' + io.money(G.goal - G.banked) + ' short. Too much went overboard.' : 'Too heavy, too slow. The cops took the lot.'; } },
    drown: { title: 'SUNK', sub: 'Three hard knocks and the boat went down, gold and all.' }
  },
  /* the camera rises so the waterline sits mid-screen in play, and moves the boats clear of the result panel after */
  get camDy() { const G = cur; if (!G || G.mode === 'title') return 0; return G.mode === 'over' ? CAM_PLAY + (CAM_OVER - CAM_PLAY) * smooth(G.overT / .9) : CAM_PLAY; },

  fresh: function (G) {
    cur = G; const title = G.mode === 'title';
    Object.assign(G, { load: title ? 12 : START, lead: LEAD0, hull: 3, px: title ? 150 : DX, v: boatSpeed(START), ride: rideY(title ? 12 : START), trend: 0,
      haz: [], pick: [], thrown: [], spl: [], ev: [], evi: 0, inv: 0, jolt: 0, rep: 0, heldT: 0, coveX: 2400, sinkY: 0, why: null, copX: null, thrownN: 0, hazSeen: 0, demoKey: false, beepT: 0, botLast: -9, botTap: false });
    G.banked = G.load * BAR; G.shown = G.banked; G.gauge = G.lead; G.gaugeLabel = 'LEAD OVER THE COPS'; G.gaugeLow = .25;
    if (!title) plan(G);
  },

  /* one step of play. io: {hold, pressed, pop, tone, noise, end, rnd, R, money} */
  update: function (G, dt, io) {
    cur = G; G.time -= dt; G.inv = Math.max(0, G.inv - dt); G.jolt = Math.max(0, G.jolt - dt * 2.2);
    /* the one button: a tap throws one bar. Resting on it throws another now and then, slowly, with a warning. */
    G.heldT = Math.max(0, G.heldT - dt);
    if (io.pressed) { throwBar(G, io); G.rep = 0; }
    else if (io.hold) { G.rep += dt; if (G.rep > .8) { G.rep -= .55; if (G.load > 0) { throwBar(G, io); G.heldT = 3; } } } else G.rep = 0;

    G.v += (boatSpeed(G.load) - G.v) * Math.min(1, dt * 3); G.scroll += G.v * dt;
    G.trend = balance(G.t) - G.load; G.lead = Math.min(1, G.lead + leadRate(G.trend) * dt);

    /* what is coming: a horn one second before it shows, then it rides in from the right */
    for (let i = G.evi; i < G.ev.length; i++) { const e = G.ev[i]; if (e.t - G.t > 1.2) break; if (e.haz && !e.warned) { e.warned = true; io.tone(190, .14, 'sawtooth', .05); io.tone(190, .14, 'sawtooth', .05, 0, .2); } }
    while (G.evi < G.ev.length && G.t >= G.ev[G.evi].t) { const e = G.ev[G.evi++];
      if (e.haz) G.haz.push({ haz: e.haz, max: e.max, x: W + 110, done: false, ph: io.R() * 6 }); else G.pick.push({ n: e.n, x: W + 60, got: false, ph: io.R() * 6 }); }

    for (const h of G.haz) {
      h.x -= (G.v + (h.haz === 'wave' ? 55 : 0)) * dt;
      if (!h.done && h.x < G.px + (h.haz === 'wave' ? 50 : 62)) {
        h.done = true; G.hazSeen++;
        if (G.load > h.max) { hit(G, io, h); if (G.hull <= 0) { G.why = 'sunk'; G.banked = 0; return io.end('drown'); } }   // the gold goes down with the boat
        else { io.pop(G.px + 30, SURF - 80, h.haz === 'wave' ? 'OVER THE TOP!' : 'CLEARED IT!', '#7dffb0', 16, 30); io.tone(700, .08, 'triangle', .06, 1050); if (h.haz === 'wave') splash(G, G.px + 70, 8, .8, io); }
      }
    }
    G.haz = G.haz.filter(function (h) { return h.x > -260; });

    for (const p of G.pick) {
      p.x -= G.v * dt;
      if (!p.got && p.x < G.px + 78 && p.x > G.px - 40) {
        const n = Math.min(p.n, MAXLOAD - G.load);
        if (n > 0) { p.got = true; G.load += n; G.banked = G.load * BAR; G.bankFlash = .5; io.pop(G.px + 20, SURF - 70, '+' + io.money(n * BAR), '#ffe066', 20);
          for (let i = 0; i < 3 * n; i++) G.fly.push({ t: 0, d: i * .05, x: p.x + io.rnd(-8, 8), y: SURF - 14, tx: G.px - 26, ty: SURF - 30 });
          io.tone(880, .08, 'square', .05, 1320); io.tone(1320, .12, 'triangle', .07, 0, .07); }
        else if (!p.full) { p.full = true; io.pop(G.px + 20, SURF - 70, 'BOAT IS FULL!', '#ff7b6b', 16); }
      }
    }
    G.pick = G.pick.filter(function (p) { return p.x > -80; });

    stepFx(G, dt, io, G.v);
    if (G.time < 4.2) { const tx = 884 + Math.max(0, G.time) * G.v; G.coveX = G.coveX > 2300 ? tx : G.coveX + (tx - G.coveX) * Math.min(1, dt * 10); }

    G.gauge = G.lead; G.gaugeLabel = G.trend < -.05 ? 'LEAD: COPS ARE GAINING' : G.lead >= 1 ? 'LEAD: FAR AHEAD' : 'LEAD: PULLING AWAY';
    if (G.lead < .25) { G.beepT -= dt; if (G.beepT <= 0) { G.beepT = .4; io.tone(520, .08, 'square', .06); } }
    let need = 0, kind = ''; for (const h of G.haz) if (!h.done && G.load - h.max > need) { need = G.load - h.max; kind = h.haz; }
    G.hint = need > 0 ? 'TOO HEAVY FOR THAT ' + (kind === 'wave' ? 'WAVE' : 'ROCK') + '! TAP: THROW ' + need
      : G.heldT > 0 ? 'TAP, do not hold! One tap = one bar'
      : G.t < 5.5 && G.thrownN < 2 ? 'TAP: throw gold. Light boat = fast boat'
      : G.banked < G.goal ? 'Under the goal! Stop throwing gold'
      : G.lead < HINTLEAD && G.trend < 0 && leadAtHome(G) < 0 ? 'Cops closing! TAP to throw gold'
      : G.time < 9 && G.banked - G.goal <= BAR ? 'Almost home. Keep ' + io.money(G.goal) + ' aboard'
      : G.t < 12 && G.trend >= 0 && G.lead > .5 ? 'Every bar you throw is money gone' : null;

    if (G.lead <= 0) { G.lead = 0; G.gauge = 0; G.why = 'caught'; G.banked = 0; return io.end('busted'); }   // the cops take the lot
    if (G.time <= 0) { G.time = 0; if (G.banked >= G.goal) io.end('win'); else { G.why = 'broke'; io.end('busted'); } }
  },

  /* cosmetic motion when nobody is playing: the title demo and the end of a round */
  idle: function (G, dt, io) {
    cur = G;
    if (G.mode === 'title') {
      G.v = 150; G.scroll += G.v * dt;
      const k = Math.sin(G.t * 5) > .3;                                   // the title's key blinks on this beat; throw with it
      if (k && !G.demoKey) { if (G.load <= 6) { G.load = 12; G.bankFlash = .5; } else throwBar(G, io, true); }
      G.demoKey = k; stepFx(G, dt, io, G.v); return;
    }
    const home = G.result === 'win' || G.why === 'broke';
    G.v *= Math.exp(-2.6 * dt); G.scroll += G.v * dt; G.jolt = Math.max(0, G.jolt - dt * 2.2); G.inv = 0;
    for (const h of G.haz) h.x -= (G.v + (h.haz === 'wave' ? 170 : 0)) * dt; for (const p of G.pick) p.x -= G.v * dt;
    if (G.copX == null) G.copX = copsX(DX, G.lead);
    if (home) { G.px += (836 - G.px) * Math.min(1, dt * 2.2); G.copX -= (G.v * .6 + 150) * dt; G.gaugeLabel = 'LEAD OVER THE COPS'; }
    else { G.px += (238 - G.px) * Math.min(1, dt * 2.5); G.copX += (G.px - 196 - G.copX) * Math.min(1, dt * 2.5); if (G.why === 'sunk') G.sinkY = Math.min(36, G.sinkY + dt * 22); }
    stepFx(G, dt, io, G.v);
  },
  demoHold: function (G) { return Math.sin(G.t * 5) > .3; },

  /* make the 3D actors once. api: {group, make(name, args), K, THREE, C} */
  build: function (api) {
    const T = api.THREE, K = api.K, P = K.PAL, rnd = K.rng(31), V = function (x, y, z) { return new T.Vector3(x, y, z); };
    M = { boat: api.make('boat'), thief: api.make('diver'), police: api.make('police'), waves: [], rocks: [], rafts: [], bars: [], dummy: new T.Object3D() };
    M.boat.group.scale.setScalar(BS); M.police.group.scale.setScalar(1.15); M.police.group.rotation.y = Math.PI;
    /* the thief stands at the bow, leaning into the wind */
    M.thief.group.scale.setScalar(.6); M.thief.group.position.set(31, 17, 0); M.thief.group.rotation.z = 1.2; M.boat.group.add(M.thief.group);
    api.group.add(M.boat.group, M.police.group);

    /* a vertex-coloured triangle soup, for the shapes below */
    const soup = function () { const Ps = [], Cs = [], c = new T.Color(); return {
      tri: function (a, b, d, h) { c.set(h); for (const p of [a, b, d]) { Ps.push(p.x, p.y, p.z); Cs.push(c.r, c.g, c.b); } },
      quad: function (a, b, d, e, h) { this.tri(a, b, d, h); this.tri(a, d, e, h); },
      mesh: function () { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(Ps, 3)); g.setAttribute('color', new T.Float32BufferAttribute(Cs, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, K.bakedMat()); m.castShadow = true; m.receiveShadow = true; return m; } }; };
    const mixc = function (a, b, k) { return new T.Color(a).lerp(new T.Color(b), k); };

    /* ---------- a big wave: a ridge of water running into the distance, steep face toward the boat, foam on the crest ---------- */
    const waveMesh = function () {
      const s = soup(), prof = [[-46, -8], [-28, 24], [-9, 36], [15, 20], [82, -8]], zs = [128, 74, 18, -40, -104, -176, -262], rings = [];
      zs.forEach(function (z, i) { const dx = i < 2 ? 0 : (rnd() - .5) * 22, hk = i < 2 ? 1 : .84 + rnd() * .28; rings.push(prof.map(function (p) { return V(p[0] + dx, p[1] > 0 ? p[1] * hk : p[1], z); })); });
      const cols = [[0x62d8e4, 0x4fcbdb], [0xffffff, 0xeafcff], [0xb9f1f5, 0x8fe4ec], [0x3cbfd3, 0x2fb1c9]];
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < prof.length - 1; j++) s.quad(rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j], cols[j][i % 2]);
      const f = rings[0]; s.tri(f[0], f[1], f[4], 0x35b6cd); s.tri(f[1], f[3], f[4], 0x35b6cd); s.tri(f[1], f[2], f[3], 0x6fdbe6);   // the cut face toward the camera
      const g = new T.Group(); g.add(s.mesh());
      for (let i = 0; i < 9; i++) { const z = 120 - i * 44 + rnd() * 16, b = K.mesh(new T.IcosahedronGeometry(5 + rnd() * 5, 0), K.mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: .35 }), -14 - rnd() * 14, 30 + rnd() * 7, z); b.scale.y = .7; b.castShadow = false; g.add(b); }
      return g;
    };
    for (let i = 0; i < 3; i++) { const w = waveMesh(); w.visible = false; M.waves.push(w); api.group.add(w); }

    /* ---------- a rock pinnacle: its head just under the surface, a warning buoy bobbing above it ---------- */
    const rockMesh = function (seed) {
      const r = K.rng(seed), g = new T.Group(), body = new T.Group(), raw = new T.Group();
      const col = K.jitter(new T.CylinderGeometry(20, 78, 430, 7, 5), 9, r); raw.add(K.mesh(col, P.rock, 0, -235, 0));
      [[0, -16, 0, 34], [-40, -34, 8, 26], [38, -30, -10, 28], [8, -30, 28, 22], [-14, -40, -30, 26], [62, -62, 6, 22], [-64, -70, -6, 24]].forEach(function (d, i) {
        const m = K.mesh(K.jitter(new T.DodecahedronGeometry(d[3], 0), d[3] * .2, r), i % 2 ? P.rock : 0xaab4be, d[0], d[1], d[2]); m.scale.y = 1.25; m.rotation.set(r() * 3, r() * 3, r() * 3); raw.add(m); });
      [[-30, -22, 22, P.coralPink], [30, -20, 20, P.coralOrange], [-52, -56, 14, P.coralPurple], [52, -50, 22, P.coralYellow], [4, -8, 22, P.moss]].forEach(function (d) {
        const m = K.mesh(K.jitter(new T.ConeGeometry(7, 20, 5), 1.5, r), d[3], d[0], d[1], d[2]); m.rotation.z = (r() - .5) * .8; raw.add(m); });
      const baked = K.bake(raw); baked.geometry.computeBoundingBox(); baked.geometry.translate(0, -baked.geometry.boundingBox.max.y, 0); body.add(baked);
      const buoy = new T.Group(), bb = new T.Group();
      bb.add(K.mesh(new T.CylinderGeometry(9, 11, 9, 8), P.red, 0, 2, 0), K.mesh(new T.CylinderGeometry(7, 9, 7, 8), P.white, 0, 10, 0), K.mesh(new T.ConeGeometry(7, 12, 8), P.red, 0, 19.5, 0),
        K.mesh(new T.CylinderGeometry(.8, .8, 22, 4), P.black, 0, 34, 0));
      const fl = new T.Mesh(new T.BufferGeometry().setFromPoints([V(0, 45, 0), V(0, 35, 0), V(15, 40, 0)]), new T.MeshBasicMaterial({ color: 0xff3b3b, side: T.DoubleSide })); bb.add(fl);
      buoy.add(K.bake(bb)); buoy.position.set(6, 0, -44);
      const foam = new T.Mesh(new T.CylinderGeometry(46, 46, 1.2, 9), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthWrite: false })); foam.scale.z = .5; foam.position.y = 1.2; foam.renderOrder = 6;
      g.add(body, buoy, foam); return { group: g, body: body, buoy: buoy, foam: foam };
    };
    for (let i = 0; i < 3; i++) { const r = rockMesh(41 + i * 7); r.group.visible = false; M.rocks.push(r); api.group.add(r.group); }

    /* ---------- floating gold: a little log raft with a bar or a chest lashed on ---------- */
    const raftGeo = (function () { const raw = new T.Group();
      for (let i = 0; i < 4; i++) { const m = K.mesh(new T.CylinderGeometry(4.2, 4.6, 50 - (i % 2) * 6, 6), i % 2 ? P.wood : 0xb97a48, 0, 0, -13.5 + i * 9); m.rotation.z = Math.PI / 2; raw.add(m); }
      for (const x of [-15, 15]) raw.add(K.mesh(new T.BoxGeometry(3, 2, 40), P.rope, x, 4, 0));
      return K.bake(raw).geometry; })();
    for (let i = 0; i < 4; i++) { const g = new T.Group(), raft = new T.Mesh(raftGeo, K.bakedMat()); raft.castShadow = true; g.add(raft);
      const bar = api.make('bar'), chest = api.make('chest'); bar.group.scale.setScalar(.85); bar.group.position.y = 12; chest.group.scale.setScalar(.72); chest.group.position.y = 18; g.add(bar.group, chest.group);
      g.visible = false; M.rafts.push({ group: g, bar: bar, chest: chest }); api.group.add(g); }
    for (let i = 0; i < 6; i++) { const b = api.make('bar'); b.group.scale.setScalar(.6); b.group.visible = false; M.bars.push(b); api.group.add(b.group); }

    /* ---------- spray, wakes and splashes: one instanced mesh of white chips ---------- */
    M.spray = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: .6, emissive: 0xcfefff, emissiveIntensity: .55 }), 150); M.spray.frustumCulled = false; api.group.add(M.spray);

    /* ---------- the hideout: a palm island with a hut and a jetty, behind the lane so the boat pulls up in front ---------- */
    const cove = new T.Group(), raw = new T.Group(), sandC = 0xf4e2b4, thatch = 0xd9b25f;
    const lump = function (r, x, y, z, sx, sy, sz, c, j, det) { const m = K.mesh(K.jitter(new T.IcosahedronGeometry(r, det == null ? 1 : det), j, rnd), c, x, y, z); m.scale.set(sx, sy, sz); raw.add(m); return m; };
    lump(100, 30, -6, -170, 2.6, .34, 1.0, sandC, 5);                                             // the beach
    lump(70, 150, 30, -250, 1.5, 1.5, .9, P.rock, 12); lump(60, 40, 22, -270, 1.3, 1.2, .9, P.rockDark, 10); lump(50, 250, 14, -230, 1.2, 1.1, .9, P.rock, 9);   // cliffs behind
    lump(52, 150, 122, -250, 1.5, .28, .9, P.moss, 4); lump(44, 40, 88, -270, 1.3, .26, .9, P.mossDark, 4); lump(36, 250, 62, -230, 1.2, .26, .9, P.moss, 3);
    /* hut */
    raw.add(K.mesh(new T.CylinderGeometry(30, 32, 34, 8), P.wood, 70, 44, -170), K.mesh(new T.ConeGeometry(46, 40, 8), thatch, 70, 80, -170), K.mesh(new T.BoxGeometry(14, 24, 4), P.woodDark, 62, 39, -138));
    /* palms */
    const palm = function (x, z, h, lean) { let px = x, py = 22; for (let i = 0; i < 5; i++) { const seg = h / 5, nx = px + lean * (i + 1) * 2.4, m = K.mesh(new T.CylinderGeometry(4.6 - i * .5, 5.4 - i * .5, seg + 2, 6), i % 2 ? 0xb08a5e : 0x9c7850, (px + nx) / 2, py + seg / 2, z); m.rotation.z = -Math.atan2(nx - px, seg); raw.add(m); px = nx; py += seg; }
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, lf = K.mesh(new T.ConeGeometry(8, 62, 4), k % 2 ? P.leaf : P.mossDark, px + Math.cos(a) * 26, py - 4, z + Math.sin(a) * 22); lf.scale.z = .35; lf.rotation.set(0, -a, Math.PI / 2 + .45); lf.rotation.order = 'YXZ'; raw.add(lf); }
      raw.add(K.mesh(new T.IcosahedronGeometry(5, 0), P.woodDark, px + 3, py - 5, z + 4)); };
    palm(-50, -160, 120, 1.6); palm(140, -190, 150, -1.8); palm(200, -160, 100, 1.2);
    /* jetty */
    raw.add(K.mesh(new T.BoxGeometry(250, 5, 44), 0xc9955c, -30, 14, -78));
    for (let i = 0; i < 12; i++) raw.add(K.mesh(new T.BoxGeometry(1.6, 5.4, 44.4), P.woodDark, -150 + i * 21.5, 14, -78));
    for (let i = 0; i < 5; i++) for (const z of [-58, -98]) raw.add(K.mesh(new T.CylinderGeometry(3.6, 3.6, 60, 6), P.woodDark, -146 + i * 58, -10, z));
    raw.add(K.mesh(new T.BoxGeometry(60, 5, 40), 0xb98450, 120, 10, -110));
    for (const d of [[-100, 26, -90, 0], [-78, 26, -92, 1], [-90, 44, -91, 0]]) { const m = K.mesh(new T.CylinderGeometry(9, 9, 20, 8), d[3] ? 0xb97a48 : P.wood, d[0], d[1] + 1, d[2]); raw.add(m); raw.add(K.mesh(new T.CylinderGeometry(9.5, 9.5, 2.4, 8), P.steelDark, d[0], d[1] + 1, d[2])); }
    /* signboard */
    raw.add(K.mesh(new T.CylinderGeometry(2.4, 2.4, 66, 5), P.woodDark, -18, 48, -92), K.mesh(new T.CylinderGeometry(2.4, 2.4, 66, 5), P.woodDark, 62, 48, -92), K.mesh(new T.BoxGeometry(104, 30, 4), P.wood, 22, 70, -90), K.mesh(new T.BoxGeometry(108, 3, 5), P.woodDark, 22, 86, -90), K.mesh(new T.BoxGeometry(108, 3, 5), P.woodDark, 22, 54, -90));
    /* lamp post at the end of the jetty */
    raw.add(K.mesh(new T.CylinderGeometry(1.8, 2.4, 70, 5), P.woodDark, -146, 50, -62), K.mesh(new T.BoxGeometry(16, 2.4, 2.4), P.woodDark, -139, 84, -62));
    cove.add(K.bake(raw));
    const sign = K.text3d('HIDEOUT', { size: 2.3, depth: 2.4, face: 0xffe9a8, side: 0x74482a }); sign.position.set(22, 70, -86.5); sign.castShadow = false; cove.add(sign);
    M.lamp = K.mesh(new T.OctahedronGeometry(5.5, 0), new T.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84a, emissiveIntensity: 1.3, flatShading: true }), -132, 76, -62); M.lamp.castShadow = false; cove.add(M.lamp);
    const pen = new T.Mesh(new T.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, -16, 0), V(30, -8, 0)]), new T.MeshBasicMaterial({ color: 0x23242f, side: T.DoubleSide })); pen.position.set(70, 126, -170); cove.add(pen, K.mesh(new T.CylinderGeometry(1.2, 1.2, 30, 4), P.woodDark, 70, 112, -170)); M.pennant = pen;
    cove.visible = false; M.cove = cove; api.group.add(cove);
  },

  /* place them from the game state, every frame. World position is (x, -y, 0). */
  pose: function (G, t) {
    cur = G; const play = G.mode === 'play', title = G.mode === 'title', d = M.dummy;
    /* the boat: lower with every bar, bow up when light, lifted and tipped by a passing wave */
    let lift = 0, tip = 0;
    for (const h of G.haz) if (h.haz === 'wave') { const u = (h.x - G.px) / 80, e = Math.exp(-u * u); lift += waveH(h.max) * .62 * e; tip += u * e * .34; }
    const bob = Math.sin(t * 2.3) * 1.6 + Math.sin(t * 9) * .5 * (play ? 1 : .3), jz = G.jolt * Math.sin(t * 34) * .09;
    const by = SURF + G.ride + G.sinkY - lift - bob;
    M.boat.group.visible = !(G.inv > 0 && Math.floor(t * 14) % 2);
    M.boat.group.position.set(G.px, -by, 0); M.boat.group.rotation.z = .015 + (MAXLOAD - G.load) * .006 + tip + jz + (G.why === 'sunk' ? -G.sinkY * .012 : 0);
    M.boat.update(t, { loot: G.load, flash: clamp(G.bankFlash / .5, 0, 1) });
    M.thief.update(t, { vest: 0, load: 0, speed: 0 });

    /* the cops: as far behind as the lead says */
    const cx = G.copX != null ? G.copX : copsX(G.px, G.lead), showCops = !title && cx > -330;
    M.police.group.visible = showCops;
    if (showCops) { let cl = 0; for (const h of G.haz) if (h.haz === 'wave') { const u = (h.x - cx) / 90; cl += waveH(h.max) * .5 * Math.exp(-u * u); }
      M.police.group.position.set(cx, -(SURF - cl - Math.sin(t * 2.1 + 1) * 1.8), 0); M.police.group.rotation.z = .02 + Math.sin(t * 1.7) * .012; M.police.update(t, { on: 1 }); }

    let nw = 0, nr = 0;
    for (const h of G.haz) {
      if (h.haz === 'wave') { if (nw >= M.waves.length) continue; const m = M.waves[nw++], H = waveH(h.max), grow = smooth((W + 140 - h.x) / 160) * smooth((h.x + 260) / 200);
        m.visible = true; m.position.set(h.x, -SURF, 0); m.scale.set(1, H / 36 * grow * (1 + Math.sin(t * 3 + h.ph) * .04), 1); }
      else { if (nr >= M.rocks.length) continue; const m = M.rocks[nr++];
        m.group.visible = true; m.group.position.set(h.x, -SURF, 0); m.body.position.y = -rockDepth(h.max); m.buoy.position.y = Math.sin(t * 2.6 + h.ph) * 2.2; m.buoy.rotation.z = Math.sin(t * 1.9 + h.ph) * .14;
        m.foam.scale.set(1 + Math.sin(t * 2.2 + h.ph) * .12, 1, .5); }
    }
    for (; nw < M.waves.length; nw++) M.waves[nw].visible = false; for (; nr < M.rocks.length; nr++) M.rocks[nr].group.visible = false;

    let n = 0;
    for (const p of G.pick) { if (n >= M.rafts.length) break; const m = M.rafts[n++];
      m.group.visible = true; m.group.position.set(p.x, -(SURF + 1 - Math.sin(t * 2.4 + p.ph) * 2), 0); m.group.rotation.z = Math.sin(t * 1.8 + p.ph) * .07; m.group.rotation.y = .25;
      m.bar.group.visible = !p.got && p.n === 1; m.chest.group.visible = !p.got && p.n === 2; if (m.bar.group.visible) m.bar.update(t + p.ph); if (m.chest.group.visible) m.chest.update(t + p.ph); }
    for (; n < M.rafts.length; n++) M.rafts[n].group.visible = false;
    n = 0;
    for (const b of G.thrown) { if (n >= M.bars.length) break; const m = M.bars[n++]; m.group.visible = true; m.group.position.set(b.x, -b.y, 8); m.group.rotation.set(b.t * b.sp * .6, 0, b.t * b.sp); }
    for (; n < M.bars.length; n++) M.bars[n].group.visible = false;

    /* white water: splashes, the two wakes, spray at the bow */
    let k = 0; const put = function (x, y, z, sx, sy, sz, r) { if (k >= 150) return; d.position.set(x, -y, z); d.rotation.set(r, r * 1.3, r * .7); d.scale.set(sx, sy, sz); d.updateMatrix(); M.spray.setMatrixAt(k++, d.matrix); };
    for (const p of G.spl) { const s = p.s * (1 - p.t / p.life * .7); put(p.x, p.y, 10 + Math.sin(p.s * 40) * 18, s, s, s, p.t * 6); }
    const fast = clamp(G.v / 330, 0, 1.2), sunk = G.why === 'sunk' && G.mode === 'over';
    if (fast > .05 && !sunk) {
      for (let i = 0; i < 16; i++) { const u = (t * 1.5 + i / 16) % 1, s = (1 - u) * 6.5 * fast + .4, side = i % 2 ? 1 : -1; put(G.px - 82 - u * 190 * fast, SURF - 1, side * (5 + u * 34) + 2, s * 1.7, s * .45, s, i); }
      for (let i = 0; i < 8; i++) { const u = (t * 2.2 + i / 8) % 1, s = (1 - u) * 4.2 * fast + .2; put(G.px + 84 - u * 46, SURF + G.ride * .4 - 2 - Math.sin(u * Math.PI) * 15 * fast - lift, 12 + (i % 3) * 7, s, s, s, i + t); }
      if (showCops) for (let i = 0; i < 14; i++) { const u = (t * 1.4 + i / 14) % 1, s = (1 - u) * 7.5 + .4, side = i % 2 ? 1 : -1; put(cx - 96 - u * 200, SURF - 1, side * (8 + u * 40), s * 1.7, s * .45, s, i);
        if (i < 6) put(cx + 98 - u * 40, SURF - 3 - Math.sin(u * Math.PI) * 16, 14 + (i % 3) * 6, s * .5, s * .5, s * .5, i + t); }
    }
    M.spray.count = k; M.spray.instanceMatrix.needsUpdate = true;

    const cv = !title && G.coveX < 1700; M.cove.visible = cv;
    if (cv) { M.cove.position.set(G.coveX, -SURF, 0); M.lamp.material.emissiveIntensity = 1.2 + Math.sin(t * 9) * .15; M.pennant.rotation.y = Math.sin(t * 3) * .5; }
  },

  /* flat labels drawn over the 3D picture. d: {X, proj(x, y, z), txt, otxt, panel, money, W, H} */
  ui: function (G, d) {
    if (G.mode !== 'play') return;
    const X = d.X, blink = Math.floor(G.t * 6) % 2;
    /* every hazard carries a tag: how many bars must go before the boat can take it */
    const tag = function (x, kind, max, far) {
      const need = Math.max(0, G.load - max), p = d.proj(clamp(x, 0, W), SURF - (kind === 'wave' ? 86 : 96), 0), tx = clamp(p[0], 78, W - 78), ty = p[1];
      if (far && !blink) return;
      d.panel(tx - 66, ty - 46, 132, 48, need ? (blink ? '#c8261b' : '#8f1c15') : '#12784a');
      X.fillStyle = '#04202f'; X.beginPath(); X.moveTo(tx - 9, ty + 5); X.lineTo(tx + 9, ty + 5); X.lineTo(tx, ty + 16); X.fill();
      d.otxt(kind === 'wave' ? 'BIG WAVE' : 'ROCKS', tx, ty - 26, 11, '#fff'); d.otxt(need ? 'THROW ' + need : 'YOU ARE OK', tx, ty - 5, need ? 16 : 13, need ? '#ffe066' : '#7dffb0');
    };
    for (let i = G.evi; i < G.ev.length; i++) { const e = G.ev[i]; if (e.t - G.t > 1.2) break; if (e.haz) tag(W, e.haz, e.max, true); }
    for (const h of G.haz) if (!h.done) tag(h.x, h.haz, h.max, false);
    for (const p of G.pick) if (!p.got && p.x < W - 30) { const q = d.proj(p.x, SURF - 52, 0); d.otxt('+' + d.money(p.n * BAR), q[0], q[1], 13, '#ffe066'); }
    /* the hull, once it has taken a knock */
    if (G.hull < 3) { const q = d.proj(G.px, SURF + 62, 0), x = q[0] - 34, y = q[1]; d.otxt('HULL', x - 4, y + 9, 11, '#fff', 'right');
      for (let i = 0; i < 3; i++) { X.fillStyle = '#04202f'; X.fillRect(x + i * 20, y - 3, 17, 14); X.fillStyle = i < G.hull ? '#7dffb0' : '#ff5a4a'; X.fillRect(x + 2 + i * 20, y - 1, 13, 10); } }
    /* a word over the police boat whenever it is closing */
    if (G.trend < -.05 && blink) { const q = d.proj(Math.max(30, copsX(G.px, G.lead) + 20), SURF - 74, 0); d.otxt('COPS GAINING', Math.max(84, q[0]), q[1], 12, '#ff8a7a'); }
  },

  /* a simple autopilot: should the button be down this frame? It taps, so it lets go again on the next frame. */
  bot: function (G) {
    if (G.botTap) { G.botTap = false; return false; }
    let want = false;
    for (const h of G.haz) { if (h.lapse == null) h.lapse = Math.random() < .15; if (!h.done && !h.lapse && h.x < 620 && G.load > h.max) want = true; }   // now and then it misses one, as people do
    if (!want) {
      const spare = G.load * BAR > G.goal;
      if (G.nerve == null) G.nerve = .3 + Math.random() * .3;                          // how small a lead this player lets the cops get before he looks back
      if (leadAtHome(G) < BOTSAFE && G.trend < 0 && spare && (G.lead < G.nerve || G.time < 10)) want = true;   // the cops would win the race: pay a bar
      else if (G.lead < .1 && G.trend < 0 && G.load > 5) want = true;                // about to be caught: anything goes
    }
    if (want && G.t - G.botLast > .3) { G.botLast = G.t; G.botTap = true; return true; }
    return false;
  }
};
})();
