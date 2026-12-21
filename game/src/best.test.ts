import { describe, expect, it } from 'vitest';
import { gotIn, isBetter, lesson, parseBest } from './best.ts';
import { addFloor, createRun } from './sim/sim.ts';
import type { Best } from './best.ts';

const b = (won: boolean, wave: number, hp: number, kills: number): Best => ({ won, wave, hp, kills });
describe('best run', () => {
  it('ranks a win, then the wave, then health, then kills', () => {
    const order = [b(true, 5, 20, 160), b(true, 5, 14, 161), b(true, 5, 14, 100), b(false, 5, 0, 150), b(false, 3, 0, 200), b(false, 3, 0, 60)];
    order.forEach((x, i) => order.forEach((y, j) => expect(isBetter(x, y)).toBe(i < j)));
    expect(isBetter(order[5]!, null)).toBe(true);
  });
  it('reads back what was saved and ignores junk', () => {
    const x = b(true, 5, 14, 161);
    expect(parseBest(JSON.stringify(x))).toEqual(x);
    for (const junk of [null, '', 'nope', '5', '{}', '[]', '{"won":true}', '{"won":"yes","wave":1,"hp":1,"kills":1}', '{"won":true,"wave":-1,"hp":1,"kills":1}', '{"won":true,"wave":1.5,"hp":1,"kills":1}']) expect(parseBest(junk)).toBeNull();
  });
});

describe('what got in, for the end screen', () => {
  it('names the kind that took the most health', () => {
    const run = createRun();
    expect(gotIn(run)).toBe('0');
    Object.assign(run.stats, { leaks: 9, leakDamage: { goon: 3, scooter: 1, mover: 9, drone: 2 } });
    expect(gotIn(run)).toBe('9, mostly Movers');
    Object.assign(run.stats, { leaks: 2, leakDamage: { goon: 2, scooter: 0, mover: 0, drone: 0 } });
    expect(gotIn(run)).toBe('2, mostly Goons');
    Object.assign(run.stats, { leaks: 1, leakDamage: { goon: 0, landlord: 8 } });
    expect(gotIn(run)).toBe('1, mostly The Landlord');
  });
  it('after a loss, names the shop that stops what got in, or the floor to ride to', () => {
    const run = createRun({ mode: 'campaign' });
    run.gold = 1000;
    addFloor(run, 'pizza');
    Object.assign(run.stats, { leaks: 10, leakDamage: { goon: 2, drone: 18 } });
    expect(lesson(run)).toBeNull(); // not over yet
    run.phase = 'lost';
    expect(lesson(run)).toBe('Next time: Drones fly, and only a Pigeon Coop can hit them.');
    Object.assign(run.stats, { leaks: 1, leakDamage: { inspector: 8 } });
    expect(lesson(run)).toBe('Next time: The Inspector flies, and only a Pigeon Coop can hit it.');
    Object.assign(run.stats, { leaks: 4, leakDamage: { mover: 8 } });
    expect(lesson(run)).toBe('Next time: Movers have armor, and a Bowling Alley beats armor.');
    run.phase = 'build'; addFloor(run, 'bowling'); addFloor(run, 'pigeon'); run.phase = 'lost';
    expect(lesson(run)).toBe('Next time: ride to the Bowling Alley when Movers come.'); // it had one: the Super was elsewhere
    Object.assign(run.stats, { leaks: 1, leakDamage: { inspector: 8 } });
    expect(lesson(run)).toBe('Next time: ride to the Pigeon Coop when The Inspector comes, or build another.');
    Object.assign(run.stats, { leaks: 6, leakDamage: { goon: 6 } });
    expect(lesson(run)).toBeNull(); // nothing special stops goons
    run.stats.chainedCalls = 1;
    expect(lesson(run)).toBe('Next time: call waves early one at a time. Each call skips the shop, and the tower falls behind.');
    run.stats.chainedCalls = 0;
    run.phase = 'won';
    Object.assign(run.stats, { leaks: 3, leakDamage: { drone: 6 } });
    expect(lesson(run)).toBeNull();
  });
});
