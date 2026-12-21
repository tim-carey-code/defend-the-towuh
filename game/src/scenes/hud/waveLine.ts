// The wave line for the campaign and endless mode, where a dot for every wave would not fit.
import type Phaser from 'phaser';
import { ENEMIES } from '../../sim/config.ts';
import { totalWaves, waveAt } from '../../sim/sim.ts';
import type { Run } from '../../sim/sim.ts';

/** True for a wave that brings a boss. */
export const isBossWave = (run: Run, index: number): boolean => !!waveAt(run, index)?.groups.some((g) => ENEMIES[g.kind].boss);

/**
 * Draws a progress bar from x to x + w with a notch at each boss wave, and returns the number to write beside it:
 * "7/15" in the campaign, the wave number in endless mode (which has no end to draw).
 */
export function waveLine(g: Phaser.GameObjects.Graphics, run: Run, x: number, y: number, w: number, h: number): string {
  const total = totalWaves(run);
  const done = run.phase === 'won' ? total : run.wave;
  if (!Number.isFinite(total)) return `${run.wave + 1}`;
  g.fillStyle(0x473d66).fillRect(x, y, w, h).fillStyle(0x8ac926).fillRect(x, y, Math.round((w * done) / total), h);
  for (let i = 0; i < total; i++) if (isBossWave(run, i)) g.fillStyle(0xffb86b).fillRect(Math.round(x + (w * (i + 1)) / total) - 3, y - 4, 6, h + 8);
  return `${Math.min(done + 1, total)}/${total}`;
}
