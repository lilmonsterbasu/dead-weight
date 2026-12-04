/* Level 2, Cargo Raid. The thief's mini-sub rises under treasure ships, lifts crates off their hooks and out of the cargo net, and dives back to a hideout on the seabed.
   The mirror image of level 1: the stash is DOWN, so a heavy sub sinks to safety easily but has to fight its way back up.
   Same pattern as level1.js: rules in fresh/update/idle, 3D actors in build/pose, flat labels in ui, an autopilot in bot.
   Game coordinates: x right, y DOWN, in pixels of a 960x540 field. Water surface y = 96, seabed y = 500. */
(function () {
'use strict';
const LV = DW.levels = DW.levels || [], W = 960, SURF = 96, FLOOR = 500, DX = 250;
const TOP = 150,        // highest the sub may float in open water
  HULL = 232,           // highest it may float under a ship: here the sub is pressed against the keel, or against the cargo net
  BOT = 428,            // resting on the hideout
  KEEL = 166, FUSE = 345, MAXLOAD = 4, CRATE = 300,
  GRAV = 400, LIFT = 760, HEAVY = .3,   // each crate adds 30% to the sub's weight: three crates and full tanks only just hold it up
  AIRSEC = 6,           // seconds of blowing the tanks on one fill, with nothing in tow
  AIRLOAD = .5,         // each crate in tow makes the tanks drink air 50% faster
  REFILL = .35,         // air per second at the hideout: about three seconds from empty to full
  STUN = 1.2,           // after a hit the tanks are jammed this long: the sub can only sink
  ALERT = 3,            // and the noise brings the navy this many seconds closer
  SINK = 135,           // how fast a depth charge sinks
  GX = 56, GY = 30,     // how close the sub must be to a hanging crate to lift it
  NETX = 20, NETW = 58, NETN = 5,       // the cargo net under each keel: where it hangs, how wide it is, how many crates it holds
  LASTSHIP = 10.5,      // the last ship sails in with this many seconds left, so its crates pass the sub right at the end
  BG = 80,              // how fast the seabed slides by
  BOWX = -165,          // where the long anchor hangs, measured from the middle of its ship
  HI = 262, MID = 296, LO = 330;        // the three heights a crate can hang at
let M = null;   // this level's 3D actors, made in build()

const shipSpeed = function (G) { return 106 + G.t * .45; };
function spawnShip(G, io) {
  const i = G.shipN++, anchor = i >= 2 && (i === 2 || io.R() < .6) ? io.rnd(312, 345) : 0, n = i === 0 ? 2 : i < 4 || io.R() < .5 ? 3 : 4;
  const a = anchor ? -45 : -125, b = anchor ? 172 : 158, pat = i === 0 ? -1 : i === 1 ? 1 : io.R() * 4 | 0, crates = [];
  for (let k = 0; k < n; k++) { const u = n > 1 ? k / (n - 1) : .5;
    const y = pat < 0 ? MID : pat === 0 ? HI : pat === 1 ? HI + (LO - HI) * u : pat === 2 ? LO - (LO - HI) * u : k % 2 ? LO : HI;
    crates.push({ ox: a + (b - a) * u, y: Math.round(y), got: false, ph: io.R() * 6 }); }
  G.ships.push({ x: i === 0 ? 935 : W + 236, i: i, crates: crates, anchor: anchor, net: NETN, alarm: -1, chN: i === 0 ? 0 : i < 3 ? 2 : 3, chT: 0, ph: io.R() * 6 });
}
function boom(G, x, y, big) { G.booms.push({ x: x, y: y, t: 0, big: big }); }
/* a crate comes off its hook, or out of the net, at (cx, cy). The first theft from a ship raises its alarm. */
function take(G, io, s, cx, cy) {
  if (G.load >= MAXLOAD) { if (G.heavyPop <= 0) { G.heavyPop = .9; io.pop(DX + 10, G.y - 46, 'TOO HEAVY!', '#ff7b6b', 20); io.tone(140, .15, 'square', .06); } return false; }
  G.carry += CRATE; G.load++; G.grab = 1; G.everGrab = true; G.takes.push({ x: cx, y: cy, t: 0 });
  io.pop(DX + 10, G.y - 46, '+' + io.money(CRATE), '#ffe066', 22); io.tone(220, .16, 'square', .08, 160); io.tone(660 + G.load * 90, .12, 'triangle', .08, 0, .05);
  if (s.chN > 0 && s.alarm < 0) { s.alarm = 0; s.chT = .15; G.alarms++; G.alarmT = 0; io.pop(Math.max(120, Math.min(840, s.x)), KEEL + 44, 'ALARM!', '#ff6b5e', 26, 10); for (let k = 0; k < 4; k++) io.tone(k % 2 ? 620 : 880, .13, 'square', .05, 0, k * .13); }
  return true;
}
/* an anchor or a depth charge found the sub: the whole load is gone, a third of the air with it, and the tanks jam for a moment */
function hit(G, io, word) {
  G.inv = 1.7; G.stun = STUN; G.shake = .45; G.vy = 260; G.air = Math.max(0, G.air - .3); G.hits++;
  G.time = Math.max(0, G.time - ALERT); io.pop(W - 92, SURF + 40, '-' + ALERT + ' SEC!', '#ff6b5e', 24, 12);
  if (G.carry > 0) { io.pop(DX, G.y - 44, word + ' -' + io.money(G.carry), '#ff6b5e', 26); for (let i = 0; i < 6 + G.load * 3; i++) G.parts.push({ x: DX, y: G.y + 20, vx: io.rnd(-220, 160), vy: io.rnd(-240, 40), t: 0 }); G.carry = 0; G.load = 0; }
  else io.pop(DX, G.y - 44, word, '#ff6b5e', 26);
  io.tone(160, .4, 'sawtooth', .11, 45); io.noise(.3, .14);
}
function effects(G, dt) { for (const b of G.booms) b.t += dt; G.booms = G.booms.filter(function (b) { return b.t < .55; }); for (const k of G.takes) k.t += dt; G.takes = G.takes.filter(function (k) { return k.t < .22; }); }
function ceilingAt(G, x) { let c = TOP; for (const s of G.ships) { const d = (Math.abs(s.x - x) - 262) / 60; if (d < 1) c = Math.max(c, HULL - (HULL - TOP) * Math.max(0, d)); } return c; }

LV[2] = {
  name: 'CARGO RAID', vehicle: 'MINI-SUB', goal: 4200, round: 55, timer: 'NAVY IN (SEC)', stash: 'STASHED',
  control: { hold: 'BLOW THE TANKS, RISE', letgo: 'FLOOD THE TANKS, SINK' },
  howto: ['Grab crates under ships. Each one is heavy.', 'Dive to the hideout: stash and refill air.', 'Anchor or depth charge: lose load and time.'],
  vignette: '▼ AIR LOW! DIVE TO REFILL',
  results: {
    win: { title: 'SLIPPED AWAY', sub: 'The navy found empty hooks and no thief. The crates are yours.' },
    busted: { title: 'BUSTED', sub: function (G, io) { return 'The navy arrived and you were ' + io.money(G.goal - G.banked) + ' short.'; } }
  },

  fresh: function (G) {
    const title = G.mode === 'title';
    Object.assign(G, { carry: 0, load: 0, air: 1, y: title ? 300 : 318, vy: 0, vest: 0, inv: 0, stun: 0, netT: 0, netGot: 0, tilt: 0, grab: 0, px: title ? 72 : DX,
      ships: [], charges: [], booms: [], takes: [], shipN: 0, nextShip: 0, everBanked: false, everGrab: false, alarms: 0, alarmT: 9, hits: 0,
      beepT: 0, heavyPop: 0, dry: false, docked: false, full: true });
    G.gaugeLabel = 'AIR TANKS'; G.gaugeLow = .22;
  },

  /* one step of play. io: {hold, pressed, pop, tone, noise, end, rnd, R, money} */
  update: function (G, dt, io) {
    G.time -= dt; G.heavyPop = Math.max(0, G.heavyPop - dt); G.inv = Math.max(0, G.inv - dt); G.stun = Math.max(0, G.stun - dt); G.netT = Math.max(0, G.netT - dt); G.grab = Math.max(0, G.grab - dt * 2.2); G.alarmT += dt;
    const vs = shipSpeed(G); G.scroll += BG * dt; effects(G, dt);

    /* tanks and air: blowing the tanks spends air, and a heavy net spends it faster */
    const blow = io.hold && G.air > 0 && G.stun <= 0;
    if (blow) { G.air = Math.max(0, G.air - dt * (1 + AIRLOAD * G.load) / AIRSEC); if (G.air <= 0 && !G.dry) { G.dry = true; io.pop(DX, G.y - 44, 'OUT OF AIR!', '#ff7b6b', 22); io.tone(200, .3, 'sawtooth', .08, 90); } }
    G.vest = blow ? Math.min(1, G.vest + dt * 4) : Math.max(0, G.vest - dt * 5);
    G.vy += (GRAV * (1 + HEAVY * G.load) - LIFT * G.vest) * dt; G.vy *= Math.exp(-2 * dt); G.y += G.vy * dt;
    const ceil = ceilingAt(G, DX);
    if (G.y < ceil) { G.y = ceil; if (G.vy < 0) G.vy = 0; }
    if (G.y > BOT) { G.y = BOT; if (G.vy > 0) G.vy = 0; }
    G.tilt += (Math.max(-.32, Math.min(.32, G.vy / 600)) - G.tilt) * Math.min(1, dt * 7);
    if (blow && io.R() < dt * 16) G.bub.push({ x: DX + io.rnd(-34, 30), y: G.y + 16, v: io.rnd(70, 130), r: io.rnd(1.5, 4), ph: io.R() * 6 });
    else if (!blow && io.R() < dt * 3) G.bub.push({ x: DX - 50, y: G.y - 4, v: io.rnd(40, 80), r: io.rnd(1.2, 2.6), ph: io.R() * 6 });

    /* the hideout: stash the load, refill the air (only with the button released) */
    G.docked = G.y >= BOT - 5;
    if (G.docked) {
      if (G.carry > 0) {
        G.banked += G.carry; G.everBanked = true; G.bankFlash = .6; io.pop(DX + 70, FLOOR - 62, 'STASHED +' + io.money(G.carry), '#7dffb0', 24, 30);
        for (let i = 0; i < 3 + G.load * 2; i++) G.fly.push({ t: 0, d: i * .05, x: DX + io.rnd(-14, 14), y: G.y + 40, tx: DX + 66, ty: FLOOR - 26 });
        [784, 988, 1319].forEach(function (f, i) { io.tone(f, .14, 'square', .07, 0, i * .07); }); G.carry = 0; G.load = 0;
      }
      if (!io.hold && G.air < 1) { G.air = Math.min(1, G.air + dt * REFILL); G.dry = false; G.full = false;
        if (io.R() < dt * 14) G.bub.push({ x: DX - 70 + io.rnd(-12, 12), y: FLOOR - 30, v: io.rnd(60, 110), r: io.rnd(1.5, 3.5), ph: io.R() * 6 });
        if (G.air >= 1) { G.full = true; io.tone(1175, .1, 'triangle', .06); } }
    }
    if (G.air < G.gaugeLow && !G.docked) { G.beepT -= dt; if (G.beepT <= 0) { G.beepT = .45; io.tone(520, .08, 'square', .05); } }

    /* ships: one at a time comes in along the surface */
    G.nextShip -= dt;
    if (G.nextShip <= 0) {
      spawnShip(G, io); const left = G.time - LASTSHIP; let gap = G.shipN > 2 && io.R() < .35 ? 5.5 : 7.9 - G.t * .012 + io.rnd(0, .7);   // now and then two ships sail close together
      if (left < 1) { gap = 999; G.ships[G.ships.length - 1].last = true; } else if (left - gap < 2) gap = left; else if (left - gap < 4.5) gap = left / 2;   // the gaps stretch or shrink a little so that the last ship is on time
      G.nextShip = gap;
    }
    for (const s of G.ships) {
      s.x -= vs * dt;
      /* a sub that has just been hit grabs nothing until it stops blinking */
      if (G.inv <= 0) for (const c of s.crates) { if (c.got) continue; const cx = s.x + c.ox; if (Math.abs(cx - DX) < GX && Math.abs(c.y - G.y) < GY) c.got = take(G, io, s, cx, c.y); }
      /* the cargo net: press up against it and the crates come out one at a time */
      if (G.inv <= 0 && s.net > 0 && G.netT <= 0 && Math.abs(s.x + NETX - DX) < NETW && G.y < HULL + 8 && take(G, io, s, s.x + NETX, HULL - 30)) { s.net--; G.netT = .4; G.netGot++; }
      /* the long anchor at the bow sweeps everything above its flukes */
      if (s.anchor && G.inv <= 0 && Math.abs(s.x + BOWX - DX) < 70 && G.y - 24 < s.anchor) hit(G, io, 'CLANG!');
      /* once the alarm is up the ship rolls depth charges over the side: each one is flagged, then dropped */
      if (s.alarm >= 0) { s.alarm += dt; s.chT -= dt;
        if (s.chN > 0 && s.chT <= 0) { s.chN--; s.chT = 1.15; const ox = Math.max(-195, Math.min(195, DX + io.rnd(40, 125) + vs * .9 - s.x)); G.charges.push({ s: s, ox: ox, w: .9, x: s.x + ox, y: SURF + 14, vy: 0, live: false, ph: io.R() * 6 }); io.tone(700, .07, 'square', .05); io.tone(700, .07, 'square', .05, 0, .3); io.tone(700, .07, 'square', .05, 0, .6); } }
    }
    G.ships = G.ships.filter(function (s) { return s.x > -270; });

    for (const c of G.charges) {
      if (!c.live) { c.x = c.s.x + c.ox; c.w -= dt; if (c.w <= 0) { c.live = true; io.tone(320, .25, 'sine', .06, 110); } continue; }
      c.vy += (SINK - c.vy) * Math.min(1, dt * 3); c.y += c.vy * dt; c.x -= BG * dt;
      if (io.R() < dt * 10) G.bub.push({ x: c.x + io.rnd(-6, 6), y: c.y - 18, v: io.rnd(30, 70), r: io.rnd(1.2, 3), ph: io.R() * 6 });
      const dx = c.x - DX, dy = c.y - G.y;
      if (G.inv <= 0 && (dx * dx) / (74 * 74) + (dy * dy) / (44 * 44) < 1) { c.dead = true; boom(G, c.x, c.y, true); hit(G, io, 'BOOM!'); }
      else if (c.y >= FUSE) { c.dead = true; boom(G, c.x, c.y, true); io.noise(.22, .07); io.tone(120, .25, 'sawtooth', .05, 50); G.shake = Math.max(G.shake, .12);
        if (G.inv <= 0 && Math.abs(dx) < 100 && Math.abs(dy) < 60) hit(G, io, 'BOOM!'); }
    }
    G.charges = G.charges.filter(function (c) { return !c.dead && c.x > -60; });

    G.gauge = G.air;
    let anchorAhead = false, lastShip = false; for (const s of G.ships) { if (s.anchor && s.x + BOWX > DX - 40 && s.x + BOWX < 820) anchorAhead = true; if (s.last && s.x < W + 120) lastShip = true; }
    G.hint = G.t < 5 ? 'HOLD to rise · LET GO to sink'
      : G.air <= 0 && !G.docked ? '▼ No air: sink to the hideout'
      : G.docked && io.hold && G.air < .5 ? 'LET GO to refill your air'
      : G.alarms === 1 && G.alarmT < 3.2 ? '▼ ALARM! Dive clear of the depth charges'
      : anchorAhead && G.hits === 0 && G.t < 32 ? 'Stay low until the ANCHOR has passed'
      : G.carry > 0 && !G.everBanked ? '▼ Crates are heavy: DIVE to stash them'
      : !G.everGrab && G.t < 22 ? '▲ Rise under the ship and grab crates'
      : lastShip ? 'LAST SHIP! Grab, then dive to stash' : null;

    if (G.time <= 0) { G.time = 0; io.end(G.banked >= G.goal ? 'win' : 'busted'); }
  },

  /* cosmetic motion when nobody is playing: the title demo and the end of a round */
  idle: function (G, dt, io) {
    G.tilt += (Math.max(-.32, Math.min(.32, G.vy / 600)) - G.tilt) * Math.min(1, dt * 7); effects(G, dt); G.inv = 0; G.grab = 0;
    if (G.mode === 'title') {
      G.scroll += 40 * dt; const p = G.t * 1.5; G.y = 318 + Math.cos(p) * 78; G.vy = -Math.sin(p) * 117; G.vest = Math.max(0, Math.min(1, .5 + Math.sin(p) * 1.4)); G.air = .75 + Math.cos(p) * .25; G.gauge = G.air;
      if (G.vest > .5 && io.R() < dt * 9) G.bub.push({ x: G.px + io.rnd(-30, 30), y: G.y + 16, v: io.rnd(60, 110), r: io.rnd(1.5, 4), ph: io.R() * 6 });
    } else {
      /* the round is over: the sub drifts up beside the big word, where it can be seen */
      const k = Math.min(1, dt * 2.2); G.vest = Math.min(1, G.vest + dt * 3); G.vy = (168 - G.y) * 2; G.y += (168 - G.y) * k; G.px += (112 - G.px) * k;
      for (const s of G.ships) s.x -= 70 * dt; for (const c of G.charges) c.dead = true; G.charges = [];
    }
  },
  demoHold: function (G) { return Math.sin(G.t * 1.5) > 0; },

  /* make the 3D actors once. api: {group, make(name, args), K, THREE, C} */
  build: function (api) {
    const K = api.K, T = api.THREE, P = K.PAL, add = function (m) { m.group.visible = false; api.group.add(m.group); return m; };
    M = { sub: api.make('sub'), police: api.make('police'), ships: [], crates: [], ropes: [], takes: [], pile: [], charges: [], anchors: [], booms: [], wheels: [] };
    api.group.add(M.sub.group, M.police.group);
    /* the ship model has no switches, so reach into it: put away its own short anchor (only the long, dangerous one is shown), and keep hold of the crates in its net so they can be taken */
    for (let i = 0; i < 3; i++) { const m = add(api.make('cargoShip')); m.netCr = [];
      for (const c of m.group.children) if (c.isGroup) { if (Math.abs(c.position.y - 11) < 1 && c.position.x < -100) c.visible = false; else if (Math.abs(c.position.x - NETX) < 1 && c.position.y < -60) m.netCr = c.children.filter(function (k) { return k.isGroup; }); }
      M.ships.push(m); }
    for (let i = 0; i < 6; i++) M.charges.push(add(api.make('depthCharge')));
    /* a crate on its hook, and the rope it hangs from */
    const ropeG = new T.CylinderGeometry(.9, .9, 1, 5).translate(0, .5, 0), ropeM = K.mat(P.rope), iron = K.mat(0x47525f, { roughness: .6, metalness: .25 });
    for (let i = 0; i < 14; i++) {
      const g = new T.Group(), c = api.make('crate').group; g.add(c);
      const ring = K.mesh(new T.TorusGeometry(3.4, 1.2, 4, 8), iron, 0, 17.5, 0); g.add(ring); g.add(K.mesh(new T.BoxGeometry(31, 2.4, 3), ropeM, 0, 14.6, 0)); g.add(K.mesh(new T.BoxGeometry(3, 2.4, 31), ropeM, 0, 14.6, 0));
      g.visible = false; api.group.add(g); M.crates.push(g);
      const r = K.mesh(ropeG, ropeM); r.visible = false; api.group.add(r); M.ropes.push(r);
    }
    for (let i = 0; i < 4; i++) { const c = api.make('crate').group, g = new T.Group(); g.add(c); g.visible = false; api.group.add(g); M.takes.push(g); }

    /* the long anchor: origin at the very bottom, chain running up from y = 52 */
    for (let i = 0; i < 3; i++) {
      const g = new T.Group(), a = new T.Group();
      a.add(new T.Mesh(new T.CylinderGeometry(2.6, 3.8, 42, 6), iron).translateY(27)); a.add(new T.Mesh(new T.TorusGeometry(4.6, 1.5, 4, 8), iron).translateY(51));
      a.add(new T.Mesh(new T.CylinderGeometry(2, 2, 30, 5).rotateZ(Math.PI / 2), iron).translateY(42));
      a.add(new T.Mesh(new T.TorusGeometry(19, 3.4, 5, 10, Math.PI).rotateZ(Math.PI), iron).translateY(22)); a.add(new T.Mesh(new T.ConeGeometry(4.4, 7, 5).rotateX(Math.PI), iron).translateY(1));
      for (let s = -1; s <= 1; s += 2) { const f = new T.Mesh(new T.ConeGeometry(7.5, 17, 4), iron); f.position.set(s * 19, 27, 0); f.rotation.z = s * .25; a.add(f); }
      const body = K.bake(a, iron); g.add(body);
      for (let s = -1; s <= 1; s += 2) g.add(K.mesh(new T.CylinderGeometry(3, 3, 5, 6).rotateZ(Math.PI / 2), 0xff3b3b, s * 15.5, 42, 0));   // red caps: a hazard should look like one
      const ch = new T.Group(), linkG = new T.TorusGeometry(3.3, 1.25, 4, 6);
      for (let k = 0; k < 34; k++) { const l = new T.Mesh(linkG, iron); l.scale.y = 1.4; l.position.y = 3 + k * 6.4; l.rotation.y = k % 2 ? Math.PI / 2 : 0; ch.add(l); }
      const chain = K.bake(ch, iron); chain.position.y = 54; g.add(chain);
      g.visible = false; api.group.add(g); M.anchors.push({ group: g, chain: chain, len: 34 * 6.4 });
    }
    /* blast: a hot core inside an orange shell */
    for (let i = 0; i < 4; i++) {
      const g = new T.Group(), m1 = new T.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: .8, depthWrite: false }), m2 = new T.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: .9, depthWrite: false });
      const o = new T.Mesh(new T.IcosahedronGeometry(1, 1), m1), c = new T.Mesh(new T.IcosahedronGeometry(.6, 0), m2); o.renderOrder = 8; c.renderOrder = 9; g.add(o, c); g.visible = false; api.group.add(g); M.booms.push({ group: g, m1: m1, m2: m2 });
    }

    /* the hideout: a low crawler on tracks that keeps station under the sub. Air bottles at the back, a cradle for the net, a loot bay in front. Origin on the sand. */
    const h = new T.Group(), st = new T.Group(), navy = 0x23405f, navyLite = 0x2e5278, dark = 0x1c2a3a;
    const box = function (w, hh, d, col, x, y, z) { const m = K.mesh(new T.BoxGeometry(w, hh, d), col, x, y, z); st.add(m); return m; };
    for (let s = -1; s <= 1; s += 2) { box(176, 15, 15, dark, 0, 9.5, s * 27); box(190, 5, 17, 0x33414f, 0, 18.5, s * 27);
      for (let e = -1; e <= 1; e += 2) st.add(K.mesh(new T.CylinderGeometry(7.5, 7.5, 15, 8).rotateX(Math.PI / 2), dark, e * 88, 9.5, s * 27)); }
    box(184, 9, 46, navy, 0, 18, 0); box(184, 3, 50, P.vest, 0, 24, 0);
    box(60, 15, 44, navyLite, -62, 31, 0);                                                         // engine block under the air bottles
    for (let s = -1; s <= 1; s += 2) { const pad = box(8, 26, 40, P.vest, s * 37, 36, 0); pad.rotation.z = s * -.22; box(5, 6, 44, dark, s * 41, 50, 0); }   // cradle arms
    box(58, 4, 44, 0xdcb884, 66, 27.5, 0);                                                         // loot bay planks
    for (let s = -1; s <= 1; s += 2) box(60, 12, 3, P.vestDark, 66, 31, s * 22); box(3, 12, 44, P.vestDark, 95, 31, 0);
    st.add(K.mesh(new T.CylinderGeometry(1.8, 1.8, 38, 5), 0x9aa7b3, 92, 46, -18));                // beacon mast
    h.add(K.bake(st));
    const bottleM = K.mat(0x8ff4ff, { roughness: .35, emissive: 0x2fb9d8, emissiveIntensity: .35 });
    for (let s = -1; s <= 1; s += 2) { const b = K.mesh(new T.CapsuleGeometry(8.5, 34, 3, 8).rotateZ(Math.PI / 2), bottleM, -62, 47, s * 11); h.add(b); h.add(K.mesh(new T.CylinderGeometry(9, 9, 5, 8).rotateZ(Math.PI / 2), 0xffc62e, -62, 47, s * 11)); }
    const lampM = new T.MeshBasicMaterial({ color: 0x7dffb0 }), lamp = new T.Mesh(new T.IcosahedronGeometry(5, 1), lampM); lamp.position.set(92, 68, -18); h.add(lamp);
    const wheelG = new T.CylinderGeometry(6, 6, 17, 6).rotateX(Math.PI / 2), wm = K.mat(0x9aa7b3, { roughness: .5, metalness: .2 });
    for (let s = -1; s <= 1; s += 2) for (let k = 0; k < 5; k++) { const w = K.mesh(wheelG, wm, -72 + k * 36, 9.5, s * 27.5); h.add(w); M.wheels.push(w); }
    const spots = [[50, 0, 8], [68, 0, 9], [86, 0, 8], [52, 0, -9], [72, 0, -10], [59, 1, 8], [78, 1, 7], [62, 1, -9], [84, 0, -9], [69, 2, 5]];
    for (const sp of spots) { const c = api.make('crate').group, g = new T.Group(); g.add(c); g.scale.setScalar(.56); g.position.set(sp[0], 38.5 + sp[1] * 16.5, sp[2]); g.rotation.y = (sp[0] * 7 % 5 - 2) * .12; g.visible = false; h.add(g); M.pile.push(g); }
    api.group.add(h); M.hide = h; M.lamp = lampM;
  },

  /* place them from the game state, every frame. World position is (x, -y, 0). */
  pose: function (G, t) {
    const play = G.mode === 'play', over = G.mode === 'over', blink = G.inv > 0 && Math.floor(t * 14) % 2;
    const back = over ? -190 * Math.min(1, G.overT * 1.4) : 0;   // when the round ends the ships fall back, clear of the big word
    M.sub.group.visible = !blink; M.sub.group.position.set(G.px, -G.y, 0); M.sub.group.rotation.z = -G.tilt;
    let reach = G.grab; if (play) for (const s of G.ships) for (const c of s.crates) if (!c.got) { const dx = s.x + c.ox - DX; if (dx > -40 && dx < 150 && c.y < G.y + 10 && G.y - c.y < 90) reach = Math.max(reach, 1 - dx / 150); }
    M.sub.update(t, { tanks: G.vest, load: Math.min(8, G.load * 2), grab: Math.min(1, reach), beam: 1 });

    M.hide.position.set(G.mode === 'title' ? G.px : DX, -508, 0); for (const w of M.wheels) w.rotation.z = -G.scroll / 6;
    const stashed = Math.min(M.pile.length, Math.round(G.banked / CRATE)); for (let i = 0; i < M.pile.length; i++) M.pile[i].visible = i < stashed;
    M.lamp.color.setHex(G.bankFlash > 0 || Math.floor(t * 2) % 2 ? 0x7dffb0 : 0x1f7a52);

    const cops = (play && G.time < 9) || (over && G.result === 'busted'); M.police.group.visible = cops;
    if (cops) { const p = over ? 1 : 1 - G.time / 9; M.police.group.position.set(W + 190 - p * (W + 190 - DX - 250) - (over ? Math.min(1, G.overT * .9) * 270 : 0), -SURF + 1 + Math.sin(t * 2.2 + 1) * 2.2, 74); M.police.update(t, { on: 1 }); }

    let ns = 0, nc = 0, na = 0;
    for (const s of G.ships) {
      const bob = Math.sin(t * 1.3 + s.ph) * 1.6;
      if (ns < M.ships.length) { const m = M.ships[ns++]; m.group.visible = true; m.group.position.set(s.x, -SURF + bob, back); m.group.rotation.z = Math.sin(t * .9 + s.ph) * .012; m.update(t + s.ph); for (let k = 0; k < m.netCr.length; k++) m.netCr[k].visible = k < s.net; }
      for (const c of s.crates) { if (c.got || nc >= M.crates.length) continue; const m = M.crates[nc], r = M.ropes[nc++], cx = s.x + c.ox, sw = Math.sin(t * 1.7 + c.ph) * .05;
        const y0 = (c.ox > -34 && c.ox < 74 ? 208 : KEEL) - bob, len = c.y - 19 - y0;
        m.visible = true; m.position.set(cx + sw * len, -c.y + bob, back); m.rotation.set(0, Math.sin(t * .6 + c.ph) * .5, sw);
        r.visible = true; r.position.set(cx, -y0, back); r.rotation.z = Math.PI + sw; r.scale.set(1, len, 1); }
      if (s.anchor && na < M.anchors.length) { const a = M.anchors[na++], sw = Math.sin(t * 1.1 + s.ph) * .025; a.group.visible = true; a.group.position.set(s.x + BOWX, -s.anchor + bob, back + 22); a.group.rotation.z = sw; a.chain.scale.y = (s.anchor - 54 - 84) / a.len; }
    }
    for (; ns < M.ships.length; ns++) M.ships[ns].group.visible = false;
    for (; nc < M.crates.length; nc++) { M.crates[nc].visible = false; M.ropes[nc].visible = false; }
    for (; na < M.anchors.length; na++) M.anchors[na].group.visible = false;

    /* a crate just lifted flies into the net under the sub */
    for (let i = 0; i < M.takes.length; i++) { const k = G.takes[i], m = M.takes[i]; m.visible = !!k; if (!k) continue; const u = k.t / .22, e = u * u; m.position.set(k.x + (DX - k.x) * e, -(k.y + (G.y + 34 - k.y) * e), 0); m.scale.setScalar(1 - .5 * u); m.rotation.z = u * 2; }
    let n = 0;
    for (const c of G.charges) { if (!c.live || n >= M.charges.length) continue; const m = M.charges[n++], u = Math.min(1, (c.y - SURF - 14) / 60); m.group.visible = true; m.group.position.set(c.x, -c.y, 46 * (1 - u)); m.group.rotation.z = Math.sin(t * 2.4 + c.ph) * .2; m.group.scale.setScalar(1.6); m.update(t + c.ph); }
    for (; n < M.charges.length; n++) M.charges[n].group.visible = false;
    for (let i = 0; i < M.booms.length; i++) { const b = G.booms[i], m = M.booms[i]; m.group.visible = !!b; if (!b) continue; const u = b.t / .55, e = 1 - Math.pow(1 - u, 3);
      m.group.position.set(b.x, -b.y, 12); m.group.scale.setScalar(14 + 62 * e); m.group.rotation.set(t * 3, t * 2, 0); m.m1.opacity = .8 * (1 - u); m.m2.opacity = Math.max(0, .95 - u * 1.6); }
  },

  /* flat labels drawn over the 3D picture. d: {X, proj(x, y, z), txt, otxt, panel, bar, money, W, H} */
  ui: function (G, d) {
    const X = d.X, play = G.mode === 'play', fast = Math.floor(G.t * 10) % 2;
    const sign = function (x, y) { X.fillStyle = '#04202f'; X.fillRect(x - 17, y - 18, 34, 36); X.fillStyle = '#ff4d3d'; X.fillRect(x - 14, y - 15, 28, 30); X.fillStyle = '#fff'; X.fillRect(x - 3, y - 10, 6, 12); X.fillRect(x - 3, y + 5, 6, 5); };
    if (play) {
      for (const s of G.ships) if (s.anchor && s.x + BOWX > W - 40 && fast) { const y = d.proj(W - 30, s.anchor - 24, 0)[1]; sign(W - 27, y); d.otxt('ANCHOR', W - 50, y + 7, 14, '#ff8a80', 'right'); }
      for (const c of G.charges) if (!c.live && fast) { const p = d.proj(c.x, SURF + 44, 30); sign(p[0], p[1]); d.otxt('▼', p[0], p[1] + 34, 16, '#ff6b5e'); }
      for (const c of G.charges) if (c.live) { const p = d.proj(c.x, c.y, 0), r = 25 + Math.sin(G.t * 12) * 4; X.strokeStyle = fast ? '#ff4d3d' : '#ffd0c8'; X.lineWidth = 3; X.setLineDash([7, 6]); X.beginPath(); X.arc(p[0], p[1], r, 0, 6.3); X.stroke(); X.setLineDash([]); }
      const hp = d.proj(DX - 108, FLOOR - 58, 0);
      if (G.docked && G.air < 1 && !G.full) d.otxt('AIR +', hp[0], hp[1], 14, '#9fe8ff');
    }
    if (play && G.carry > 0 && !(G.inv > 0 && Math.floor(G.t * 14) % 2)) {
      const p = d.proj(DX, G.y, 0), x = p[0], y = p[1] - 22, bw = 64, f = Math.min(1, G.load / MAXLOAD);
      d.otxt(d.money(G.carry), x, y - 52, 17, '#ffe066');
      X.fillStyle = '#04202f'; X.fillRect(x - bw / 2 - 3, y - 49, bw + 6, 13); X.fillStyle = f > .7 ? '#ff5a4a' : f > .4 ? '#ffb13d' : '#7dffb0'; X.fillRect(x - bw / 2, y - 46, Math.max(6, bw * f), 7);
      if (f > .7 && Math.floor(G.t * 5) % 2) d.otxt('DEAD WEIGHT!', x, y - 74, 15, '#ff6b5e');
    }
    if (play && G.stun > 0 && fast) { const p = d.proj(DX, G.y + 46, 0); d.otxt('TANKS JAMMED', p[0], p[1], 14, '#ff8a80'); }
  },

  /* a simple autopilot: should the button be held this frame? (noDodge is a switch for balance tests: the same pilot, blind to anchors and charges) */
  bot: function (G) {
    if (G.mode !== 'play' || G.air < .05 || G.stun > 0) return false;
    const dodge = !this.noDodge;
    if (dodge) for (const c of G.charges) if ((c.live || c.w < .45) && c.x > DX - 100 && c.x < DX + 160 && c.y < G.y + 55) return false;   // a charge above or beside: dive
    if (G.load >= MAXLOAD || (G.carry > 0 && G.time < .65 + (BOT - G.y) / (190 + 45 * G.load))) return false;                          // full, or only just time to stash
    let want = 999, best = 1e9;
    for (const s of G.ships) {
      const ax = s.x + BOWX - DX, guard = dodge && s.anchor && ax > -85 && ax < 420 ? s.anchor + 66 : 0;
      for (const c of s.crates) { if (c.got) continue; const dx = s.x + c.ox - DX; if (dx < -45 || dx > 320 || dx >= best) continue; best = dx; want = Math.max(c.y + 6, guard); }
      const nx = s.x + NETX - DX; if (s.net > 0 && G.load < 3 && nx > -45 && nx < 170 && nx < best && !guard) { best = nx; want = HULL - 9; }   // nothing lower in the way: go for the net
    }
    if (best > 235) return false;                           // nothing close: sink, stash, refill
    if (G.air < .16 && !G.docked) return false;             // nearly dry: go and refill
    if (G.load >= 3 && want < G.y - 12) return false;       // too heavy to climb to it
    return G.y > want;
  }
};
})();
