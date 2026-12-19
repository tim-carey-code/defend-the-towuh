// Simulated players, used to check that riding the elevator actually matters.
import { FLOORS, STEP, WAVES } from './config.ts';
import type { FloorKind } from './config.ts';
import { addFloor, createRun, sendElevator, startWave, step, superFloor, targetsFor } from './sim.ts';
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
    const armored = targets[0]!.kind === 'mover' && !def.ignoresArmor ? 0.2 : 1;
    const urgency = 1 + (500 - targets[0]!.dist) / 250;
    const travel = 1 + Math.abs(level - run.elevator.pos) * 0.15;
    const score = (def.damage * def.rate * hits * armored * urgency * f.charge ** 0.5) / travel;
    if (score > bestScore) { bestScore = score; best = level; }
  });
  return best;
}

export function playRun(build: FloorKind[], rider: Rider, parkedOn = 0): Run {
  const run = createRun({ superEnabled: rider !== 'none' });
  const queue = [...build];
  let nextThink = 0;
  for (let guard = 0; guard < 60 * 60 * 20 && (run.phase === 'build' || run.phase === 'fight'); guard++) {
    if (run.phase === 'build') {
      while (queue[0] && addFloor(run, queue[0])) queue.shift();
      if (rider === 'parked') sendElevator(run, parkedOn);
      if (!startWave(run)) break;
    }
    // A person does not react every frame: rethink a little over twice a second.
    if (rider === 'moving' && run.stats.fightTime >= nextThink) {
      sendElevator(run, bestFloor(run));
      nextThink = run.stats.fightTime + 0.4;
    }
    step(run, STEP);
    run.events.length = 0;
  }
  return run;
}

export const summary = (r: Run) =>
  `${r.phase.padEnd(5)} wave ${r.wave + 1}/${WAVES.length} hp ${String(r.hp).padStart(2)} leaks ${String(r.stats.leaks).padStart(2)} ` +
  `kills ${r.stats.kills} gold ${r.gold} rides ${r.stats.rides} overcharge ${Math.round((100 * r.stats.overchargeTime) / r.stats.fightTime)}% time ${Math.round(r.stats.fightTime)}s`;
