import { describe, expect, it } from 'vitest';
import * as C from './config.ts';
import type { EnemyKind, FloorKind, Side } from './config.ts';
import { playRun } from './bots.ts';
import { addFloor, createRun, damageScale, floorRange, sendElevator, startWave, step, swapUp, targetsFor } from './sim.ts';
import type { Run } from './sim.ts';

/** A fight with no scheduled spawns. A far-future spawn stops the wave from ending. */
function arena(kinds: FloorKind[], superEnabled = true): Run {
  const run = createRun({ superEnabled });
  run.gold = 10_000;
  for (const k of kinds) expect(addFloor(run, k)).toBe(true);
  startWave(run);
  run.spawnQueue = [{ at: 1e9, kind: 'goon', side: 1 }];
  run.events = [];
  return run;
}
function enemy(run: Run, kind: EnemyKind, dist: number, side: Side = 1, hp = C.ENEMIES[kind].hp) {
  const e = { id: run.nextId++, kind, side, dist, hp };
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
});
