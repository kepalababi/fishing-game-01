// Tideledger — One Dawn at Gullmere Pier.
// A complete fishing morning in one canvas: aim and charge a cast, choose
// your depth, watch the bobber through false nibbles, hook on the bite,
// then play the fish against line tension. Every catch is weighed, priced
// and written in the ledger; sell the creel and spend the coins on a
// longer rod, braided line, a glimmer lure or thermos coffee before the
// market bell ends the dawn.

import { SPECIES, UPGRADES, GOAL_COINS, DAY_SECONDS, mulberry32,
         pickSpecies, rollCatch, fightStep, upgradeCost, rankFor } from './fish.js';
import { SoundBank } from './audio.js';

const W = 1280, H = 720;
const SURFACE = 452;          // waterline
const DECK = 406;             // pier deck height
const FISHER_X = 238;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261214;
const rand = mulberry32(seed);
const shot = params.get('shot');
const sound = new SoundBank();

const G = {
  mode: 'title', overlay: null, paused: false, t: 0,
  timeLeft: DAY_SECONDS, coins: 0, log: [], best: 0,
  angle: -40, power: 0, charging: false, chargeDir: 1, depth: 0.48,
  bobber: null, lureT: 0, waitT: 0, biteAt: 0, nibbles: [], biteWindow: 0,
  fight: null, pending: null, message: '', messageT: 0,
  breeze: 0, breezeT: 0, golden: null, goldenT: 9,
  levels: { rod: 0, line: 0, lure: 0, coffee: 0 },
  fish: [], particles: [], rings: [], floats: [], gulls: [], clouds: [],
  reelHeld: false, clickT: 0, strainT: 0, visitor: null, verdict: null,
  shotMode: Boolean(shot),
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const depthY = (frac) => SURFACE + 26 + frac * (H - SURFACE - 78);
const creelValue = () => G.log.filter((e) => !e.sold).reduce((s, e) => s + e.value, 0);
const creelCount = () => G.log.filter((e) => !e.sold).length;
const speciesById = (id) => SPECIES.find((s) => s.id === id);

function say(text, seconds = 3.2) { G.message = text; G.messageT = seconds; }

function spawnAmbientFish() {
  G.fish = [];
  for (let i = 0; i < 15; i++) {
    const sp = SPECIES[Math.floor(rand() * SPECIES.length)];
    const frac = lerp(sp.depth[0], sp.depth[1], rand());
    G.fish.push({
      sp, x: 340 + rand() * 900, y: depthY(frac), frac,
      dir: rand() < 0.5 ? -1 : 1, speed: sp.speed * (0.6 + rand() * 0.7),
      size: Math.min(44, 24 + Math.sqrt(sp.maxW) * 13 * (0.7 + rand() * 0.6)),
      phase: rand() * Math.PI * 2,
    });
  }
}

function resetDay() {
  G.mode = 'aim'; G.overlay = null; G.paused = false;
  G.timeLeft = DAY_SECONDS; G.coins = 0; G.log = [];
  G.levels = { rod: 0, line: 0, lure: 0, coffee: 0 };
  G.bobber = null; G.fight = null; G.pending = null; G.verdict = null;
  G.power = 0; G.charging = false; G.depth = 0.48; G.angle = -40;
  G.golden = null; G.goldenT = 8; G.breeze = 0;
  spawnAmbientFish();
  say('The market bell rings at the end of dawn. Bank ' + GOAL_COINS + ' coins.', 4.5);
}

// ---------- input ----------

const keys = new Set();
let mouse = { x: 820, y: 240, down: false };

function canvasPos(event) {
  const r = canvas.getBoundingClientRect();
  return { x: (event.clientX - r.left) * W / r.width,
           y: (event.clientY - r.top) * H / r.height };
}

const HUD_BUTTONS = [
  { id: 'ledger', label: 'Ledger  L', x: 958, y: 16, w: 112, h: 38 },
  { id: 'pause', label: 'Pause  P', x: 1080, y: 16, w: 88, h: 38 },
  { id: 'sound', label: 'Sound  M', x: 1178, y: 16, w: 88, h: 38 },
];
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

let ledgerButtons = [];

canvas.addEventListener('mousemove', (e) => {
  mouse = { ...canvasPos(e), down: mouse.down };
  if (G.mode === 'aim' && !G.overlay) {
    const tip = rodTip();
    const dx = mouse.x - tip.x, dy = mouse.y - tip.y;
    if (dx > 30) G.angle = clamp(Math.atan2(dy, dx) * 180 / Math.PI, -62, -14);
  }
});
canvas.addEventListener('mousedown', (e) => {
  sound.ensure();
  mouse = { ...canvasPos(e), down: true };
  pressAction(mouse);
});
window.addEventListener('mouseup', () => {
  mouse.down = false;
  releaseAction();
});
canvas.addEventListener('wheel', (e) => {
  if (G.mode === 'aim') {
    e.preventDefault();
    G.depth = clamp(G.depth + Math.sign(e.deltaY) * 0.06, 0.04, 0.98);
  }
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  sound.ensure();
  keys.add(e.code);
  if (e.code === 'KeyM') { say(sound.toggleMute() ? 'Sound off.' : 'Sound on.', 1.6); return; }
  if (e.code === 'KeyP' && G.mode !== 'title') { G.paused = !G.paused; return; }
  if ((e.code === 'KeyL' || e.code === 'Tab') && ['aim', 'wait'].includes(G.mode)) {
    G.overlay = G.overlay === 'ledger' ? null : 'ledger';
    return;
  }
  if (e.code === 'Escape') { G.overlay = null; G.paused = false; return; }
  if (G.overlay === 'ledger') {
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (n >= 0) buyUpgrade(UPGRADES[n].id);
    if (e.code === 'KeyS') sellCreel();
    return;
  }
  if (e.code === 'Space' || e.code === 'Enter') pressAction(null);
  if (e.code === 'KeyR' && (G.mode === 'verdict' || G.mode === 'aim')) resetDay();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') releaseAction();
});

function pressAction(point) {
  if (G.paused) { G.paused = false; return; }
  if (point) {
    for (const b of HUD_BUTTONS) {
      if (inRect(point, b)) {
        if (b.id === 'ledger' && ['aim', 'wait'].includes(G.mode)) {
          G.overlay = G.overlay === 'ledger' ? null : 'ledger';
        } else if (b.id === 'pause') G.paused = !G.paused;
        else if (b.id === 'sound') say(sound.toggleMute() ? 'Sound off.' : 'Sound on.', 1.6);
        return;
      }
    }
    if (G.overlay === 'ledger') {
      for (const b of ledgerButtons) if (inRect(point, b)) { b.fn(); return; }
      return;
    }
  }
  if (G.overlay) return;
  if (G.mode === 'title') { resetDay(); return; }
  if (G.mode === 'verdict') { resetDay(); return; }
  if (G.mode === 'catch') { keepCatch(); return; }
  if (G.mode === 'aim') {
    G.charging = true; G.chargeDir = 1; G.power = 0.04;
    return;
  }
  if (G.mode === 'wait') {
    if (G.biteWindow > 0) hookFish();
    else {
      say('Too soon — the ripple scatters. Wait for the !', 2.6);
      sound.escape();
      endCast();
    }
    return;
  }
  if (G.mode === 'fight') G.reelHeld = true;
}

function releaseAction() {
  if (G.mode === 'aim' && G.charging) {
    G.charging = false;
    castLine();
  }
  G.reelHeld = false;
}

// ---------- the fishing ----------

function rodTip() {
  const bend = G.mode === 'fight' && G.fight ? G.fight.tension / 100 * 34 : 0;
  const a = (G.mode === 'aim' || G.mode === 'title' ? G.angle : -34) * Math.PI / 180;
  const len = 150 + G.levels.rod * 14;
  return { x: FISHER_X + 34 + Math.cos(a) * len,
           y: DECK - 92 + Math.sin(a) * len + bend * 0.55, bend };
}

function castLine() {
  const tip = rodTip();
  const a = G.angle * Math.PI / 180;
  const speed = 370 + G.power * (470 + G.levels.rod * 60);
  G.bobber = { x: tip.x, y: tip.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed };
  G.mode = 'fly';
  sound.cast();
}

function landBobber() {
  G.bobber.y = SURFACE;
  G.mode = 'wait';
  G.lureT = 0;
  G.waitT = 0;
  const golden = G.golden && Math.abs(G.bobber.x - G.golden.x) < 78;
  G.bobber.golden = golden;
  const base = 3.4 + rand() * 4.6;
  G.biteAt = base / (1 + G.levels.lure * 0.28) * (golden ? 0.62 : 1);
  G.nibbles = [0.38, 0.66].map((f) => G.biteAt * f * (0.85 + rand() * 0.3));
  G.biteWindow = 0;
  G.visitor = null;
  splash(G.bobber.x, SURFACE, 16);
  sound.splash(false);
  say(golden ? 'Right in the golden ripple. Something noticed…'
             : 'Bobber down. Watch it — nibbles lie, the ! does not.', 3);
}

function endCast() {
  G.bobber = null; G.fight = null; G.visitor = null;
  G.mode = 'aim'; G.power = 0;
}

function hookFish() {
  const golden = Boolean(G.bobber && G.bobber.golden);
  const sp = pickSpecies(rand, G.depth, G.levels.lure, golden);
  const startX = G.bobber ? G.bobber.x : 760;
  G.fight = {
    sp, distance: clamp(startX - 292, 240, 920), tension: 46,
    stamina: 1, slack: 0, running: false, runT: 0, nextRun: 0.7 + rand(),
    strength: sp.strength, y: depthY(G.depth), phase: rand() * 6,
    golden,
  };
  G.mode = 'fight';
  G.biteWindow = 0;
  splash(startX, SURFACE, 26);
  sound.hook(); sound.splash(true);
  say('Hooked! Hold to reel — ease off when it runs.', 3);
}

function landFish() {
  const caught = rollCatch(rand, G.fight.sp);
  caught.golden = G.fight.golden;
  if (caught.golden) caught.value = Math.round(caught.value * 1.5);
  G.pending = caught;
  G.mode = 'catch';
  splash(330, SURFACE, 34);
  sound.splash(true);
  sound.catchJingle(caught.rarity === 'rare' || caught.rarity === 'legendary');
}

function keepCatch() {
  if (!G.pending) { endCast(); return; }
  G.log.push({ ...G.pending, sold: false, at: clockText() });
  say(G.pending.name + ' into the creel — worth ' + G.pending.value +
      ' coins. Press L for the ledger & shop.', 3.4);
  G.pending = null;
  endCast();
}

function sellCreel() {
  const value = creelValue();
  if (value <= 0) { sound.deny(); say('The creel is empty.', 2); return; }
  G.log.forEach((e) => { e.sold = true; });
  G.coins += value;
  sound.coin();
  say('Sold the creel for ' + value + ' coins.', 2.6);
}

function buyUpgrade(id) {
  const level = G.levels[id];
  if (level >= 3) { sound.deny(); say('That is as fine as Gullmere sells.', 2.2); return; }
  const cost = upgradeCost(id, level);
  if (G.coins < cost) {
    sound.deny();
    say('Not enough coins — sell the creel first (S).', 2.4);
    return;
  }
  G.coins -= cost;
  G.levels[id]++;
  if (id === 'coffee') G.timeLeft += 25;
  sound.buy();
  const up = UPGRADES.find((u) => u.id === id);
  say(up.name + ' level ' + G.levels[id] + '.' +
      (id === 'coffee' ? ' Dawn stretches by 25 seconds.' : ''), 2.8);
}

function endDay() {
  const value = creelValue();
  G.log.forEach((e) => { e.sold = true; });
  G.coins += value;
  const seen = new Set(G.log.map((e) => e.speciesId)).size;
  G.verdict = { ...rankFor(G.coins, G.log.length, seen), soldAtBell: value, seen };
  G.mode = 'verdict';
  G.overlay = null;
  sound.bell();
}

function clockText() {
  const elapsed = DAY_SECONDS - Math.max(0, G.timeLeft);
  const minutes = 5 * 60 + 30 + Math.floor(elapsed / DAY_SECONDS * 180);
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return hh + ':' + mm;
}

// ---------- update ----------

function splash(x, y, n) {
  for (let i = 0; i < n; i++) {
    G.particles.push({ x, y, vx: (rand() - 0.5) * 190, vy: -60 - rand() * 190,
                       life: 0.5 + rand() * 0.5, r: 1.5 + rand() * 2.6 });
  }
  G.rings.push({ x, y, r: 4, life: 1 });
}

function update(dt) {
  G.t += dt;
  if (G.messageT > 0) G.messageT -= dt;
  // Ambient life never stops, even behind panels.
  for (const f of G.fish) {
    if (G.visitor === f && G.bobber) continue;
    f.x += f.dir * f.speed * dt;
    f.phase += dt * 3;
    if (f.x > 1260) { f.x = 1260; f.dir = -1; }
    if (f.x < 330) { f.x = 330; f.dir = 1; }
  }
  for (const p of G.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 620 * dt; p.life -= dt;
  }
  G.particles = G.particles.filter((p) => p.life > 0 && p.y < SURFACE + 26);
  for (const r of G.rings) { r.r += 46 * dt; r.life -= dt * 0.8; }
  G.rings = G.rings.filter((r) => r.life > 0);
  for (const c of G.clouds) { c.x += c.v * dt; if (c.x > 1420) c.x = -180; }
  for (const g of G.gulls) {
    g.x += g.v * dt; g.phase += dt * 7;
    if (g.x > 1360) { g.x = -60; g.y = 70 + rand() * 130; }
  }
  if (G.paused || G.overlay || G.mode === 'title' || G.mode === 'verdict') return;

  if (['aim', 'fly', 'wait', 'fight'].includes(G.mode)) {
    G.timeLeft -= dt;
    if (G.timeLeft <= 0) { G.timeLeft = 0; endDay(); return; }
  }

  G.breezeT -= dt;
  if (G.breezeT <= 0) { G.breezeT = 14; G.breeze = Math.round((rand() - 0.5) * 56); }
  G.goldenT -= dt;
  if (!G.golden && G.goldenT <= 0) {
    G.golden = { x: 520 + rand() * 620, life: 18 };
    say('A golden ripple gathers on the water…', 2.6);
  }
  if (G.golden) {
    G.golden.life -= dt;
    if (G.golden.life <= 0) { G.golden = null; G.goldenT = 16 + rand() * 14; }
  }

  if (G.mode === 'aim') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) G.angle = clamp(G.angle - 34 * dt, -62, -14);
    if (keys.has('ArrowRight') || keys.has('KeyD')) G.angle = clamp(G.angle + 34 * dt, -62, -14);
    if (keys.has('ArrowUp') || keys.has('KeyW')) G.depth = clamp(G.depth - 0.5 * dt, 0.04, 0.98);
    if (keys.has('ArrowDown') || keys.has('KeyS')) G.depth = clamp(G.depth + 0.5 * dt, 0.04, 0.98);
    if (G.charging) {
      G.power += G.chargeDir * dt * 1.15;
      if (G.power >= 1) { G.power = 1; G.chargeDir = -1; }
      if (G.power <= 0.03 && G.chargeDir < 0) { G.power = 0.03; G.chargeDir = 1; }
    }
  }

  if (G.mode === 'fly' && G.bobber) {
    const b = G.bobber;
    b.vy += 780 * dt;
    b.x += (b.vx + G.breeze) * dt;
    b.y += b.vy * dt;
    if (b.y >= SURFACE && b.vy > 0) {
      b.x = clamp(b.x, 348, 1236);
      landBobber();
    }
  }

  if (G.mode === 'wait' && G.bobber) {
    G.waitT += dt;
    G.lureT = clamp(G.lureT + dt * 0.55, 0, 1);
    // A visitor drifts in toward the lure as the bite approaches.
    if (!G.visitor && G.waitT > G.biteAt * 0.45) {
      let best = null, bestD = 1e9;
      for (const f of G.fish) {
        const d = Math.abs(f.x - G.bobber.x) + Math.abs(f.y - depthY(G.depth));
        if (d < bestD) { bestD = d; best = f; }
      }
      G.visitor = best;
    }
    if (G.visitor) {
      const tx = G.bobber.x - 34, ty = depthY(G.depth) + 8;
      G.visitor.x = lerp(G.visitor.x, tx, dt * 1.6);
      G.visitor.y = lerp(G.visitor.y, ty, dt * 1.6);
      G.visitor.dir = G.bobber.x >= G.visitor.x ? 1 : -1;
      G.visitor.phase += dt * 5;
    }
    for (const n of G.nibbles) {
      if (G.waitT >= n && n > 0) {
        G.nibbles[G.nibbles.indexOf(n)] = -1;
        G.bobber.dip = 0.35;
        sound.nibble();
        G.rings.push({ x: G.bobber.x, y: SURFACE, r: 3, life: 0.8 });
      }
    }
    if (G.bobber.dip > 0) G.bobber.dip -= dt;
    if (G.biteWindow > 0) {
      G.biteWindow -= dt;
      if (G.biteWindow <= 0) {
        say('It took the bait and left a story instead.', 2.8);
        sound.escape();
        endCast();
      }
    } else if (G.waitT >= G.biteAt) {
      G.biteWindow = 0.95;
      G.bobber.dip = 0.5;
      splash(G.bobber.x, SURFACE, 12);
      sound.bite();
    }
  }

  if (G.mode === 'fight' && G.fight) {
    const f = G.fight;
    f.phase += dt * (f.running ? 11 : 6);
    f.nextRun -= dt;
    if (!f.running && f.nextRun <= 0) {
      f.running = true;
      f.runT = 0.8 + rand() * 1.1 * f.strength;
      splash(292 + f.distance, SURFACE, 10);
    }
    if (f.running) {
      f.runT -= dt;
      if (f.runT <= 0) { f.running = false; f.nextRun = 1.1 + rand() * 1.8; }
    }
    const reeling = G.reelHeld || mouse.down || keys.has('Space');
    const result = fightStep(f, dt, reeling, G.levels.line);
    f.y = lerp(f.y, depthY(clamp(G.depth + Math.sin(G.t * 0.9) * 0.08, 0.05, 0.95)), dt * 1.4);
    if (reeling) {
      G.clickT -= dt;
      if (G.clickT <= 0) { G.clickT = 0.09; sound.reelClick(); }
    }
    if (f.tension > 86) {
      G.strainT -= dt;
      if (G.strainT <= 0) { G.strainT = 0.4; sound.strain(); }
    }
    if (rand() < dt * 6) splash(292 + f.distance, SURFACE, 3);
    if (result === 'landed') landFish();
    else if (result === 'snapped') {
      say('The line sang, then snapped. ' + f.sp.name + ' keeps the lure.', 3.2);
      sound.snap();
      endCast();
    } else if (result === 'escaped') {
      say('Too much slack — it shook the hook and was gone.', 3.2);
      sound.escape();
      endCast();
    }
  }
}

// ---------- drawing helpers ----------

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(x, y, w, h, fill = 'rgba(8,30,42,0.82)') {
  rr(x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function text(str, x, y, size, color = '#eaf6f2', align = 'left', weight = 'normal', font = 'Georgia') {
  ctx.fillStyle = color;
  ctx.font = weight + ' ' + size + 'px ' + font + ', serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawFishShape(x, y, size, dir, sp, phase, alpha = 1) {
  const long = sp.pattern === 'eel' ? 1.7 : 1;
  const len = size * 2.1 * long;
  const hgt = size * (sp.pattern === 'eel' ? 0.42 : 0.92);
  const wig = Math.sin(phase) * size * 0.16;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.globalAlpha = alpha;
  // Tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(-len * 0.68, -hgt * 0.52 + wig);
  ctx.lineTo(-len * 0.6, wig * 0.4);
  ctx.lineTo(-len * 0.68, hgt * 0.52 + wig);
  ctx.closePath(); ctx.fill();
  // Body
  const bodyPath = new Path2D();
  bodyPath.moveTo(-len * 0.48, 0);
  bodyPath.bezierCurveTo(-len * 0.2, -hgt * 0.62, len * 0.28, -hgt * 0.55, len * 0.5, 0);
  bodyPath.bezierCurveTo(len * 0.28, hgt * 0.55, -len * 0.2, hgt * 0.62, -len * 0.48, 0);
  const grad = ctx.createLinearGradient(0, -hgt / 2, 0, hgt / 2);
  grad.addColorStop(0, sp.body);
  grad.addColorStop(0.62, sp.body);
  grad.addColorStop(1, sp.belly);
  ctx.fillStyle = grad;
  ctx.fill(bodyPath);
  ctx.save();
  ctx.clip(bodyPath);
  if (sp.pattern === 'stripes') {
    ctx.fillStyle = 'rgba(30,50,30,0.45)';
    for (let i = 0; i < 5; i++) ctx.fillRect(-len * 0.3 + i * len * 0.16, -hgt, len * 0.07, hgt * 2);
  } else if (sp.pattern === 'waves') {
    ctx.strokeStyle = 'rgba(16,52,72,0.55)';
    ctx.lineWidth = Math.max(2, size * 0.09);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      for (let px = -len * 0.45; px < len * 0.45; px += 8) {
        const py = -hgt * 0.3 + i * hgt * 0.2 + Math.sin(px * 0.09 + i) * 3;
        px === -len * 0.45 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (sp.pattern === 'koi') {
    ctx.fillStyle = '#c94f30';
    const spots = [[-0.22, -0.14, 0.2], [0.08, 0.16, 0.24], [0.3, -0.18, 0.15], [-0.02, -0.3, 0.13]];
    for (const [sx, sy, sr] of spots) {
      ctx.beginPath();
      ctx.ellipse(sx * len, sy * hgt, sr * len * 0.5, sr * hgt * 0.62, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (sp.pattern === 'scales') {
    ctx.strokeStyle = 'rgba(120,64,24,0.4)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.arc(-len * 0.32 + i * len * 0.13, -hgt * 0.24 + j * hgt * 0.24, size * 0.17, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  } else if (sp.pattern === 'plates') {
    ctx.fillStyle = 'rgba(240,244,248,0.5)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(-len * 0.36 + i * len * 0.14, -hgt * 0.34);
      ctx.lineTo(-len * 0.3 + i * len * 0.14, -hgt * 0.52);
      ctx.lineTo(-len * 0.24 + i * len * 0.14, -hgt * 0.34);
      ctx.closePath(); ctx.fill();
    }
  } else if (sp.pattern === 'lantern') {
    const glow = ctx.createRadialGradient(len * 0.05, hgt * 0.18, 2, len * 0.05, hgt * 0.18, len * 0.42);
    glow.addColorStop(0, 'rgba(255,236,160,0.95)');
    glow.addColorStop(1, 'rgba(255,236,160,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-len / 2, -hgt, len, hgt * 2);
    ctx.fillStyle = '#ffe9a3';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(-len * 0.3 + i * len * 0.13, hgt * 0.2, Math.max(1.6, size * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  // Dorsal + pectoral fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.12, -hgt * 0.42);
  ctx.quadraticCurveTo(len * 0.08, -hgt * 0.86, len * 0.24, -hgt * 0.4);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.ellipse(len * 0.14, hgt * 0.3, len * 0.13, hgt * 0.16, 0.7 + wig * 0.02, 0, Math.PI * 2);
  ctx.fill();
  // Gill + eye
  ctx.strokeStyle = 'rgba(10,30,40,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(len * 0.24, 0, hgt * 0.36, -1.1, 1.1);
  ctx.stroke();
  ctx.fillStyle = '#10222e';
  ctx.beginPath();
  ctx.arc(len * 0.36, -hgt * 0.14, Math.max(2.2, size * 0.085), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(len * 0.38, -hgt * 0.18, Math.max(0.9, size * 0.03), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- scene ----------

function drawSky() {
  const dawn = 1 - clamp(G.timeLeft / DAY_SECONDS, 0, 1); // 0 dark -> 1 morning
  const sky = ctx.createLinearGradient(0, 0, 0, SURFACE);
  sky.addColorStop(0, dawn < 0.5 ? '#274b6b' : '#4d84a8');
  sky.addColorStop(0.55, '#c97e5d');
  sky.addColorStop(0.82, '#f2b879');
  sky.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, SURFACE);
  // Sun climbing
  const sunX = 980, sunY = lerp(428, 250, dawn);
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 210);
  glow.addColorStop(0, 'rgba(255,240,200,0.95)');
  glow.addColorStop(0.25, 'rgba(255,205,140,0.5)');
  glow.addColorStop(1, 'rgba(255,205,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 220, sunY - 220, 440, 440);
  ctx.fillStyle = '#fff3d0';
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();
  // Clouds
  ctx.fillStyle = 'rgba(255,226,196,0.75)';
  for (const c of G.clouds) {
    for (const [ox, oy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [8, -14, 24]]) {
      ctx.beginPath();
      ctx.ellipse(c.x + ox * c.s, c.y + oy * c.s, r * c.s * 1.7, r * c.s * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Far hills + lighthouse
  ctx.fillStyle = '#3d5a68';
  ctx.beginPath();
  ctx.moveTo(0, SURFACE);
  ctx.quadraticCurveTo(300, 356, 620, 424);
  ctx.quadraticCurveTo(900, 372, 1280, 430);
  ctx.lineTo(1280, SURFACE);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2c4654';
  ctx.beginPath();
  ctx.moveTo(0, SURFACE);
  ctx.quadraticCurveTo(420, 404, 860, 442);
  ctx.quadraticCurveTo(1100, 416, 1280, 444);
  ctx.lineTo(1280, SURFACE);
  ctx.closePath(); ctx.fill();
  // Lighthouse on the point
  const lx = 1188, ly = 438;
  ctx.fillStyle = '#e8e0d0';
  ctx.beginPath();
  ctx.moveTo(lx - 13, ly); ctx.lineTo(lx - 8, ly - 96);
  ctx.lineTo(lx + 8, ly - 96); ctx.lineTo(lx + 13, ly);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b84a38';
  ctx.fillRect(lx - 11, ly - 72, 22, 16);
  ctx.fillRect(lx - 12, ly - 38, 24, 16);
  ctx.fillStyle = '#31424e';
  ctx.fillRect(lx - 10, ly - 112, 20, 16);
  ctx.beginPath();
  ctx.moveTo(lx - 13, ly - 112); ctx.lineTo(lx, ly - 128); ctx.lineTo(lx + 13, ly - 112);
  ctx.closePath(); ctx.fill();
  const beam = 0.35 + 0.3 * Math.sin(G.t * 0.7);
  const beamGrad = ctx.createLinearGradient(lx, ly - 104, lx - 320, ly - 150);
  beamGrad.addColorStop(0, 'rgba(255,240,180,' + (0.34 * beam + 0.12) + ')');
  beamGrad.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(lx - 6, ly - 104);
  ctx.lineTo(lx - 330, ly - 178);
  ctx.lineTo(lx - 330, ly - 96);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffedb5';
  ctx.beginPath(); ctx.arc(lx, ly - 104, 6, 0, Math.PI * 2); ctx.fill();
  // Sailboat
  const bx = 700 + Math.sin(G.t * 0.16) * 26, by = SURFACE - 6 + Math.sin(G.t * 0.9) * 2;
  ctx.fillStyle = '#5a3d2c';
  ctx.beginPath();
  ctx.moveTo(bx - 34, by); ctx.lineTo(bx + 38, by); ctx.lineTo(bx + 24, by + 13); ctx.lineTo(bx - 22, by + 13);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3d2b1f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 66); ctx.stroke();
  ctx.fillStyle = 'rgba(255,248,232,0.92)';
  ctx.beginPath();
  ctx.moveTo(bx + 3, by - 64); ctx.lineTo(bx + 3, by - 4); ctx.lineTo(bx + 36, by - 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(242,214,180,0.9)';
  ctx.beginPath();
  ctx.moveTo(bx - 3, by - 58); ctx.lineTo(bx - 3, by - 4); ctx.lineTo(bx - 28, by - 4);
  ctx.closePath(); ctx.fill();
  // Gulls
  ctx.strokeStyle = 'rgba(40,60,74,0.8)';
  ctx.lineWidth = 2.4;
  for (const g of G.gulls) {
    const flap = Math.sin(g.phase) * 7;
    ctx.beginPath();
    ctx.moveTo(g.x - 15, g.y + flap);
    ctx.quadraticCurveTo(g.x - 5, g.y - 6, g.x, g.y);
    ctx.quadraticCurveTo(g.x + 5, g.y - 6, g.x + 15, g.y + flap);
    ctx.stroke();
  }
}

function drawWater() {
  const grad = ctx.createLinearGradient(0, SURFACE, 0, H);
  grad.addColorStop(0, '#2e7d8c');
  grad.addColorStop(0.35, '#1d5a72');
  grad.addColorStop(1, '#0b3049');
  ctx.fillStyle = grad;
  ctx.fillRect(0, SURFACE, W, H - SURFACE);
  // Sun glitter path
  ctx.fillStyle = 'rgba(255,214,150,0.16)';
  for (let i = 0; i < 26; i++) {
    const yy = SURFACE + 8 + i * 9;
    const ww = 26 + i * 5 + Math.sin(G.t * 2.2 + i * 1.7) * 16;
    ctx.fillRect(980 - ww / 2 + Math.sin(i * 3.1 + G.t) * 12, yy, ww, 3);
  }
  // Light rays
  ctx.fillStyle = 'rgba(190,240,230,0.05)';
  for (let i = 0; i < 5; i++) {
    const rx = 430 + i * 190 + Math.sin(G.t * 0.4 + i) * 18;
    ctx.beginPath();
    ctx.moveTo(rx, SURFACE);
    ctx.lineTo(rx + 54, SURFACE);
    ctx.lineTo(rx + 150, H);
    ctx.lineTo(rx + 40, H);
    ctx.closePath(); ctx.fill();
  }
  // Bed, rocks, kelp
  ctx.fillStyle = '#123c4c';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.quadraticCurveTo(320, 668, 640, 694);
  ctx.quadraticCurveTo(980, 664, 1280, 692);
  ctx.lineTo(1280, H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1a4a5a';
  for (const [rx, ry, rw] of [[420, 690, 90], [760, 700, 130], [1080, 688, 100], [600, 706, 70]]) {
    ctx.beginPath();
    ctx.ellipse(rx, ry, rw / 2, 20, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(64,160,120,0.65)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const kx = 380 + i * 108 + (i % 3) * 22;
    const sway = Math.sin(G.t * 1.1 + i * 1.3) * 13;
    ctx.beginPath();
    ctx.moveTo(kx, 706);
    ctx.quadraticCurveTo(kx + sway, 648, kx + sway * 1.7, 600 + (i % 4) * 16);
    ctx.stroke();
  }
  // Bubbles
  ctx.strokeStyle = 'rgba(220,250,246,0.5)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 18; i++) {
    const bx = 360 + ((i * 173) % 880);
    const by = H - ((G.t * (14 + i % 5 * 5) + i * 67) % 240);
    ctx.beginPath();
    ctx.arc(bx + Math.sin(G.t * 2 + i) * 4, by, 2 + (i % 3), 0, Math.PI * 2);
    ctx.stroke();
  }
  // Ambient fish
  for (const f of G.fish) {
    const depthShade = clamp(1 - (f.y - SURFACE) / 420, 0.45, 1);
    drawFishShape(f.x, f.y + Math.sin(f.phase * 0.7) * 4, f.size, f.dir, f.sp, f.phase, depthShade);
  }
  // Surface waves
  ctx.strokeStyle = 'rgba(255,240,214,0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 14) {
    const y = SURFACE + Math.sin(x * 0.028 + G.t * 2.4) * 2.6;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(180,230,226,0.3)';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 14) {
    const y = SURFACE + 9 + Math.sin(x * 0.02 - G.t * 1.7) * 2.2;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Golden ripple
  if (G.golden) {
    const gx = G.golden.x;
    for (let i = 0; i < 3; i++) {
      const r = 20 + i * 17 + Math.sin(G.t * 3 + i) * 4;
      ctx.strokeStyle = 'rgba(255,205,92,' + (0.85 - i * 0.24) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(gx, SURFACE + 3, r, r * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    text('✦', gx, SURFACE - 26 + Math.sin(G.t * 3) * 4, 24, '#ffd76a', 'center');
  }
  // Rings + splash particles
  for (const r of G.rings) {
    ctx.strokeStyle = 'rgba(235,252,248,' + clamp(r.life, 0, 1) * 0.7 + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y + 2, r.r, r.r * 0.26, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(240,253,250,0.9)';
  for (const p of G.particles) {
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPierAndFisher() {
  // Posts into the water
  ctx.fillStyle = '#4a3423';
  for (const px of [36, 150, 264, 318]) ctx.fillRect(px, DECK, 17, 210);
  ctx.fillStyle = 'rgba(30,70,84,0.55)';
  for (const px of [36, 150, 264, 318]) ctx.fillRect(px, SURFACE, 17, 160);
  // Deck planks
  ctx.fillStyle = '#7a5636';
  ctx.fillRect(0, DECK, 348, 20);
  ctx.fillStyle = '#8d683f';
  for (let x = 4; x < 348; x += 44) ctx.fillRect(x, DECK + 2, 38, 7);
  ctx.strokeStyle = 'rgba(46,30,18,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-2, DECK, 352, 20);
  // Crates, bucket, coiled rope, lantern
  ctx.fillStyle = '#6d4c2e';
  ctx.fillRect(28, DECK - 44, 46, 44);
  ctx.strokeStyle = '#4a3423';
  ctx.strokeRect(28, DECK - 44, 46, 44);
  ctx.beginPath(); ctx.moveTo(28, DECK - 44); ctx.lineTo(74, DECK); ctx.stroke();
  ctx.fillStyle = '#31566b';
  ctx.beginPath();
  ctx.moveTo(96, DECK - 30); ctx.lineTo(128, DECK - 30); ctx.lineTo(122, DECK); ctx.lineTo(102, DECK);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#9fd8d2';
  ctx.beginPath(); ctx.ellipse(112, DECK - 30, 16, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(168, DECK - 4 - i * 5, 24 - i * 4, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const lampX = 322, lampY = DECK - 96;
  ctx.strokeStyle = '#3d2b1f'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(lampX, DECK); ctx.lineTo(lampX, lampY); ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lampX, lampY, 2, lampX, lampY, 62);
  lampGlow.addColorStop(0, 'rgba(255,224,150,0.85)');
  lampGlow.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(lampX - 64, lampY - 64, 128, 128);
  ctx.fillStyle = '#2c3e4a';
  rr(lampX - 11, lampY - 15, 22, 30, 4); ctx.fill();
  ctx.fillStyle = '#ffe6a8';
  rr(lampX - 7, lampY - 10, 14, 20, 3); ctx.fill();

  // The fisher: oilskin coat, hat, boots — facing the water.
  const fx = FISHER_X, fy = DECK;
  const lean = G.mode === 'fight' && G.fight ? -G.fight.tension / 100 * 7 : 0;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.rotate(lean * Math.PI / 180);
  ctx.fillStyle = '#26343e'; // boots + legs
  ctx.fillRect(-13, -52, 11, 52);
  ctx.fillRect(4, -52, 11, 52);
  ctx.fillRect(-16, -8, 17, 8);
  ctx.fillRect(2, -8, 19, 8);
  const coat = ctx.createLinearGradient(0, -132, 0, -44);
  coat.addColorStop(0, '#c65b35');
  coat.addColorStop(1, '#9a4126');
  ctx.fillStyle = coat; // coat
  ctx.beginPath();
  ctx.moveTo(-19, -44);
  ctx.quadraticCurveTo(-23, -104, -12, -128);
  ctx.lineTo(15, -128);
  ctx.quadraticCurveTo(24, -100, 20, -44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7c331d';
  ctx.fillRect(-19, -58, 40, 7);
  ctx.fillStyle = '#e8b48c'; // head
  ctx.beginPath(); ctx.arc(3, -144, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#31424e'; // sou'wester hat
  ctx.beginPath();
  ctx.ellipse(1, -154, 26, 7, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.arc(1, -154, 15, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#10222e';
  ctx.beginPath(); ctx.arc(11, -144, 2.2, 0, Math.PI * 2); ctx.fill();
  // Arms to the rod grip
  ctx.strokeStyle = '#a84a2c';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10, -116); ctx.lineTo(38, -96); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, -104); ctx.lineTo(30, -84); ctx.stroke();
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(39, -95, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Rod, bent by tension
  const tip = rodTip();
  const grip = { x: FISHER_X + 38, y: DECK - 94 };
  ctx.strokeStyle = '#4a3423';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(grip.x - 26, grip.y + 16);
  const midX = (grip.x + tip.x) / 2, midY = (grip.y + tip.y) / 2 - 12 + tip.bend * 0.3;
  ctx.quadraticCurveTo(midX, midY, tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,230,190,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(grip.x - 26, grip.y + 14);
  ctx.quadraticCurveTo(midX, midY - 2, tip.x, tip.y);
  ctx.stroke();
  // Reel
  ctx.fillStyle = '#c9a86a';
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 12, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#31424e';
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 12, 3.4, 0, Math.PI * 2); ctx.fill();
  return tip;
}

function drawLineAndTackle(tip) {
  ctx.strokeStyle = 'rgba(245,250,246,0.85)';
  ctx.lineWidth = 1.7;
  if (G.mode === 'aim') {
    // Resting lure dangling from the tip, plus the cast preview arc.
    const sway = Math.sin(G.t * 1.8) * 6;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo(tip.x + 8 + sway, tip.y + 44, tip.x + 4 + sway, tip.y + 78);
    ctx.stroke();
    drawLure(tip.x + 4 + sway, tip.y + 84);
    if (G.charging || G.power > 0) {
      const a = G.angle * Math.PI / 180;
      const speed = 370 + Math.max(G.power, 0.25) * (470 + G.levels.rod * 60);
      let px = tip.x, py = tip.y;
      let vx = Math.cos(a) * speed, vy = Math.sin(a) * speed;
      ctx.fillStyle = 'rgba(255,248,225,0.95)';
      for (let i = 0; i < 42; i++) {
        vy += 780 * 0.045;
        px += (vx + G.breeze) * 0.045;
        py += vy * 0.045;
        if (py > SURFACE) break;
        if (i % 2 === 0) { ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(120,70,30,0.55)'; ctx.lineWidth = 1.2; ctx.stroke(); }
      }
      ctx.strokeStyle = 'rgba(255,215,106,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(clamp(px, 348, 1236), SURFACE + 3, 22, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (G.mode === 'fly' && G.bobber) {
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + G.bobber.x) / 2, Math.min(tip.y, G.bobber.y) - 30,
                         G.bobber.x, G.bobber.y);
    ctx.stroke();
    drawBobber(G.bobber.x, G.bobber.y, 0);
  }
  if (G.mode === 'wait' && G.bobber) {
    const dip = G.bobber.dip > 0 ? 9 : Math.sin(G.t * 2.6) * 2.4;
    const lureY = lerp(SURFACE + 16, depthY(G.depth), G.lureT);
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + G.bobber.x) / 2, SURFACE - 46, G.bobber.x, SURFACE + dip);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(220,245,240,0.55)';
    ctx.beginPath();
    ctx.moveTo(G.bobber.x, SURFACE + dip);
    ctx.quadraticCurveTo(G.bobber.x + Math.sin(G.t * 1.6) * 7, (SURFACE + lureY) / 2,
                         G.bobber.x, lureY);
    ctx.stroke();
    drawBobber(G.bobber.x, SURFACE + dip, dip);
    drawLure(G.bobber.x, lureY + 6);
    if (G.biteWindow > 0) {
      const pulse = 1 + Math.sin(G.t * 18) * 0.16;
      text('!', G.bobber.x, SURFACE - 52, 54 * pulse, '#ffd76a', 'center', 'bold');
      text('HOOK IT — SPACE / CLICK', G.bobber.x, SURFACE - 88, 17, '#fff3d0', 'center', 'bold', 'Verdana');
    }
  }
  if (G.mode === 'fight' && G.fight) {
    const f = G.fight;
    const fx = 292 + f.distance;
    const fy = f.y + Math.sin(f.phase * 0.6) * 7;
    const sag = clamp(90 - f.tension, 4, 90);
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + fx) / 2, Math.min(tip.y, fy) + sag, fx - 30, fy - 6);
    ctx.stroke();
    const size = 30 + Math.sqrt(f.sp.maxW) * 15;
    drawFishShape(fx, fy, size, f.running ? 1 : -1, f.sp, f.phase);
    // Hook glint at its mouth
    ctx.fillStyle = '#ffe9a3';
    ctx.beginPath(); ctx.arc(fx - size * 1.05, fy - 4, 3.4, 0, Math.PI * 2); ctx.fill();
    if (f.running) {
      text('IT RUNS — EASE OFF!', fx, SURFACE - 44, 19, '#ffb59a', 'center', 'bold', 'Verdana');
    }
  }
}

function drawBobber(x, y, dip) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#f4efe2';
  ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c94f30';
  ctx.beginPath(); ctx.arc(0, 0, 10, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#31424e';
  ctx.fillRect(-1.6, -22, 3.2, 13);
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath(); ctx.arc(0, -23, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  void dip;
}

function drawLure(x, y) {
  const glimmer = G.levels.lure;
  if (glimmer > 0) {
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 16 + glimmer * 8);
    glow.addColorStop(0, 'rgba(255,233,163,0.8)');
    glow.addColorStop(1, 'rgba(255,233,163,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 40, y - 40, 80, 80);
  }
  ctx.fillStyle = '#e8c96a';
  ctx.beginPath();
  ctx.ellipse(x, y, 5, 9, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9d4d8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(x + 3, y + 11, 5, -0.4, Math.PI * 1.25);
  ctx.stroke();
}

// ---------- HUD & panels ----------

function drawHUD() {
  panel(16, 14, 560, 58);
  text('TIDELEDGER', 34, 34, 21, '#ffd9a0', 'left', 'bold');
  text('Gullmere Pier · ' + clockText(), 34, 58, 14.5, '#bcd8d2');
  // Dawn progress
  const frac = clamp(G.timeLeft / DAY_SECONDS, 0, 1);
  rr(196, 26, 210, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  rr(196, 26, 210 * frac, 13, 6);
  ctx.fillStyle = frac < 0.18 ? '#e86a4b' : '#f2b879'; ctx.fill();
  text(Math.ceil(G.timeLeft) + 's to the bell', 196, 58, 13.5, '#eaf6f2');
  // Coins / creel / goal
  text('◉ ' + G.coins, 432, 34, 21, '#ffd76a', 'left', 'bold', 'Verdana');
  text('creel ' + creelCount() + ' fish · ' + creelValue() + 'c', 432, 58, 13.5, '#bcd8d2', 'left', 'normal', 'Verdana');
  const goalFrac = clamp((G.coins + creelValue()) / GOAL_COINS, 0, 1);
  rr(592, 26, 330, 13, 6);
  ctx.fillStyle = 'rgba(8,30,42,0.65)'; ctx.fill();
  rr(592, 26, 330 * goalFrac, 13, 6);
  ctx.fillStyle = '#7fd8b2'; ctx.fill();
  text('market goal ' + (G.coins + creelValue()) + ' / ' + GOAL_COINS + ' coins',
       592, 58, 13.5, '#eaf6f2', 'left', 'normal', 'Verdana');
  for (const b of HUD_BUTTONS) {
    rr(b.x, b.y, b.w, b.h, 9);
    ctx.fillStyle = b.id === 'ledger' && G.overlay === 'ledger'
      ? 'rgba(255,214,150,0.9)' : 'rgba(8,30,42,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.4)';
    ctx.stroke();
    text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 14,
         b.id === 'ledger' && G.overlay === 'ledger' ? '#20313c' : '#eaf6f2',
         'center', 'bold', 'Verdana');
  }
  if (G.breeze !== 0) {
    text('breeze ' + (G.breeze > 0 ? '→ ' : '← ') + Math.abs(G.breeze),
         1178, 74, 13, '#bcd8d2', 'left', 'normal', 'Verdana');
  }
}

function hintText() {
  if (G.overlay === 'ledger') return 'S sells the creel · 1–4 buy upgrades · L closes the ledger';
  switch (G.mode) {
    case 'title': return 'Click or press SPACE to begin the dawn';
    case 'aim': return 'Mouse aims · W/S or wheel sets depth · hold SPACE / mouse to charge, release to cast · L ledger';
    case 'fly': return '…';
    case 'wait': return G.biteWindow > 0 ? 'NOW! SPACE or click to hook!'
      : 'Wait for the ! — striking at a nibble scares it off';
    case 'fight': return 'Hold SPACE / mouse to reel · release when it runs · keep tension in the green';
    case 'catch': return 'Click or press SPACE to keep it in the creel';
    case 'verdict': return 'Click or press R to fish another dawn';
    default: return '';
  }
}

function drawMeters() {
  if (G.mode === 'aim') {
    // Power + depth gauges beside the fisher
    panel(16, 486, 252, 128);
    text('CAST POWER', 34, 510, 14, '#ffd9a0', 'left', 'bold', 'Verdana');
    rr(34, 526, 216, 18, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    const pw = G.charging ? G.power : 0;
    rr(34, 526, 216 * pw, 18, 8);
    ctx.fillStyle = pw > 0.85 ? '#e86a4b' : '#f2b879'; ctx.fill();
    text('LURE DEPTH', 34, 566, 14, '#9fd8d2', 'left', 'bold', 'Verdana');
    rr(34, 580, 216, 14, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.fillStyle = '#7fd8b2';
    ctx.beginPath(); ctx.arc(34 + 216 * G.depth, 587, 9, 0, Math.PI * 2); ctx.fill();
    const band = G.depth < 0.34 ? 'surface school' : G.depth < 0.66 ? 'mid-water' : 'the deep bed';
    text(band + ' · ' + Math.round(G.depth * 100) + '%', 250, 566, 13, '#eaf6f2', 'right', 'normal', 'Verdana');
    // Depth marker in the water
    ctx.strokeStyle = 'rgba(127,216,178,0.5)';
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.moveTo(356, depthY(G.depth));
    ctx.lineTo(1246, depthY(G.depth));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (G.mode === 'fight' && G.fight) {
    const f = G.fight;
    panel(390, 618, 500, 82);
    text('LINE TENSION', 414, 640, 14, '#ffd9a0', 'left', 'bold', 'Verdana');
    const bx = 414, bw = 452;
    rr(bx, 652, bw, 20, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.fillStyle = 'rgba(127,216,178,0.55)';
    ctx.fillRect(bx + bw * 0.34, 652, bw * (0.78 - 0.34), 20);
    ctx.fillStyle = 'rgba(232,106,75,0.65)';
    ctx.fillRect(bx + bw * 0.86, 652, bw * 0.14, 20);
    const tx = bx + bw * clamp(f.tension / 118, 0, 1);
    ctx.fillStyle = f.tension > 86 ? '#ff8a66' : '#fff3d0';
    ctx.beginPath();
    ctx.moveTo(tx, 646); ctx.lineTo(tx - 8, 634); ctx.lineTo(tx + 8, 634);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(tx - 2, 652, 4, 20);
    text(f.sp.name + ' · stamina ' + Math.max(0, Math.round(f.stamina * 100)) + '%',
         866, 640, 14, '#eaf6f2', 'right', 'normal', 'Verdana');
    if (f.slack > 0.4) {
      text('SLACK LINE!', 640, 690, 15, '#ffb59a', 'center', 'bold', 'Verdana');
    }
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(6,24,36,0.42)';
  ctx.fillRect(0, 0, W, H);
  panel(300, 92, 680, 372, 'rgba(8,30,42,0.88)');
  text('TIDELEDGER', 640, 158, 64, '#ffd9a0', 'center', 'bold');
  text('One Dawn at Gullmere Pier', 640, 206, 26, '#9fd8d2', 'center', 'italic');
  const lines = [
    'Three minutes of dawn. One rod, one creel, one market bell.',
    'Aim with the mouse, set your depth, hold to charge the cast.',
    'Nibbles lie — strike only on the !, then play the fish:',
    'reel in the green, ease off when it runs, mind the slack.',
    'Weigh every catch in the ledger, sell the creel, and spend',
    'the coins on rod, line, lure and coffee. Bank ' + GOAL_COINS + ' coins',
    'before the bell and the morning is yours.',
  ];
  lines.forEach((line, i) => text(line, 640, 252 + i * 27, 19, '#eaf6f2', 'center'));
  const pulse = 0.75 + Math.sin(G.t * 3.2) * 0.25;
  ctx.globalAlpha = pulse;
  text('— click or press SPACE to cast off —', 640, 516, 21, '#ffd76a', 'center', 'bold');
  ctx.globalAlpha = 1;
}

function drawCatchCard() {
  const c = G.pending;
  if (!c) return;
  const sp = speciesById(c.speciesId);
  ctx.fillStyle = 'rgba(6,24,36,0.38)';
  ctx.fillRect(0, 0, W, H);
  panel(360, 108, 560, 430, 'rgba(10,36,50,0.94)');
  text(c.rarity.toUpperCase() + ' CATCH', 640, 146, 17,
       c.rarity === 'legendary' ? '#ffd76a' : c.rarity === 'rare' ? '#c9a8ff' : '#9fd8d2',
       'center', 'bold', 'Verdana');
  text(c.name, 640, 188, 42, '#fff3d0', 'center', 'bold');
  text(sp.epithet, 640, 222, 18, '#bcd8d2', 'center', 'italic');
  // Water tank window with the fish
  rr(420, 244, 440, 150, 14);
  const tank = ctx.createLinearGradient(0, 244, 0, 394);
  tank.addColorStop(0, '#2e7d8c');
  tank.addColorStop(1, '#123c56');
  ctx.fillStyle = tank; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.4)'; ctx.stroke();
  drawFishShape(640, 320 + Math.sin(G.t * 2.4) * 5,
                44 + Math.sqrt(c.weight) * 20, 1, sp, G.t * 6);
  text('★'.repeat(c.stars) + '☆'.repeat(5 - c.stars), 640, 420, 26, '#ffd76a', 'center');
  text(c.weight.toFixed(2) + ' kg', 500, 462, 24, '#eaf6f2', 'center', 'bold', 'Verdana');
  text(c.value + ' coins' + (c.golden ? '  (golden ripple ×1.5)' : ''), 770, 462, 24,
       '#ffd76a', 'center', 'bold', 'Verdana');
  text(sp.blurb, 640, 496, 17, '#bcd8d2', 'center', 'italic');
  text('creel after this: ' + (creelCount() + 1) + ' fish · ' + (creelValue() + c.value) + ' coins',
       640, 522, 15, '#9fd8d2', 'center', 'normal', 'Verdana');
}

function drawLedger() {
  ctx.fillStyle = 'rgba(6,24,36,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(120, 70, 1040, 580, 'rgba(9,34,48,0.96)');
  text('THE TIDE LEDGER', 160, 112, 32, '#ffd9a0', 'left', 'bold');
  text('what the dawn was worth, written down', 160, 142, 16, '#9fd8d2', 'left', 'italic');
  text('◉ ' + G.coins + ' coins banked', 1120, 112, 22, '#ffd76a', 'right', 'bold', 'Verdana');
  text('goal ' + GOAL_COINS, 1120, 140, 15, '#bcd8d2', 'right', 'normal', 'Verdana');

  // Left: catch log
  text('CATCH LOG', 160, 182, 16, '#ffd9a0', 'left', 'bold', 'Verdana');
  const rows = G.log.slice(-9);
  if (rows.length === 0) {
    text('Nothing yet. The fish are waiting, politely.', 160, 220, 17, '#bcd8d2');
  }
  rows.forEach((e, i) => {
    const y = 214 + i * 34;
    const sp = speciesById(e.speciesId);
    drawFishShape(196, y, 13, 1, sp, i * 1.7, e.sold ? 0.45 : 1);
    text(e.name, 238, y, 17, e.sold ? '#7d97a0' : '#eaf6f2');
    text('★'.repeat(e.stars), 438, y, 14, '#ffd76a');
    text(e.weight.toFixed(2) + ' kg', 566, y, 15, '#bcd8d2', 'right', 'normal', 'Verdana');
    text(e.value + 'c', 626, y, 16, e.sold ? '#7d97a0' : '#ffd76a', 'right', 'bold', 'Verdana');
    if (e.sold) text('sold', 656, y, 13, '#7d97a0', 'left', 'italic');
  });
  const totalCaught = G.log.length;
  const seen = new Set(G.log.map((e) => e.speciesId)).size;
  text(totalCaught + ' caught · ' + seen + ' of ' + SPECIES.length + ' species seen',
       160, 540, 15, '#9fd8d2', 'left', 'normal', 'Verdana');
  // Sell button
  const sellBtn = { x: 160, y: 566, w: 300, h: 52, fn: sellCreel };
  rr(sellBtn.x, sellBtn.y, sellBtn.w, sellBtn.h, 11);
  ctx.fillStyle = creelValue() > 0 ? '#c9862f' : 'rgba(255,255,255,0.12)';
  ctx.fill();
  text('Sell creel — ' + creelValue() + ' coins  (S)', sellBtn.x + sellBtn.w / 2,
       sellBtn.y + 27, 18, '#fff8ea', 'center', 'bold', 'Verdana');

  // Right: shop
  text('PIER SHOP', 716, 182, 16, '#ffd9a0', 'left', 'bold', 'Verdana');
  ledgerButtons = [sellBtn];
  UPGRADES.forEach((up, i) => {
    const y = 202 + i * 104;
    const level = G.levels[up.id];
    const maxed = level >= 3;
    const cost = maxed ? null : upgradeCost(up.id, level);
    rr(716, y, 404, 92, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.25)';
    ctx.stroke();
    text((i + 1) + '. ' + up.name, 736, y + 26, 20, '#fff3d0', 'left', 'bold');
    text('●'.repeat(level) + '○'.repeat(3 - level), 1100, y + 26, 16, '#7fd8b2', 'right');
    text(up.blurb, 736, y + 56, 14.5, '#bcd8d2');
    const btn = { x: 936, y: y + 58, w: 164, h: 28, fn: () => buyUpgrade(up.id) };
    rr(btn.x, btn.y, btn.w, btn.h, 8);
    ctx.fillStyle = maxed ? 'rgba(255,255,255,0.1)'
      : G.coins >= cost ? '#2e7d5b' : 'rgba(255,255,255,0.12)';
    ctx.fill();
    text(maxed ? 'finest sold' : 'buy — ' + cost + 'c', btn.x + btn.w / 2, btn.y + 15,
         15, '#eaf6f2', 'center', 'bold', 'Verdana');
    ledgerButtons.push(btn);
  });
  text('The dawn waits while the ledger is open.', 918, 636, 14, '#7d97a0', 'center', 'italic');
}

function drawVerdict() {
  const v = G.verdict;
  ctx.fillStyle = 'rgba(6,24,36,0.5)';
  ctx.fillRect(0, 0, W, H);
  panel(330, 84, 620, 500, 'rgba(9,34,48,0.95)');
  text('THE MARKET BELL', 640, 132, 20, '#9fd8d2', 'center', 'bold', 'Verdana');
  text(v.rank, 640, 216, 110, '#ffd76a', 'center', 'bold');
  text(v.title, 640, 286, 28, '#fff3d0', 'center', 'bold');
  const seen = v.seen;
  const lines = [
    'Banked at the bell: ' + G.coins + ' coins' +
      (G.coins >= GOAL_COINS ? ' — goal met!' : ' of ' + GOAL_COINS),
    'Fish caught: ' + G.log.length + ' · species seen: ' + seen + ' / ' + SPECIES.length,
    v.soldAtBell > 0 ? 'The last creel sold for ' + v.soldAtBell + ' coins.' : 'The creel was already sold.',
    G.log.length
      ? 'Best catch: ' + G.log.reduce((a, b) => (b.value > a.value ? b : a)).name +
        ' (' + G.log.reduce((a, b) => (b.value > a.value ? b : a)).value + 'c)'
      : 'Not a nibble. The pier keeps its secrets.',
  ];
  lines.forEach((line, i) => text(line, 640, 340 + i * 34, 19, '#eaf6f2', 'center'));
  // Mini log of the morning
  G.log.slice(-6).forEach((e, i) => {
    drawFishShape(470 + i * 68, 502, 15, 1, speciesById(e.speciesId), i * 2.1);
  });
  text('— click or press R to fish another dawn —', 640, 552, 19, '#ffd76a', 'center', 'bold');
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawSky();
  drawWater();
  const tip = drawPierAndFisher();
  drawLineAndTackle(tip);
  drawMeters();
  if (G.mode !== 'title') drawHUD();
  if (G.messageT > 0 && G.message && G.mode !== 'title') {
    panel(340, 84, 600, 42, 'rgba(8,30,42,0.78)');
    text(G.message, 640, 106, 17.5, '#fff3d0', 'center');
  }
  // Hint bar
  ctx.fillStyle = 'rgba(6,24,36,0.72)';
  ctx.fillRect(0, H - 34, W, 34);
  text(hintText(), 640, H - 16, 15, '#cfe6de', 'center', 'normal', 'Verdana');
  if (G.mode === 'title') drawTitle();
  if (G.mode === 'catch') drawCatchCard();
  if (G.overlay === 'ledger') drawLedger();
  if (G.mode === 'verdict' && G.verdict) drawVerdict();
  if (G.paused) {
    ctx.fillStyle = 'rgba(6,24,36,0.55)';
    ctx.fillRect(0, 0, W, H);
    text('Paused — the tide holds its breath.', 640, 340, 32, '#fff3d0', 'center', 'bold');
    text('Press P or click to resume.', 640, 384, 18, '#bcd8d2', 'center');
  }
}

// ---------- screenshot scenes ----------

function setupShot(name) {
  resetDay();
  G.t = 2.4;
  G.coins = 214;
  const prefill = [
    { speciesId: 'dace', name: 'Copper Dace', rarity: 'common', weight: 0.62, value: 27, stars: 3, sold: true },
    { speciesId: 'perch', name: 'Reed Perch', rarity: 'common', weight: 1.18, value: 63, stars: 4, sold: true },
    { speciesId: 'haddock', name: 'Lantern Haddock', rarity: 'uncommon', weight: 1.74, value: 124, stars: 3, sold: false },
    { speciesId: 'mackerel', name: 'Moon Mackerel', rarity: 'uncommon', weight: 1.05, value: 82, stars: 3, sold: false },
  ];
  G.log = prefill.map((e) => ({ ...e, at: '06:12' }));
  G.levels = { rod: 1, line: 1, lure: 1, coffee: 0 };
  G.timeLeft = 118;
  G.message = ''; G.messageT = 0;
  if (name === 'fight') {
    const sp = speciesById('koi');
    G.mode = 'fight';
    G.depth = 0.42;
    G.fight = { sp, distance: 512, tension: 68, stamina: 0.46, slack: 0,
                running: true, runT: 1, nextRun: 2, strength: sp.strength,
                y: depthY(0.42), phase: 1.4, golden: true };
    say('Ember Koi on the line — ease off, it runs!', 99);
  } else if (name === 'cast') {
    G.mode = 'aim';
    G.angle = -44;
    G.power = 0.46;
    G.charging = true;
    G.depth = 0.62;
    G.golden = { x: 1046, life: 18 };
    say('Golden ripple ahead — charge the cast, mind the breeze.', 99);
  } else if (name === 'catch') {
    G.mode = 'catch';
    G.pending = { speciesId: 'koi', name: 'Ember Koi', rarity: 'rare',
                  weight: 2.84, value: 412, stars: 4, golden: false };
  } else if (name === 'ledger') {
    G.mode = 'aim';
    G.log.push({ speciesId: 'koi', name: 'Ember Koi', rarity: 'rare', weight: 2.84,
                 value: 412, stars: 4, sold: false, at: '07:02' });
    G.overlay = 'ledger';
  } else {
    G.mode = 'title';
  }
}

// ---------- boot ----------

for (let i = 0; i < 7; i++) {
  G.clouds.push({ x: rand() * 1300, y: 56 + rand() * 150, s: 0.7 + rand() * 0.9, v: 4 + rand() * 7 });
}
for (let i = 0; i < 5; i++) {
  G.gulls.push({ x: rand() * 1200, y: 80 + rand() * 150, v: 26 + rand() * 22, phase: rand() * 6 });
}
spawnAmbientFish();
if (shot) setupShot(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!G.shotMode) update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
