// Tips: which one applies right now, and which are done. A tip is done when the player does the thing.
import { recall, remember } from '../storage.ts';
import { ENEMIES, FLOORS, kindsFor } from '../sim/config.ts';
import type { EnemyKind, FloorKind } from '../sim/config.ts';
import type { Run } from '../sim/sim.ts';
import { canCallEarly, waveAt } from '../sim/sim.ts';

export const TIPS_KEY = 'floored-tips';
export const TIP_IDS = ['build', 'start', 'ride', 'manage', 'mover', 'drone', 'walkers', 'second', 'flyers', 'early'] as const;
export type TipId = (typeof TIP_IDS)[number];
/** Enemies that need one particular shop. Their tip names it before the wave, if it is missing. */
const COUNTERS = { mover: 'bowling', drone: 'pigeon' } as const satisfies Partial<Record<EnemyKind, FloorKind>>;
type EnemyTip = keyof typeof COUNTERS;
const ENEMY_TIPS = Object.keys(COUNTERS) as EnemyTip[];
/** A shop that shoots walkers. The Gym only helps its neighbours, so it is not one. */
const shootsWalkers = (k: FloorKind): boolean => FLOORS[k].hits === 'ground' && !FLOORS[k].support;
/** True when the tower has room and the player has gold for at least the cheapest shop. */
export const canBuildMore = (run: Run): boolean => run.floors.length < run.maxFloors && run.gold >= Math.min(...kindsFor(run.mode, run.wave).map((k) => FLOORS[k].cost));
const hitsWalkers = (run: Run): number => run.floors.filter((f) => shootsWalkers(f.kind)).length;
const affordable = (run: Run): FloorKind[] => kindsFor(run.mode, run.wave).filter((k) => shootsWalkers(k) && FLOORS[k].cost <= run.gold);
/** The shops a tip tells the player to build, if it is about any. */
export function shopsFor(tip: TipId | null, run: Run): FloorKind[] {
  if (tip === 'second' || tip === 'walkers') return affordable(run);
  return tip && tip in COUNTERS ? [COUNTERS[tip as EnemyTip]] : [];
}

const fresh = (run: Run): boolean => run.phase === 'build' && run.wave === 0 && run.floors.length === 0 && run.stats.rides === 0;

export class Tips {
  private done: Set<TipId>;
  private advice: TipId | null = null; // the tip about what to build that is up
  /** Reset asked for mid-run: the current run already did those things, so the tips wait for the next run. */
  private pending = false;
  private earlyShown = false;
  constructor(saved: string | null = recall(TIPS_KEY)) { this.done = new Set(TIP_IDS.filter((t) => (saved ?? '').split(',').includes(t))); }

  /** Marks what the player has just done and returns the tip to show, if any. */
  next(run: Run, selected: boolean): TipId | null {
    if (this.pending) {
      if (!fresh(run)) return null;
      this.pending = false;
      this.done.clear(); this.save();
    }
    if (run.floors.length > 0) this.finish('build');
    if (run.stats.earlyCalls > 0 || (this.earlyShown && run.phase === 'build')) this.finish('early');
    if (run.phase === 'fight') {
      this.finish('start');
      if (this.advice) this.finish(this.advice);
    }
    if (this.advice === 'walkers' && hitsWalkers(run) > 0) this.finish('walkers');
    if (this.advice === 'second' && hitsWalkers(run) > 1) this.finish('second');
    this.advice = run.phase === 'build' ? this.firstShops(run) ?? this.enemyTip(run) : null;
    if (this.advice) { if (selected) this.finish('manage'); return this.advice; }
    if (run.stats.rides > 0) this.finish('ride');
    if (selected) this.finish('manage');
    if (this.flyers(run)) return 'flyers';
    const want: TipId | null = run.phase === 'fight' ? (run.floors.length > 1 ? 'ride' : null) : run.phase !== 'build' ? null : run.wave === 0 ? (run.floors.length ? 'start' : 'build') : run.floors.length ? 'manage' : null;
    if (want && !this.done.has(want)) return want;
    return this.early(run) ? 'early' : null;
  }
  /**
   * The Next wave now button, the first time it is up: what it costs. Simulated players who call into a called
   * wave win about a third as often. Done once the player calls, or once a wave they saw it in is over.
   */
  private early(run: Run): boolean {
    if (this.done.has('early') || !canCallEarly(run)) return false;
    this.earlyShown = true;
    return true;
  }
  /** Wave 1 is all walkers, and one shop alone can let a lot of them through. */
  private firstShops(run: Run): TipId | null {
    if (run.wave > 0 || run.floors.length === 0) return null;
    const count = hitsWalkers(run);
    if (count === 0) return this.done.has('walkers') ? null : 'walkers';
    return count === 1 && affordable(run).length > 0 && !this.done.has('second') ? 'second' : null;
  }
  /** An enemy in the coming wave whose shop is not in the tower. */
  private enemyTip(run: Run): EnemyTip | null {
    const coming = waveAt(run, run.wave)?.groups ?? [];
    return ENEMY_TIPS.find((e) => !this.done.has(e) && coming.some((g) => g.kind === e) && !run.floors.some((f) => f.kind === COUNTERS[e])) ?? null;
  }
  /**
   * Flyers in the air, a shop with charge that hits them, and the Super somewhere else: ride there.
   * Players who know to ride still sent it to the busiest floor and lost to Drones they had a Pigeon Coop for.
   * Done once the player has the Super on that shop while flyers are about.
   */
  private flyers(run: Run): boolean {
    if (run.phase !== 'fight' || this.done.has('flyers') || !run.enemies.some((e) => ENEMIES[e.kind].air)) return false;
    const anti = run.floors.flatMap((f, level) => (FLOORS[f.kind].hits === 'air' ? [{ f, level }] : []));
    if (anti.some((a) => a.level === run.elevator.target)) {
      if (run.stats.rides > 0) this.finish('flyers'); // it was already there at the start: nothing learned yet
      return false;
    }
    return anti.some((a) => a.f.charge > 0.1);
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
