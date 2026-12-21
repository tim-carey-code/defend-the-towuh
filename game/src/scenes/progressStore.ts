// The saved progress, loaded once and kept here so a browser that will not store it still remembers within a visit.
import { BEST_KEY, parseBest } from '../best.ts';
import { PROGRESS_KEY, isFromNewerBuild, parseProgress, recordRun } from '../progress.ts';
import type { Progress } from '../progress.ts';
import { recall, remember } from '../storage.ts';
import type { Run } from '../sim/sim.ts';

let current: Progress | null = null;
let keepStored = false; // the stored save is from a newer build: this visit counts progress but writes nothing
export function loadProgress(): Progress {
  if (!current) {
    const raw = recall(PROGRESS_KEY);
    keepStored = isFromNewerBuild(raw);
    current = parseProgress(raw, parseBest(recall(BEST_KEY)));
  }
  return current;
}
// The progress as it was before a run first saved anything. A run is banked whenever the page is hidden, and the end
// screen still has to tell whether the run beat what the player had before it, not what its own banks left behind.
const before = new WeakMap<Run, Progress>();
/** Adds a run. Safe to call more than once per run (the best value is kept). True when the run beat the progress from before it. */
export function saveRun(run: Run): boolean {
  const start = before.get(run) ?? loadProgress();
  before.set(run, start);
  const { progress, better: grew } = recordRun(loadProgress(), run);
  const { better } = recordRun(start, run);
  current = progress;
  if (grew && !keepStored) remember(PROGRESS_KEY, JSON.stringify(progress));
  return better;
}
