import { describe, expect, it } from 'vitest';
import { addFloor, createRun, sendElevator, startWave } from '../sim/sim.ts';
import { Tips } from './tips.ts';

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
});
