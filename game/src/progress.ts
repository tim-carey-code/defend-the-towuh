// What carries between runs: campaign clears, stars and the endless bests. Pure, so the tests need no browser.
// The save has a version. A newer shape reads an older one through `parseProgress`, and anything it cannot
// read (corrupt, hand-edited, from a future version) becomes a fresh save instead of an error.
// Version 2 keeps an endless best for each difficulty; version 1 had one number, which is read as the Normal best.
import type { Best } from './best.ts';
import { TOWER_HP } from './sim/config.ts';
import type { Difficulty, Mode } from './sim/config.ts';
import type { Run } from './sim/sim.ts';
import { totalWaves } from './sim/sim.ts';

export const PROGRESS_KEY = 'floored-progress';
export const PROGRESS_VERSION = 2;
const OLDEST_READABLE = 1;

export interface CampaignRecord { cleared: boolean; bestHp: number; bestWave: number }
export interface Progress {
  v: typeof PROGRESS_VERSION;
  /** The original five waves were won once. */
  classicWon: boolean;
  campaign: Record<Difficulty, CampaignRecord>;
  /** The most waves reached in Endless, for each difficulty. */
  endless: Record<Difficulty, number>;
}

const blank = (): CampaignRecord => ({ cleared: false, bestHp: 0, bestWave: 0 });
export const freshProgress = (): Progress => ({ v: PROGRESS_VERSION, classicWon: false, campaign: { normal: blank(), hard: blank() }, endless: { normal: 0, hard: 0 } });

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 1e6;
function record(raw: unknown): CampaignRecord {
  const r = (raw ?? {}) as Partial<CampaignRecord>;
  return { cleared: r.cleared === true, bestHp: whole(r.bestHp) ? r.bestHp : 0, bestWave: whole(r.bestWave) ? r.bestWave : 0 };
}

/**
 * Reads a saved progress. `legacy` is the old single best-run record: a win in it means the classic game was won,
 * which is the one thing a player who only ever played the five-wave game has to carry over.
 */
export function parseProgress(raw: string | null, legacy: Best | null = null): Progress {
  const out = freshProgress();
  if (legacy?.won) out.classicWon = true;
  if (raw === null) return out;
  try {
    const p = JSON.parse(raw) as (Omit<Partial<Progress>, 'v'> & { v?: unknown; endlessBest?: unknown }) | null;
    if (!p || typeof p !== 'object' || typeof p.v !== 'number' || p.v < OLDEST_READABLE || p.v > PROGRESS_VERSION) return out;
    // Version 1 kept one endless number, from before the difficulties had their own: it becomes the Normal best.
    const best = (n: unknown): number => (whole(n) ? n : 0);
    return {
      v: PROGRESS_VERSION,
      classicWon: out.classicWon || p.classicWon === true,
      campaign: { normal: record(p.campaign?.normal), hard: record(p.campaign?.hard) },
      endless: p.v === 1 ? { normal: best(p.endlessBest), hard: 0 } : { normal: best(p.endless?.normal), hard: best(p.endless?.hard) },
    };
  } catch { return out; }
}

/** True when the stored text is a progress from a newer build: this build must read it as fresh but never write over it. */
export function isFromNewerBuild(raw: string | null): boolean {
  if (raw === null) return false;
  try { const v = (JSON.parse(raw) as { v?: unknown } | null)?.v; return typeof v === 'number' && v > PROGRESS_VERSION; } catch { return false; }
}

/** Waves the run has started: between waves, the one waiting to be started does not count yet. */
const wavesReached = (run: Run): number => (run.phase === 'build' ? run.wave : run.wave + 1);

/** The progress after a finished run. Returns a new object and whether anything got better. */
export function recordRun(p: Progress, run: Run): { progress: Progress; better: boolean } {
  const next: Progress = { ...p, campaign: { normal: { ...p.campaign.normal }, hard: { ...p.campaign.hard } }, endless: { ...p.endless } };
  let better = false;
  const won = run.phase === 'won';
  if (run.mode === 'classic') {
    if (won && !p.classicWon) { next.classicWon = true; better = true; }
  } else if (run.mode === 'campaign') {
    const c = next.campaign[run.difficulty], wave = Math.min(wavesReached(run), totalWaves(run));
    if (won && (!c.cleared || run.hp > c.bestHp)) { c.cleared = true; c.bestHp = run.hp; better = true; }
    if (wave > c.bestWave) { c.bestWave = wave; better = true; }
  } else if (wavesReached(run) > p.endless[run.difficulty]) { next.endless[run.difficulty] = wavesReached(run); better = true; }
  return { progress: next, better };
}

/**
 * Two copies of the progress joined into one that has everything either has. A save only ever gets better, so the
 * join takes the best of each field: another tab's clear survives a stale copy saving its own endless run.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const campaign = (x: CampaignRecord, y: CampaignRecord): CampaignRecord => ({
    cleared: x.cleared || y.cleared,
    bestHp: Math.max(x.cleared ? x.bestHp : 0, y.cleared ? y.bestHp : 0),
    bestWave: Math.max(x.bestWave, y.bestWave),
  });
  return {
    v: PROGRESS_VERSION,
    classicWon: a.classicWon || b.classicWon,
    campaign: { normal: campaign(a.campaign.normal, b.campaign.normal), hard: campaign(a.campaign.hard, b.campaign.hard) },
    endless: { normal: Math.max(a.endless.normal, b.endless.normal), hard: Math.max(a.endless.hard, b.endless.hard) },
  };
}

/** Hard opens once the campaign has been cleared on Normal. */
export const hardOpen = (p: Progress): boolean => p.campaign.normal.cleared;
/** One star for clearing Normal, a second for doing it with at least half the health left, a third for clearing Hard. */
export const campaignStars = (p: Progress): number =>
  (p.campaign.normal.cleared ? 1 : 0) + (p.campaign.normal.cleared && p.campaign.normal.bestHp * 2 >= TOWER_HP ? 1 : 0) + (p.campaign.hard.cleared ? 1 : 0);

/** One line for the end screen and the mode screen: how far the player has got in this mode. */
export function bestLine(p: Progress, mode: Mode, difficulty: Difficulty, total: number): string {
  if (mode === 'classic') return p.classicWon ? 'Won' : 'Not won yet';
  if (mode === 'endless') return p.endless[difficulty] ? `Best: wave ${p.endless[difficulty]}` : 'Not played yet';
  const c = p.campaign[difficulty];
  return c.cleared ? `Cleared with ${c.bestHp}/${TOWER_HP} health` : c.bestWave ? `Reached wave ${c.bestWave} of ${total}` : 'Not played yet';
}
