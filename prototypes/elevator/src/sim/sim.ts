// Game rules only: no Phaser, no randomness, fixed time step.
import * as C from './config.ts';
import type { EnemyKind, FloorKind, Side } from './config.ts';

export interface Floor {
  id: number;
  kind: FloorKind;
  charge: number; // 0..1
  cooldown: number;
  tier: number; // upgrades bought, 0..MAX_TIER
  damage: number; // health this floor has taken off enemies, for the end screen only
  kills: number;
  fought: boolean; // has been through a fight, so it no longer sells at full price
}
export interface Enemy {
  id: number;
  kind: EnemyKind;
  side: Side;
  dist: number; // to the tower wall; 0 means it reached the door
  hp: number;
}
export type Phase = 'build' | 'fight' | 'won' | 'lost';

export type SimEvent =
  | { type: 'shot'; floor: number; kind: FloorKind; targets: Point[]; overcharged: boolean }
  | { type: 'kill'; kind: EnemyKind; at: Point; bounty: number }
  | { type: 'leak'; kind: EnemyKind; side: Side; damage: number }
  | { type: 'arrive'; floor: number; charge: number } // charge left on that floor
  | { type: 'drained'; floor: number } // the Super is on it and its charge just ran out
  | { type: 'phase'; phase: Phase };
export interface Point { side: Side; dist: number; air: boolean }

export interface Stats {
  fightTime: number;
  rides: number;
  firstRideAt: number | null; // seconds of fighting before the first ride
  overchargeTime: number;
  kills: number;
  leaks: number;
  /** Health taken from the tower, by the kind of enemy that got in. */
  leakDamage: Record<C.EnemyKind, number>;
}

export interface Run {
  phase: Phase;
  wave: number; // index into WAVES
  waveTime: number;
  gold: number;
  hp: number;
  floors: Floor[]; // 0 is the bottom
  enemies: Enemy[];
  spawnQueue: { at: number; kind: EnemyKind; side: Side }[];
  elevator: { pos: number; target: number };
  superEnabled: boolean; // off only for the "never rides" comparison
  nextId: number;
  stats: Stats;
  events: SimEvent[]; // filled during play, emptied by whoever draws them
}

export function createRun(opts: { superEnabled?: boolean } = {}): Run {
  return {
    phase: 'build', wave: 0, waveTime: 0, gold: C.START_GOLD, hp: C.TOWER_HP,
    floors: [], enemies: [], spawnQueue: [],
    elevator: { pos: 0, target: 0 },
    superEnabled: opts.superEnabled ?? true,
    nextId: 1,
    stats: { fightTime: 0, rides: 0, firstRideAt: null, overchargeTime: 0, kills: 0, leaks: 0, leakDamage: { goon: 0, scooter: 0, mover: 0, drone: 0 } },
    events: [],
  };
}

// ---- Derived values -------------------------------------------------------

export const floorRange = (kind: FloorKind, level: number) =>
  C.FLOORS[kind].range + C.RANGE_PER_LEVEL * level;

export const damageScale = (level: number) =>
  C.DAMAGE_AT_GROUND - C.DAMAGE_LOSS_PER_LEVEL * level;

/** The floor the Super is standing on, or -1 while travelling. */
export function superFloor(run: Run): number {
  const { pos, target } = run.elevator;
  return run.superEnabled && pos === target && target < run.floors.length ? target : -1;
}

/** Enemies this floor can shoot, the one closest to leaking first. */
export function targetsFor(run: Run, level: number): Enemy[] {
  const floor = run.floors[level];
  if (!floor) return [];
  const air = C.FLOORS[floor.kind].hits === 'air';
  const range = floorRange(floor.kind, level);
  return run.enemies
    .filter((e) => e.hp > 0 && C.ENEMIES[e.kind].air === air && e.dist <= range)
    .sort((a, b) => a.dist - b.dist || a.id - b.id);
}

export function isOvercharged(run: Run, level: number): boolean {
  return run.phase === 'fight' && superFloor(run) === level && (run.floors[level]?.charge ?? 0) > 0;
}

// ---- Player actions: each returns whether it did anything ------------------

export function addFloor(run: Run, kind: FloorKind): boolean {
  const { cost } = C.FLOORS[kind];
  if (run.phase !== 'build' || run.floors.length >= C.MAX_FLOORS || run.gold < cost) return false;
  run.gold -= cost;
  run.floors.push({ id: run.nextId++, kind, charge: 1, cooldown: 0, tier: 0, damage: 0, kills: 0, fought: false });
  return true;
}

/** Swap a floor with the one above it. Free, build phase only. */
export function swapUp(run: Run, level: number): boolean {
  const a = run.floors[level];
  const b = run.floors[level + 1];
  if (run.phase !== 'build' || !a || !b) return false;
  run.floors[level] = b;
  run.floors[level + 1] = a;
  return true;
}

/** What a floor of this kind and tier actually does, before the height tradeoff. */
export function floorStats(kind: FloorKind, tier: number) {
  const def = C.FLOORS[kind];
  const steps = C.UPGRADES[kind].slice(0, Math.max(0, Math.min(C.MAX_TIER, tier)));
  const sum = (key: 'damage' | 'rate' | 'splash' | 'chain') => steps.reduce((t, s) => t + (s[key] ?? 0), 0);
  return {
    damage: def.damage * (1 + C.UPGRADE_DAMAGE_BONUS * steps.length + sum('damage')),
    rate: def.rate * (1 + sum('rate')),
    splash: def.splash ? def.splash + sum('splash') : 0,
    chainTargets: def.chain ? def.chain.targets + sum('chain') : 0,
  };
}

/** Text for the button that buys this tier (1 or 2). */
export function upgradeInfo(kind: FloorKind, tier: number): { label: string; blurb: string } {
  const step = C.UPGRADES[kind][tier - 1];
  const bonus = `+${Math.round(C.UPGRADE_DAMAGE_BONUS * 100)}% damage`;
  return step ? { label: step.label, blurb: `${step.blurb}, ${bonus}` } : { label: 'Maxed', blurb: '' };
}

/** Price of the next upgrade, or null at the top tier or with no such floor. */
export function upgradeCost(run: Run, level: number): number | null {
  const floor = run.floors[level];
  if (!floor || floor.tier >= C.MAX_TIER) return null;
  return Math.round(C.FLOORS[floor.kind].cost * C.UPGRADE_COST_SHARE[floor.tier]!);
}

export function canUpgrade(run: Run, level: number): boolean {
  const cost = upgradeCost(run, level);
  return run.phase === 'build' && cost !== null && run.gold >= cost;
}

export function upgradeFloor(run: Run, level: number): boolean {
  if (!canUpgrade(run, level)) return false;
  run.gold -= upgradeCost(run, level)!;
  run.floors[level]!.tier++;
  return true;
}

/** Everything paid for this floor: its price and its upgrades. */
export function totalPaid(floor: Floor): number {
  let paid = C.FLOORS[floor.kind].cost;
  for (let t = 0; t < floor.tier; t++) paid += Math.round(C.FLOORS[floor.kind].cost * C.UPGRADE_COST_SHARE[t]!);
  return paid;
}

/** Gold returned for selling this floor, or 0 if there is no such floor. */
export function sellValue(run: Run, level: number): number {
  const floor = run.floors[level];
  if (!floor) return 0;
  const paid = totalPaid(floor);
  return floor.fought ? Math.floor(paid * C.SELL_REFUND + 1e-9) : paid;
}

/** Build phase only. Refuses a sale that would leave no floors and no way to buy one. */
export function canSell(run: Run, level: number): boolean {
  if (run.phase !== 'build' || !run.floors[level]) return false;
  const cheapest = Math.min(...C.FLOOR_KINDS.map((k) => C.FLOORS[k].cost));
  return run.floors.length > 1 || run.gold + sellValue(run, level) >= cheapest;
}

/** Sell a floor. The ones above drop a level, and the Super drops with them. */
export function sellFloor(run: Run, level: number): boolean {
  if (!canSell(run, level)) return false;
  run.gold += sellValue(run, level);
  run.floors.splice(level, 1);
  const top = Math.max(0, run.floors.length - 1);
  const drop = (at: number) => Math.min(top, at > level ? Math.max(level, at - 1) : at);
  run.elevator.pos = drop(run.elevator.pos);
  run.elevator.target = drop(run.elevator.target);
  return true;
}

export function sendElevator(run: Run, level: number): boolean {
  if (run.phase !== 'build' && run.phase !== 'fight') return false;
  const target = Math.max(0, Math.min(run.floors.length - 1, level));
  if (target === run.elevator.target) return false;
  run.elevator.target = target;
  if (run.phase === 'fight') {
    run.stats.rides++;
    run.stats.firstRideAt ??= run.stats.fightTime;
  }
  return true;
}

export function startWave(run: Run): boolean {
  const wave = C.WAVES[run.wave];
  if (run.phase !== 'build' || run.floors.length === 0 || !wave) return false;
  run.spawnQueue = wave.groups
    .flatMap((g) => Array.from({ length: g.count }, (_, i) => ({
      at: g.at + i * g.spacing,
      kind: g.kind,
      side: (g.side || (i % 2 ? 1 : -1)) as Side,
    })))
    .sort((a, b) => a.at - b.at);
  run.waveTime = 0;
  for (const f of run.floors) { f.charge = 1; f.cooldown = 0; f.fought = true; }
  setPhase(run, 'fight');
  return true;
}

// ---- Simulation -----------------------------------------------------------

export function step(run: Run, dt: number = C.STEP): void {
  if (run.phase !== 'build' && run.phase !== 'fight') return;
  moveElevator(run, dt);
  if (run.phase !== 'fight') return;

  run.waveTime += dt;
  run.stats.fightTime += dt;
  while (run.spawnQueue[0] && run.spawnQueue[0].at <= run.waveTime) {
    const s = run.spawnQueue.shift()!;
    run.enemies.push({ id: run.nextId++, kind: s.kind, side: s.side, dist: C.SPAWN_DIST, hp: C.ENEMIES[s.kind].hp });
  }
  run.floors.forEach((_, level) => updateFloor(run, level, dt));
  moveEnemies(run, dt);

  if (run.hp <= 0) {
    run.hp = 0;
    setPhase(run, 'lost');
  } else if (run.spawnQueue.length === 0 && run.enemies.length === 0) {
    run.gold += C.WAVES[run.wave]!.clearBonus;
    if (run.wave === C.WAVES.length - 1) setPhase(run, 'won');
    else { run.wave++; setPhase(run, 'build'); }
  }
}

function setPhase(run: Run, phase: Phase): void {
  run.phase = phase;
  run.events.push({ type: 'phase', phase });
}

function moveElevator(run: Run, dt: number): void {
  const e = run.elevator;
  if (e.pos === e.target) return;
  const travel = dt / C.ELEVATOR_SECONDS_PER_FLOOR;
  const gap = e.target - e.pos;
  if (Math.abs(gap) <= travel + 1e-9) {
    e.pos = e.target;
    run.events.push({ type: 'arrive', floor: e.target, charge: run.floors[e.target]?.charge ?? 0 });
  } else {
    e.pos += Math.sign(gap) * travel;
  }
}

function updateFloor(run: Run, level: number, dt: number): void {
  const floor = run.floors[level]!;
  const def = C.FLOORS[floor.kind];
  const targets = targetsFor(run, level);
  const over = isOvercharged(run, level) && targets.length > 0;

  if (over) {
    const before = floor.charge;
    floor.charge = Math.max(0, floor.charge - dt / C.CHARGE_SECONDS);
    if (before > 0 && floor.charge === 0) run.events.push({ type: 'drained', floor: level });
    run.stats.overchargeTime += dt;
  } else if (superFloor(run) !== level) {
    floor.charge = Math.min(1, floor.charge + dt / C.REFILL_SECONDS);
  }

  floor.cooldown = Math.max(0, floor.cooldown - dt * (over ? C.OVERCHARGE_RATE : 1));
  const first = targets[0];
  if (floor.cooldown > 0 || !first) return;
  const stats = floorStats(floor.kind, floor.tier);
  floor.cooldown = 1 / stats.rate;

  const damage = stats.damage * damageScale(level);
  const hits: { enemy: Enemy; damage: number }[] = [{ enemy: first, damage }];
  const reachable = run.enemies.filter(
    (e) => e !== first && e.hp > 0 && e.side === first.side && C.ENEMIES[e.kind].air === C.ENEMIES[first.kind].air);
  if (stats.splash) {
    const radius = stats.splash;
    for (const e of reachable) if (Math.abs(e.dist - first.dist) <= radius) hits.push({ enemy: e, damage });
  }
  if (def.chain) {
    const { reach, falloff } = def.chain;
    const max = stats.chainTargets;
    let from = first;
    let power = damage;
    while (hits.length < max) {
      const next = reachable
        .filter((e) => !hits.some((h) => h.enemy === e) && Math.abs(e.dist - from.dist) <= reach)
        .sort((a, b) => Math.abs(a.dist - from.dist) - Math.abs(b.dist - from.dist) || a.id - b.id)[0];
      if (!next) break;
      power *= falloff;
      hits.push({ enemy: next, damage: power });
      from = next;
    }
  }
  run.events.push({ type: 'shot', floor: level, kind: floor.kind, overcharged: over, targets: hits.map((h) => point(h.enemy)) });
  for (const h of hits) hurt(run, floor, h.enemy, h.damage, def.ignoresArmor ?? false);
  run.enemies = run.enemies.filter((e) => e.hp > 0);
}

function hurt(run: Run, by: Floor, enemy: Enemy, damage: number, ignoresArmor: boolean): void {
  if (enemy.hp <= 0) return; // already dead: never pay twice
  const def = C.ENEMIES[enemy.kind];
  const dealt = ignoresArmor ? damage : Math.max(1, damage - def.armor);
  by.damage += Math.min(enemy.hp, dealt); // overkill does not count
  enemy.hp -= dealt;
  if (enemy.hp > 0) return;
  by.kills++;
  run.gold += def.bounty;
  run.stats.kills++;
  run.events.push({ type: 'kill', kind: enemy.kind, at: point(enemy), bounty: def.bounty });
}

function moveEnemies(run: Run, dt: number): void {
  for (const e of run.enemies) {
    const def = C.ENEMIES[e.kind];
    e.dist -= def.speed * dt;
    if (e.dist > 0) continue;
    run.hp -= def.doorDamage;
    run.stats.leaks++;
    run.stats.leakDamage[e.kind] += def.doorDamage;
    run.events.push({ type: 'leak', kind: e.kind, side: e.side, damage: def.doorDamage });
  }
  run.enemies = run.enemies.filter((e) => e.dist > 0);
}

const point = (e: Enemy): Point => ({ side: e.side, dist: e.dist, air: C.ENEMIES[e.kind].air });
