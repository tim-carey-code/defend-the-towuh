// Tips: which one applies right now, and which are done. A tip is done when the player does the thing.
import { recall, remember } from '../storage.ts';
import { WAVES } from '../sim/config.ts';
import type { EnemyKind, FloorKind } from '../sim/config.ts';
import type { Run } from '../sim/sim.ts';

export const TIPS_KEY = 'towuh-tips';
export const TIP_IDS = ['build', 'start', 'ride', 'manage', 'mover', 'drone'] as const;
export type TipId = (typeof TIP_IDS)[number];
/** Enemies that need one particular shop. Their tip names it before the wave, if it is missing. */
const COUNTERS = { mover: 'bowling', drone: 'pigeon' } as const satisfies Partial<Record<EnemyKind, FloorKind>>;
type EnemyTip = keyof typeof COUNTERS;
const ENEMY_TIPS = Object.keys(COUNTERS) as EnemyTip[];
/** The shop a tip tells the player to build, if it is about one. */
export const shopFor = (tip: TipId | null): FloorKind | null => (tip && tip in COUNTERS ? COUNTERS[tip as EnemyTip] : null);

export class Tips {
  private done: Set<TipId>;
  private warned: EnemyTip | null = null; // the enemy tip that is up
  constructor(saved: string | null = recall(TIPS_KEY)) { this.done = new Set(TIP_IDS.filter((t) => (saved ?? '').split(',').includes(t))); }

  /** Marks what the player has just done and returns the tip to show, if any. */
  next(run: Run, selected: boolean): TipId | null {
    if (run.floors.length > 0) this.finish('build');
    if (run.phase === 'fight') {
      this.finish('start');
      if (this.warned) this.finish(this.warned);
    }
    this.warned = run.phase === 'build' ? this.enemyTip(run) : null;
    if (this.warned) { if (selected) this.finish('manage'); return this.warned; }
    if (run.stats.rides > 0) this.finish('ride');
    if (selected) this.finish('manage');
    const want: TipId | null = run.phase === 'fight' ? (run.floors.length > 1 ? 'ride' : null) : run.phase !== 'build' ? null : run.wave === 0 ? (run.floors.length ? 'start' : 'build') : run.floors.length ? 'manage' : null;
    return want && !this.done.has(want) ? want : null;
  }
  /** An enemy in the coming wave whose shop is not in the tower. */
  private enemyTip(run: Run): EnemyTip | null {
    const coming = WAVES[run.wave]?.groups ?? [];
    return ENEMY_TIPS.find((e) => !this.done.has(e) && coming.some((g) => g.kind === e) && !run.floors.some((f) => f.kind === COUNTERS[e])) ?? null;
  }
  skip(): void { this.done = new Set(TIP_IDS); this.save(); }
  reset(): void { this.done.clear(); this.save(); }
  private finish(id: TipId): void { if (!this.done.has(id)) { this.done.add(id); this.save(); } }
  private save(): void { remember(TIPS_KEY, [...this.done].join()); }
}
