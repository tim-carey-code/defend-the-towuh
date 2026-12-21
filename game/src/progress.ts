// What carries between runs: campaign clears, stars and the endless best. Pure, so the tests need no browser.
// The save has a version. A newer shape reads an older one through `parseProgress`, and anything it cannot
// read (corrupt, hand-edited, from a future version) becomes a fresh save instead of an error.
import type { Best } from './best.ts';
import { TOWER_HP } from './sim/config.ts';
import type { Difficulty, Mode } from './sim/config.ts';
import type { Run } from './sim/sim.ts';
import { totalWaves } from './sim/sim.ts';

export const PROGRESS_KEY = 'floored-progress';
export const PROGRESS_VERSION = 1;

export interface CampaignRecord { cleared: boolean; bestHp: number; bestWave: number }
export interface Progress {
  v: typeof PROGRESS_VERSION;
  /** The original five waves were won once. */
  classicWon: boolean;
  campaign: Record<Difficulty, CampaignRecord>;
  endlessBest: number;
}

const blank = (): CampaignRecord => ({ cleared: false, bestHp: 0, bestWave: 0 });
export const freshProgress = (): Progress => ({ v: PROGRESS_VERSION, classicWon: false, campaign: { normal: blank(), hard: blank() }, endlessBest: 0 });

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
    const p = JSON.parse(raw) as Partial<Progress> | null;
    if (!p || typeof p !== 'object' || p.v !== PROGRESS_VERSION) return out;
    return {
      v: PROGRESS_VERSION,
      classicWon: out.classicWon || p.classicWon === true,
      campaign: { normal: record(p.campaign?.normal), hard: record(p.campaign?.hard) },
      endlessBest: whole(p.endlessBest) ? p.endlessBest : 0,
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
  const next: Progress = { ...p, campaign: { normal: { ...p.campaign.normal }, hard: { ...p.campaign.hard } } };
  let better = false;
  const won = run.phase === 'won';
  if (run.mode === 'classic') {
    if (won && !p.classicWon) { next.classicWon = true; better = true; }
  } else if (run.mode === 'campaign') {
    const c = next.campaign[run.difficulty], wave = Math.min(wavesReached(run), totalWaves(run));
    if (won && (!c.cleared || run.hp > c.bestHp)) { c.cleared = true; c.bestHp = run.hp; better = true; }
    if (wave > c.bestWave) { c.bestWave = wave; better = true; }
  } else if (wavesReached(run) > p.endlessBest) { next.endlessBest = wavesReached(run); better = true; }
  return { progress: next, better };
}

/** Hard opens once the campaign has been cleared on Normal. */
export const hardOpen = (p: Progress): boolean => p.campaign.normal.cleared;
/** One star for clearing Normal, a second for doing it with at least half the health left, a third for clearing Hard. */
export const campaignStars = (p: Progress): number =>
  (p.campaign.normal.cleared ? 1 : 0) + (p.campaign.normal.cleared && p.campaign.normal.bestHp * 2 >= TOWER_HP ? 1 : 0) + (p.campaign.hard.cleared ? 1 : 0);

/** One line for the end screen and the mode screen: how far the player has got in this mode. */
export function bestLine(p: Progress, mode: Mode, difficulty: Difficulty, total: number): string {
  if (mode === 'classic') return p.classicWon ? 'Won' : 'Not won yet';
  if (mode === 'endless') return p.endlessBest ? `Best: wave ${p.endlessBest}` : 'Not played yet';
  const c = p.campaign[difficulty];
  return c.cleared ? `Cleared with ${c.bestHp}/${TOWER_HP} health` : c.bestWave ? `Reached wave ${c.bestWave} of ${total}` : 'Not played yet';
}
