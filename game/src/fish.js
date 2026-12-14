// Tideledger's catch table and the small pure rules behind it.
// Everything here is deterministic given a random source, so the logic
// tests can pin the economy down without a browser.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// depth is a fraction of the water column: 0 at the surface, 1 at the bed.
// strength drives how hard the fish runs during the fight; value is coins
// per kilogram before the size bonus.
export const SPECIES = [
  { id: 'sprat', name: 'Brine Sprat', epithet: 'the pier’s small change', rarity: 'common',
    minW: 0.08, maxW: 0.35, value: 26, depth: [0.05, 0.38], strength: 0.35, speed: 46,
    body: '#9fd8d2', belly: '#e8fbf4', fin: '#4d9aa8', pattern: 'plain',
    blurb: 'Silver as a dropped coin, and about as heavy.' },
  { id: 'dace', name: 'Copper Dace', epithet: 'a penny with fins', rarity: 'common',
    minW: 0.25, maxW: 0.9, value: 34, depth: [0.18, 0.55], strength: 0.55, speed: 40,
    body: '#d98a4b', belly: '#f7ddae', fin: '#9a5426', pattern: 'scales',
    blurb: 'It flashes copper when it turns under the pier.' },
  { id: 'perch', name: 'Reed Perch', epithet: 'stripes and temper', rarity: 'common',
    minW: 0.4, maxW: 1.6, value: 42, depth: [0.3, 0.68], strength: 0.8, speed: 34,
    body: '#7fae56', belly: '#eef3c8', fin: '#c65b35', pattern: 'stripes',
    blurb: 'All stripes and temper. It objects to being caught.' },
  { id: 'haddock', name: 'Lantern Haddock', epithet: 'it carries its own light', rarity: 'uncommon',
    minW: 0.8, maxW: 2.6, value: 58, depth: [0.45, 0.85], strength: 1.0, speed: 30,
    body: '#5d7fa8', belly: '#d7e6f2', fin: '#31496b', pattern: 'lantern',
    blurb: 'A pale lamp glows along its flank in deep water.' },
  { id: 'mackerel', name: 'Moon Mackerel', epithet: 'fast as gossip', rarity: 'uncommon',
    minW: 0.5, maxW: 1.8, value: 64, depth: [0.08, 0.42], strength: 1.15, speed: 72,
    body: '#3f7f9e', belly: '#e6f4f6', fin: '#1f4c63', pattern: 'waves',
    blurb: 'It runs in silver schools and never in straight lines.' },
  { id: 'eel', name: 'Glass Eel', epithet: 'a ribbon of river light', rarity: 'rare',
    minW: 0.6, maxW: 2.2, value: 96, depth: [0.62, 0.97], strength: 1.25, speed: 38,
    body: '#b9d9c9', belly: '#f2fff4', fin: '#6fae8f', pattern: 'eel',
    blurb: 'Nearly transparent, until the dawn catches it.' },
  { id: 'koi', name: 'Ember Koi', epithet: 'the harbour’s rumour', rarity: 'rare',
    minW: 1.2, maxW: 4.2, value: 118, depth: [0.25, 0.62], strength: 1.45, speed: 32,
    body: '#e8e2d4', belly: '#fffaf0', fin: '#c94f30', pattern: 'koi',
    blurb: 'White and ember-red. The market pays for the story too.' },
  { id: 'sturgeon', name: 'Old Bell Sturgeon', epithet: 'older than the pier', rarity: 'legendary',
    minW: 4.0, maxW: 11.0, value: 150, depth: [0.7, 1.0], strength: 2.1, speed: 24,
    body: '#6b6f7d', belly: '#cfd3d8', fin: '#3d414e', pattern: 'plates',
    blurb: 'Armoured, patient, and worth a week of mornings.' },
];

const RARITY_WEIGHT = { common: 100, uncommon: 46, rare: 16, legendary: 3.2 };

// Pick a species for a lure at depthFrac. Species whose home band contains
// the lure are far likelier; a better lure (lureLevel 0..3) and a golden
// ripple both tilt the table toward the rare end.
export function pickSpecies(rand, depthFrac, lureLevel = 0, golden = false) {
  let total = 0;
  const weights = SPECIES.map((sp) => {
    const inBand = depthFrac >= sp.depth[0] && depthFrac <= sp.depth[1];
    const near = depthFrac >= sp.depth[0] - 0.18 && depthFrac <= sp.depth[1] + 0.18;
    let w = RARITY_WEIGHT[sp.rarity] * (inBand ? 3.2 : near ? 0.8 : 0.12);
    if (sp.rarity === 'rare' || sp.rarity === 'legendary') {
      w *= 1 + lureLevel * 0.55 + (golden ? 2.4 : 0);
    }
    total += w;
    return w;
  });
  let roll = rand() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

// Roll one caught fish: weight skews small, value rewards the big ones,
// and stars (1..5) grade the specimen for the catch card.
export function rollCatch(rand, species) {
  const t = Math.pow(rand(), 1.6);
  const weight = species.minW + (species.maxW - species.minW) * t;
  const sizeBonus = 1 + t * 0.9;
  const value = Math.max(2, Math.round(weight * species.value * sizeBonus));
  const stars = t > 0.92 ? 5 : t > 0.74 ? 4 : t > 0.5 ? 3 : t > 0.26 ? 2 : 1;
  return { speciesId: species.id, name: species.name, rarity: species.rarity,
           weight: Math.round(weight * 100) / 100, value, stars };
}

// One tick of the fight. Holding the reel pulls the fish in and loads the
// line; a running fish loads it faster. Tension in the sweet band drains
// stamina quickly; slack line lets the escape meter creep up.
export function fightStep(f, dt, reeling, lineLevel = 0) {
  const sweet = f.tension >= 34 && f.tension <= 78;
  if (reeling) {
    f.tension += (30 + (f.running ? 34 : 0) * f.strength) * dt;
    f.distance -= (46 + (sweet ? 30 : 0)) * dt * (f.running ? 0.35 : 1);
  } else {
    f.tension -= 46 * dt;
    f.distance += (f.running ? 52 * f.strength : 7) * dt;
  }
  f.tension = Math.max(0, Math.min(118, f.tension));
  if (sweet) f.stamina -= dt * (0.16 + (reeling ? 0.13 : 0));
  else if (reeling) f.stamina -= dt * 0.05;
  if (f.tension < 12) f.slack += dt; else f.slack = Math.max(0, f.slack - dt * 2);
  f.distance = Math.max(0, Math.min(980, f.distance));
  const snapLimit = 100 + lineLevel * 7;
  if (f.tension >= snapLimit) return 'snapped';
  if (f.slack > 2.6) return 'escaped';
  if (f.distance <= 46 || f.stamina <= 0) return 'landed';
  return 'fighting';
}

export const UPGRADES = [
  { id: 'rod', name: 'Longer Rod', icon: 'rod', base: 90,
    blurb: 'Cast farther, reach deep water.' },
  { id: 'line', name: 'Braided Line', icon: 'line', base: 80,
    blurb: 'Forgives more line tension.' },
  { id: 'lure', name: 'Glimmer Lure', icon: 'lure', base: 110,
    blurb: 'Sooner bites, rarer fish.' },
  { id: 'coffee', name: 'Thermos Coffee', icon: 'coffee', base: 60,
    blurb: 'Buy back 25 seconds of dawn.' },
];

export function upgradeCost(id, level) {
  const up = UPGRADES.find((u) => u.id === id);
  return Math.round(up.base * Math.pow(1.75, level));
}

export function rankFor(banked, catches, speciesSeen) {
  const score = banked + catches * 12 + speciesSeen * 25;
  if (score >= 1050) return { rank: 'S', title: 'Keeper of the Dawn Tide' };
  if (score >= 780) return { rank: 'A', title: 'Piermaster of Gullmere' };
  if (score >= 540) return { rank: 'B', title: 'A Morning Well Fished' };
  if (score >= 320) return { rank: 'C', title: 'Enough for Breakfast' };
  return { rank: 'D', title: 'The Fish Send Their Regards' };
}

export const GOAL_COINS = 650;
export const DAY_SECONDS = 180;
