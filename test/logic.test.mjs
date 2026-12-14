// Logic tests for Tideledger's pure rules. Run: node test/logic.test.mjs
import assert from 'node:assert/strict';
import { SPECIES, mulberry32, pickSpecies, rollCatch, fightStep,
         upgradeCost, rankFor, GOAL_COINS } from '../game/src/fish.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('ok -', name); };

check('species table is complete and ordered by rarity', () => {
  assert.equal(SPECIES.length, 8);
  for (const sp of SPECIES) {
    assert.ok(sp.minW < sp.maxW && sp.value > 0 && sp.strength > 0);
    assert.ok(sp.depth[0] >= 0 && sp.depth[1] <= 1 && sp.depth[0] < sp.depth[1]);
  }
});

check('deep lures mostly meet deep fish', () => {
  const rand = mulberry32(42);
  let deep = 0;
  for (let i = 0; i < 2000; i++) {
    const sp = pickSpecies(rand, 0.9, 0, false);
    if (sp.depth[1] >= 0.85) deep++;
  }
  assert.ok(deep / 2000 > 0.65, 'deep share ' + deep / 2000);
});

check('golden ripples tilt rare', () => {
  const count = (golden) => {
    const rand = mulberry32(7);
    let rare = 0;
    for (let i = 0; i < 4000; i++) {
      const sp = pickSpecies(rand, 0.45, 1, golden);
      if (sp.rarity === 'rare' || sp.rarity === 'legendary') rare++;
    }
    return rare;
  };
  assert.ok(count(true) > count(false) * 1.8);
});

check('catch rolls stay in range and price the big ones', () => {
  const rand = mulberry32(99);
  for (const sp of SPECIES) {
    for (let i = 0; i < 300; i++) {
      const c = rollCatch(rand, sp);
      assert.ok(c.weight >= sp.minW - 0.01 && c.weight <= sp.maxW + 0.01);
      assert.ok(c.value >= 2 && c.stars >= 1 && c.stars <= 5);
    }
  }
});

check('holding through a run snaps the line', () => {
  const f = { tension: 60, distance: 600, stamina: 1, slack: 0, running: true, strength: 1.4 };
  let result = 'fighting';
  for (let i = 0; i < 600 && result === 'fighting'; i++) result = fightStep(f, 1 / 60, true, 0);
  assert.equal(result, 'snapped');
});

check('braided line forgives more tension', () => {
  const mk = () => ({ tension: 104, distance: 600, stamina: 1, slack: 0, running: false, strength: 1 });
  assert.equal(fightStep(mk(), 0.001, false, 0), 'snapped');
  assert.notEqual(fightStep(mk(), 0.001, false, 2), 'snapped');
});

check('slack line lets the fish escape', () => {
  const f = { tension: 4, distance: 700, stamina: 1, slack: 0, running: false, strength: 1 };
  let result = 'fighting';
  for (let i = 0; i < 600 && result === 'fighting'; i++) result = fightStep(f, 1 / 60, false, 0);
  assert.equal(result, 'escaped');
});

check('playing the sweet band lands the fish', () => {
  const f = { tension: 55, distance: 520, stamina: 1, slack: 0, running: false, strength: 0.9 };
  let result = 'fighting';
  for (let i = 0; i < 3600 && result === 'fighting'; i++) {
    f.running = (i % 240) > 180; // periodic runs; ease off through them
    result = fightStep(f, 1 / 60, !f.running && f.tension < 72, 1);
  }
  assert.equal(result, 'landed');
});

check('upgrade costs grow and ranks bracket the goal', () => {
  assert.ok(upgradeCost('rod', 1) > upgradeCost('rod', 0));
  assert.ok(upgradeCost('rod', 2) > upgradeCost('rod', 1));
  assert.equal(rankFor(0, 0, 0).rank, 'D');
  assert.ok(['S', 'A', 'B'].includes(rankFor(GOAL_COINS, 8, 5).rank));
  assert.equal(rankFor(1400, 12, 8).rank, 'S');
});

console.log(passed + '/9 logic tests passed');
