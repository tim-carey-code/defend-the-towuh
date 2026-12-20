// Every number worth tuning lives here. Distances are pixels, times are seconds.

export type FloorKind = 'pizza' | 'laundry' | 'bowling' | 'pigeon';
export type EnemyKind = 'goon' | 'scooter' | 'mover' | 'drone';
export type Side = -1 | 1;

export const STEP = 1 / 60;
export const SPAWN_DIST = 530; // how far from the tower wall enemies start
export const MAX_FLOORS = 6;
export const START_GOLD = 220;
// Share of the price you get back for a floor that has fought. One that has not sells at full price.
// Above 0.72, trading a used bowling alley for a pigeon coop would pay the player.
export const SELL_REFUND = 0.7;
export const TOWER_HP = 20;

// Floor upgrades: a gold sink for the late waves. Build phase only, per floor, kept through swaps.
export const MAX_TIER = 2;
// Price of tier 1 and tier 2 as a share of the floor's cost.
export const UPGRADE_COST_SHARE = [0.7, 1.2] as const;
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
};
export interface UpgradeStep {
  label: string; // short, for a button
  blurb: string;
  damage?: number; // adds to the damage multiplier (0.25 is +25%)
  rate?: number; // adds to the fire rate multiplier
  splash?: number; // pixels of splash radius
  chain?: number; // extra chain targets
}
// Each kind improves in its own way, per tier (index 0 is tier 1).
export const UPGRADES: Record<FloorKind, readonly [UpgradeStep, UpgradeStep]> = {
  pizza: [
    { label: 'Wider splash', blurb: '+20 splash radius', splash: 20 },
    { label: 'Huge splash', blurb: '+20 more splash radius', splash: 20 },
  ],
  laundry: [
    { label: '+1 chain target', blurb: 'zaps one more enemy', chain: 1 },
    { label: '+1 chain target', blurb: 'zaps one more enemy', chain: 1 },
  ],
  bowling: [
    { label: '+20% damage', blurb: 'heavier balls', damage: 0.2 },
    { label: '+20% damage', blurb: 'even heavier balls', damage: 0.2 },
  ],
  pigeon: [
    { label: '+15% fire rate', blurb: 'hungrier birds', rate: 0.15 },
    { label: '+15% fire rate', blurb: 'hungriest birds', rate: 0.15 },
  ],
};

export const FLOOR_KINDS = Object.keys(FLOORS) as FloorKind[];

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
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  goon: { name: 'Goon', blurb: 'basic', hp: 38, speed: 45, armor: 0, bounty: 4, doorDamage: 1, air: false, color: 0xf4a259 },
  scooter: { name: 'Scooter Kid', blurb: 'fast', hp: 26, speed: 115, armor: 0, bounty: 3, doorDamage: 1, air: false, color: 0xffe66d },
  mover: { name: 'Mover', blurb: 'armor 8 per hit', hp: 120, speed: 30, armor: 8, bounty: 10, doorDamage: 3, air: false, color: 0xa9b4c2 },
  drone: { name: 'Drone', blurb: 'only pigeons hit it', hp: 40, speed: 62, armor: 0, bounty: 6, doorDamage: 2, air: true, color: 0xff6b9d },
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
