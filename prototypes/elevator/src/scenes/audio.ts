// Sound effects. Files come from the game-sfx skill (public/audio, records in sfx-credits.json).
// A name whose file did not load is skipped silently, so a sound can be added later by one line here.
// Only type imports here: the sim scripts and tests import this file from plain Node.
import type Phaser from 'phaser';
import { ampForStep, MAX_STEP, parseStep } from '../music/tracks.ts';
import { recall, remember } from '../storage.ts';

/** The pigeon attack sounds the player can compare in the game. The first one is the default. */
export const PIGEON_SETS: readonly { id: string; label: string }[] = [
  { id: 'splat', label: 'Splat' }, // the player's pick
  { id: 'slingshot', label: 'Slingshot' },
  { id: 'swoosh', label: 'Swoosh' },
];
const PIGEON_CUE = 'shot_pigeon';
const PIGEON_TAKES = [1, 2, 3];
const pigeonFiles = (setId: string): string[] => PIGEON_TAKES.map((n) => `${PIGEON_CUE}_${setId}_${n}`);

/** Cues that are one file each, under the same name. */
const SINGLE = [
  'shot_pizza', 'shot_laundry', 'shot_bowling',
  'kill_pop', 'elevator_ding', 'overcharge_start', 'door_hit', 'empty_warning',
];

/** The names game code passes to play(). */
export const CUES: readonly string[] = [...SINGLE, PIGEON_CUE];
/** Every audio file to load. */
export const SOUNDS: readonly string[] = [...SINGLE, ...PIGEON_SETS.flatMap((s) => pigeonFiles(s.id))];

// The pigeon files are levelled to each other (gain_db in sfx/sfx.json), so one volume fits every set.
const VOLUME: Record<string, number> = {
  shot_laundry: 0.5, shot_bowling: 0.55, shot_pigeon: 0.5, shot_pizza: 0.5,
  kill_pop: 0.4, elevator_ding: 0.5, overcharge_start: 0.6, door_hit: 0.9, empty_warning: 0.55,
};
const FAST = new Set(['shot_laundry', 'shot_bowling', 'shot_pizza', 'kill_pop', PIGEON_CUE]);
// Least time between two plays of one cue, in ms. An overcharged coop fires every 267 ms: at 240 a single
// coop is heard on every shot, and any number of coops at 2x speed stays near 4 sounds a second.
const gapFor = (cue: string): number => (cue === PIGEON_CUE ? 240 : FAST.has(cue) ? 60 : 200);

const MUTE_KEY = 'floored-muted';
const PIGEON_KEY = 'floored-pigeon-sound';

const VOLUME_KEY = 'floored-sound-volume';

export class Sfx {
  /** How many times each cue was triggered. Used by the browser playtest. */
  readonly played: Record<string, number> = {};
  private last = new Map<string, number>();
  private setIndex: number;
  private lastPigeonFile = '';

  private scene: Phaser.Scene;
  /** Our own copy: Phaser's `sound.mute` reads the live gain, which lags behind a change. */
  private isMuted: boolean;
  /** 0 to 10. Full is how loud the sounds have always been, so the slider only turns them down. */
  step: number;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.isMuted = recall(MUTE_KEY) === '1';
    scene.sound.mute = this.isMuted;
    this.step = parseStep(recall(VOLUME_KEY), MAX_STEP);
    scene.sound.volume = ampForStep(this.step);
    const saved = recall(PIGEON_KEY);
    this.setIndex = Math.max(0, PIGEON_SETS.findIndex((s) => s.id === saved)); // unknown value: the default
  }

  get muted(): boolean { return this.isMuted; }

  toggleMute(): void {
    this.isMuted = !this.isMuted;
    this.scene.sound.mute = this.isMuted;
    remember(MUTE_KEY, this.isMuted ? '1' : '0');
  }

  stepVolume(by: number): void {
    this.step = Math.max(0, Math.min(MAX_STEP, this.step + by));
    this.scene.sound.volume = ampForStep(this.step);
    remember(VOLUME_KEY, String(this.step));
  }

  /** The pigeon sound in use. */
  get pigeonSet(): { id: string; label: string } { return PIGEON_SETS[this.setIndex] ?? { id: '', label: '' }; }

  /** Switch to the next (or previous) pigeon sound, remember it, and play it once so the player hears the change. */
  cyclePigeonSet(by = 1): void {
    this.setIndex = (this.setIndex + by + PIGEON_SETS.length) % PIGEON_SETS.length;
    remember(PIGEON_KEY, this.pigeonSet.id);
    this.trigger(PIGEON_CUE);
  }

  play(cue: string): void {
    // Many floors can fire in the same instant: space repeats of one sound out.
    if (this.scene.time.now - (this.last.get(cue) ?? -1e9) < gapFor(cue)) return;
    this.trigger(cue);
  }

  private trigger(cue: string): void {
    const file = cue === PIGEON_CUE ? this.nextPigeonFile() : cue;
    if (!file || !this.scene.cache.audio.exists(file)) return;
    this.last.set(cue, this.scene.time.now);
    this.played[cue] = (this.played[cue] ?? 0) + 1;
    // Cents, and up to 2.5 dB quieter for the pigeons: stops rapid fire sounding identical.
    const spread = cue === PIGEON_CUE ? 240 : FAST.has(cue) ? 160 : 0;
    const level = cue === PIGEON_CUE ? 1 - Math.random() * 0.25 : 1;
    this.scene.sound.play(file, { volume: (VOLUME[cue] ?? 0.5) * level, detune: (Math.random() - 0.5) * spread });
  }

  /** A random take of the current set, never the one played just before. */
  private nextPigeonFile(): string | undefined {
    const loaded = pigeonFiles(this.pigeonSet.id).filter((f) => this.scene.cache.audio.exists(f));
    const fresh = loaded.filter((f) => f !== this.lastPigeonFile);
    const files = fresh.length ? fresh : loaded; // with one take loaded, repeat it rather than go silent
    const file = files[Math.floor(Math.random() * files.length)];
    if (file) this.lastPigeonFile = file;
    return file;
  }
}
