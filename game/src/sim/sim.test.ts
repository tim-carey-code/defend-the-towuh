import { describe, expect, it } from 'vitest';
import * as C from './config.ts';
import type { EnemyKind, FloorKind, Side } from './config.ts';
import { playRun, replaceFloor, tradeAndUpgrade, tradeForNextWave, upgradeWhenFull } from './bots.ts';
import {
  addFloor, callEarly, canCallEarly, canSell, canUpgrade, createRun, goldScale, hpScale, neighbourBoost, damageScale, floorRange, floorStats, sellFloor, sellValue, sendElevator, startWave, step, superFloor, swapUp, targetsFor,
  totalPaid, totalWaves, upgradeCost, upgradeFloor, upgradeInfo,
} from './sim.ts';
import type { Run } from './sim.ts';

/** A fight with no scheduled spawns. A far-future spawn stops the wave from ending. */
function arena(kinds: FloorKind[], superEnabled = true, mode: C.Mode = 'classic'): Run {
  const run = createRun({ superEnabled, mode });
  if (mode !== 'classic') run.wave = 8; // far enough along that every shop is on offer
  run.gold = 10_000;
  for (const k of kinds) expect(addFloor(run, k)).toBe(true);
  startWave(run);
  run.spawnQueue = [{ at: 1e9, kind: 'goon', side: 1, wave: 0 }];
  run.events = [];
  return run;
}
function enemy(run: Run, kind: EnemyKind, dist: number, side: Side = 1, hp = C.ENEMIES[kind].hp) {
  const e = { id: run.nextId++, kind, side, dist, hp, maxHp: C.ENEMIES[kind].hp, bounty: C.ENEMIES[kind].bounty, slowFor: 0, slowFactor: 1 };
  run.enemies.push(e);
  return e;
}
const seconds = (run: Run, s: number) => { for (let i = 0; i < Math.round(s / C.STEP); i++) step(run); };

describe('floors', () => {
  it('shoots the enemy with the most progress, whatever order they spawned in', () => {
    const run = arena(['bowling']);
    const far = enemy(run, 'goon', 200, 1, 500);
    const near = enemy(run, 'goon', 120, -1, 500);
    expect(targetsFor(run, 0)).toEqual([near, far]);
    step(run);
    expect(near.hp).toBeLessThan(500);
    expect(far.hp).toBe(500);
  });

  it('gains range and loses damage with height', () => {
    expect(floorRange('pizza', 5)).toBeGreaterThan(floorRange('pizza', 0));
    expect(damageScale(5)).toBeLessThan(damageScale(0));
    expect(damageScale(C.MAX_FLOORS - 1)).toBeGreaterThan(0);
  });

  it('only lets the bowling alley ignore armor', () => {
    const hit = (kind: FloorKind) => {
      const run = arena([kind], false);
      const e = enemy(run, 'mover', 100, 1, 500);
      step(run);
      return 500 - e.hp;
    };
    const scale = damageScale(0);
    expect(hit('bowling')).toBeCloseTo(C.FLOORS.bowling.damage * scale);
    expect(hit('pizza')).toBeCloseTo(C.FLOORS.pizza.damage * scale - C.ENEMIES.mover.armor);
  });

  it('only lets pigeons hit drones, and pigeons hit nothing else', () => {
    for (const kind of C.FLOOR_KINDS) {
      const run = arena([kind], false);
      enemy(run, 'drone', 100);
      enemy(run, 'goon', 100);
      expect(targetsFor(run, 0).map((e) => e.kind)).toEqual([kind === 'pigeon' ? 'drone' : 'goon']);
    }
  });

  it('splashes neighbours on the same side only', () => {
    const run = arena(['pizza'], false);
    const [a, b, outside, otherSide] = [
      enemy(run, 'goon', 100, 1, 500), enemy(run, 'goon', 140, 1, 500),
      enemy(run, 'goon', 190, 1, 500), enemy(run, 'goon', 110, -1, 500)];
    step(run);
    expect([a, b, outside, otherSide].map((e) => e.hp < 500)).toEqual([true, true, false, false]);
  });

  it('chains to at most three enemies, weaker each time', () => {
    const run = arena(['laundry'], false);
    const es = [100, 150, 200, 240].map((d) => enemy(run, 'goon', d, 1, 500));
    step(run);
    const dealt = es.map((e) => 500 - e.hp);
    expect(dealt[0]).toBeGreaterThan(dealt[1]!);
    expect(dealt[1]).toBeGreaterThan(dealt[2]!);
    expect(dealt[2]).toBeGreaterThan(0);
    expect(dealt[3]).toBe(0);
  });
});

describe('elevator and overcharge', () => {
  it('takes the configured time per floor and does not overcharge on the way', () => {
    const run = arena(['bowling', 'bowling', 'bowling']);
    enemy(run, 'mover', 200, 1, 1e6);
    sendElevator(run, 2);
    const full = 2 * C.ELEVATOR_SECONDS_PER_FLOOR;
    seconds(run, full - 0.1);
    expect(run.elevator.pos).toBeLessThan(2);
    expect(run.stats.overchargeTime).toBe(0);
    seconds(run, 0.2);
    expect(run.elevator.pos).toBe(2);
    expect(run.stats.overchargeTime).toBeGreaterThan(0);
  });

  it('drains while firing, then refills only once the Super leaves', () => {
    const run = arena(['bowling', 'pigeon']);
    const e = enemy(run, 'mover', 200, 1, 1e6);
    const floor = run.floors[0]!;
    seconds(run, C.CHARGE_SECONDS / 2);
    expect(floor.charge).toBeCloseTo(0.5, 1);
    e.hp = 0; run.enemies = [];
    seconds(run, 1);
    expect(floor.charge).toBeCloseTo(0.5, 1); // nothing to shoot: no drain, no refill
    sendElevator(run, 1);
    seconds(run, C.REFILL_SECONDS / 2 + 0.2);
    expect(floor.charge).toBe(1);
  });

  it('reports how much charge was left on arrival, and once when it runs out', () => {
    const run = arena(['bowling', 'pigeon']);
    run.floors[1]!.charge = 0.25;
    sendElevator(run, 1);
    seconds(run, C.ELEVATOR_SECONDS_PER_FLOOR + 0.1);
    // The floor kept refilling while the Super travelled there.
    const arrivals = run.events.filter((e) => e.type === 'arrive');
    expect(arrivals).toHaveLength(1);
    expect(arrivals[0]).toMatchObject({ floor: 1 });
    expect((arrivals[0] as { charge: number }).charge).toBeCloseTo(0.25 + C.ELEVATOR_SECONDS_PER_FLOOR / C.REFILL_SECONDS, 2);
    run.events = [];
    sendElevator(run, 0);
    seconds(run, C.ELEVATOR_SECONDS_PER_FLOOR + 0.1);
    enemy(run, 'mover', 200, 1, 1e6);
    seconds(run, C.CHARGE_SECONDS + 2);
    expect(run.events.filter((e) => e.type === 'drained')).toEqual([{ type: 'drained', floor: 0 }]);
  });

  it('fires faster by the overcharge multiplier', () => {
    const shots = (superOn: boolean) => {
      const run = arena(['laundry'], superOn);
      enemy(run, 'mover', 240, 1, 1e6);
      seconds(run, C.CHARGE_SECONDS);
      return run.events.filter((ev) => ev.type === 'shot').length;
    };
    const ratio = shots(true) / shots(false);
    expect(ratio).toBeGreaterThan(C.OVERCHARGE_RATE * 0.8);
    expect(ratio).toBeLessThan(C.OVERCHARGE_RATE * 1.2);
  });
});

describe('run', () => {
  it('pays once per kill, even when two floors hit on the same step', () => {
    const run = arena(['bowling', 'pizza', 'bowling'], false);
    const gold = run.gold;
    enemy(run, 'goon', 100, 1, 1);
    enemy(run, 'goon', 110, 1, 1);
    step(run);
    expect(run.gold - gold).toBe(2 * C.ENEMIES.goon.bounty);
    expect(run.stats.kills).toBe(2);
  });

  it('costs health and pays nothing when an enemy reaches the door', () => {
    const run = arena(['pigeon']);
    const gold = run.gold;
    enemy(run, 'mover', 0.1);
    step(run);
    expect(run.hp).toBe(C.TOWER_HP - C.ENEMIES.mover.doorDamage);
    expect(run.gold).toBe(gold);
    expect(run.enemies).toHaveLength(0);
  });

  it('loses at zero health and then stops', () => {
    const run = arena(['pigeon']);
    run.hp = 1;
    enemy(run, 'goon', 0.1);
    seconds(run, 1);
    expect(run.phase).toBe('lost');
    expect(run.stats.fightTime).toBeLessThan(0.1);
  });

  it('refuses building, swapping and starting at the wrong time or without gold', () => {
    const run = createRun();
    expect(startWave(run)).toBe(false); // no floors yet
    run.gold = C.FLOORS.pizza.cost;
    expect(addFloor(run, 'pizza')).toBe(true);
    expect(addFloor(run, 'pizza')).toBe(false); // broke
    expect(swapUp(run, 0)).toBe(false); // nothing above
    startWave(run);
    run.gold = 1000;
    expect(addFloor(run, 'pizza')).toBe(false); // mid-fight
    const full = arena(Array<FloorKind>(C.MAX_FLOORS).fill('pizza'));
    full.phase = 'build';
    expect(addFloor(full, 'pizza')).toBe(false); // tower is full
  });

  it('shares nothing between runs, so a restart is clean', () => {
    const fresh = JSON.stringify(createRun());
    playRun(['pizza', 'laundry'], 'moving');
    expect(JSON.stringify(createRun())).toBe(fresh);
  });

  it('plays out identically every time', () => {
    const go = () => JSON.stringify(playRun(['pizza', 'laundry', 'bowling', 'pigeon'], 'moving'));
    expect(go()).toBe(go());
  });
});

describe('selling', () => {
  /** A tower in the build phase, its floors already through a fight unless told otherwise. */
  function tower(kinds: FloorKind[], fought = true): Run {
    const run = arena(kinds);
    run.phase = 'build';
    run.enemies = []; run.spawnQueue = [];
    for (const f of run.floors) f.fought = fought;
    return run;
  }
  const kinds = (run: Run) => run.floors.map((f) => f.kind);

  it('pays full price before the first fight, then a fraction in whole dollars', () => {
    for (const kind of C.FLOOR_KINDS) {
      const run = createRun();
      const { cost } = C.FLOORS[kind];
      addFloor(run, kind);
      expect(sellValue(run, 0)).toBe(cost);
      startWave(run);
      const used = sellValue(run, 0);
      expect(used).toBe(Math.floor(cost * C.SELL_REFUND + 1e-9));
      expect(Number.isInteger(used)).toBe(true);
      expect(used).toBeLessThan(cost);
    }
  });

  it('only discounts the floors that fought', () => {
    const run = tower(['pizza']);
    addFloor(run, 'pizza');
    expect(sellValue(run, 0)).toBeLessThan(C.FLOORS.pizza.cost);
    expect(sellValue(run, 1)).toBe(C.FLOORS.pizza.cost);
    swapUp(run, 0); // the discount belongs to the floor, not the level
    expect(sellValue(run, 0)).toBe(C.FLOORS.pizza.cost);
  });

  it('pays the quoted price, removes that floor and drops the ones above', () => {
    const run = tower(['pizza', 'laundry', 'bowling', 'pigeon']);
    const gold = run.gold;
    const price = sellValue(run, 1);
    const [a, , c, d] = run.floors;
    expect(sellFloor(run, 1)).toBe(true);
    expect(run.gold).toBe(gold + price);
    expect(run.floors).toEqual([a, c, d]);
    expect(addFloor(run, 'pizza')).toBe(true);
    expect(kinds(run)).toEqual(['pizza', 'bowling', 'pigeon', 'pizza']);
  });

  it('only works in the build phase and only on floors that exist', () => {
    for (const phase of ['fight', 'won', 'lost'] as const) {
      const run = tower(['pizza', 'laundry']);
      run.phase = phase;
      const before = JSON.stringify(run);
      expect(canSell(run, 0)).toBe(false);
      expect(sellFloor(run, 0)).toBe(false);
      expect(JSON.stringify(run)).toBe(before);
    }
    const run = tower(['pizza', 'laundry']);
    for (const level of [-1, 2, 0.5]) {
      expect(sellValue(run, level)).toBe(0);
      expect(canSell(run, level)).toBe(false);
      expect(sellFloor(run, level)).toBe(false);
    }
    expect(run.floors).toHaveLength(2);
  });

  it('keeps the Super on the same floor when one below is sold', () => {
    const run = tower(['pizza', 'laundry', 'bowling']);
    run.elevator = { pos: 2, target: 2 };
    sellFloor(run, 0);
    expect(run.elevator).toEqual({ pos: 1, target: 1 });
    expect(run.floors[superFloor(run)]!.kind).toBe('bowling');
    sellFloor(run, 0);
    expect(run.elevator).toEqual({ pos: 0, target: 0 });
  });

  it('does not move the Super when a floor above is sold', () => {
    const run = tower(['pizza', 'laundry', 'bowling']);
    run.elevator = { pos: 1, target: 1 };
    sellFloor(run, 2);
    expect(run.elevator).toEqual({ pos: 1, target: 1 });
  });

  it('brings the Super down when the top floor is sold from under it', () => {
    const run = tower(['pizza', 'laundry', 'bowling']);
    run.elevator = { pos: 2, target: 2 };
    sellFloor(run, 2);
    expect(run.elevator).toEqual({ pos: 1, target: 1 });
    expect(superFloor(run)).toBe(1);
  });

  it('keeps the elevator inside the tower whatever is sold, mid-ride or not', () => {
    const n = 4;
    for (let sold = 0; sold < n; sold++) {
      for (let target = 0; target < n; target++) {
        for (let pos = 0; pos <= n - 1; pos += 0.25) {
          const run = tower(['pizza', 'laundry', 'bowling', 'pigeon']);
          run.elevator = { pos, target };
          while (run.floors.length) {
            expect(sellFloor(run, Math.min(sold, run.floors.length - 1))).toBe(true);
            const top = Math.max(0, run.floors.length - 1);
            for (const at of [run.elevator.pos, run.elevator.target]) {
              expect(at).toBeGreaterThanOrEqual(0);
              expect(at).toBeLessThanOrEqual(top);
            }
            expect(Number.isInteger(run.elevator.target)).toBe(true);
          }
          expect(run.elevator).toEqual({ pos: 0, target: 0 });
          expect(superFloor(run)).toBe(-1);
          seconds(run, 1);
          expect(startWave(run)).toBe(false);
          addFloor(run, 'pizza');
          expect(superFloor(run)).toBe(0);
          expect(startWave(run)).toBe(true);
        }
      }
    }
  });

  it('refuses to sell the last floor when nothing could replace it', () => {
    const cheapest = Math.min(...C.FLOOR_KINDS.map((k) => C.FLOORS[k].cost));
    const run = tower(['pigeon']);
    run.gold = cheapest - sellValue(run, 0) - 1;
    const before = JSON.stringify(run);
    expect(canSell(run, 0)).toBe(false);
    expect(sellFloor(run, 0)).toBe(false);
    expect(JSON.stringify(run)).toBe(before);
    run.gold++;
    expect(sellFloor(run, 0)).toBe(true);
    expect(C.FLOOR_KINDS.some((k) => addFloor(run, k))).toBe(true);
    expect(startWave(run)).toBe(true);

    const two = tower(['pigeon', 'pigeon']);
    two.gold = 0;
    expect(canSell(two, 0)).toBe(true); // one floor is still enough to start a wave
  });

  it('never makes gold out of buying and selling', () => {
    for (const kind of C.FLOOR_KINDS) {
      const run = tower(['pizza']);
      const start = run.gold;
      for (let i = 0; i < 5; i++) { addFloor(run, kind); sellFloor(run, 1); }
      expect(run.gold).toBe(start); // a misclick costs nothing
      for (let i = 0; i < 5; i++) {
        const gold = run.gold;
        addFloor(run, kind);
        run.floors[1]!.fought = true;
        sellFloor(run, 1);
        expect(run.gold).toBeLessThan(gold);
      }
    }
  });

  it('rebuilds at the same level, or changes nothing when it is too dear', () => {
    const run = tower(['pizza', 'laundry', 'pigeon']);
    run.gold = C.FLOORS.bowling.cost - sellValue(run, 0) - 1;
    expect(replaceFloor(run, 0, 'bowling')).toBe(false);
    expect(kinds(run)).toEqual(['pizza', 'laundry', 'pigeon']);
    run.gold++;
    expect(replaceFloor(run, 0, 'bowling')).toBe(true);
    expect(kinds(run)).toEqual(['bowling', 'laundry', 'pigeon']);
    expect(run.gold).toBe(0);
  });

  it('lets a full tower turn spare gold into a better final wave', () => {
    const build: FloorKind[] = ['bowling', 'pizza', 'pigeon', 'laundry', 'laundry', 'bowling'];
    const traded = playRun(build, 'moving', 0, tradeForNextWave);
    expect(traded.phase).toBe('won');
    expect(traded.hp).toBeGreaterThan(playRun(build, 'moving').hp);
  });
});

describe('upgrades', () => {
  /** A build phase with the floors bought and plenty of gold. */
  function shop(kinds: FloorKind[], fought = false): Run {
    const run = arena(kinds);
    run.phase = 'build';
    run.enemies = []; run.spawnQueue = [];
    for (const f of run.floors) f.fought = fought;
    return run;
  }
  const price = (kind: FloorKind, tier: number) => Math.round(C.FLOORS[kind].cost * C.UPGRADE_COST_SHARE[tier]!);

  it('costs a share of the floor price, dearer the second time, and none past the top', () => {
    const run = shop(['pizza', 'bowling']);
    expect(upgradeCost(run, 0)).toBe(price('pizza', 0));
    expect(upgradeCost(run, 1)).toBe(price('bowling', 0));
    expect(price('pizza', 1)).toBeGreaterThan(price('pizza', 0));
    for (let tier = 1; tier <= C.MAX_TIER; tier++) {
      const before = run.gold;
      expect(upgradeFloor(run, 0)).toBe(true);
      expect(before - run.gold).toBe(price('pizza', tier - 1));
      expect(run.floors[0]!.tier).toBe(tier);
    }
    expect(upgradeCost(run, 0)).toBeNull();
    expect(canUpgrade(run, 0)).toBe(false);
    const gold = run.gold;
    expect(upgradeFloor(run, 0)).toBe(false);
    expect(run.gold).toBe(gold);
    expect(run.floors[0]!.tier).toBe(C.MAX_TIER);
  });

  it('starts every floor at tier 0, and refuses when there is no floor, no gold or no build phase', () => {
    const run = shop(['pigeon']);
    expect(run.floors[0]!.tier).toBe(0);
    for (const level of [-1, 1, 0.5]) {
      expect(upgradeCost(run, level)).toBeNull();
      expect(canUpgrade(run, level)).toBe(false);
      expect(upgradeFloor(run, level)).toBe(false);
    }
    run.gold = price('pigeon', 0) - 1;
    expect(canUpgrade(run, 0)).toBe(false);
    expect(upgradeFloor(run, 0)).toBe(false);
    run.gold++;
    expect(canUpgrade(run, 0)).toBe(true);
    for (const phase of ['fight', 'won', 'lost'] as const) {
      const other = shop(['pigeon']);
      other.phase = phase;
      const before = JSON.stringify(other);
      expect(canUpgrade(other, 0)).toBe(false);
      expect(upgradeFloor(other, 0)).toBe(false);
      expect(JSON.stringify(other)).toBe(before);
    }
  });

  it('gives each kind its own improvement, plus the same small damage bump', () => {
    const base = (k: FloorKind) => floorStats(k, 0);
    const bump = (t: number) => 1 + C.UPGRADE_DAMAGE_BONUS * t;
    for (const k of C.FLOOR_KINDS) expect(base(k).damage).toBe(C.FLOORS[k].damage);
    expect(base('pizza').splash).toBe(C.FLOORS.pizza.splash);
    expect(floorStats('pizza', 2).splash).toBeGreaterThan(floorStats('pizza', 1).splash);
    expect(floorStats('pizza', 1).splash).toBeGreaterThan(base('pizza').splash);
    expect(floorStats('pizza', 2).rate).toBe(C.FLOORS.pizza.rate);
    expect(floorStats('pizza', 2).damage).toBeCloseTo(C.FLOORS.pizza.damage * bump(2));
    expect(floorStats('laundry', 1).chainTargets).toBe(C.FLOORS.laundry.chain!.targets + 1);
    expect(floorStats('laundry', 2).chainTargets).toBe(C.FLOORS.laundry.chain!.targets + 2);
    expect(floorStats('laundry', 2).splash).toBe(0);
    expect(floorStats('bowling', 2).damage).toBeGreaterThan(C.FLOORS.bowling.damage * bump(2));
    expect(floorStats('bowling', 2).rate).toBe(C.FLOORS.bowling.rate);
    expect(floorStats('pigeon', 2).rate).toBeGreaterThan(floorStats('pigeon', 1).rate);
    expect(floorStats('pigeon', 2).damage).toBeCloseTo(C.FLOORS.pigeon.damage * bump(2));
    expect(floorStats('pizza', 99)).toEqual(floorStats('pizza', 3)); // never reads past the table
  });

  it('really splashes wider and chains further once upgraded', () => {
    const splashHits = (tier: number) => {
      const run = arena(['pizza'], false);
      run.floors[0]!.tier = tier;
      const es = [100, 160, 175].map((d) => enemy(run, 'goon', d, 1, 500));
      step(run);
      return es.filter((e) => e.hp < 500).length;
    };
    expect(splashHits(0)).toBe(1 + 1); // 60 reaches the second, not the one 75 further out
    expect(splashHits(1)).toBe(3);     // 80 reaches it
    const chainHits = (tier: number) => {
      const run = arena(['laundry'], false);
      run.floors[0]!.tier = tier;
      const es = [100, 150, 200, 250, 300].map((d) => enemy(run, 'goon', d, 1, 500));
      step(run);
      return es.filter((e) => e.hp < 500).length;
    };
    expect([chainHits(0), chainHits(1), chainHits(2)]).toEqual([3, 4, 5]);
  });

  it('shoots harder or faster once upgraded', () => {
    const dealt = (kind: FloorKind, tier: number, target: EnemyKind) => {
      const run = arena([kind], false);
      run.floors[0]!.tier = tier;
      const e = enemy(run, target, 100, 1, 1e6);
      step(run);
      return 1e6 - e.hp;
    };
    expect(dealt('bowling', 2, 'goon')).toBeGreaterThan(dealt('bowling', 0, 'goon'));
    const shots = (tier: number) => {
      const run = arena(['pigeon'], false);
      run.floors[0]!.tier = tier;
      enemy(run, 'drone', 200, 1, 1e6);
      seconds(run, 20);
      return run.events.filter((ev) => ev.type === 'shot').length;
    };
    expect(shots(2) / shots(0)).toBeGreaterThan(1.2);
  });

  it('keeps the height tradeoff: damage still falls with height, range does not change', () => {
    const run = arena(['pizza', 'pizza', 'pizza'], false);
    for (const f of run.floors) f.tier = 2;
    const stats = floorStats('pizza', 2);
    const e = enemy(run, 'goon', 100, 1, 1e6);
    const hits: number[] = [];
    for (let level = 0; level < 3; level++) {
      const before = e.hp;
      run.floors.forEach((f, i) => { f.cooldown = i === level ? 0 : 99; });
      step(run);
      hits.push(before - e.hp);
      expect(hits[level]).toBeCloseTo(stats.damage * damageScale(level));
    }
    expect(hits[0]).toBeGreaterThan(hits[2]!);
    // An upgrade does not touch range: only height does.
    expect(floorRange('pizza', 0)).toBe(C.FLOORS.pizza.range);
    expect(targetsFor(run, 2).length).toBe(1);
  });

  it('stacks with overcharge as a multiplier, without changing how fast charge drains', () => {
    const run = arena(['pigeon', 'bowling']);
    run.floors[0]!.tier = 2;
    enemy(run, 'drone', 200, 1, 1e6);
    seconds(run, C.CHARGE_SECONDS / 2);
    expect(run.floors[0]!.charge).toBeCloseTo(0.5, 1);
    const shots = run.events.filter((ev) => ev.type === 'shot').length;
    const plain = (C.CHARGE_SECONDS / 2) * C.FLOORS.pigeon.rate;
    const expected = plain * floorStats('pigeon', 2).rate / C.FLOORS.pigeon.rate * C.OVERCHARGE_RATE;
    expect(shots).toBeGreaterThan(expected * 0.85);
    expect(shots).toBeLessThan(expected * 1.15);
  });

  it('keeps tiers through swaps and drops them to a floor that moves down after a sale', () => {
    const run = shop(['pizza', 'laundry', 'bowling'], true);
    upgradeFloor(run, 0);
    upgradeFloor(run, 0);
    upgradeFloor(run, 2);
    const [a, b, c] = run.floors;
    swapUp(run, 0);
    expect(run.floors.map((f) => f.tier)).toEqual([0, 2, 1]);
    expect(run.floors).toEqual([b, a, c]);
    sellFloor(run, 0);
    expect(run.floors.map((f) => [f.kind, f.tier])).toEqual([['pizza', 2], ['bowling', 1]]);
  });

  it('sells for the whole price paid, upgrades included, and only a fraction after a fight', () => {
    for (const kind of C.FLOOR_KINDS) {
      const run = shop([kind]);
      const paid = [C.FLOORS[kind].cost];
      upgradeFloor(run, 0); paid.push(paid[0]! + price(kind, 0));
      upgradeFloor(run, 0); paid.push(paid[1]! + price(kind, 1));
      expect(totalPaid(run.floors[0]!)).toBe(paid[2]);
      expect(sellValue(run, 0)).toBe(paid[2]); // never fought: full price
      run.floors[0]!.fought = true;
      expect(sellValue(run, 0)).toBe(Math.floor(paid[2]! * C.SELL_REFUND + 1e-9));
      expect(Number.isInteger(sellValue(run, 0))).toBe(true);
    }
  });

  it('never makes gold out of building, upgrading and selling', () => {
    for (const kind of C.FLOOR_KINDS) {
      for (const fought of [false, true]) {
        const run = shop(['pizza']);
        const start = run.gold;
        addFloor(run, kind);
        upgradeFloor(run, 1); upgradeFloor(run, 1);
        run.floors[1]!.fought = fought;
        sellFloor(run, 1);
        if (fought) expect(run.gold).toBeLessThan(start);
        else expect(run.gold).toBe(start);
      }
    }
  });

  it('loses the upgrades when a floor is swapped for another kind, and wins them back only at the refund rate', () => {
    const run = shop(['pizza', 'laundry'], true);
    upgradeFloor(run, 0);
    expect(totalPaid(run.floors[0]!)).toBeGreaterThan(C.FLOORS.pizza.cost);
    run.gold = C.FLOORS.bowling.cost - sellValue(run, 0);
    expect(replaceFloor(run, 0, 'bowling')).toBe(true);
    expect(run.floors[0]!.kind).toBe('bowling');
    expect(run.floors[0]!.tier).toBe(0);
    expect(run.gold).toBe(0);
  });

  it('describes every step for the button', () => {
    for (const kind of C.FLOOR_KINDS) {
      for (let tier = 1; tier <= C.MAX_TIER; tier++) {
        const { label, blurb } = upgradeInfo(kind, tier);
        expect(label.length).toBeGreaterThan(0);
        expect(blurb.length).toBeGreaterThan(0);
      }
    }
    expect(upgradeInfo('laundry', 1).label).toBe('+1 chain target');
  });

  it('is a gold sink: the upgrading bot spends spare gold and a full tower ends with less left', () => {
    const build: FloorKind[] = ['bowling', 'pizza', 'pigeon', 'laundry', 'laundry', 'bowling'];
    const upgraded = playRun(build, 'moving', 0, upgradeWhenFull);
    const plain = playRun(build, 'moving');
    expect(upgraded.phase).toBe('won');
    expect(upgraded.floors.reduce((t, f) => t + f.tier, 0)).toBeGreaterThanOrEqual(3);
    expect(upgraded.gold).toBeLessThan(plain.gold);
    expect(upgraded.hp).toBeGreaterThanOrEqual(plain.hp);
  });

  it('plays out identically every time with the upgrading bots too', () => {
    const go = () => JSON.stringify(playRun(['pizza', 'laundry', 'bowling', 'pigeon', 'pizza', 'laundry'], 'moving', 0, tradeAndUpgrade));
    expect(go()).toBe(go());
  });
});

describe('per-floor totals', () => {
  it('count only health removed, and add up to everything stopped', () => {
    const run = arena(['bowling']);
    enemy(run, 'goon', 100, 1, 5); // far less health than one hit
    step(run);
    expect([run.floors[0]!.damage, run.floors[0]!.kills]).toEqual([5, 1]);
    const armored = arena(['laundry']);
    const mover = enemy(armored, 'mover', 100);
    step(armored);
    expect(armored.floors[0]!.damage).toBeCloseTo(C.ENEMIES.mover.hp - mover.hp);
    const whole = playRun(['pizza', 'laundry', 'bowling', 'pigeon', 'pizza', 'laundry'], 'moving');
    expect(whole.floors.reduce((n, f) => n + f.kills, 0)).toBe(whole.stats.kills);
  });
});

describe('does riding matter?', () => {
  const score = (r: Run) => r.wave * 1000 + r.stats.kills + r.hp;
  const builds: FloorKind[][] = [
    ['pizza', 'laundry', 'bowling', 'pigeon', 'pizza', 'laundry'],
    ['laundry', 'pizza', 'bowling', 'pigeon', 'bowling', 'pigeon'],
    ['bowling', 'pizza', 'pigeon', 'laundry', 'laundry', 'bowling'],
  ];
  it.each(builds.map((b) => [b.join(' > '), b] as const))('moving beats parking and never riding: %s', (_, build) => {
    const moving = playRun(build, 'moving');
    expect(moving.phase).toBe('won');
    expect(score(moving)).toBeGreaterThan(score(playRun(build, 'none')));
    for (let i = 0; i < 4; i++) expect(score(moving)).toBeGreaterThan(score(playRun(build, 'parked', i)));
  });
  it.each(builds.map((b) => [b.join(' > '), b] as const))('still holds with upgrades bought: %s', (_, build) => {
    for (const trader of [upgradeWhenFull, tradeAndUpgrade]) {
      const moving = playRun(build, 'moving', 0, trader);
      expect(moving.phase).toBe('won');
      expect(score(moving)).toBeGreaterThan(score(playRun(build, 'none', 0, trader)));
      // A very strong build can win flawlessly from one parked floor, so riding may only tie there; the balance gate
      // (scripts/balance.mjs) checks that riding wins by a wide margin across hundreds of builds.
      for (let i = 0; i < 4; i++) expect(score(moving)).toBeGreaterThanOrEqual(score(playRun(build, 'parked', i, trader)));
    }
  });
});

describe('campaign, endless and difficulty', () => {
  const bossWaves = (waves: C.Wave[]) => waves.map((w, i) => (w.groups.some((g) => C.ENEMIES[g.kind].boss) ? i + 1 : 0)).filter(Boolean);

  it('leaves the classic game alone: five waves, six floors, normal health', () => {
    const run = createRun();
    expect([run.mode, totalWaves(run), run.maxFloors, hpScale(run)]).toEqual(['classic', 5, 6, 1]);
  });
  it('has fifteen waves with a boss on the fifth, tenth and fifteenth, and only then', () => {
    expect(C.CAMPAIGN).toHaveLength(15);
    expect(bossWaves(C.CAMPAIGN)).toEqual([5, 10, 15]);
    for (const i of [4, 9, 14]) expect(C.CAMPAIGN[i]!.warn).toMatch(/^Boss/);
  });
  it('grows the tower from six floors to nine, one step at a time', () => {
    expect([0, 4, 5, 8, 9, 11, 12, 14].map((w) => C.floorCap('campaign', w))).toEqual([6, 6, 7, 7, 8, 8, 9, 9]);
    const run = createRun({ mode: 'campaign' });
    run.gold = 100_000;
    for (let i = 0; i < 9; i++) addFloor(run, 'pizza');
    expect(run.floors).toHaveLength(6);
    run.wave = 5; run.maxFloors = C.floorCap('campaign', 5);
    expect(addFloor(run, 'pizza')).toBe(true);
    expect(addFloor(run, 'pizza')).toBe(false);
  });
  it('raises the cap when a wave is cleared, not only when it is called early', () => {
    const run = createRun({ mode: 'campaign' });
    run.gold = 1000; addFloor(run, 'pizza');
    run.wave = 4; startWave(run); run.spawnQueue = []; run.enemies = [];
    step(run);
    expect([run.wave, run.maxFloors, run.phase]).toEqual([5, 7, 'build']);
  });
  it('wins a campaign only after wave fifteen, and never wins endless', () => {
    const last = createRun({ mode: 'campaign' });
    last.gold = 1000; addFloor(last, 'pizza');
    last.wave = 14; startWave(last); last.spawnQueue = []; last.enemies = [];
    step(last);
    expect(last.phase).toBe('won');
    const endless = createRun({ mode: 'endless' });
    endless.gold = 1000; addFloor(endless, 'pizza');
    endless.wave = 14; startWave(endless); endless.spawnQueue = []; endless.enemies = [];
    step(endless);
    expect([endless.phase, endless.wave]).toEqual(['build', 15]);
  });

  it('lets a scrapper heal, up to its full health and no further', () => {
    const run = arena(['pizza']);
    const s = enemy(run, 'scrapper', 400, 1, 20);
    seconds(run, 1);
    expect(s.hp).toBeGreaterThan(25);
    seconds(run, 30);
    expect(s.hp).toBeLessThanOrEqual(s.maxHp);
  });
  it('scales health and gold with the difficulty', () => {
    const run = createRun({ difficulty: 'hard' });
    run.gold = 1000; addFloor(run, 'pizza'); startWave(run);
    run.spawnQueue = [{ at: 0, kind: 'goon', side: 1, wave: 0 }];
    step(run);
    const e = run.enemies[0]!;
    const { hp, gold } = C.DIFFICULTY.hard;
    expect([e.maxHp, e.bounty]).toEqual([Math.round(38 * hp), Math.round(4 * gold * C.MODE_GOLD.classic)]);
    // A goon's bounty rounds the same on both difficulties, so the scale itself is checked too.
    expect(goldScale(run, 0)).toBeCloseTo(gold * C.MODE_GOLD.classic);
    expect(goldScale(run, 0)).toBeLessThan(goldScale(createRun({ difficulty: 'normal' }), 0));
    expect(hp).toBeGreaterThan(1);
    expect(gold).toBeLessThanOrEqual(1);
  });
  it('pays a kill the bounty it was spawned with', () => {
    const run = arena(['pizza']);
    const e = enemy(run, 'goon', 100, 1, 1);
    e.bounty = 17;
    const before = run.gold;
    seconds(run, 1);
    expect(run.gold - before).toBe(17);
  });

  it('makes endless waves the same way every time, bigger each lap, with a boss that multiplies', () => {
    expect(C.endlessWave(3)).toEqual(C.endlessWave(3));
    expect(C.endlessWave(4).groups[0]).toMatchObject({ kind: 'landlord', count: 1 });
    expect(C.endlessWave(19).groups[0]).toMatchObject({ kind: 'landlord', count: 2 });
    const count = (w: C.Wave) => w.groups.reduce((t, g) => t + g.count, 0);
    expect(count(C.endlessWave(15 + 6))).toBeGreaterThan(count(C.endlessWave(6)));
    const run = createRun({ mode: 'endless' });
    expect(hpScale(run, 14)).toBe(1);
    expect(hpScale(run, 24)).toBeCloseTo(1.06 ** 10);
    expect(goldScale(run, 24)).toBeLessThan(hpScale(run, 24) * C.MODE_GOLD.endless);
  });

  describe('calling the next wave early', () => {
    const ready = () => {
      const run = createRun({ mode: 'campaign' });
      run.gold = 1000; addFloor(run, 'pizza'); startWave(run);
      run.spawnQueue = []; enemy(run, 'goon', 400);
      return run;
    };
    it('needs every enemy spawned, one still walking, and a wave left', () => {
      const run = ready();
      expect(canCallEarly(run)).toBe(true);
      run.spawnQueue = [{ at: 99, kind: 'goon', side: 1, wave: 0 }];
      expect(canCallEarly(run)).toBe(false);
      run.spawnQueue = []; run.enemies = [];
      expect(canCallEarly(run)).toBe(false);
      const last = ready(); last.wave = 14;
      expect(canCallEarly(last)).toBe(false);
      const wrongPhase = ready(); wrongPhase.phase = 'build';
      expect(callEarly(wrongPhase)).toBe(false);
    });
    it('is never allowed in the classic game', () => {
      const run = ready(); run.mode = 'classic';
      expect(canCallEarly(run)).toBe(false);
      expect(callEarly(run)).toBe(false);
    });
    it('keeps the health a campaign run ends on: no repair after the last wave', () => {
      const run = createRun({ mode: 'campaign' });
      run.wave = 14; run.hp = 5; addFloor(run, 'pizza'); run.gold = 1000; startWave(run);
      run.spawnQueue = []; run.enemies = []; run.events = [];
      step(run, 0.1);
      expect(run.phase).toBe('won');
      expect(run.hp).toBe(5);
      expect(run.events.some((e) => e.type === 'repaired')).toBe(false);
    });
    it('pays the boss repair only once the boss is dead, and says that a wave was called', () => {
      const alive = createRun({ mode: 'campaign' });
      alive.wave = 4; alive.gold = 1000; alive.hp = 10; addFloor(alive, 'pizza'); startWave(alive);
      alive.spawnQueue = []; enemy(alive, 'landlord', 400);
      expect(callEarly(alive)).toBe(true);
      expect(alive.hp).toBe(10 + C.REPAIR.campaign.wave); // no boss repair: the Landlord is still out there
      expect(alive.events.at(-1)).toEqual({ type: 'called' });
      const dead = createRun({ mode: 'campaign' });
      dead.wave = 4; dead.gold = 1000; dead.hp = 10; addFloor(dead, 'pizza'); startWave(dead);
      dead.spawnQueue = []; enemy(dead, 'goon', 400);
      expect(callEarly(dead)).toBe(true);
      expect(dead.hp).toBe(10 + C.REPAIR.campaign.wave + C.REPAIR.campaign.boss); // the wave's boss is gone
    });
    it('owes the boss repair until the boss dies, and says every repair', () => {
      const run = createRun({ mode: 'campaign' });
      run.wave = 4; run.gold = 1000; run.hp = 10; addFloor(run, 'pizza'); startWave(run);
      run.spawnQueue = []; enemy(run, 'landlord', 400);
      callEarly(run);
      expect(run.bossRepairOwed).toBe(C.REPAIR.campaign.boss);
      expect(run.events.filter((e) => e.type === 'repaired')).toEqual([{ type: 'repaired', amount: C.REPAIR.campaign.wave }]);
      run.events = [];
      run.enemies = run.enemies.filter((e) => e.kind !== 'landlord');
      step(run, 0.1);
      expect(run.bossRepairOwed).toBe(0);
      expect(run.hp).toBe(10 + C.REPAIR.campaign.wave + C.REPAIR.campaign.boss);
      expect(run.events).toContainEqual({ type: 'repaired', amount: C.REPAIR.campaign.boss });
    });
    it('does not pay the owed repair to a tower that the boss has just brought down', () => {
      const run = createRun({ mode: 'campaign' });
      run.wave = 4; run.gold = 1000; run.hp = 4; addFloor(run, 'pizza'); startWave(run);
      run.spawnQueue = []; enemy(run, 'landlord', 400);
      callEarly(run);
      run.spawnQueue = [];
      run.enemies.find((e) => e.kind === 'landlord')!.dist = 0.01;
      step(run, 0.1);
      expect(run.phase).toBe('lost');
      expect(run.hp).toBe(0);
    });
    it('pays the clear bonus and the early bonus, and queues the next wave behind the one in progress', () => {
      const run = ready();
      run.waveTime = 30;
      const gold = run.gold;
      expect(callEarly(run)).toBe(true);
      expect(run.gold - gold).toBe(Math.round(C.CAMPAIGN[0]!.clearBonus * C.MODE_GOLD.campaign) + Math.round(C.EARLY_CALL_BONUS * C.MODE_GOLD.campaign));
      expect(run.wave).toBe(1);
      expect(run.stats.earlyCalls).toBe(1);
      expect(run.spawnQueue[0]!.at).toBeGreaterThanOrEqual(30);
      expect(run.spawnQueue.every((s) => s.wave === 1)).toBe(true);
      expect(run.spawnQueue.length).toBe(C.CAMPAIGN[1]!.groups.reduce((t, g) => t + g.count, 0));
      expect(canCallEarly(run)).toBe(false);
    });
    it('counts a call made inside a called wave as chained, and forgets the call once the shop opens', () => {
      const run = ready();
      callEarly(run);
      expect(run.calledEarly).toBe(true);
      run.spawnQueue = [];
      expect(callEarly(run)).toBe(true);
      expect(run.stats).toMatchObject({ earlyCalls: 2, chainedCalls: 1 });
      run.spawnQueue = []; run.enemies = [];
      step(run);
      expect(run.phase).toBe('build');
      expect(run.calledEarly).toBe(false);
    });
  });
});

describe('the two campaign shops: Cold Storage and Gym', () => {
  const campaign = (wave: number) => { const run = createRun({ mode: 'campaign' }); run.wave = wave; run.gold = 10_000; run.maxFloors = 9; return run; };
  it('are never in the classic game, and arrive in the campaign on their wave', () => {
    expect(C.kindsFor('classic', 99)).toEqual(C.FLOOR_KINDS);
    expect(C.kindsFor('campaign', 4)).toEqual(C.FLOOR_KINDS);
    expect(C.kindsFor('campaign', 5)).toContain('freezer');
    expect(C.kindsFor('campaign', 7)).not.toContain('gym');
    expect(C.kindsFor('campaign', 8)).toContain('gym');
    const classic = createRun(); classic.gold = 10_000;
    expect(addFloor(classic, 'freezer')).toBe(false);
    expect(addFloor(campaign(4), 'freezer')).toBe(false);
    expect(addFloor(campaign(5), 'freezer')).toBe(true);
    expect(addFloor(campaign(7), 'gym')).toBe(false);
    expect(addFloor(campaign(8), 'gym')).toBe(true);
  });
  it('slow what the freezer hits, then let it go, and slow a boss half as much', () => {
    const run = arena(['freezer'], true, 'campaign');
    const goon = enemy(run, 'goon', 200, 1, 1000);
    run.floors[0]!.cooldown = 0;
    step(run);
    expect(goon.slowFactor).toBe(0.5);
    const bossRun = arena(['freezer'], true, 'campaign');
    const boss = enemy(bossRun, 'landlord', 200, 1, 100_000);
    bossRun.floors[0]!.cooldown = 0;
    step(bossRun);
    expect(boss.slowFactor).toBe(0.75);
    const before = goon.dist;
    run.floors[0]!.cooldown = 1e9; // stop shooting, watch it walk slowly, then recover
    step(run);
    expect(before - goon.dist).toBeCloseTo(C.ENEMIES.goon.speed * 0.5 * C.STEP, 5);
    seconds(run, 3);
    expect(goon.slowFactor).toBe(1);
  });
  it('make the Gym neighbours fire faster, doubled with the Super on it, and the Gym itself never shoots', () => {
    const run = arena(['pizza', 'gym', 'laundry', 'pizza'], true, 'campaign');
    expect(targetsFor(run, 1)).toEqual([]);
    expect(neighbourBoost(run, 0)).toBeCloseTo(1.3);
    expect(neighbourBoost(run, 2)).toBeCloseTo(1.3);
    expect(neighbourBoost(run, 3)).toBe(1); // not next to it
    enemy(run, 'goon', 300, 1, 1e6);
    sendElevator(run, 1); seconds(run, 1);
    expect(neighbourBoost(run, 0)).toBeCloseTo(1.6);
    expect(run.floors[1]!.charge).toBeLessThan(1); // the Super spends the Gym's charge while enemies are about
    expect(run.floors[1]!.damage).toBe(0);
    const upgraded = arena(['pizza', 'gym'], true, 'campaign');
    upgraded.floors[1]!.tier = 3;
    expect(neighbourBoost(upgraded, 0)).toBeCloseTo(1 + 0.3 + 0.08 + 0.08 + 0.1);
  });
  it('have upgrades for all three tiers', () => {
    for (const kind of ['freezer', 'gym'] as const) expect(C.UPGRADES[kind]).toHaveLength(3);
    expect(floorStats('freezer', 3).slowFactor).toBeCloseTo(0.5 - 0.24);
    expect(floorStats('freezer', 3).damage).toBeGreaterThan(floorStats('freezer', 0).damage);
  });
});
