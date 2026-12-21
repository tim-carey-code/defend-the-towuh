import { describe, expect, it, vi } from 'vitest';
import { createRun } from '../sim/sim.ts';

// An in-memory stand-in for localStorage, so the store can bank a run and read it back.
const saved = new Map<string, string>();
vi.mock('../storage.ts', () => ({
  recall: (key: string) => saved.get(key) ?? null,
  remember: (key: string, value: string) => { saved.set(key, value); },
}));

const { loadProgress, saveRun } = await import('./progressStore.ts');

describe('progress store', () => {
  it('keeps "New best!" for the run that earned it, even when the run was banked while it was still going', () => {
    const first = createRun({ mode: 'endless', difficulty: 'normal' });
    first.wave = 18; first.phase = 'lost';
    expect(saveRun(first)).toBe(true);
    expect(loadProgress().endlessBest).toBe(19);

    const second = createRun({ mode: 'endless', difficulty: 'normal' });
    second.wave = 20; second.phase = 'fight'; // the page is hidden mid-fight: banked
    expect(saveRun(second)).toBe(true);
    second.phase = 'lost'; // then the player comes back and loses in the same wave
    expect(saveRun(second)).toBe(true);
    expect(loadProgress().endlessBest).toBe(21);

    const third = createRun({ mode: 'endless', difficulty: 'normal' });
    third.wave = 20; third.phase = 'lost'; // only ties the best: not a new one
    expect(saveRun(third)).toBe(false);
  });
});
