import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRun } from '../sim/sim.ts';
import type { Run } from '../sim/sim.ts';

// An in-memory stand-in for localStorage, so the store can bank a run and read it back.
const saved = new Map<string, string>();
vi.mock('../storage.ts', () => ({
  recall: (key: string) => saved.get(key) ?? null,
  remember: (key: string, value: string) => { saved.set(key, value); },
}));

type Store = typeof import('./progressStore.ts');
const { loadProgress, saveRun } = await import('./progressStore.ts');
/** One more tab of the game: its own copy of the module, over the same stored progress. */
async function openTab(): Promise<Store> { vi.resetModules(); return import('./progressStore.ts'); }
const ended = (mode: 'campaign' | 'endless' | 'classic', wave: number, won: boolean, difficulty: 'normal' | 'hard' = 'normal'): Run => {
  const run = createRun({ mode, difficulty });
  run.wave = wave; run.hp = won ? 12 : 0; run.phase = won ? 'won' : 'lost';
  return run;
};
const stored = () => JSON.parse(saved.get('floored-progress') ?? 'null');


describe('progress store', () => {
  it('keeps "New best!" for the run that earned it, even when the run was banked while it was still going', () => {
    const first = createRun({ mode: 'endless', difficulty: 'normal' });
    first.wave = 18; first.phase = 'lost';
    expect(saveRun(first)).toBe(true);
    expect(loadProgress().endless.normal).toBe(19);

    const second = createRun({ mode: 'endless', difficulty: 'normal' });
    second.wave = 20; second.phase = 'fight'; // the page is hidden mid-fight: banked
    expect(saveRun(second)).toBe(true);
    second.phase = 'lost'; // then the player comes back and loses in the same wave
    expect(saveRun(second)).toBe(true);
    expect(loadProgress().endless.normal).toBe(21);

    const third = createRun({ mode: 'endless', difficulty: 'normal' });
    third.wave = 20; third.phase = 'lost'; // only ties the best: not a new one
    expect(saveRun(third)).toBe(false);
  });
});

describe('two tabs of the game', () => {
  beforeEach(() => { saved.clear(); });

  it('keeps a campaign clear when a tab that opened earlier saves an endless run', async () => {
    const a = await openTab();
    const b = await openTab();
    a.loadProgress(); b.loadProgress(); // both open on an empty save
    a.saveRun(ended('campaign', 14, true));
    b.saveRun(ended('endless', 5, false));
    expect(stored().campaign.normal.cleared).toBe(true);
    expect(stored().endless.normal).toBe(6);
    expect(b.loadProgress().campaign.normal.cleared).toBe(true);
  });

  it('keeps an endless best from another tab when this tab clears the campaign', async () => {
    const a = await openTab();
    const b = await openTab();
    a.loadProgress(); b.loadProgress();
    a.saveRun(ended('endless', 9, false, 'hard'));
    b.saveRun(ended('campaign', 14, true));
    expect(stored().endless.hard).toBe(10);
    expect(stored().campaign.normal.cleared).toBe(true);
  });

  it('judges "New best!" against the save as the other tab left it', async () => {
    const a = await openTab();
    const b = await openTab();
    a.loadProgress(); b.loadProgress();
    a.saveRun(ended('endless', 19, false));
    expect(b.saveRun(ended('endless', 14, false))).toBe(false); // wave 15 does not beat the 20 saved by the other tab
  });

  it('shows what another tab saved without a reload', async () => {
    const a = await openTab();
    const b = await openTab();
    expect(b.loadProgress().campaign.normal.cleared).toBe(false);
    a.saveRun(ended('campaign', 14, true));
    b.saveRun(ended('endless', 0, false)); // saves nothing new, but reads the other tab's clear
    expect(b.loadProgress().campaign.normal.cleared).toBe(true);
  });

  it('picks up another tab\'s save from the storage event, before this tab saves anything', async () => {
    const page = new EventTarget(); // this tab's window: the store listens to it for other tabs' saves
    vi.stubGlobal('window', page);
    try {
      const b = await openTab();
      expect(b.loadProgress().campaign.normal.cleared).toBe(false);
      vi.stubGlobal('window', undefined); // the other tab has its own window
      const a = await openTab();
      a.saveRun(ended('campaign', 14, true));
      page.dispatchEvent(Object.assign(new Event('storage'), { key: 'floored-progress' }));
      expect(b.loadProgress().campaign.normal.cleared).toBe(true); // the mode screen reads this every frame: Hard shows as open
    } finally { vi.unstubAllGlobals(); }
  });

  it('does not write over a save from a newer build that appeared after this tab opened', async () => {
    const a = await openTab();
    a.loadProgress();
    const newer = JSON.stringify({ v: 99, anything: 'else' });
    saved.set('floored-progress', newer);
    a.saveRun(ended('campaign', 14, true));
    expect(saved.get('floored-progress')).toBe(newer);
  });
});

describe('a run that has ended', () => {
  beforeEach(() => { saved.clear(); });

  it('is saved when it is settled, with no results screen needed', async () => {
    const { settleRun } = await openTab();
    expect(settleRun(ended('campaign', 14, true)).fresh).toBe(true);
    expect(stored().campaign.normal).toEqual({ cleared: true, bestHp: 12, bestWave: 15 });
  });

  it('is settled once: the results screen reads the same verdict later', async () => {
    const { settleRun } = await openTab();
    const run = ended('endless', 11, false);
    const first = settleRun(run);
    expect(first.fresh).toBe(true);
    expect(settleRun(run)).toBe(first);
  });

  it('keeps the five-wave best and the win', async () => {
    const { settleRun } = await openTab();
    const run = ended('classic', 4, true);
    const verdict = settleRun(run);
    expect(verdict.fresh).toBe(true);
    expect(verdict.best).toMatchObject({ won: true, wave: 5, hp: 12 });
    expect(JSON.parse(saved.get('floored-best') ?? 'null')).toMatchObject({ won: true });
    expect(stored().classicWon).toBe(true);
  });
});
