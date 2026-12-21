import { describe, expect, it } from 'vitest';
import { gotIn, isBetter, parseBest } from './best.ts';
import { createRun } from './sim/sim.ts';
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
});
