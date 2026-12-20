// First-run tips: which one applies right now, and which are done. A tip is done when the player does the thing.
import { recall, remember } from '../storage.ts';
import type { Run } from '../sim/sim.ts';

export const TIPS_KEY = 'floored-tips';
export const TIP_IDS = ['build', 'start', 'ride', 'manage'] as const;
export type TipId = (typeof TIP_IDS)[number];

export class Tips {
  private done: Set<TipId>;
  constructor(saved: string | null = recall(TIPS_KEY)) { this.done = new Set(TIP_IDS.filter((t) => (saved ?? '').split(',').includes(t))); }

  /** Marks what the player has just done and returns the tip to show, if any. */
  next(run: Run, selected: boolean): TipId | null {
    if (run.floors.length > 0) this.finish('build');
    if (run.phase === 'fight') this.finish('start');
    if (run.stats.rides > 0) this.finish('ride');
    if (selected) this.finish('manage');
    const want: TipId | null = run.phase === 'fight' ? (run.floors.length > 1 ? 'ride' : null) : run.phase !== 'build' ? null : run.wave === 0 ? (run.floors.length ? 'start' : 'build') : run.floors.length ? 'manage' : null;
    return want && !this.done.has(want) ? want : null;
  }
  skip(): void { this.done = new Set(TIP_IDS); this.save(); }
  reset(): void { this.done.clear(); this.save(); }
  private finish(id: TipId): void { if (!this.done.has(id)) { this.done.add(id); this.save(); } }
  private save(): void { remember(TIPS_KEY, [...this.done].join()); }
}
