// Simulated players, used to check that riding the elevator actually matters.
import { ENEMIES, FLOORS, STEP, kindsFor } from './config.ts';
import type { Difficulty, FloorKind, Mode } from './config.ts';
import { addFloor, callEarly, canUpgrade, createRun, sellFloor, sellValue, sendElevator, startWave, step, superFloor, swapUp, targetsFor, totalWaves, upgradeCost, upgradeFloor, waveAt } from './sim.ts';
import type { Run } from './sim.ts';

export type Rider = 'none' | 'parked' | 'moving';

/** Picks the floor worth riding to: has charge, has targets, and does useful work. */
export function bestFloor(run: Run): number {
  const here = superFloor(run);
  let best = run.elevator.target;
  let bestScore = 0;
  run.floors.forEach((f, level) => {
    const targets = targetsFor(run, level);
    if (targets.length === 0 || f.charge < (level === here ? 0.01 : 0.3)) return;
    const def = FLOORS[f.kind];
    const hits = def.splash || def.chain ? Math.min(3, targets.length) : 1;
    const armored = ENEMIES[targets[0]!.kind].armor >= 6 && !def.ignoresArmor ? 0.2 : 1;
    const urgency = 1 + (500 - targets[0]!.dist) / 250;
    const travel = 1 + Math.abs(level - run.elevator.pos) * 0.15;
    const score = (def.damage * def.rate * hits * armored * urgency * f.charge ** 0.5) / travel;
    if (score > bestScore) { bestScore = score; best = level; }
  });
  return best;
}

/** Called in each build phase, after the build order has bought what it can. */
export type Trader = (run: Run) => void;

export interface PlayOptions { mode?: Mode; difficulty?: Difficulty; early?: boolean }

export function playRun(build: FloorKind[], rider: Rider, parkedOn = 0, trade?: Trader, opts: PlayOptions = {}): Run {
  return playOn(createRun({ superEnabled: rider !== 'none', mode: opts.mode, difficulty: opts.difficulty }), build, rider, parkedOn, trade, opts.early);
}

/** Plays this run from wherever it is to its end. */
export function playOn(run: Run, build: FloorKind[], rider: Rider, parkedOn = 0, trade?: Trader, early = false): Run {
  const queue = [...build];
  let nextThink = run.stats.fightTime;
  for (let guard = 0; guard < 60 * 60 * 60 && (run.phase === 'build' || run.phase === 'fight'); guard++) {
    if (run.phase === 'build') {
      // Buys in order, skipping a shop that is not on offer yet, and waiting when the next one costs too much.
      for (let at = queue.findIndex((k) => kindsFor(run.mode, run.wave).includes(k)); at >= 0 && addFloor(run, queue[at]!); at = queue.findIndex((k) => kindsFor(run.mode, run.wave).includes(k))) queue.splice(at, 1);
      trade?.(run);
      if (rider === 'parked') sendElevator(run, parkedOn);
      if (!startWave(run)) break;
    }
    // A person does not react every frame: rethink a little over twice a second.
    if (rider === 'moving' && run.stats.fightTime >= nextThink) {
      sendElevator(run, bestFloor(run));
      nextThink = run.stats.fightTime + 0.4;
    }
    // A confident player calls the next wave once the field is nearly empty and the tower is fine.
    if (early && run.enemies.length <= 2 && run.hp >= 12) callEarly(run);
    step(run, STEP);
    run.events.length = 0;
  }
  return run;
}

/** Sell one floor and build another at the same level. False, and no change, if it can't be afforded. */
export function replaceFloor(run: Run, level: number, kind: FloorKind): boolean {
  if (run.gold + sellValue(run, level) < FLOORS[kind].cost || !sellFloor(run, level)) return false;
  addFloor(run, kind);
  for (let i = run.floors.length - 2; i >= level; i--) swapUp(run, i);
  return true;
}

type Role = 'air' | 'armor' | 'crowd';
const ROLE: Record<FloorKind, Role> = { pigeon: 'air', bowling: 'armor', pizza: 'crowd', laundry: 'crowd', freezer: 'crowd', gym: 'crowd' };

/**
 * How many floors of each role the coming wave calls for. Weighs health by speed, since fast enemies
 * leave less time to shoot them, and counts a crowd floor as hitting three enemies at once.
 */
function rolesWanted(run: Run): Record<Role, number> {
  // The largest demand over the coming three waves, not the next wave alone: selling a Pigeon Coop after a wave
  // with no flyers and buying it back a wave later would lose a third of its price each time.
  const load: Record<Role, number> = { air: 0, armor: 0, crowd: 0 };
  for (let w = run.wave; w < Math.min(totalWaves(run), run.wave + 3); w++) {
    const now: Record<Role, number> = { air: 0, armor: 0, crowd: 0 };
    for (const g of waveAt(run, w)!.groups) {
      const e = ENEMIES[g.kind];
      const role = e.air ? 'air' : e.armor > 0 ? 'armor' : 'crowd';
      now[role] += (e.hp * e.speed * g.count) / (role === 'crowd' ? 3 : 1);
    }
    for (const r of Object.keys(now) as Role[]) load[r] = Math.max(load[r], now[r]);
  }
  const present = (Object.keys(load) as Role[]).filter((r) => load[r] > 0);
  const want: Record<Role, number> = { air: 0, armor: 0, crowd: 0 };
  for (const r of present) want[r] = 1;
  for (let i = present.length; i < run.maxFloors; i++) {
    want[present.reduce((a, b) => (load[b] / want[b] > load[a] / want[a] ? b : a))]++;
  }
  return want;
}

/** With a full tower, swaps floors the next wave has too many of for ones it has too few of. */
export const tradeForNextWave: Trader = (run) => {
  if (run.floors.length < run.maxFloors) return;
  const want = rolesWanted(run);
  const have = (r: Role) => run.floors.filter((f) => ROLE[f.kind] === r).length;
  for (let guard = 0; guard < run.maxFloors; guard++) {
    const missing = (Object.keys(want) as Role[]).find((r) => have(r) < want[r]);
    const level = run.floors.findIndex((f) => have(ROLE[f.kind]) > want[ROLE[f.kind]]);
    if (!missing || level < 0) return;
    const pizzas = run.floors.filter((f) => f.kind === 'pizza').length;
    const kind = missing === 'air' ? 'pigeon' : missing === 'armor' ? 'bowling' : pizzas * 2 > have('crowd') ? 'laundry' : 'pizza';
    if (!replaceFloor(run, level, kind)) return;
  }
};

/**
 * Spends spare gold on upgrades once the tower is full, favouring the floors the coming wave leans on,
 * then lower tiers (cheaper), then the lower floor.
 */
export const upgradeWhenFull: Trader = (run) => {
  if (run.floors.length < run.maxFloors) return;
  upgradeBest(run);
};

/** Upgrades whenever it can afford to and the build order has nothing left it could buy. */
export const upgradeSpare: Trader = (run) => upgradeBest(run);

function upgradeBest(run: Run): void {
  const want = rolesWanted(run);
  for (let guard = 0; guard < run.maxFloors * 2; guard++) {
    const level = run.floors
      .map((f, i) => ({ f, i }))
      .filter(({ i }) => canUpgrade(run, i))
      .sort((a, b) => want[ROLE[b.f.kind]] - want[ROLE[a.f.kind]] || a.f.tier - b.f.tier || upgradeCost(run, a.i)! - upgradeCost(run, b.i)! || a.i - b.i)[0]?.i;
    if (level === undefined) return;
    upgradeFloor(run, level);
  }
}

/** Trades for the coming wave, then spends what is left on upgrades. */
export const tradeAndUpgrade: Trader = (run) => { tradeForNextWave(run); upgradeWhenFull(run); };

export const summary = (r: Run) =>
  `${r.phase.padEnd(5)} wave ${r.wave + 1}/${totalWaves(r)} hp ${String(r.hp).padStart(2)} leaks ${String(r.stats.leaks).padStart(2)} ` +
  `kills ${r.stats.kills} gold ${r.gold} rides ${r.stats.rides} overcharge ${Math.round((100 * r.stats.overchargeTime) / r.stats.fightTime)}% time ${Math.round(r.stats.fightTime)}s`;
