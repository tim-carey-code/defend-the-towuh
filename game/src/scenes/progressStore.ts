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
/** Adds a finished run. Call once per run. */
export function saveRun(run: Run): boolean {
  const { progress, better } = recordRun(loadProgress(), run);
  current = progress;
  if (better && !keepStored) remember(PROGRESS_KEY, JSON.stringify(progress));
  return better;
}
