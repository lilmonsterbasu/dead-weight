/* Dead Weight: the game shell. Input, sound, the level framework, the HUD, menus, pause and the frame loop.
   The rules of each level live in js/level1.js, level2.js, level3.js; the 3D picture is js/world.js. */
(function () {
'use strict';
const C = document.getElementById('c'), X = C.getContext('2d'), GC = document.getElementById('g'), ST = document.getElementById('stage');
const W = 960, H = 540, SURF = 96, FLOOR = 500;
const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
let dpr = 1;
function fit() {
  const s = Math.min(ST.clientWidth / W, ST.clientHeight / H) || 1; dpr = Math.max(1, Math.min(2, (window.devicePixelRatio || 1) * s));
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  for (const c of [GC, C]) { if (c.width !== w) c.width = w; if (c.height !== h) c.height = h; c.style.width = W * s + 'px'; c.style.height = H * s + 'px'; }
}
addEventListener('resize', fit); fit(); try { new ResizeObserver(fit).observe(ST); } catch (e) {}

const K = window.DW && DW.K, LV = (window.DW && DW.levels) || [];
let world = null;
try { if (K && DW.world && DW.world.init(GC)) world = DW.world; } catch (e) { console.error(e); }
if (!world || !LV[1]) {   // no WebGL, or a file failed to load: say so instead of showing a blank page
  X.setTransform(dpr, 0, 0, dpr, 0, 0); X.fillStyle = '#0d5f8f'; X.fillRect(0, 0, W, H); X.fillStyle = '#fff'; X.font = '700 24px system-ui,sans-serif'; X.textAlign = 'center';
  X.fillText('Dead Weight needs WebGL (3D graphics), which this browser has switched off.', W / 2, H / 2); return;
}
const R = Math.random, rnd = function (a, b) { return a + R() * (b - a); }, money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
for (let i = 1; i < LV.length; i++) if (!LV[i]) LV[i] = Object.assign({}, LV[1], { name: 'COMING SOON' });   // a level whose file is missing must not break the others
const LEVELS = LV.length - 1;

/* ---------- sound ---------- */
let AC = null;
function au() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); }
function tone(f, d, type, v, f2, delay) { if (!AC) return; try { const t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(v || .07, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .03); } catch (e) {} }
function noise(d, v, delay) { if (!AC) return; try { const n = AC.sampleRate * d | 0, b = AC.createBuffer(1, n, AC.sampleRate), a = b.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (R() * 2 - 1) * (1 - i / n); const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; g.gain.value = v || .08; s.connect(g); g.connect(AC.destination); s.start(AC.currentTime + (delay || 0)); } catch (e) {} }
const BASS = [98, 0, 0, 98, 117, 0, 98, 0, 87, 0, 0, 87, 104, 0, 117, 0];

/* ---------- progress, kept on this device ---------- */
const PROG = { unlocked: 1, best: [0, 0, 0, 0] };
try { const p = JSON.parse(localStorage.getItem('deadweight_prog') || 'null'); if (p && p.best) { PROG.unlocked = Math.max(1, Math.min(LEVELS, p.unlocked | 0)); for (let i = 1; i <= LEVELS; i++) PROG.best[i] = +p.best[i] || 0; } } catch (e) {}
let SIM = false;   // automated test rounds must not write scores
function save() { if (SIM) return; try { localStorage.setItem('deadweight_prog', JSON.stringify(PROG)); } catch (e) {} }

/* ---------- state ---------- */
let G = null, hold = false, pressed = false, SEL = Math.min(PROG.unlocked, LEVELS), BTN = [];
function fresh(n, mode) {
  const L = LV[n];
  G = { mode: mode, level: n, t: 0, time: L.round, goal: L.goal, banked: 0, shown: 0, scroll: 0, shake: 0, bankFlash: 0, pops: [], bub: [], parts: [], fly: [],
    overT: 0, result: null, newBest: false, unlockedNow: false, gauge: 1, gaugeLabel: 'AIR', gaugeLow: .28, hint: null, musT: 0, musI: 0, paused: false };
  L.fresh(G);
}
function startLevel(n) { SEL = n; fresh(n, 'play'); hold = false; pressed = false; tone(330, .12, 'triangle', .1); tone(494, .18, 'triangle', .1, 0, .1); }
function toTitle() { fresh(SEL, 'title'); hold = false; }
function pop(x, y, txt, col, size, rise) { G.pops.push({ x: x, y: y, txt: txt, col: col || '#fff', t: 0, size: size || 20, rise: rise == null ? 46 : rise }); }
function end(result) {
  G.mode = 'over'; G.result = result; G.overT = 0; hold = false;
  if (result === 'win') { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, .25, 'square', .08, 0, i * .12); }); if (G.level < LEVELS && PROG.unlocked <= G.level) { PROG.unlocked = G.level + 1; G.unlockedNow = true; } }
  else if (result === 'drown') tone(300, .9, 'sawtooth', .09, 50);
  else [392, 330, 262, 196].forEach(function (f, i) { tone(f, .25, 'square', .08, 0, i * .15); });
  if (result === 'win' && G.banked > PROG.best[G.level]) { PROG.best[G.level] = G.banked; G.newBest = true; }
  save();
}
/* what a level may use: the button, sound, popups and the end of the round */
const io = { hold: false, pressed: false, pop: pop, tone: tone, noise: noise, end: end, rnd: rnd, R: R, money: money };
function togglePause() { if (G.mode === 'play') { G.paused = !G.paused; hold = false; } }

/* ---------- input: one button, plus clickable menu buttons ---------- */
function nextAfter() { return G.result === 'win' && G.level < LEVELS ? G.level + 1 : G.level; }
function press() {
  au();
  if (G.mode === 'title') { startLevel(SEL); return; }
  if (G.mode === 'over') { if (G.overT > 1) startLevel(nextAfter()); return; }
  if (G.paused) { G.paused = false; return; }
  if (!hold) { noise(.12, .05); pressed = true; }
  hold = true;
}
function release() { hold = false; }
function choose(n) { if (n >= 1 && n <= PROG.unlocked && G.mode === 'title' && n !== SEL) { SEL = n; toTitle(); tone(660, .06, 'square', .05); } }
addEventListener('keydown', function (e) {
  if (['Space', 'ArrowUp', 'KeyW', 'Enter'].includes(e.code)) { e.preventDefault(); if (!e.repeat) press(); }
  else if (e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); if (!e.repeat) togglePause(); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); choose(SEL - 1); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); choose(SEL + 1); }
  else if (/^Digit[1-9]$/.test(e.code)) choose(+e.code.slice(5));
  else if (e.code === 'ArrowDown') e.preventDefault();
});
addEventListener('keyup', function (e) { if (['Space', 'ArrowUp', 'KeyW', 'Enter'].includes(e.code)) { e.preventDefault(); release(); } });
addEventListener('pointerdown', function (e) {
  e.preventDefault(); try { window.focus(); } catch (_) {} au();
  const r = C.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
  for (let i = BTN.length - 1; i >= 0; i--) { const b = BTN[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { tone(660, .06, 'square', .05); b.act(); return; } }
  press();
});
addEventListener('pointerup', release); addEventListener('pointercancel', release);
addEventListener('blur', function () { release(); if (G.mode === 'play') G.paused = true; });
document.addEventListener('visibilitychange', function () { if (document.hidden && G.mode === 'play') { G.paused = true; hold = false; } });
addEventListener('contextmenu', function (e) { e.preventDefault(); });

/* ---------- one step of the game ---------- */
function update(dt) {
  if (G.paused) return;
  const L = LV[G.level], play = G.mode === 'play';
  G.t += dt;
  G.shown += (G.banked - G.shown) * Math.min(1, dt * 7); if (Math.abs(G.banked - G.shown) < 1) G.shown = G.banked;
  for (const f of G.fly) f.t += dt; G.fly = G.fly.filter(function (f) { return f.t < f.d + .55; });
  for (const p of G.pops) p.t += dt; G.pops = G.pops.filter(function (p) { return p.t < 1.4; });
  for (const b of G.bub) { b.y -= b.v * dt; b.x += Math.sin(G.t * 4 + b.ph) * 10 * dt - (play ? 120 * dt : 0); } G.bub = G.bub.filter(function (b) { return b.y > SURF + 2; });
  for (const p of G.parts) { p.vy += 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.t += dt; } G.parts = G.parts.filter(function (p) { return p.t < 1.6 && p.y < FLOOR; });
  G.shake = Math.max(0, G.shake - dt); G.bankFlash = Math.max(0, G.bankFlash - dt);
  io.hold = hold; io.pressed = pressed; pressed = false;
  if (play) {
    G.musT -= dt;
    if (G.musT <= 0) { G.musT = G.time < 10 ? .14 : .2; const f = BASS[G.musI++ % BASS.length]; if (f) tone(f, .16, 'triangle', .11); if (G.time < 10 && G.musI % 4 === 0) tone(G.musI % 8 ? 760 : 960, .12, 'sine', .035); }
    L.update(G, dt, io);
  } else { if (G.mode === 'over') G.overT += dt; if (L.idle) L.idle(G, dt, io); }
}

/* ---------- text and panels: raised block letters, bevelled boxes ---------- */
const pxs = function (size) { return Math.max(1, Math.round(size / 9 * 2) / 2); };
function txt(s, x, y, size, col, align) { K.text2d(X, s, x, y, pxs(size), col || '#fff', { align: align || 'left' }); }
function otxt(s, x, y, size, col, align) { K.text2d(X, s, x, y, pxs(size), col || '#fff', { align: align || 'center' }); }
function tw(s, size) { return K.textW(s, pxs(size)); }
function panel(x, y, w, h, fill) {
  X.fillStyle = '#04202f'; X.fillRect(x - 3, y - 3, w + 6, h + 6); X.fillStyle = fill || 'rgba(16,58,82,.92)'; X.fillRect(x, y, w, h);
  X.fillStyle = 'rgba(255,255,255,.3)'; X.fillRect(x, y, w, 3); X.fillRect(x, y, 3, h); X.fillStyle = 'rgba(0,0,0,.42)'; X.fillRect(x, y + h - 3, w, 3); X.fillRect(x + w - 3, y, 3, h);
}
function bar(x, y, w, h, f, col) { X.fillStyle = '#04202f'; X.fillRect(x - 2, y - 2, w + 4, h + 4); X.fillStyle = 'rgba(255,255,255,.16)'; X.fillRect(x, y, w, h); X.fillStyle = col; X.fillRect(x, y, Math.max(0, Math.min(1, f)) * w, h); X.fillStyle = 'rgba(255,255,255,.35)'; X.fillRect(x, y, Math.max(0, Math.min(1, f)) * w, Math.max(2, h * .25)); }
function button(x, y, w, h, label, act, primary) {
  panel(x, y, w, h, primary ? '#ffc62e' : '#e9eef2'); K.text2d(X, label, x + w / 2, y + h / 2 + 7, 2, '#0a1a26', { align: 'center', plain: true }); BTN.push({ x: x, y: y, w: w, h: h, act: act });
}
const D = { X: X, proj: world.project, txt: txt, otxt: otxt, panel: panel, bar: bar, money: money, W: W, H: H };   // what a level's ui() may draw with

function drawHUD() {
  const L = LV[G.level], won = G.banked >= G.goal;
  panel(14, 10, 236, 62); txt(L.stash || 'STASHED', 28, 30, 12, '#bfe9f7'); txt('GOAL ' + money(G.goal), 236, 30, 12, '#bfe9f7', 'right');
  txt(money(G.shown), 28, 60, 26, won ? '#7dffb0' : '#fff'); bar(160, 44, 76, 12, G.banked / G.goal, won ? '#7dffb0' : '#ffc62e');
  const low = G.gauge < G.gaugeLow;
  panel(W / 2 - 143, 10, 286, 62); txt(G.gaugeLabel, W / 2, 30, 12, low && Math.floor(G.t * 6) % 2 ? '#ff7b6b' : '#bfe9f7', 'center'); bar(W / 2 - 125, 42, 250, 16, G.gauge, low ? '#ff5a4a' : '#5fd8ff');
  const hot = G.time < 10;
  panel(W - 170, 10, 156, 62, hot && Math.floor(G.t * 4) % 2 ? '#a11c1c' : undefined); txt(L.timer || 'TIME (SEC)', W - 92, 30, 12, hot ? '#ffd0d0' : '#bfe9f7', 'center'); txt(Math.max(0, Math.ceil(G.time)), W - 92, 60, 26, '#fff', 'center');
  if (G.mode === 'play') { panel(W - 226, 10, 44, 44); X.fillStyle = '#fff'; X.fillRect(W - 213, 21, 7, 22); X.fillRect(W - 202, 21, 7, 22); BTN.push({ x: W - 226, y: 10, w: 44, h: 44, act: togglePause }); }
  if (G.hint && G.mode === 'play') { const w = tw(G.hint, 17) + 36; panel(W / 2 - w / 2, H - 40, w, 32); txt(G.hint, W / 2, H - 14, 17, '#fff', 'center'); }
}
function keycap(x, y, down, label) { const o = down ? 3 : 0; X.fillStyle = '#04202f'; X.fillRect(x - 78, y + 5, 156, 40); panel(x - 78, y + o, 156, 36, down ? '#ffc62e' : '#e9eef2'); K.text2d(X, label, x, y + 26 + o, 2, '#0a1a26', { align: 'center', plain: true }); }
function drawTitle() {
  const L = LV[SEL], cx = W / 2;
  panel(120, 196, 720, 204, 'rgba(16,58,82,.9)');
  otxt('LEVEL ' + SEL + ': ' + L.name, cx, 226, 18, '#ffc62e');
  const c = L.control || {}, dn = L.demoHold ? L.demoHold(G) : Math.sin(G.t * 1.5) > 0, msg = c.tap ? 'TAP = ' + c.tap : dn ? 'HOLD = ' + c.hold : 'LET GO = ' + c.letgo;
  const mw = Math.max(tw('HOLD = ' + (c.hold || ''), 17), tw('LET GO = ' + (c.letgo || ''), 17), tw('TAP = ' + (c.tap || ''), 17)), rx = cx - (174 + mw) / 2;
  keycap(rx + 78, 240, c.tap ? Math.sin(G.t * 5) > .3 : dn, 'SPACE'); otxt(msg, rx + 174, 268, 17, dn || c.tap ? '#ffc62e' : '#9fe8ff', 'left');
  const rows = (L.howto || []).concat(['Goal: ' + money(L.goal) + ' in ' + L.round + ' seconds.']); let w = 0; for (const r of rows) w = Math.max(w, tw(r, 15));
  rows.forEach(function (r, i) { const y = 312 + i * 23; X.fillStyle = '#ffc62e'; X.fillRect(cx - w / 2 - 18, y - 11, 8, 8); txt(r, cx - w / 2, y, 15, '#fff'); });
  /* level cards: click one to choose it, or use the arrow keys */
  for (let i = 1; i <= LEVELS; i++) { const x = 138 + (i - 1) * 234, open = i <= PROG.unlocked, sel = i === SEL;
    panel(x, 412, 216, 58, sel ? '#ffc62e' : open ? '#e9eef2' : 'rgba(16,58,82,.9)');
    K.text2d(X, 'LEVEL ' + i, x + 12, 434, 2, open ? '#0a1a26' : '#7fa6b8', { plain: true });
    K.text2d(X, open ? LV[i].name : 'LOCKED', x + 12, 460, 1.5, open ? '#0a1a26' : '#7fa6b8', { plain: true });
    if (open && PROG.best[i] > 0) K.text2d(X, money(PROG.best[i]), x + 204, 434, 1.5, '#0a1a26', { plain: true, align: 'right' });
    if (open) (function (n) { BTN.push({ x: x, y: 412, w: 216, h: 58, act: function () { if (n === SEL) startLevel(n); else choose(n); } }); })(i); }
  if (Math.floor(G.t * 2.2) % 2) otxt('PRESS SPACE OR TAP TO START', cx, 512, 20, '#7dffb0');
}
function drawOver() {
  const L = LV[G.level], a = Math.min(1, G.overT * 2); X.fillStyle = 'rgba(2,12,22,' + (.25 * a) + ')'; X.fillRect(0, 0, W, H);
  if (G.overT < .3) return;
  const res = (L.results && L.results[G.result]) || {}, sub = typeof res.sub === 'function' ? res.sub(G, io) : res.sub || '', win = G.result === 'win';
  panel(110, 216, 740, 178, 'rgba(16,58,82,.92)');
  otxt(sub, W / 2, 246, 15, '#dff4ff');
  otxt(money(G.banked), W / 2, 318, 62, '#ffc62e');
  otxt('GOAL ' + money(G.goal) + '  ·  BEST ' + money(PROG.best[G.level]), W / 2, 350, 14, '#bfe9f7');
  if (G.unlockedNow) otxt('★ LEVEL ' + (G.level + 1) + ' UNLOCKED: ' + LV[G.level + 1].name + ' ★', W / 2, 378, 15, '#7dffb0');
  else if (win && G.level === LEVELS) otxt('★ THE WHOLE HEIST IS DONE ★', W / 2, 378, 15, '#7dffb0');
  else if (G.newBest) otxt('★ NEW BEST HAUL ★', W / 2, 378, 15, '#ffe066');
  if (G.overT > 1) {
    const next = win && G.level < LEVELS, n = next ? 3 : 2, bw = 200, x0 = W / 2 - (n * bw + (n - 1) * 16) / 2; let i = 0;
    if (next) button(x0 + (i++) * (bw + 16), 408, bw, 46, 'NEXT LEVEL', function () { startLevel(G.level + 1); }, true);
    button(x0 + (i++) * (bw + 16), 408, bw, 46, win ? 'PLAY AGAIN' : 'TRY AGAIN', function () { startLevel(G.level); }, !next);
    button(x0 + (i++) * (bw + 16), 408, bw, 46, 'LEVELS', function () { SEL = Math.min(PROG.unlocked, nextAfter()); toTitle(); });
    if (Math.floor(G.t * 2.2) % 2) otxt('SPACE = ' + (next ? 'NEXT LEVEL' : win ? 'PLAY AGAIN' : 'TRY AGAIN'), W / 2, 490, 16, '#fff');
  }
}
function drawPause() {
  X.fillStyle = 'rgba(2,12,22,.5)'; X.fillRect(0, 0, W, H); panel(W / 2 - 170, 150, 340, 250, 'rgba(16,58,82,.96)'); otxt('PAUSED', W / 2, 200, 30, '#ffc62e');
  button(W / 2 - 130, 222, 260, 46, 'RESUME', function () { G.paused = false; }, true);
  button(W / 2 - 130, 280, 260, 46, 'RESTART', function () { startLevel(G.level); });
  button(W / 2 - 130, 338, 260, 46, 'LEVELS', function () { SEL = G.level; toTitle(); });
}
function draw() {
  const L = LV[G.level]; X.setTransform(dpr, 0, 0, dpr, 0, 0); X.clearRect(0, 0, W, H); BTN = [];
  let shx = 0, shy = 0; if (G.shake > 0 && !RM) { shx = rnd(-1, 1) * G.shake * 22; shy = rnd(-1, 1) * G.shake * 22; }
  const res = G.mode === 'over' && G.overT > .3 ? { text: ((L.results && L.results[G.result]) || {}).title || (G.result === 'win' ? 'YOU WIN' : 'BUSTED'), face: G.result === 'win' ? 0x7dffb0 : 0xffd9d2, side: G.result === 'win' ? 0x0f8f55 : 0xd9281b } : null;
  world.render({ G: G, L: L, n: G.level, shx: shx, shy: shy, title: G.mode === 'title' ? 'DEAD WEIGHT' : null, result: res });
  if (G.mode !== 'title' && L.ui) L.ui(G, D);
  if (G.mode === 'play' && L.vignette && G.gauge < G.gaugeLow) {   // red edges when the gauge runs low
    const g = X.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 560); g.addColorStop(0, 'rgba(120,0,0,0)'); g.addColorStop(1, 'rgba(160,0,0,' + (.55 * (1 - G.gauge / G.gaugeLow) + .15 * Math.sin(G.t * 8)) + ')');
    X.fillStyle = g; X.fillRect(0, 0, W, H); if (Math.floor(G.t * 4) % 2) otxt(L.vignette, W / 2, H / 2 - 120, 26, '#ff8a80');
  }
  /* popups rise from where things happened; ones born close together fan out instead of piling up */
  for (let i = 0; i < G.pops.length; i++) { const p = G.pops[i]; let lift = 0; for (let j = i + 1; j < G.pops.length; j++) if (Math.abs(G.pops[j].x - p.x) < 60 && Math.abs(G.pops[j].y - p.y) < 40) lift += 20;
    const q = world.project(p.x, p.y - p.t * p.rise, 0); X.globalAlpha = Math.max(0, Math.min(1, (1.4 - p.t) / .4)); otxt(p.txt, q[0], q[1] - lift, p.size * Math.min(1, .5 + p.t * 3), p.col); }
  X.globalAlpha = 1;
  if (G.mode === 'play') { drawHUD(); if (G.t < .45) { X.fillStyle = 'rgba(2,12,22,' + (1 - G.t / .45) + ')'; X.fillRect(0, 0, W, H); } if (G.paused) drawPause(); }
  else if (G.mode === 'title') drawTitle();
  else { drawHUD(); drawOver(); }
}

toTitle();
let last = performance.now();
function frame(now) { let dt = (now - last) / 1000; last = now; if (dt > .05) dt = .05; if (dt < 0) dt = 0; try { update(dt); draw(); } catch (e) { console.error(e); } requestAnimationFrame(frame); }
requestAnimationFrame(frame);

/* ---------- checks, on a local copy only ----------
   index.html?shot=12&level=2   jump 12 seconds into level 2, played by that level's autopilot (shot=0: its title)
   index.html?sim=20&level=2    play 20 whole rounds with the autopilot and print each result on the page */
(function () {
  if (location.protocol !== 'file:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  const steer = function () { const want = LV[G.level].bot ? !!LV[G.level].bot(G) : false; if (want && !hold) { pressed = true; hold = true; } else if (!want && hold) hold = false; };
  window.__dw = { get G() { return G; }, update: update, draw: draw, start: startLevel, steer: steer, toTitle: toTitle, prog: PROG };
  const q = new URLSearchParams(location.search), n = Math.max(1, Math.min(LEVELS, +(q.get('level') || 1)));
  if (q.get('sim') != null) {
    SIM = true; const out = []; for (let k = 0; k < (+q.get('sim') || 10); k++) { startLevel(n); let f = 0; while (G.mode === 'play' && f++ < 60 * 400) { steer(); update(1 / 60); } out.push({ result: G.result, banked: G.banked, seconds: +G.t.toFixed(1) }); }
    const pre = document.createElement('pre'); pre.id = 'simout'; pre.style.cssText = 'position:fixed;left:0;top:0;margin:0;padding:8px;background:#fff;color:#000;font:12px monospace;z-index:9;max-height:100%;overflow:auto';
    pre.textContent = JSON.stringify({ level: n, wins: out.filter(function (o) { return o.result === 'win'; }).length, of: out.length, rounds: out }); document.body.appendChild(pre); SEL = n; toTitle(); return;
  }
  if (q.get('shot') == null) return; const T = parseFloat(q.get('shot')) || 0; SEL = n;
  if (!T) { toTitle(); for (let i = 0; i < 100; i++) update(1 / 60); return; }
  startLevel(n); for (let i = 0; i < T * 60 && G.mode === 'play'; i++) { steer(); update(1 / 60); } if (q.get('paused')) G.paused = true; hold = false;
  if (G.mode === 'over') for (let i = 0; i < 90; i++) update(1 / 60);
})();
})();
