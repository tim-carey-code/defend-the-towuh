// Every number worth tuning lives here. Distances are pixels, times are seconds.

export type FloorKind = 'pizza' | 'laundry' | 'bowling' | 'pigeon' | 'freezer' | 'gym';
export type EnemyKind = 'goon' | 'scooter' | 'mover' | 'drone' | 'scrapper' | 'landlord' | 'inspector' | 'crew';
export type Side = -1 | 1;

export const STEP = 1 / 60;
export const SPAWN_DIST = 530; // how far from the tower wall enemies start
export const MAX_FLOORS = 6;
/** The tallest tower any mode can reach (the campaign grows to this). */
export const TALLEST_TOWER = 9;
export const START_GOLD = 220;
// Share of the price you get back for a floor that has fought. One that has not sells at full price.
// Above 0.72, trading a used bowling alley for a pigeon coop would pay the player.
export const SELL_REFUND = 0.7;
export const TOWER_HP = 20;

// Floor upgrades: a gold sink for the late waves. Build phase only, per floor, kept through swaps.
// The classic game stops at tier 2. The campaign and endless modes add a third, so gold earned late still has a use.
export const MAX_TIER = 2;
export const maxTier = (mode: Mode): number => (mode === 'classic' ? MAX_TIER : 3);
// Price of tiers 1, 2 and 3 as a share of the floor's cost.
export const UPGRADE_COST_SHARE = [0.7, 1.2, 1.9] as const;
// Every upgrade also adds this much damage, on top of the kind's own improvement.
export const UPGRADE_DAMAGE_BONUS = 0.05;


export const ELEVATOR_SECONDS_PER_FLOOR = 0.5;
export const OVERCHARGE_RATE = 2.5; // fire rate multiplier
export const CHARGE_SECONDS = 4; // a full charge lasts this long
export const REFILL_SECONDS = 8; // empty to full while the Super is elsewhere

// Height tradeoff: each level up adds range and removes damage.
export const RANGE_PER_LEVEL = 45;
export const DAMAGE_AT_GROUND = 1.3;
export const DAMAGE_LOSS_PER_LEVEL = 0.1;

export interface FloorDef {
  name: string;
  blurb: string;
  cost: number;
  damage: number;
  rate: number; // shots per second
  range: number;
  hits: 'ground' | 'air';
  splash?: number; // radius
  chain?: { targets: number; reach: number; falloff: number };
  ignoresArmor?: boolean;
  /** Enemies it hits move at this share of their speed for this many seconds (bosses are slowed half as much). */
  slow?: { factor: number; seconds: number };
  /** Does not shoot: the floors directly above and below fire this much faster, and twice as much while the Super is on it. */
  support?: { rate: number };
  color: number;
}

export const FLOORS: Record<FloorKind, FloorDef> = {
  pizza: {
    name: 'Pizzeria', blurb: 'splash', cost: 100,
    damage: 11, rate: 0.9, range: 230, hits: 'ground', splash: 60, color: 0xe4572e,
  },
  laundry: {
    name: 'Laundromat', blurb: 'chain zap', cost: 100,
    damage: 9, rate: 1.4, range: 250, hits: 'ground',
    chain: { targets: 3, reach: 120, falloff: 0.7 }, color: 0x3fa7d6,
  },
  bowling: {
    name: 'Bowling Alley', blurb: 'beats armor', cost: 110,
    damage: 34, rate: 0.6, range: 240, hits: 'ground', ignoresArmor: true, color: 0x9b5de5,
  },
  pigeon: {
    name: 'Pigeon Coop', blurb: 'flyers only', cost: 80,
    damage: 12, rate: 1.5, range: 260, hits: 'air', color: 0x8ac926,
  },
  // The two below are placeholders until the taste review, and only campaign and endless runs can build them.
  freezer: {
    name: 'Cold Storage', blurb: 'slows enemies', cost: 90,
    damage: 5, rate: 1.3, range: 240, hits: 'ground', splash: 50, slow: { factor: 0.5, seconds: 2.5 }, color: 0x7fd1e8,
  },
  gym: {
    name: 'Gym', blurb: 'boosts neighbors', cost: 120,
    damage: 0, rate: 0, range: 0, hits: 'ground', support: { rate: 0.3 }, color: 0xe07a3f,
  },
};
export interface UpgradeStep {
  label: string; // short, for a button
  blurb: string;
  damage?: number; // adds to the damage multiplier (0.25 is +25%)
  rate?: number; // adds to the fire rate multiplier
  splash?: number; // pixels of splash radius
  chain?: number; // extra chain targets
  slow?: number; // takes this off the slow factor, so enemies crawl more
  support?: number; // adds to the neighbours' fire rate bonus
}
// Each kind improves in its own way, per tier (index 0 is tier 1).
export const UPGRADES: Record<FloorKind, readonly [UpgradeStep, UpgradeStep, UpgradeStep]> = {
  pizza: [
    { label: 'Wider splash', blurb: '+20 splash radius', splash: 20 },
    { label: 'Huge splash', blurb: '+20 more splash radius', splash: 20 },
    { label: 'Blast radius', blurb: '+15 splash radius', splash: 15 },
  ],
  laundry: [
    { label: '+1 chain target', blurb: 'zaps one more enemy', chain: 1 },
    { label: '+1 chain target', blurb: 'zaps one more enemy', chain: 1 },
    { label: 'Surge', blurb: 'zaps one more enemy', chain: 1 },
  ],
  bowling: [
    { label: '+20% damage', blurb: 'heavier balls', damage: 0.2 },
    { label: '+20% damage', blurb: 'even heavier balls', damage: 0.2 },
    { label: 'Perfect strike', blurb: '+10% damage', damage: 0.1 },
  ],
  pigeon: [
    { label: '+15% fire rate', blurb: 'hungrier birds', rate: 0.15 },
    { label: '+15% fire rate', blurb: 'hungriest birds', rate: 0.15 },
    { label: 'Flock frenzy', blurb: '+10% fire rate', rate: 0.1 },
  ],
  freezer: [
    { label: 'Deeper freeze', blurb: 'enemies crawl 8% slower', slow: 0.08 },
    { label: 'Deep freeze', blurb: 'enemies crawl 8% slower', slow: 0.08 },
    { label: 'Permafrost', blurb: 'enemies crawl 8% slower, +10% damage', slow: 0.08, damage: 0.1 },
  ],
  gym: [
    { label: 'More reps', blurb: 'neighbors fire 8% faster', support: 0.08 },
    { label: 'Personal trainers', blurb: 'neighbors fire 8% faster', support: 0.08 },
    { label: 'Champions', blurb: 'neighbors fire 10% faster', support: 0.1 },
  ],
};

/** The four shops of the classic game, in card order. */
export const FLOOR_KINDS: FloorKind[] = ['pizza', 'laundry', 'bowling', 'pigeon'];
/** Shops that only campaign and endless runs can build, each from the wave (0 is the first) that introduces it. */
export const EXTRA_KINDS: Partial<Record<FloorKind, number>> = { freezer: 5, gym: 8 };
/** Every shop a run in this mode could build by this wave. */
export const kindsFor = (mode: Mode, wave: number): FloorKind[] =>
  mode === 'classic' ? FLOOR_KINDS : [...FLOOR_KINDS, ...(Object.keys(EXTRA_KINDS) as FloorKind[]).filter((k) => wave >= EXTRA_KINDS[k]!)];

/** The sprites that exist today; the newer kinds borrow one until their own art is drawn. */
export type Look = 'goon' | 'scooter' | 'mover' | 'drone' | 'scrapper' | 'landlord' | 'inspector' | 'crew';
export interface EnemyDef {
  name: string;
  blurb: string;
  hp: number;
  speed: number;
  armor: number; // subtracted from each hit, never below 1 damage
  bounty: number;
  doorDamage: number;
  air: boolean;
  color: number;
  look: Look;
  regen?: number; // health back per second, so slow chip damage never finishes it
  boss?: boolean;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  goon: { name: 'Goon', blurb: 'basic', hp: 38, speed: 45, armor: 0, bounty: 4, doorDamage: 1, air: false, color: 0xf4a259, look: 'goon' },
  scooter: { name: 'Scooter Kid', blurb: 'fast', hp: 26, speed: 115, armor: 0, bounty: 3, doorDamage: 1, air: false, color: 0xffe66d, look: 'scooter' },
  mover: { name: 'Mover', blurb: 'armor 8 per hit', hp: 120, speed: 30, armor: 8, bounty: 10, doorDamage: 3, air: false, color: 0xa9b4c2, look: 'mover' },
  drone: { name: 'Drone', blurb: 'only pigeons hit it', hp: 40, speed: 62, armor: 0, bounty: 6, doorDamage: 2, air: true, color: 0xff6b9d, look: 'drone' },
  // Names and looks of the four below are placeholders until M3 art and the taste review.
  scrapper: { name: 'Scrapper', blurb: 'heals 6 a second', hp: 80, speed: 50, armor: 0, regen: 6, bounty: 6, doorDamage: 1, air: false, color: 0x6a994e, look: 'scrapper' },
  landlord: { name: 'The Landlord', blurb: 'boss, armor 6', hp: 1000, speed: 22, armor: 6, bounty: 60, doorDamage: 8, air: false, color: 0xbc4749, look: 'landlord', boss: true },
  inspector: { name: 'The Inspector', blurb: 'boss, flies', hp: 1200, speed: 34, armor: 0, bounty: 80, doorDamage: 8, air: true, color: 0xf2e8cf, look: 'inspector', boss: true },
  crew: { name: 'Demolition Crew', blurb: 'boss, armor 8, heals', hp: 2400, speed: 20, armor: 8, regen: 3, bounty: 150, doorDamage: 12, air: false, color: 0x386641, look: 'crew', boss: true },
};

export interface Group {
  kind: EnemyKind;
  count: number;
  spacing: number;
  at: number; // when the group starts, seconds into the wave
  side: Side | 0; // 0 alternates left and right
}
export interface Wave {
  groups: Group[];
  clearBonus: number;
  /** Shown a wave ahead, for a wave that needs a warning. */
  warn?: string;
}

// Each wave opens with its new enemy alone, then mixes it with what came before.
export const WAVES: Wave[] = [
  // Waves 1 and 2 are packed so that a tower nobody rides in already leaks (about 3 health in wave 1, most of the
  // wave 2 health bar), while a rider loses almost nothing. Long quiet gaps here let new players miss the elevator.
  {
    clearBonus: 40,
    groups: [
      { kind: 'goon', count: 8, spacing: 1.0, at: 0, side: -1 },
      { kind: 'goon', count: 8, spacing: 1.0, at: 7, side: 1 },
      { kind: 'goon', count: 12, spacing: 0.55, at: 14, side: 0 },
    ],
  },
  {
    clearBonus: 45,
    groups: [
      { kind: 'scooter', count: 6, spacing: 0.6, at: 0, side: 1 },
      { kind: 'goon', count: 10, spacing: 0.75, at: 5, side: -1 },
      { kind: 'scooter', count: 8, spacing: 0.45, at: 12, side: -1 },
      { kind: 'scooter', count: 12, spacing: 0.4, at: 19, side: 0 },
    ],
  },
  {
    clearBonus: 50,
    groups: [
      { kind: 'mover', count: 2, spacing: 3, at: 0, side: -1 },
      { kind: 'goon', count: 8, spacing: 0.8, at: 12, side: 1 },
      { kind: 'mover', count: 4, spacing: 2, at: 18, side: 0 },
      { kind: 'scooter', count: 8, spacing: 0.5, at: 28, side: 1 },
    ],
  },
  {
    clearBonus: 60,
    groups: [
      { kind: 'drone', count: 4, spacing: 1.5, at: 0, side: 1 },
      { kind: 'goon', count: 10, spacing: 0.7, at: 9, side: -1 },
      { kind: 'drone', count: 6, spacing: 0.9, at: 15, side: -1 },
      { kind: 'mover', count: 3, spacing: 2, at: 22, side: 1 },
      { kind: 'scooter', count: 10, spacing: 0.4, at: 30, side: 0 },
    ],
  },
  {
    clearBonus: 0,
    groups: [
      { kind: 'goon', count: 12, spacing: 0.6, at: 0, side: 0 },
      { kind: 'drone', count: 6, spacing: 0.8, at: 7, side: 1 },
      { kind: 'mover', count: 5, spacing: 1.5, at: 11, side: -1 },
      { kind: 'scooter', count: 12, spacing: 0.35, at: 20, side: 1 },
      { kind: 'drone', count: 8, spacing: 0.6, at: 26, side: 0 },
      { kind: 'mover', count: 5, spacing: 1.2, at: 30, side: 0 },
      { kind: 'scooter', count: 14, spacing: 0.3, at: 40, side: 0 },
    ],
  },
];

// ---- Campaign, endless mode and difficulty ---------------------------------

/** classic: the original five waves. campaign: CAMPAIGN below. endless: waves made up as you go, until you lose. */
export type Mode = 'classic' | 'campaign' | 'endless';
export type Difficulty = 'normal' | 'hard';
export const DIFFICULTY: Record<Difficulty, { name: string; hp: number; gold: number }> = {
  normal: { name: 'Normal', hp: 1, gold: 1 },
  hard: { name: 'Hard', hp: 1.05, gold: 0.97 },
};

/** Gold from kills and cleared waves, by mode. The campaign pays more so a player is close to fully built by its last waves. */
export const MODE_GOLD: Record<Mode, number> = { classic: 1, campaign: 1.1, endless: 1.1 };

/** Health the tower gets back when a wave is cleared, by mode, and extra after a boss wave. A long run cannot live on one health bar. */
export const REPAIR: Record<Mode, { wave: number; boss: number }> = { classic: { wave: 0, boss: 0 }, campaign: { wave: 1, boss: 4 }, endless: { wave: 1, boss: 4 } };

/** Calling the next wave while the last enemy of this one is still walking: this much gold, plus the wave's clear bonus. */
export const EARLY_CALL_BONUS = 25;

/** How many floors the tower may have, from which wave on (0 is the first). The tower grows as the campaign goes on. */
export const FLOOR_CAP: Record<Mode, readonly (readonly [wave: number, cap: number])[]> = {
  classic: [[0, 6]],
  campaign: [[0, 6], [5, 7], [9, 8], [12, 9]],
  endless: [[0, 6], [5, 7], [9, 8], [12, 9]],
};
export const floorCap = (mode: Mode, wave: number): number =>
  FLOOR_CAP[mode].reduce((cap, [from, n]) => (wave >= from ? n : cap), 6);

const g = (kind: EnemyKind, count: number, spacing: number, at: number, side: Side | 0 = 0): Group => ({ kind, count, spacing, at, side });

// Fifteen waves with a boss on every fifth. Waves 1 to 4 are the classic ones, so the opening teaches the same things.
// Each new enemy arrives nearly alone, and a lighter wave follows each boss.
export const CAMPAIGN: Wave[] = [
  WAVES[0]!, WAVES[1]!, WAVES[2]!, WAVES[3]!,
  { clearBonus: 70, warn: 'Boss: The Landlord', groups: [g('landlord', 1, 1, 0, 1), g('goon', 14, 0.7, 4, 0), g('mover', 4, 2, 12, -1), g('scooter', 10, 0.4, 24, 0)] },
  { clearBonus: 60, warn: 'New: Scrappers heal', groups: [g('scrapper', 12, 1.2, 0, -1), g('goon', 14, 0.6, 8, 1), g('drone', 7, 1, 14, 0)] },
  { clearBonus: 65, groups: [g('mover', 10, 1.6, 0, 0), g('scrapper', 10, 1, 10, 1), g('scooter', 17, 0.4, 22, -1)] },
  { clearBonus: 70, groups: [g('drone', 14, 0.9, 0, 0), g('goon', 19, 0.6, 6, -1), g('scrapper', 7, 1.2, 16, 1), g('mover', 5, 2, 24, 0)] },
  { clearBonus: 75, groups: [g('scooter', 28, 0.35, 0, 0), g('mover', 10, 1.4, 6, 1), g('drone', 8, 1, 16, -1), g('scrapper', 10, 1, 24, 0)] },
  { clearBonus: 90, warn: 'Boss: The Inspector (flies)', groups: [g('inspector', 1, 1, 0, -1), g('drone', 10, 0.9, 4, 1), g('goon', 18, 0.6, 10, 0), g('mover', 7, 1.6, 20, -1)] },
  { clearBonus: 80, groups: [g('scrapper', 13, 0.9, 0, 0), g('goon', 21, 0.5, 8, 0)] },
  { clearBonus: 85, groups: [g('mover', 13, 1.2, 0, 0), g('scrapper', 11, 0.9, 8, 1), g('drone', 9, 0.9, 16, -1), g('scooter', 17, 0.35, 26, 0)] },
  { clearBonus: 90, groups: [g('drone', 14, 0.7, 0, 0), g('scooter', 31, 0.3, 8, 0), g('scrapper', 15, 0.7, 18, 1), g('mover', 8, 1.3, 26, -1)] },
  { clearBonus: 100, groups: [g('goon', 32, 0.4, 0, 0), g('mover', 17, 0.9, 8, 0), g('scrapper', 14, 0.8, 18, 1), g('drone', 12, 0.8, 26, -1)] },
  { clearBonus: 0, warn: 'Boss: Demolition Crew', groups: [g('crew', 1, 1, 0, 1), g('mover', 13, 1.2, 4, -1), g('scrapper', 15, 0.8, 12, 1), g('drone', 10, 0.9, 20, 0), g('goon', 31, 0.4, 28, 0)] },
];

export const wavesFor = (mode: Mode): Wave[] => (mode === 'campaign' ? CAMPAIGN : WAVES);

/**
 * Endless mode: the campaign's shapes again and again, each lap bigger and tougher. Wave 0 is the first.
 * Pure: the same number gives the same wave.
 */
export function endlessWave(n: number): Wave {
  const lap = Math.floor(n / CAMPAIGN.length);
  const base = CAMPAIGN[n % CAMPAIGN.length]!;
  const more = 1 + 0.15 * lap;
  return {
    clearBonus: Math.round(base.clearBonus * (1 + 0.3 * lap)) + 20,
    warn: base.warn,
    groups: base.groups.map((x) => ({ ...x, count: ENEMIES[x.kind].boss ? x.count + lap : Math.round(x.count * more) })),
  };
}
