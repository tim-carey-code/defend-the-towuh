// The saved progress. Kept here so a browser that will not store it still remembers within a visit, and so that
// several tabs of the game share one save: every save reads what is stored first and joins it with this tab's copy.
import { BEST_KEY, isBetter, parseBest, resultOf } from '../best.ts';
import type { Best } from '../best.ts';
import { PROGRESS_KEY, isFromNewerBuild, mergeProgress, parseProgress, recordRun } from '../progress.ts';
import type { Progress } from '../progress.ts';
import { recall, remember } from '../storage.ts';
import type { Run } from '../sim/sim.ts';

let current: Progress | null = null;
let stored: string | null = null; // the text of the save as it was last read or written
let keepStored = false; // the stored save is from a newer build: this visit counts progress but writes nothing

/** Reads the stored save again and joins it with what this tab already knows. */
function sync(): Progress {
  stored = recall(PROGRESS_KEY);
  keepStored = isFromNewerBuild(stored);
  const read = parseProgress(stored, parseBest(recall(BEST_KEY)));
  current = current ? mergeProgress(current, read) : read;
  return current;
}

export function loadProgress(): Progress { return current ?? sync(); }

// Another tab saved: its news is here before this tab's next save, and the choose-your-game screen shows a Hard unlock at once.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (current && (e.key === null || e.key === PROGRESS_KEY || e.key === BEST_KEY)) sync(); });
}

// The progress as it was before a run first saved anything. A run is banked whenever the page is hidden, and the end
// screen still has to tell whether the run beat what the player had before it, not what its own banks left behind.
const before = new WeakMap<Run, Progress>();
/** Adds a run. Safe to call more than once per run (the best value is kept). True when the run beat the progress from before it. */
export function saveRun(run: Run): boolean {
  const latest = sync(); // not the copy from when the page loaded: another tab may have saved since
  const start = before.get(run) ?? latest;
  before.set(run, start);
  const { progress } = recordRun(latest, run);
  const { better } = recordRun(start, run);
  current = progress;
  const text = JSON.stringify(progress);
  if (!keepStored && text !== stored) { remember(PROGRESS_KEY, text); stored = text; }
  return better;
}

// The five-wave game keeps its own best run. Kept per run: coming back from Credits must not compare the run with itself.
let kept: Best | null = null; // the best of this visit, for a browser that will not store it
function judge(run: Run): { best: Best; fresh: boolean } {
  const now = resultOf(run);
  const saved = parseBest(recall(BEST_KEY));
  const old = saved && isBetter(saved, kept) ? saved : kept;
  const fresh = isBetter(now, old);
  const best = fresh ? now : old!;
  kept = best;
  if (fresh) remember(BEST_KEY, JSON.stringify(best));
  return { best, fresh };
}

export interface Verdict {
  /** The best Classic run so far; null in the other modes, which keep their records in the progress. */
  best: Best | null;
  /** The run beat what the player had before it. */
  fresh: boolean;
}
const settled = new WeakMap<Run, Verdict>();
/**
 * Saves a finished run, once. It is called the moment a run ends, not when the results come up: the results wait for
 * the last hit to be seen, and a player who closes the tab (or a phone that drops it) in that time must keep the result.
 */
export function settleRun(run: Run): Verdict {
  const known = settled.get(run);
  if (known) return known;
  const fresh = saveRun(run);
  const verdict = run.mode === 'classic' ? judge(run) : { best: null, fresh };
  settled.set(run, verdict);
  return verdict;
}
