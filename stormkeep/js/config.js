// Every number that shapes the game lives here: towers, enemies, waves, relics, achievements.

export const DMG = {
  storm: { name: 'Storm', color: '#7fe3ff' },
  fire: { name: 'Fire', color: '#ff9a4a' },
  frost: { name: 'Frost', color: '#a8dcff' },
  void: { name: 'Void', color: '#c58bff' },
  light: { name: 'Light', color: '#ffe08a' },
  pure: { name: 'Pure', color: '#ffffff' },
};

// Labels used by the interface to compare levels. dir = 1 means higher is better.
export const STAT_LABELS = {
  dmg: ['Damage', (v) => (v < 10 ? +v.toFixed(1) : Math.round(v))],
  rate: ['Attack speed', (v) => v.toFixed(2) + '/s'],
  range: ['Range', (v) => v.toFixed(1)],
  chains: ['Chain targets', (v) => Math.round(v)],
  crit: ['Critical chance', (v) => Math.round(v * 100) + '%'],
  splash: ['Blast radius', (v) => v.toFixed(1)],
  shells: ['Shells per salvo', (v) => v],
  burn: ['Magma pool', (v) => Math.round(v) + '/s'],
  slow: ['Slow', (v) => Math.round(v * 100) + '%'],
  freeze: ['Freeze', (v) => v.toFixed(1) + 's'],
  weaken: ['Vulnerability', (v) => '+' + Math.round(v * 100) + '%'],
  mark: ['Mark bonus', (v) => '+' + Math.round(v * 100) + '%'],
  dot: ['Decay', (v) => Math.round(v) + '/s'],
  soulCap: ['Soul power cap', (v) => '+' + Math.round(v * 100) + '%'],
  ramp: ['Beam ramp', (v) => '×' + v.toFixed(1)],
};

export const TOWERS = {
  volt: {
    key: 1, name: 'Volt Spire', role: 'Chain lightning', type: 'storm', cost: 100, color: 0x55d8ff, css: '#6fe0ff',
    desc: 'Fast lightning that leaps between nearby enemies. Best against groups, weak against heavy armour.',
    base: { dmg: 13, rate: 1.5, range: 7.6, chains: 3, falloff: 0.78, jump: 3.8, crit: 0.05 },
    specs: {
      A: { name: 'Storm Conductor', desc: 'Lightning leaps to far more enemies.',
        l2: { cost: 120, dmg: 17, rate: 1.6, chains: 6, falloff: 0.88, jump: 4.6, note: 'Bolts leap to 6 enemies and lose less power on every jump.' },
        l3: { cost: 260, dmg: 27, rate: 1.9, range: 8.4, chains: 10, falloff: 0.94, jump: 5.4, stun: 0.12, note: 'Leaps to 10 enemies. Each leap has a 12% chance to stun.' } },
      B: { name: 'Overcharge', desc: 'Brutal single bolts that often strike critically.',
        l2: { cost: 130, dmg: 44, rate: 1.35, chains: 2, crit: 0.25, note: 'Triple damage on one target with a 25% critical chance.' },
        l3: { cost: 280, dmg: 92, rate: 1.45, range: 8.6, chains: 2, crit: 0.35, lance: 5, note: 'Every 5th bolt is a Thunder Lance that deals triple damage and ignores armour.' } },
    },
  },
  ember: {
    key: 2, name: 'Ember Howitzer', role: 'Explosive artillery', type: 'fire', cost: 150, color: 0xff7a2a, css: '#ff9a4a',
    desc: 'Lobs molten shells that flatten dense packs. Slow, long-ranged, and useless against spectral Wraiths.',
    base: { dmg: 46, rate: 0.42, range: 10.5, splash: 2.5, shells: 1, crit: 0.05 },
    specs: {
      A: { name: 'Cluster Mortar', desc: 'Salvos of smaller shells that blanket the road.',
        l2: { cost: 160, dmg: 34, rate: 0.46, splash: 2.2, shells: 3, note: 'Fires 3 scattered shells in every salvo.' },
        l3: { cost: 330, dmg: 46, rate: 0.55, range: 11.4, splash: 2.4, shells: 5, note: 'Fires 5 shells in every salvo.' } },
      B: { name: 'Magma Siege', desc: 'One colossal shell that leaves burning ground.',
        l2: { cost: 170, dmg: 96, rate: 0.4, splash: 3.1, burn: 22, note: 'Impacts leave a magma pool that burns for 4 seconds.' },
        l3: { cost: 350, dmg: 205, rate: 0.42, range: 11.8, splash: 3.9, burn: 52, note: 'Far larger blast and a magma pool that melts armour.' } },
    },
  },
  cryo: {
    key: 3, name: 'Cryo Bloom', role: 'Frost control', type: 'frost', cost: 90, color: 0x8fd0ff, css: '#a8dcff',
    desc: 'Living crystal that chills whatever it strikes. Makes every other tower better.',
    base: { dmg: 8, rate: 1.05, range: 7.2, splash: 1.5, slow: 0.35, slowT: 2, crit: 0 },
    specs: {
      A: { name: 'Permafrost', desc: 'Repeated hits freeze enemies solid.',
        l2: { cost: 110, dmg: 15, rate: 1.15, splash: 1.8, slow: 0.42, freeze: 1.1, freezeN: 4, note: 'Every 4th shot freezes everything it touches.' },
        l3: { cost: 240, dmg: 30, rate: 1.35, range: 8, splash: 2.2, slow: 0.5, freeze: 1.6, freezeN: 3, shatter: 0.18, note: 'Every 3rd shot freezes. Frozen enemies shatter on death and wound their neighbours.' } },
      B: { name: "Winter's Breath", desc: 'A constant blizzard that weakens all it covers.',
        l2: { cost: 120, dmg: 7, rate: 2, range: 6.4, slow: 0.36, weaken: 0.12, aura: 1, splash: 0, note: 'Becomes an aura: all enemies in range are slowed and take 12% more damage.' },
        l3: { cost: 260, dmg: 15, rate: 2, range: 7.4, slow: 0.5, weaken: 0.24, aura: 1, splash: 0, sunder: 1, note: 'Stronger blizzard. Enemies inside lose half of their armour.' } },
    },
  },
  void: {
    key: 4, name: 'Void Harvester', role: 'Dark amplification', type: 'void', cost: 140, color: 0x9a4dff, css: '#c58bff',
    desc: 'Marks enemies so that everything hurts them more, and grows stronger as they die nearby.',
    base: { dmg: 12, rate: 0.85, range: 7.4, mark: 0.22, markT: 4, dot: 13, soulCap: 0.4, crit: 0 },
    specs: {
      A: { name: 'Reaper', desc: 'Feeds on the dying for escalating power.',
        l2: { cost: 140, dmg: 24, rate: 0.95, mark: 0.26, dot: 28, soulCap: 1.0, tithe: 1, note: 'Soul power cap rises to +100%, and each soul also yields 1 aether.' },
        l3: { cost: 300, dmg: 48, rate: 1.1, range: 8.2, mark: 0.32, dot: 60, soulCap: 1.6, tithe: 2, nova: 12, note: 'Every 12 souls erupt in a void nova around the tower.' } },
      B: { name: 'Singularity', desc: 'Marks spread, and gravity turns against the horde.',
        l2: { cost: 150, dmg: 16, rate: 0.95, mark: 0.3, dot: 20, spread: 2.4, note: 'Marks spread to every enemy close to the target.' },
        l3: { cost: 320, dmg: 26, rate: 1.1, range: 8.2, mark: 0.42, dot: 38, spread: 3.2, well: 8, note: 'Opens a gravity well every 8 seconds that drags enemies backwards.' } },
    },
  },
  dawn: {
    key: 5, name: 'Dawn Cannon', role: 'Precision laser', type: 'light', cost: 210, color: 0xffcf5a, css: '#ffe08a',
    desc: 'A monumental beam that ignores armour and punishes bosses. Overkill against swarms.',
    base: { dmg: 115, rate: 0.42, range: 12, crit: 0.1, bossMul: 1.25 },
    specs: {
      A: { name: 'Solar Lance', desc: 'The beam impales everything in a line.',
        l2: { cost: 200, dmg: 150, rate: 0.46, range: 12.8, pierce: 1, width: 0.9, note: 'The beam passes through every enemy along its line.' },
        l3: { cost: 420, dmg: 290, rate: 0.52, range: 14, pierce: 1, width: 1.4, note: 'A far wider and stronger lance.' } },
      B: { name: 'Judgement', desc: 'A continuous beam that grows hotter on one target.',
        l2: { cost: 210, dmg: 11, rate: 8, range: 11.5, hold: 1, ramp: 3.5, crit: 0.05, bossMul: 1.35, note: 'Continuous beam. Damage climbs to 3.5 times while it holds one target.' },
        l3: { cost: 440, dmg: 22, rate: 8, range: 12.5, hold: 1, ramp: 5, crit: 0.1, bossMul: 1.5, note: 'Climbs to 5 times damage, and bosses take 50% more.' } },
    },
  },
};
export const TOWER_IDS = Object.keys(TOWERS);
export const TARGET_MODES = [
  ['first', 'First'], ['last', 'Last'], ['strong', 'Strongest'], ['weak', 'Weakest'], ['near', 'Nearest'],
];

// res = damage multipliers by type (missing = 1). leak = beacon health lost.
export const ENEMIES = {
  skitter: { name: 'Skitter', rig: 'skitter', hp: 34, speed: 4.1, armor: 0, bounty: 5, leak: 1, size: 0.62, radius: 0.5, h: 0.9, res: {},
    desc: 'Fast and fragile. Deadly in numbers.' },
  razor: { name: 'Razor Skitter', rig: 'skitter', hp: 62, speed: 4.6, armor: 1, bounty: 6, leak: 1, size: 0.74, radius: 0.55, h: 1, res: { frost: 0.85 }, frenzy: 1, tint: 0xff4a5a,
    desc: 'Sprints when wounded.' },
  brute: { name: 'Brute', rig: 'brute', hp: 230, speed: 1.75, armor: 8, bounty: 15, leak: 2, size: 1.05, radius: 0.9, h: 2.4, res: { storm: 0.9, light: 1.2 },
    desc: 'Heavy armour blunts weak hits. Dawn Cannons ignore it.' },
  bulwark: { name: 'Bulwark', rig: 'brute', hp: 330, speed: 1.65, armor: 12, bounty: 24, leak: 3, size: 1.2, radius: 1, h: 2.7, res: { storm: 0.85, light: 1.2, fire: 0.9 }, ward: 1, tint: 0x4affc0,
    desc: 'Shields nearby allies every few seconds. Kill it first.' },
  wraith: { name: 'Wraith', rig: 'wraith', hp: 92, speed: 2.7, armor: 0, bounty: 11, leak: 1, size: 0.95, radius: 0.6, h: 2, res: { fire: 0.35, void: 0.6, light: 1.4 }, phase: 5, 
    desc: 'Phases out and lunges forward. Shrugs off fire, fears light.' },
  dread: { name: 'Dread Wraith', rig: 'wraith', hp: 170, speed: 2.7, armor: 0, bounty: 18, leak: 2, size: 1.2, radius: 0.7, h: 2.4, res: { fire: 0.35, void: 0.6, light: 1.4 }, phase: 5, silence: 1, tint: 0xff3a7a,
    desc: 'Each time it phases it silences the nearest tower.' },
  brood: { name: 'Brood', rig: 'brood', hp: 150, speed: 2.05, armor: 2, bounty: 10, leak: 2, size: 0.95, radius: 0.85, h: 1.6, res: { fire: 1.15 }, split: ['broodling', 4],
    desc: 'Bursts into 4 Broodlings when killed.' },
  matron: { name: 'Brood Matron', rig: 'brood', hp: 420, speed: 1.7, armor: 4, bounty: 22, leak: 4, size: 1.4, radius: 1.1, h: 2.2, res: { fire: 1.15 }, split: ['brood', 2], tint: 0xffb02a,
    desc: 'Bursts into 2 Broods, which burst again.' },
  broodling: { name: 'Broodling', rig: 'skitter', hp: 26, speed: 3.6, armor: 0, bounty: 2, leak: 1, size: 0.45, radius: 0.4, h: 0.7, res: {}, tint: 0xb6ff4a,
    desc: 'Spawned by a dying Brood.' },
  chanter: { name: 'Chanter', rig: 'chanter', hp: 175, speed: 2.0, armor: 0, bounty: 20, leak: 2, size: 1, radius: 0.6, h: 2.4, res: { void: 0.7, storm: 1.15 }, heal: 1,
    desc: 'Heals every ally around it. A priority target.' },
  gorrath: { name: 'Gorrath, the Unchained', rig: 'colossus', hp: 5200, speed: 1.12, armor: 10, bounty: 160, leak: 10, size: 1.55, radius: 1.7, h: 6, res: { frost: 0.8 }, boss: 1, stomp: 9,
    sub: 'It broke the first seal', desc: 'Its stomp stuns every tower close by.' },
  ysmere: { name: 'Ysmere, the Hollow Tide', rig: 'colossus', hp: 15000, speed: 1.08, armor: 9, bounty: 260, leak: 14, size: 1.75, radius: 1.9, h: 6.8, res: { frost: 0.6, void: 0.7, storm: 1.1 }, boss: 2, stomp: 11, summon: 1, tint: 0x35ffc8,
    sub: 'The deep remembers its name', desc: 'Raises a barrier and calls Wraiths as it weakens.' },
  vaelthuun: { name: "Vael'Thuun, the Storm Below", rig: 'colossus', hp: 46000, speed: 1.0, armor: 12, bounty: 500, leak: 99, size: 2.15, radius: 2.3, h: 8.4, res: { frost: 0.7, storm: 0.75 }, boss: 3, stomp: 8, summon: 1, smite: 1, tint: 0xff2a50,
    sub: 'What the keep was built to hold', desc: 'If it reaches the beacon, everything ends.' },
};

// [type, count, gap seconds, start delay]
export const WAVES = [
  { name: 'First Omens', g: [['skitter', 8, 1.15, 0]] },
  { name: 'Clattering Dark', g: [['skitter', 14, 0.75, 0]] },
  { name: 'Something Carried', g: [['skitter', 8, 0.8, 0], ['brood', 3, 2.6, 4]] },
  { name: 'Iron Footfalls', g: [['brute', 4, 3.4, 0], ['skitter', 10, 0.6, 6]] },
  { name: 'Cold Voices', g: [['wraith', 6, 1.8, 0], ['skitter', 12, 0.55, 5]] },
  { name: 'The Vanguard', g: [['brute', 4, 2.6, 0], ['brood', 4, 2.4, 3], ['skitter', 12, 0.5, 10]] },
  { name: 'The Unchained', boss: 'gorrath', g: [['skitter', 10, 0.7, 0], ['gorrath', 1, 0, 6], ['skitter', 14, 0.7, 14]] },
  { name: 'Hymn of Rust', g: [['brute', 4, 2.6, 0], ['chanter', 2, 4, 2], ['wraith', 8, 1.4, 6]] },
  { name: 'Red Tide', g: [['razor', 20, 0.55, 0], ['brood', 6, 1.8, 4]] },
  { name: 'Wardens', g: [['bulwark', 3, 4, 0], ['brute', 5, 2.4, 1.5], ['chanter', 2, 5, 5]] },
  { name: 'Unquiet Sky', g: [['wraith', 14, 0.95, 0], ['razor', 16, 0.5, 6]] },
  { name: 'The Nursery', g: [['matron', 2, 6, 0], ['brood', 7, 1.6, 2], ['brute', 6, 2, 6], ['chanter', 2, 5, 5]] },
  { name: 'The Hollow Tide', boss: 'ysmere', g: [['wraith', 8, 1.1, 0], ['ysmere', 1, 0, 6], ['brute', 5, 3, 10], ['chanter', 2, 6, 10]] },
  { name: 'Stampede', g: [['razor', 34, 0.36, 0], ['bulwark', 4, 3, 2]] },
  { name: 'Silence', g: [['dread', 7, 1.8, 0], ['brute', 9, 1.6, 2], ['chanter', 3, 4, 4]] },
  { name: 'Teeming', g: [['matron', 5, 3.2, 0], ['razor', 24, 0.45, 5]] },
  { name: 'Unbroken Line', g: [['bulwark', 7, 2.4, 0], ['chanter', 4, 3.6, 2], ['wraith', 16, 0.8, 5]] },
  { name: 'The Flood', g: [['skitter', 46, 0.24, 0], ['razor', 26, 0.4, 5], ['dread', 7, 1.5, 8]] },
  { name: 'All Seals Broken', g: [['bulwark', 8, 2, 0], ['matron', 5, 3, 2], ['dread', 8, 1.6, 5], ['chanter', 5, 3, 4], ['razor', 26, 0.4, 12]] },
  { name: 'The Storm Below', boss: 'vaelthuun', g: [['brute', 8, 1.6, 0], ['wraith', 10, 1, 3], ['vaelthuun', 1, 0, 10], ['razor', 26, 0.7, 18], ['matron', 4, 6, 20], ['chanter', 4, 7, 16], ['bulwark', 5, 5, 24]] },
];
export const CAMPAIGN = WAVES.length;
// A relic is offered after these waves (bosses always give a better one).
export const RELIC_WAVES = new Set([1, 3, 5, 7, 9, 11, 13, 15, 17, 18, 19]);

export const TIERS = [
  { id: 'vigil', name: 'Vigil', desc: 'The intended challenge.', hp: 1, gold: 1, score: 1, need: null },
  { id: 'tempest', name: 'Tempest', desc: 'Enemies have 25% more health. Score ×1.5.', hp: 1.25, gold: 1, score: 1.5, need: 'Reach wave 13' },
  { id: 'cataclysm', name: 'Cataclysm', desc: 'Enemies have 55% more health and move 8% faster. Score ×2.25.', hp: 1.55, speed: 1.08, gold: 1, score: 2.25, need: 'Win a campaign' },
];

export const RARITY = {
  common: { name: 'Common', color: '#9fb4cc', w: 60 },
  rare: { name: 'Rare', color: '#5fc8ff', w: 30 },
  epic: { name: 'Epic', color: '#c07bff', w: 13 },
  legendary: { name: 'Legendary', color: '#ffc04a', w: 5 },
};
// max = how many copies can be held. tags name the towers the relic favours.
export const RELICS = {
  resonance: { name: 'Storm Resonance', r: 'common', max: 3, tags: ['volt'], icon: 'chain', text: 'Lightning chains to 2 more targets.' },
  volcanic: { name: 'Volcanic Core', r: 'common', max: 3, tags: ['ember'], icon: 'flame', text: 'Explosions and magma deal 30% more damage.' },
  economy: { name: 'Ancient Economy', r: 'common', max: 3, tags: [], icon: 'coin', text: 'Gain 35 extra aether after every wave.' },
  shield: { name: 'Beacon Shield', r: 'common', max: 4, tags: [], icon: 'shield', text: 'Beacon gains 5 maximum health and heals 5.' },
  overcharged: { name: 'Overcharged Crystals', r: 'common', max: 4, tags: [], icon: 'crystal', text: 'All towers attack 12% faster.' },
  engineering: { name: 'Arcane Engineering', r: 'common', max: 3, tags: [], icon: 'gear', text: 'Tower upgrades cost 15% less.' },
  sight: { name: 'Keeper\u2019s Eye', r: 'common', max: 3, tags: [], icon: 'eye', text: 'All towers gain 10% range.' },
  tithe: { name: 'Golden Tithe', r: 'common', max: 3, tags: [], icon: 'tithe', text: 'Enemies drop 15% more aether.' },
  frozen: { name: 'Frozen Time', r: 'rare', max: 2, tags: ['cryo'], icon: 'hourglass', text: 'Slowed enemies take 18% more damage. Frozen enemies take 50% more.' },
  execution: { name: 'Execution Protocol', r: 'rare', max: 2, tags: [], icon: 'blade', text: 'Deal 60% more damage to enemies below 20% health.' },
  distortion: { name: 'Dimensional Distortion', r: 'rare', max: 2, tags: [], icon: 'warp', text: '30% of enemies arrive permanently slowed by a quarter.' },
  conductive: { name: 'Conductive Frost', r: 'rare', max: 1, tags: ['volt', 'cryo'], icon: 'frostbolt', text: 'Lightning deals 60% more to slowed enemies and loses no power between them.' },
  convergence: { name: 'Critical Convergence', r: 'rare', max: 3, tags: [], icon: 'star', text: 'All towers gain 10% critical chance.' },
  siphon: { name: 'Soul Siphon', r: 'rare', max: 2, tags: ['void'], icon: 'soul', text: 'Marked enemies drop 3 extra aether. Marks last 50% longer.' },
  prism: { name: 'Prism Heart', r: 'rare', max: 2, tags: ['dawn'], icon: 'prism', text: 'Dawn beams deal 30% more and refract to 1 more enemy at half power.' },
  crown: { name: 'Stormcaller\u2019s Crown', r: 'rare', max: 2, tags: [], icon: 'crown', text: 'Beacon Wrath recharges 35% faster and deals 60% more damage.' },
  monolith: { name: 'Lonely Monolith', r: 'rare', max: 2, tags: [], icon: 'monolith', text: 'Towers with no other tower within 4 paces deal 35% more damage.' },
  lattice: { name: 'Resonant Lattice', r: 'epic', max: 1, tags: [], icon: 'lattice', text: 'Every different kind of tower you own adds 6% damage to all towers.' },
  thermal: { name: 'Thermal Shock', r: 'epic', max: 1, tags: ['ember', 'cryo'], icon: 'shock', text: 'Explosions on slowed enemies also deal 10% of their maximum health (2% to bosses).' },
  reaction: { name: 'Chain Reaction', r: 'epic', max: 2, tags: ['ember'], icon: 'burst', text: 'Enemies killed by fire explode for 30% of their maximum health.' },
  horizon: { name: 'Event Horizon', r: 'epic', max: 1, tags: ['void'], icon: 'hole', text: 'Marked enemies move 22% slower, and marks amplify 15% more.' },
  echo: { name: 'Echo of the First Storm', r: 'legendary', max: 1, tags: [], icon: 'echo', text: 'Every attack has a 16% chance to fire again at once.' },
  lastlight: { name: 'Last Light', r: 'legendary', max: 1, tags: [], icon: 'candle', text: 'While the beacon is at or below half health, towers deal 60% more damage.' },
  phoenix: { name: 'Phoenix Ember', r: 'legendary', max: 1, tags: [], icon: 'phoenix', text: 'Once per run, a falling beacon reignites with 8 health and scorches every enemy.' },
};

export const ACHIEVEMENTS = {
  first_blood: ['First Blood', 'Destroy your first enemy.'],
  storm_master: ['Storm Master', 'Raise your first Volt Spire.'],
  full_arsenal: ['Full Arsenal', 'Own all five kinds of tower at once.'],
  untouchable: ['Untouchable', 'Complete five waves in a row without losing beacon health.'],
  architect: ['Architect', 'Have ten towers active at once.'],
  ascendant: ['Ascendant', 'Upgrade a tower to level 3.'],
  boss_slayer: ['Boss Slayer', 'Destroy a Colossus.'],
  overkill: ['Chain of Ruin', 'Destroy eight enemies within one second.'],
  last_stand: ['Last Stand', 'Complete a wave with 3 or less beacon health.'],
  reckless: ['Reckless', 'Launch five waves early in one run.'],
  collector: ['Reliquary', 'Hold eight relics in one run.'],
  stargazer: ['Stargazer', 'Find the hidden sigil on the battlefield.'],
  stormkeeper: ['Stormkeeper', 'Complete the entire campaign.'],
  beyond: ['Beyond the Storm', 'Reach wave 30.'],
};

// Lifetime experience unlocks small permanent bonuses.
export const RANKS = [
  { xp: 0, name: 'Lamplighter', perk: 'Your watch begins.' },
  { xp: 4000, name: 'Warden', perk: 'Start with 25 more aether.', gold: 25 },
  { xp: 12000, name: 'Runekeeper', perk: 'One more relic reroll per run.', reroll: 1 },
  { xp: 26000, name: 'Stormwright', perk: 'Beacon starts with 3 more health.', life: 3 },
  { xp: 50000, name: 'Beacon Lord', perk: 'Start with 35 more aether.', gold: 35 },
  { xp: 90000, name: 'Last Guardian', perk: 'Beacon Wrath recharges 15% faster.', wrath: 0.85 },
];

export const RULES = { startGold: 270, lives: 20, prep: 30, refund: 0.7, wrathCd: 32, wrathDmg: 130, wrathR: 3.4, critMul: 2 };
