// The best run so far. Pure: the end screen loads and saves it.
import { ENEMIES } from './sim/config.ts';
import type { EnemyKind } from './sim/config.ts';
import type { Run } from './sim/sim.ts';

export const BEST_KEY = 'floored-best';
export interface Best { won: boolean; wave: number; hp: number; kills: number }

export const resultOf = (run: Run): Best => ({ won: run.phase === 'won', wave: run.wave + 1, hp: run.hp, kills: run.stats.kills });

/** A win beats a loss, then the later wave, then more health left, then more stopped. Equal is not better. */
export function isBetter(a: Best, b: Best | null): boolean {
  if (!b) return true;
  for (const [x, y] of [[+a.won, +b.won], [a.wave, b.wave], [a.hp, b.hp], [a.kills, b.kills]] as const) if (x !== y) return x > y;
  return false;
}

/** A saved best run, or null for anything malformed. */
export function parseBest(raw: string | null): Best | null {
  try {
    const b = JSON.parse(raw ?? 'null') as Partial<Best> | null;
    if (!b || typeof b.won !== 'boolean') return null;
    const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
    return whole(b.wave) && whole(b.hp) && whole(b.kills) ? { won: b.won, wave: b.wave, hp: b.hp, kills: b.kills } : null;
  } catch { return null; }
}

/** "9, mostly Movers": how many got in, and the kind that took the most health. */
export function gotIn(run: Run): string {
  const { leaks, leakDamage } = run.stats;
  if (!leaks) return '0';
  const worst = (Object.keys(leakDamage) as EnemyKind[]).reduce((a, b) => (leakDamage[b] > leakDamage[a] ? b : a));
  const { name, boss } = ENEMIES[worst];
  return `${leaks}, mostly ${name}${boss ? '' : 's'}`; // there is only one of each boss
}
