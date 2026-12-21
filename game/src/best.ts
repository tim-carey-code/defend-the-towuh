// The best run so far in the five-wave game. Pure: progressStore.ts loads and saves it.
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
/** The kind of enemy that took the most health, or null when nothing got in. */
export function worstLeak(run: Run): EnemyKind | null {
  const { leaks, leakDamage } = run.stats;
  if (!leaks) return null;
  return (Object.keys(leakDamage) as EnemyKind[]).reduce((a, b) => (leakDamage[b] > leakDamage[a] ? b : a));
}

export function gotIn(run: Run): string {
  const worst = worstLeak(run);
  if (!worst) return '0';
  const { name, boss } = ENEMIES[worst];
  return `${run.stats.leaks}, mostly ${name}${boss ? '' : 's'}`; // there is only one of each boss
}

/**
 * After a loss: what would have stopped the enemy that took the most health. Flyers need a Pigeon Coop and armour
 * wants a Bowling Alley; a tower that had one was missing the Super on it. A new player who skipped the warnings
 * or the fight tip learns it here.
 */
export function lesson(run: Run): string | null {
  if (run.phase !== 'lost') return null;
  // Simulated players who call into a called wave win about a third as often: the tower never gets its shops.
  if (run.stats.chainedCalls > 0) return 'Next time: call waves early one at a time. Each call skips the shop, and the tower falls behind.';
  const worst = worstLeak(run);
  if (!worst) return null;
  const e = ENEMIES[worst];
  const has = (kind: string) => run.floors.some((f) => f.kind === kind);
  const who = e.boss ? e.name : `${e.name}s`;
  const [is, them, come] = e.boss ? ['flies', 'it', 'comes'] : ['fly', 'them', 'come'];
  if (e.air) return has('pigeon') ? `Next time: ride to the Pigeon Coop when ${who} ${come}, or build another.` : `Next time: ${who} ${is}, and only a Pigeon Coop can hit ${them}.`;
  if (e.armor > 0) return has('bowling') ? `Next time: ride to the Bowling Alley when ${who} ${come}.` : `Next time: ${who} ${e.boss ? 'has' : 'have'} armor, and a Bowling Alley beats armor.`;
  return null;
}
