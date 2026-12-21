import { describe, expect, it } from 'vitest';
import { clock, isPlaytest, PlaytestLog } from './playtest.ts';
import type { Snapshot } from './playtest.ts';
import { addFloor, createRun, sellFloor, sendElevator, startWave, step, swapUp, upgradeFloor } from './sim/sim.ts';
import type { Run } from './sim/sim.ts';

/** A log on a clock the test moves by hand. */
function setup(seen: string[] = []) {
  let now = 100;
  const log = new PlaytestLog(() => now, seen);
  const tick = (seconds: number) => { now += seconds; };
  const look = (run: Run, more: Partial<Snapshot> = {}) => log.observe({ run, screen: null, tip: null, panel: false, speed: 1, ...more }, run.events.splice(0));
  return { log, tick, look };
}

describe('playtest recorder', () => {
  it('is on only with ?playtest in the address', () => {
    expect(isPlaytest('?playtest')).toBe(true);
    expect(isPlaytest('?ui=touch&playtest=1')).toBe(true);
    expect(isPlaytest('?ui=touch')).toBe(false);
    expect(isPlaytest('')).toBe(false);
  });

  it('writes minutes and seconds', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65.9)).toBe('1:05');
    expect(clock(-3)).toBe('0:00');
  });

  it('notes the moments on the playtest sheet with their times', () => {
    const { log, tick, look } = setup();
    const run = createRun({ mode: 'classic' });
    run.gold = 1000;
    look(run, { screen: 'title' });
    tick(5); look(run); // in the game
    tick(7); addFloor(run, 'pizza'); look(run);
    addFloor(run, 'bowling'); look(run);
    tick(10); startWave(run); look(run);
    tick(6); for (let i = 0; i < 60; i++) step(run); look(run, { tip: 'ride' });
    sendElevator(run, 1); look(run); // the tip goes in the same frame as the ride: the frame before counts
    tick(4); look(run); sendElevator(run, 0); look(run);
    const text = log.text(['Build test']);
    expect(text).toContain('Build test');
    expect(text).toContain('0:05  Run 1 started: Classic');
    expect(text).toContain('0:12  Built the first floor: Pizzeria');
    expect(text).toContain('0:22  Pressed Start wave for the first time');
    expect(text).toContain('0:22  Wave 1 started, health 20/20');
    expect(text).toMatch(/0:28 {2}First elevator ride, [\d.]+ s into the fight \(the ride tip was up\)/);
    expect(text).toContain('0:32  Rode again with no tip on show');
    expect(text).toContain('rides 2 (1 with no tip on show)');
    expect(text).toContain('still going');
    expect(text).toContain('Tips already seen on this device when the page opened: none');
  });

  it('tells building, selling, moving and upgrading apart', () => {
    const { log, look } = setup(['build', 'start']);
    const run = createRun({ mode: 'classic' });
    run.gold = 5000;
    look(run);
    addFloor(run, 'pizza'); look(run);
    addFloor(run, 'laundry'); look(run);
    addFloor(run, 'bowling'); look(run);
    look(run, { panel: true });
    upgradeFloor(run, 0); look(run, { panel: true });
    swapUp(run, 0); look(run, { panel: true });
    sellFloor(run, 2); look(run);
    const text = log.text();
    for (const line of ["Opened a floor's panel", 'Upgraded a floor', 'Moved a floor', 'Sold a floor']) expect(text).toContain(line);
    expect(text).toContain('panels opened 1, upgrades 1, moves 1, sells 1');
    expect(text).toContain('when the page opened: build, start');
    expect(text).not.toContain('First elevator ride'); // moving the elevator between waves is not a ride
  });

  it('notes a run that was left, and the end of one that was lost', () => {
    const { log, tick, look } = setup();
    const first = createRun({ mode: 'campaign', difficulty: 'hard' });
    look(first);
    addFloor(first, 'pizza'); look(first);
    tick(30); look(first, { screen: 'menu' });
    const second = createRun({ mode: 'classic' });
    look(second, { screen: 'restart' });
    look(second);
    addFloor(second, 'pizza'); look(second);
    startWave(second); look(second);
    second.hp = 0;
    for (let i = 0; i < 20 && second.phase === 'fight'; i++) step(second);
    look(second);
    const text = log.text();
    expect(text).toContain('Run 1 started: Campaign, Hard');
    expect(text).toContain('Opened the pause menu');
    expect(text).toContain('Run 1 left at wave 1 (restart or quit)');
    expect(text).toContain('Run 2 started: Classic');
    expect(text).toContain('Run 1: Campaign, Hard, left early');
    expect(text).toMatch(/Run 2 lost on wave 1 of 5/);
    expect(text).toContain('Screens opened: menu 1, restart 1');
  });

  it('says so when no run was started', () => {
    const { log, look } = setup();
    look(createRun(), { screen: 'title' });
    expect(log.text()).toContain('No run was started.');
  });
});
