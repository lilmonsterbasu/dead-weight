/* Level 1, The Dive. The thief swims down for loot and back up to the boat.
   This file is also the pattern for every level: rules in fresh/update/idle, 3D actors in build/pose,
   flat labels in ui, and a simple autopilot in bot (used for automated checks).
   Game coordinates: x right, y DOWN, in pixels of a 960x540 field. Water surface y = 96, seabed y = 500. */
(function () {
'use strict';
const LV = DW.levels = DW.levels || [], W = 960, SURF = 96, FLOOR = 500, DX = 250, MAXLOAD = 10;
const LT = { coin: { v: 50, w: 1, r: 10 }, gem: { v: 150, w: 1.5, r: 12 }, bar: { v: 400, w: 3, r: 15 }, chest: { v: 1000, w: 5, r: 20 } };
let M = null;   // this level's 3D actors, made in build()

function spawnLoot(G, io) {
  const r = io.R(), x = W + 40;
  if (r < .42) { const n = 3 + (io.R() * 3 | 0), y0 = io.rnd(SURF + 70, 300), amp = io.rnd(-45, 45); for (let i = 0; i < n; i++) G.loot.push({ k: 'coin', x: x + i * 42, y: y0 + Math.sin(i * .9) * amp, ph: io.R() * 6 }); }
  else if (r < .68) { const y0 = io.rnd(270, 410); G.loot.push({ k: 'gem', x: x, y: y0, ph: io.R() * 6 }); if (io.R() < .5) G.loot.push({ k: 'gem', x: x + 50, y: y0 + io.rnd(-30, 30), ph: io.R() * 6 }); }
  else if (r < .9) G.loot.push({ k: 'bar', x: x, y: io.rnd(410, FLOOR - 22), ph: io.R() * 6 });
  else G.loot.push({ k: 'chest', x: x, y: FLOOR - 20, ph: io.R() * 6 });
}

LV[1] = {
  name: 'THE DIVE', vehicle: 'DIVER', goal: 2000, round: 45, timer: 'COPS IN (SEC)', stash: 'STASHED',
  control: { hold: 'VEST INFLATES, FLOAT UP', letgo: 'VEST EMPTIES, SINK' },
  howto: ['Grab loot. Every piece makes you heavier.', 'Surface to stash it in your boat and breathe.', 'Sharks rob you of everything you carry.'],
  vignette: '▲ AIR! SURFACE!',
  results: {
    win: { title: 'CLEAN GETAWAY', sub: 'You floated away with the loot before the cops showed up.' },
    busted: { title: 'BUSTED', sub: function (G, io) { return 'The cops arrived and you were ' + io.money(G.goal - G.banked) + ' short.'; } },
    drown: { title: 'DEAD WEIGHT', sub: 'You ran out of air. The loot stays down here. So do you.' }
  },

  /* G arrives with the shared fields (mode, t, time, goal, banked, scroll, shake, pops, bub, parts, fly, gauge, hint...). Add this level's own. */
  fresh: function (G) {
    Object.assign(G, { carry: 0, load: 0, o2: 1, y: G.mode === 'title' ? 300 : SURF + 40, vy: 0, vest: 0, inv: 0, tilt: 0, px: G.mode === 'title' ? 105 : DX,
      nextLoot: 260, nextShark: 3.2, loot: [], sharks: [], everBanked: false, beepT: 0, heavyPop: 0 });
    G.gaugeLabel = 'AIR'; G.gaugeLow = .28;
  },

  /* one step of play. io: {hold, pressed, pop, tone, noise, end, rnd, R, money} */
  update: function (G, dt, io) {
    G.time -= dt; G.heavyPop = Math.max(0, G.heavyPop - dt);
    const speed = 230 + G.t * 1.5; G.scroll += speed * dt;
    G.vest = io.hold ? Math.min(1, G.vest + dt * 3.5) : Math.max(0, G.vest - dt * 4.5);
    G.vy += (520 * (1 + G.load * .1) - 1250 * G.vest) * dt; G.vy *= Math.exp(-2.2 * dt); G.y += G.vy * dt;
    if (G.y < SURF - 2) { G.y = SURF - 2; if (G.vy < 0) G.vy = 0; }
    if (G.y > FLOOR - 14) { G.y = FLOOR - 14; if (G.vy > 0) G.vy = 0; }
    G.tilt += (Math.max(-.6, Math.min(.6, G.vy / 420)) - G.tilt) * Math.min(1, dt * 9);
    G.inv = Math.max(0, G.inv - dt);
    if (io.R() < dt * (io.hold ? 3 : 9) && G.y > SURF + 12) G.bub.push({ x: DX + 18, y: G.y - 8, v: io.rnd(50, 110), r: io.rnd(1.5, 4), ph: io.R() * 6 });

    while (G.scroll > G.nextLoot) { spawnLoot(G, io); G.nextLoot += io.rnd(170, 290); }
    G.nextShark -= dt;
    if (G.nextShark <= 0) { G.sharks.push({ x: W + 90, y: io.rnd(SURF + 95, FLOOR - 45), v: io.rnd(120, 210), warn: .9, ph: io.R() * 6 }); G.nextShark = Math.max(1.2, 2.9 - G.t * .03) + io.R() * 1.2; io.tone(180, .12, 'sawtooth', .04); }

    for (const l of G.loot) {
      l.x -= speed * dt; const T = LT[l.k]; let dx = l.x - DX, dy = l.y - G.y;
      if (l.k !== 'chest' && dx * dx + dy * dy < 80 * 80 && G.load + T.w <= MAXLOAD + .01) { l.x -= dx * Math.min(1, dt * 7); l.y -= dy * Math.min(1, dt * 7); dx = l.x - DX; dy = l.y - G.y; }
      if (!l.got && dx * dx + dy * dy < (T.r + 20) * (T.r + 20)) {
        if (G.load + T.w <= MAXLOAD + .01) {
          l.got = true; G.carry += T.v; G.load += T.w; io.pop(DX + 10, G.y - 34, '+' + io.money(T.v), '#ffe066', l.k === 'coin' ? 17 : 22);
          if (l.k === 'coin') io.tone(880, .08, 'square', .05, 1320);
          else if (l.k === 'gem') { io.tone(1047, .09, 'triangle', .09); io.tone(1568, .14, 'triangle', .09, 0, .07); }
          else if (l.k === 'bar') { io.tone(220, .16, 'square', .08, 160); io.tone(660, .1, 'triangle', .07, 0, .05); }
          else { io.tone(147, .22, 'square', .09, 98); io.tone(784, .2, 'triangle', .08, 0, .08); io.tone(1175, .25, 'triangle', .08, 0, .18); }
        } else if (G.heavyPop <= 0) { G.heavyPop = .9; io.pop(DX + 10, G.y - 34, 'TOO HEAVY!', '#ff7b6b', 20); io.tone(140, .15, 'square', .06); }
      }
    }
    G.loot = G.loot.filter(function (l) { return !l.got && l.x > -60; });

    for (const s of G.sharks) {
      if (s.warn > 0) { s.warn -= dt; continue; }
      s.x -= (speed * .45 + s.v) * dt; s.y += Math.cos(G.t * 2 + s.ph) * 22 * dt;
      if (G.inv <= 0 && Math.abs(s.x - DX) < 50 && Math.abs(s.y - G.y) < 24) {
        G.inv = 1.6; G.shake = .4; G.o2 = Math.max(.02, G.o2 - .12);
        if (G.carry > 0) { io.pop(DX, G.y - 40, 'ROBBED! -' + io.money(G.carry), '#ff6b5e', 26); for (let i = 0; i < Math.min(14, 4 + G.load * 1.2); i++) G.parts.push({ x: DX, y: G.y, vx: io.rnd(-220, 120), vy: io.rnd(-220, 60), t: 0 }); G.carry = 0; G.load = 0; }
        else io.pop(DX, G.y - 40, 'CHOMP!', '#ff6b5e', 26);
        io.tone(220, .35, 'sawtooth', .11, 55); io.noise(.25, .12);
      }
    }
    G.sharks = G.sharks.filter(function (s) { return s.x > -140; });

    const atSurf = G.y <= SURF + 10;
    if (atSurf) {
      G.o2 = Math.min(1, G.o2 + dt * 1.6);
      if (G.carry > 0) {
        G.banked += G.carry; G.everBanked = true; G.bankFlash = .6; io.pop(DX + 215, SURF + 52, 'STASHED +' + io.money(G.carry), '#7dffb0', 24, 18);
        for (let i = 0; i < Math.min(10, 3 + Math.round(G.load)); i++) G.fly.push({ t: 0, d: i * .05, x: DX + io.rnd(-10, 10), y: G.y + 14, tx: DX - 6, ty: SURF - 16 });
        [784, 988, 1319].forEach(function (f, i) { io.tone(f, .14, 'square', .07, 0, i * .07); }); G.carry = 0; G.load = 0;
      }
    } else G.o2 -= dt / 19;
    if (G.o2 < .28 && !atSurf) { G.beepT -= dt; if (G.beepT <= 0) { G.beepT = .45; io.tone(520, .08, 'square', .06); } }
    G.gauge = G.o2;
    G.hint = G.t < 5.5 ? 'HOLD to float up · LET GO to sink' : !G.everBanked && G.carry > 0 ? '▲ Loot is heavy: SURFACE to stash it' : !G.everBanked && G.t < 14 ? 'Dive for loot · deeper = richer = heavier' : null;

    if (G.o2 <= 0) return io.end('drown');
    if (G.time <= 0) { G.time = 0; io.end(G.banked >= G.goal ? 'win' : 'busted'); }
  },

  /* cosmetic motion when nobody is playing: the title demo and the end of a round */
  idle: function (G, dt, io) {
    G.tilt += (Math.max(-.6, Math.min(.6, G.vy / 420)) - G.tilt) * Math.min(1, dt * 9);
    if (G.mode === 'title') {
      G.scroll += 50 * dt; const p = G.t * 1.5; G.y = 300 + Math.cos(p) * 62; G.vy = -Math.sin(p) * 93; G.vest = Math.max(0, Math.min(1, .5 + Math.sin(p) * 1.4));
      if (io.R() < dt * 5) G.bub.push({ x: G.px + 18, y: G.y - 8, v: io.rnd(40, 90), r: io.rnd(1.5, 4), ph: io.R() * 6 });
    } else if (G.result === 'drown') { G.vest = Math.max(0, G.vest - dt * 3); G.vy += 500 * dt; G.vy *= Math.exp(-2 * dt); G.y = Math.min(FLOOR - 14, G.y + G.vy * dt); }
    else if (G.result === 'win') G.y += (SURF - 2 - G.y) * Math.min(1, dt * 4);
  },
  /* true while the title demo is "holding", so the title can light its key in time with the thief */
  demoHold: function (G) { return Math.sin(G.t * 1.5) > 0; },

  /* make the 3D actors once. api: {group, make(name, args), K, THREE, C} */
  build: function (api) {
    M = { diver: api.make('diver'), boat: api.make('boat'), police: api.make('police'), sharks: [], loot: { coin: [], gem: [], bar: [], chest: [] } };
    api.group.add(M.diver.group, M.boat.group, M.police.group);
    for (let i = 0; i < 4; i++) { const s = api.make('shark'); s.group.visible = false; M.sharks.push(s); api.group.add(s.group); }
    const counts = { coin: 22, gem: 8, bar: 8, chest: 4 };
    for (const k in counts) for (let i = 0; i < counts[k]; i++) { const m = api.make(k); m.group.visible = false; M.loot[k].push(m); api.group.add(m.group); }
  },
  /* place them from the game state, every frame. World position is (x, -y, 0). */
  pose: function (G, t) {
    const play = G.mode === 'play', blink = G.inv > 0 && Math.floor(t * 14) % 2;
    M.diver.group.visible = !blink; M.diver.group.position.set(G.px, -G.y, 0); M.diver.group.rotation.z = -G.tilt; M.diver.group.scale.setScalar(1.4);
    M.diver.update(t, { vest: G.vest, load: G.load, speed: play || G.mode === 'title' ? 1 : .4 });
    M.boat.group.position.set(DX - 6, -SURF + 1 + Math.sin(t * 2) * 2.2, 0); M.boat.group.rotation.z = Math.sin(t * 1.7) * .035;
    M.boat.update(t, { loot: Math.min(14, Math.ceil(G.banked / 200)), flash: Math.max(0, Math.min(1, G.bankFlash / .6)) });
    const cops = (play && G.time < 10) || (G.mode === 'over' && G.result === 'busted'); M.police.group.visible = cops;
    if (cops) { const p = G.mode === 'over' ? 1 : 1 - G.time / 10; M.police.group.position.set(W + 190 - p * (W + 190 - DX - 230), -SURF + 1 + Math.sin(t * 2.2 + 1) * 2.2, 0); M.police.update(t, { on: 1 }); }
    let n = 0;
    for (const s of G.sharks) { if (s.warn > 0 || n >= M.sharks.length) continue; const m = M.sharks[n++]; m.group.visible = true; m.group.position.set(s.x, -s.y, 0); m.group.scale.setScalar(Math.max(.05, Math.min(1, (1100 - s.x) / 70))); m.update(t, { phase: s.ph }); }
    for (; n < M.sharks.length; n++) M.sharks[n].group.visible = false;
    const used = { coin: 0, gem: 0, bar: 0, chest: 0 };
    for (const l of G.loot) { const pool = M.loot[l.k]; if (used[l.k] >= pool.length) continue; const m = pool[used[l.k]++];
      m.group.visible = true; m.group.position.set(l.x, -(l.y + (l.k === 'chest' ? 9 : Math.sin(t * 3 + l.ph) * 3)), 0); m.group.scale.setScalar(Math.max(.05, Math.min(1, (1030 - l.x) / 40))); m.update(t + l.ph); }
    for (const k in M.loot) for (let i = used[k]; i < M.loot[k].length; i++) M.loot[k][i].group.visible = false;
  },
  /* flat labels drawn over the 3D picture. d: {X, proj(x, y, z), txt, otxt, panel, money, W, H} */
  ui: function (G, d) {
    const X = d.X;
    for (const s of G.sharks) if (s.warn > 0 && Math.floor(G.t * 10) % 2) { const y = d.proj(W - 30, s.y, 0)[1]; X.fillStyle = '#04202f'; X.fillRect(W - 44, y - 18, 34, 36); X.fillStyle = '#ff4d3d'; X.fillRect(W - 41, y - 15, 28, 30); X.fillStyle = '#fff'; X.fillRect(W - 30, y - 10, 6, 12); X.fillRect(W - 30, y + 5, 6, 5); }
    if (G.mode === 'play' && G.carry > 0 && !(G.inv > 0 && Math.floor(G.t * 14) % 2)) {
      const p = d.proj(DX, G.y, 0), x = p[0], y = p[1] - 16 - G.vest * 14, bw = 64, f = Math.min(1, G.load / MAXLOAD);
      d.otxt(d.money(G.carry), x, y - 52, 17, '#ffe066');
      X.fillStyle = '#04202f'; X.fillRect(x - bw / 2 - 3, y - 49, bw + 6, 13); X.fillStyle = f > .7 ? '#ff5a4a' : f > .4 ? '#ffb13d' : '#7dffb0'; X.fillRect(x - bw / 2, y - 46, Math.max(6, bw * f), 7);
      if (f > .7 && Math.floor(G.t * 5) % 2) d.otxt('DEAD WEIGHT!', x, y - 74, 15, '#ff6b5e');
    }
  },
  /* a simple autopilot: should the button be held this frame? */
  bot: function (G) {
    let want = 260;
    if (G.load >= 4 || G.o2 < .45 || (G.carry > 0 && G.time < 6)) want = 90;
    else { let b = null; for (const l of G.loot) if (l.x > 260 && l.x < 700 && (!b || l.x < b.x)) b = l; if (b) want = b.y; }
    return G.y > want;
  }
};
})();
