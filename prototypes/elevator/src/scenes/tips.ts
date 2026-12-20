// First-run tips: which one applies right now, and which are done. A tip is done when the player does the thing.
import { recall, remember } from '../storage.ts';
import type { Run } from '../sim/sim.ts';

export const TIPS_KEY = 'floored-tips';
export const TIP_IDS = ['build', 'start', 'ride', 'manage'] as const;
export type TipId = (typeof TIP_IDS)[number];

const fresh = (run: Run): boolean => run.phase === 'build' && run.wave === 0 && run.floors.length === 0 && run.stats.rides === 0;

export class Tips {
  private done: Set<TipId>;
  /** Reset asked for mid-run: the current run already did those things, so the tips wait for the next run. */
  private pending = false;
  constructor(saved: string | null = recall(TIPS_KEY)) { this.done = new Set(TIP_IDS.filter((t) => (saved ?? '').split(',').includes(t))); }

  /** Marks what the player has just done and returns the tip to show, if any. */
  next(run: Run, selected: boolean): TipId | null {
    if (this.pending) {
      if (!fresh(run)) return null;
      this.pending = false;
      this.done.clear(); this.save();
    }
    if (run.floors.length > 0) this.finish('build');
    if (run.phase === 'fight') this.finish('start');
    if (run.stats.rides > 0) this.finish('ride');
    if (selected) this.finish('manage');
    const want: TipId | null = run.phase === 'fight' ? (run.floors.length > 1 ? 'ride' : null) : run.phase !== 'build' ? null : run.wave === 0 ? (run.floors.length ? 'start' : 'build') : run.floors.length ? 'manage' : null;
    return want && !this.done.has(want) ? want : null;
  }
  skip(): void { this.done = new Set(TIP_IDS); this.save(); }
  /** Brings the tips back. Returns true when they show now, false when they wait for the next run. */
  reset(run?: Run): boolean {
    this.pending = !!run && !fresh(run);
    if (!this.pending) { this.done.clear(); this.save(); }
    return !this.pending;
  }
  private finish(id: TipId): void { if (!this.done.has(id)) { this.done.add(id); this.save(); } }
  private save(): void { remember(TIPS_KEY, [...this.done].join()); }
}
