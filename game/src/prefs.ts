// Player preferences that are not about sound. Saved like the other settings, and the page is never blocked by a refusal to store.
import { recall, remember } from './storage.ts';

export const MOTION_KEY = 'floored-reduce-motion';
let reduced: boolean | null = null;

/** No screen shake and no white flashes. Starts from the system setting until the player chooses. */
export function reduceMotion(): boolean {
  if (reduced === null) {
    const saved = recall(MOTION_KEY);
    reduced = saved !== null ? saved === '1' : typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return reduced;
}

export function setReduceMotion(on: boolean): void {
  reduced = on;
  remember(MOTION_KEY, on ? '1' : '0');
}
