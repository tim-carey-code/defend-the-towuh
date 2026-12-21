import { describe, expect, it } from 'vitest';
import { bestLine, campaignStars, freshProgress, hardOpen, isFromNewerBuild, parseProgress, PROGRESS_VERSION, recordRun } from './progress.ts';
import { createRun } from './sim/sim.ts';
import type { Best } from './best.ts';
import type { Mode } from './sim/config.ts';

const finished = (mode: Mode, wave: number, hp: number, won: boolean, difficulty: 'normal' | 'hard' = 'normal') => {
  const run = createRun({ mode, difficulty });
  run.wave = wave; run.hp = hp; run.phase = won ? 'won' : 'lost';
  return run;
};

describe('saved progress', () => {
  it('reads back exactly what it saved', () => {
    let p = freshProgress();
    p = recordRun(p, finished('campaign', 14, 17, true)).progress;
    p = recordRun(p, finished('endless', 21, 0, false)).progress;
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
    expect(p.campaign.normal).toEqual({ cleared: true, bestHp: 17, bestWave: 15 });
    expect(p.endlessBest).toBe(22);
  });

  it('migrates the old best-run record: a win in the five-wave game carries over', () => {
    const won: Best = { won: true, wave: 5, hp: 14, kills: 160 }, lost: Best = { ...won, won: false };
    expect(parseProgress(null, won).classicWon).toBe(true);
    expect(parseProgress(null, lost).classicWon).toBe(false);
    expect(parseProgress(null, null)).toEqual(freshProgress());
    // The old record also fills in a v1 save that never saw it.
    expect(parseProgress(JSON.stringify(freshProgress()), won).classicWon).toBe(true);
  });

  it('starts fresh from anything it cannot read, and never throws', () => {
    const junk = [null, '', 'nope', '5', '[]', '{}', '{"v":99}', `{"v":${PROGRESS_VERSION},"campaign":5}`, '{"v":1,"endlessBest":-3}', '\u0000'];
    for (const raw of junk) expect(parseProgress(raw)).toEqual(freshProgress());
    // A good save with a damaged field keeps the good parts.
    const partly = parseProgress(JSON.stringify({ v: 1, classicWon: true, endlessBest: 'many', campaign: { normal: { cleared: true, bestHp: 12, bestWave: 15 } } }));
    expect(partly.classicWon).toBe(true);
    expect(partly.endlessBest).toBe(0);
    expect(partly.campaign.normal.cleared).toBe(true);
    expect(partly.campaign.hard.cleared).toBe(false);
  });

  it('keeps the better result, and a loss never erases a clear', () => {
    let p = recordRun(freshProgress(), finished('campaign', 14, 9, true)).progress;
    const worse = recordRun(p, finished('campaign', 14, 5, true));
    expect(worse.better).toBe(false);
    p = recordRun(p, finished('campaign', 10, 0, false)).progress;
    expect(p.campaign.normal).toEqual({ cleared: true, bestHp: 9, bestWave: 15 });
    expect(recordRun(p, finished('campaign', 14, 15, true)).progress.campaign.normal.bestHp).toBe(15);
  });

  it('opens Hard after a Normal clear and counts stars', () => {
    let p = freshProgress();
    expect(hardOpen(p)).toBe(false);
    expect(campaignStars(p)).toBe(0);
    p = recordRun(p, finished('campaign', 14, 6, true)).progress;
    expect(hardOpen(p)).toBe(true);
    expect(campaignStars(p)).toBe(1); // cleared, but under half health
    p = recordRun(p, finished('campaign', 14, 12, true)).progress;
    expect(campaignStars(p)).toBe(2);
    p = recordRun(p, finished('campaign', 14, 3, true, 'hard')).progress;
    expect(campaignStars(p)).toBe(3);
  });

  it('says how far the player got', () => {
    const p = recordRun(freshProgress(), finished('campaign', 8, 0, false)).progress;
    expect(bestLine(p, 'campaign', 'normal', 15)).toBe('Reached wave 9 of 15');
    expect(bestLine(p, 'campaign', 'hard', 15)).toBe('Not played yet');
    expect(bestLine(p, 'endless', 'normal', Infinity)).toBe('Not played yet');
  });
});

describe('how many waves a run counts', () => {
  it('does not count the wave that is still waiting to be started', () => {
    const waiting = createRun({ mode: 'campaign' });
    waiting.wave = 6; // phase is build
    expect(recordRun(freshProgress(), waiting).progress.campaign.normal.bestWave).toBe(6);
    const fighting = createRun({ mode: 'campaign' });
    fighting.wave = 6; fighting.phase = 'fight';
    expect(recordRun(freshProgress(), fighting).progress.campaign.normal.bestWave).toBe(7);
  });
  it('leaves the endless best at 0 for a run that never fought', () => {
    const run = createRun({ mode: 'endless' });
    const r = recordRun(freshProgress(), run);
    expect(r.progress.endlessBest).toBe(0);
    expect(r.better).toBe(false);
  });
});

describe('a save from a newer build', () => {
  it('is recognised, so it can be left alone instead of replaced', () => {
    expect(isFromNewerBuild(JSON.stringify({ v: PROGRESS_VERSION + 1, endlessBest: 40 }))).toBe(true);
    expect(isFromNewerBuild(JSON.stringify({ v: PROGRESS_VERSION }))).toBe(false);
    expect(isFromNewerBuild('not json')).toBe(false);
    expect(isFromNewerBuild(null)).toBe(false);
  });
});
