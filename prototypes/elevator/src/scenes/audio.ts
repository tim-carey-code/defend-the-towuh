// Sound effects. Files come from the game-sfx skill (public/audio, records in sfx-credits.json).
// A name missing from SOUNDS is skipped silently, so a sound can be added later by one line here.
import type Phaser from 'phaser';

export const SOUNDS = [
  'shot_pizza', 'shot_laundry', 'shot_bowling', 'shot_pigeon',
  'kill_pop', 'elevator_ding', 'overcharge_start', 'door_hit', 'empty_warning',
] as const;

const VOLUME: Record<string, number> = {
  shot_laundry: 0.5, shot_bowling: 0.55, shot_pigeon: 0.5, shot_pizza: 0.5,
  kill_pop: 0.4, elevator_ding: 0.5, overcharge_start: 0.6, door_hit: 0.9, empty_warning: 0.55,
};
const FAST = new Set(['shot_laundry', 'shot_bowling', 'shot_pigeon', 'shot_pizza', 'kill_pop']);
const MUTE_KEY = 'towuh-muted';

export class Sfx {
  /** How many times each sound was triggered. Used by the browser playtest. */
  readonly played: Record<string, number> = {};
  private last = new Map<string, number>();

  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    scene.sound.mute = localStorage.getItem(MUTE_KEY) === '1';
  }

  get muted(): boolean { return this.scene.sound.mute; }

  toggleMute(): void {
    this.scene.sound.mute = !this.scene.sound.mute;
    localStorage.setItem(MUTE_KEY, this.scene.sound.mute ? '1' : '0');
  }

  play(name: string): void {
    if (!this.scene.cache.audio.exists(name)) return;
    // Many floors can fire in the same instant: space repeats of one sound out.
    const now = this.scene.time.now;
    if (now - (this.last.get(name) ?? -1e9) < (FAST.has(name) ? 60 : 200)) return;
    this.last.set(name, now);
    this.played[name] = (this.played[name] ?? 0) + 1;
    const detune = FAST.has(name) ? (Math.random() - 0.5) * 160 : 0; // cents: stops rapid fire sounding identical
    this.scene.sound.play(name, { volume: VOLUME[name] ?? 0.5, detune });
  }
}
