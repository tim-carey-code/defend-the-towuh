import { describe, expect, it } from 'vitest';
import { addFloor, callEarly, createRun, sellFloor, sendElevator, startWave, step, waveAt } from '../sim/sim.ts';
import { canBuildMore, shopsFor, Tips } from './tips.ts';

describe('canBuildMore, which decides whether the start tip suggests another shop', () => {
  it('needs gold for the cheapest shop and a free floor', () => {
    const run = createRun();
    expect(canBuildMore(run)).toBe(true);
    run.gold = 79;
    expect(canBuildMore(run)).toBe(false);
    run.gold = 80;
    expect(canBuildMore(run)).toBe(true);
    for (let i = 0; i < 6; i++) run.floors.push({ id: i, kind: 'pizza', charge: 1, cooldown: 0, tier: 0, damage: 0, kills: 0, fought: false });
    run.gold = 999;
    expect(canBuildMore(run)).toBe(false);
  });
});

describe('first-run tips', () => {
  it('follow the player through building, starting, riding and managing, once each', () => {
    const tips = new Tips(null);
    const run = createRun();
    expect(tips.next(run, false)).toBe('build');
    addFloor(run, 'pizza'); addFloor(run, 'laundry');
    expect(tips.next(run, false)).toBe('start');
    startWave(run);
    expect(tips.next(run, false)).toBe('ride');
    sendElevator(run, 1);
    expect(tips.next(run, false)).toBeNull();
    run.phase = 'build'; run.wave = 1;
    expect(tips.next(run, false)).toBe('manage');
    expect(tips.next(run, true)).toBeNull();
    expect(tips.next(createRun(), false)).toBeNull();
  });
  it('can be skipped, brought back, and started from a saved or junk value', () => {
    const tips = new Tips(null);
    tips.skip();
    expect(tips.next(createRun(), false)).toBeNull();
    tips.reset();
    expect(tips.next(createRun(), false)).toBe('build');
    expect(new Tips('build,start').next(createRun(), false)).toBeNull();
    expect(new Tips('banana').next(createRun(), false)).toBe('build');
  });

  it.each([['mover', 'bowling', 2], ['drone', 'pigeon', 3]] as const)('warns about a %s until there is a %s floor', (enemy, shop, wave) => {
    const tips = new Tips(null);
    const run = createRun();
    run.gold = 9999;
    addFloor(run, 'pizza');
    if (enemy === 'drone') addFloor(run, 'bowling');
    run.wave = wave - 1;
    expect(tips.next(run, false)).toBe('manage'); // not a wave early
    run.wave = wave;
    expect(tips.next(run, false)).toBe(enemy); // ahead of manage
    expect(shopsFor(enemy, run)).toEqual([shop]);
    addFloor(run, shop);
    expect(tips.next(run, false)).toBe('manage');
  });

  it('follows the waves that are really coming, in endless mode too', () => {
    const run = createRun({ mode: 'endless' });
    run.gold = 9999;
    addFloor(run, 'pizza');
    let i = 6; // past the five classic waves, where the classic list has nothing
    while (!waveAt(run, i)!.groups.some((g) => g.kind === 'mover')) i++;
    run.wave = i;
    expect(new Tips(null).next(run, true)).toBe('mover');
  });

  it('warns about an enemy once, and only when the shop was missing', () => {
    const tips = new Tips(null);
    const run = createRun();
    run.gold = 9999;
    addFloor(run, 'pizza');
    run.wave = 2;
    expect(tips.next(run, true)).toBe('mover');
    startWave(run);
    tips.next(run, false);
    run.phase = 'build';
    expect(tips.next(run, false)).toBeNull();
    const ready = new Tips(null);
    addFloor(run, 'bowling');
    ready.next(run, true);
    startWave(run);
    ready.next(run, false);
    run.phase = 'build';
    run.floors.pop();
    expect(ready.next(run, false)).toBe('mover');
  });

  it('skips and resets enemy warnings with the rest', () => {
    const tips = new Tips(null);
    const run = createRun();
    addFloor(run, 'pizza');
    for (const [wave, enemy] of [[2, 'mover'], [3, 'drone']] as const) {
      run.wave = wave;
      tips.skip();
      expect(tips.next(run, false)).toBeNull();
      tips.reset();
      if (enemy === 'drone') { run.gold = 9999; addFloor(run, 'bowling'); }
      expect(tips.next(run, false)).toBe(enemy);
    }
  });

  it('waits for the next run when brought back mid-run, instead of ticking itself off again', () => {
    const tips = new Tips(null);
    const run = createRun();
    addFloor(run, 'pizza'); startWave(run); sendElevator(run, 0);
    tips.next(run, true);
    expect(tips.reset(run)).toBe(false);
    expect(tips.next(run, false)).toBeNull();
    expect(tips.next(createRun(), false)).toBe('build');
    expect(new Tips(null).reset(createRun())).toBe(true);
  });

  it.each(['pizza', 'laundry', 'bowling'] as const)('asks for a second shop after a lone %s, once', (kind) => {
    const tips = new Tips(null);
    const run = createRun();
    addFloor(run, kind);
    expect(tips.next(run, false)).toBe('second');
    expect(shopsFor('second', run)).toEqual(['pizza', 'laundry', 'bowling'].filter((k) => k !== 'bowling' || run.gold >= 110));
    addFloor(run, 'laundry');
    expect(tips.next(run, false)).toBe('start');
    const again = createRun();
    addFloor(again, kind);
    expect(tips.next(again, false)).toBe('start');
  });

  it('asks for a shop that hits walkers when there are only pigeons', () => {
    const tips = new Tips(null);
    const run = createRun();
    addFloor(run, 'pigeon');
    expect(tips.next(run, false)).toBe('walkers');
    expect(shopsFor('walkers', run)).toEqual(['pizza', 'laundry', 'bowling']);
    addFloor(run, 'pigeon');
    expect(tips.next(run, false)).toBe('walkers');
    expect(shopsFor('walkers', run)).toEqual([]); // has to sell one first
    sellFloor(run, 0); addFloor(run, 'pizza');
    expect(tips.next(run, false)).toBe('start'); // no gold for another
  });

  it('counts the wave 1 advice as seen once the wave starts, and skips and resets it', () => {
    const tips = new Tips(null);
    const run = createRun();
    addFloor(run, 'pizza');
    tips.skip();
    expect(tips.next(run, false)).toBeNull();
    tips.reset();
    expect(tips.next(run, false)).toBe('second');
    startWave(run); tips.next(run, false);
    const again = createRun();
    addFloor(again, 'pizza');
    expect(tips.next(again, false)).toBeNull();
  });

  it('sends the Super to the Pigeon Coop when flyers come and it is elsewhere, until the player does it once', () => {
    const tips = new Tips('build,start,manage,drone,mover');
    const run = createRun();
    run.gold = 9999;
    addFloor(run, 'pizza'); addFloor(run, 'laundry'); addFloor(run, 'pigeon');
    startWave(run);
    expect(tips.next(run, false)).toBe('ride'); // no flyers yet
    const drone = () => run.enemies.push({ id: 99, kind: 'drone', side: 1, dist: 300, hp: 40, maxHp: 40, bounty: 6, slowFor: 0, slowFactor: 1 });
    drone();
    expect(tips.next(run, false)).toBe('flyers'); // ahead of the plain riding tip
    run.floors[2]!.charge = 0;
    expect(tips.next(run, false)).toBe('ride'); // a drained coop would not help
    run.floors[2]!.charge = 1;
    sendElevator(run, 1);
    expect(tips.next(run, false)).toBe('flyers'); // riding somewhere else is not it
    sendElevator(run, 2);
    expect(tips.next(run, false)).toBeNull();
    sendElevator(run, 0);
    expect(tips.next(run, false)).toBeNull(); // learnt once is enough
  });
  it('does not count a Super that started on the coop', () => {
    const tips = new Tips('build,start,manage,drone,mover');
    const run = createRun();
    run.gold = 9999;
    addFloor(run, 'pigeon'); addFloor(run, 'pizza');
    startWave(run);
    run.enemies.push({ id: 99, kind: 'drone', side: 1, dist: 300, hp: 40, maxHp: 40, bounty: 6, slowFor: 0, slowFactor: 1 });
    expect(tips.next(run, false)).toBe('ride');
    run.stats.rides = 0; run.elevator.target = 1;
    expect(tips.next(run, false)).toBe('flyers');
  });
  const lastWalker = () => {
    const tips = new Tips('build,start,manage,drone,mover,ride,flyers');
    const run = createRun({ mode: 'campaign' });
    addFloor(run, 'pizza'); addFloor(run, 'laundry');
    startWave(run);
    run.spawnQueue = [];
    run.enemies.push({ id: 99, kind: 'goon', side: 1, dist: 300, hp: 40, maxHp: 40, bounty: 6, slowFor: 0, slowFactor: 1 });
    return { tips, run };
  };
  it('explains Next wave now the first time it is up, until the player calls', () => {
    const { tips, run } = lastWalker();
    expect(tips.next(run, false)).toBe('early');
    callEarly(run);
    run.spawnQueue = [];
    expect(tips.next(run, false)).toBeNull(); // the red button warns about a second call from here
  });
  it('explains Next wave now for one wave only, if the player lets it go', () => {
    const { tips, run } = lastWalker();
    expect(tips.next(run, false)).toBe('early');
    run.enemies = [];
    step(run);
    expect(run.phase).toBe('build');
    tips.next(run, false);
    startWave(run);
    run.spawnQueue = [];
    run.enemies.push({ id: 98, kind: 'goon', side: 1, dist: 300, hp: 40, maxHp: 40, bounty: 6, slowFor: 0, slowFactor: 1 });
    expect(tips.next(run, false)).toBeNull();
  });
});
