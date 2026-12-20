// Background music: plays the shuffled tracks one after another through plain <audio> elements.
// No Phaser import: the scene hands in two small callbacks (is sound muted, is the game paused).
//
// Why <audio> and not Phaser's sound manager: Phaser's WebAudio path decodes a whole file to raw samples before it
// can play (about 106 MB for a 5 minute stereo track, measured; see the report), while an <audio> element streams
// the compressed file and holds only a few seconds. Phaser's own mute and volume do not reach it, so this class
// follows the mute and pause state itself.
//
// A failed load, a missing tracks.json or blocked storage must never break the game: every path ends in "music off".
import { recall, remember } from '../storage.ts';
import { PlayOrder, randomSeed, seededRng } from './shuffle.ts';
import type { Rng } from './shuffle.ts';
import { ampForStep, MAX_STEP, parseOn, parseStep, parseTracks } from './tracks.ts';
import type { Track } from './tracks.ts';

export const ON_KEY = 'floored-music-on';
export const VOLUME_KEY = 'floored-music-volume';
const CROSSFADE = 3; // seconds: the end of one track runs into the start of the next
const SKIP_FADE = 1; // seconds, for N and B
const RESTART_AFTER = 3; // Back restarts a track that has played longer than this
const START_FADE = 2; // seconds, for the first track and after turning music back on
const QUIET = 0.35; // paused: the music stays, at this share of its level
const LEVEL_RATE = 8; // how fast the level follows a change: it closes 1 - e^-8 = 99.97% of the gap in a second, most of it in 0.3 s
const TICK_MS = 100;
const FETCH_TIMEOUT_MS = 10_000;
// A lost connection looks the same as a missing file, so no failure is final. Each wait doubles up to its maximum.
const PRELOAD_WAIT_MS = { first: 2_000, max: 30_000 }; // before reading ahead again, so a short drop costs one track and not all
const RETRY_WAIT_MS = { first: 30_000, max: 300_000 }; // before the failed tracks get another chance
const LIST_WAIT_MS = { first: 5_000, max: 120_000 }; // before tracks.json is asked for again

interface Slot { track: Track; el: HTMLAudioElement; fade: number; goal: number; secs: number; chained: boolean; playing: boolean }

export interface MusicOptions {
  /** Folder holding tracks.json and the files, with a trailing slash. Relative to the page. */
  baseUrl?: string;
  /** True while all sound is muted (the M key). The music keeps its place and stays silent. */
  muted: () => boolean;
  /** True while the game is paused: the music plays on, quieter. */
  quiet: () => boolean;
  rng?: Rng;
}

export class MusicPlayer {
  /** 'loading' until tracks.json is read, 'ready' with tracks, 'none' when there is nothing to play. */
  status: 'loading' | 'ready' | 'none' = 'loading';
  tracks: Track[] = [];
  enabled = parseOn(recall(ON_KEY));
  step = parseStep(recall(VOLUME_KEY));
  /** Ids in the order they started, for the playtest. */
  readonly history: string[] = [];
  /** Ids that would not load, until they are given another chance. */
  readonly failed: string[] = [];
  /** performance.now() of the first input that unlocked playback, and of the first sound after it. */
  unlockedAt = -1;
  firstSoundAt = -1;

  private readonly baseUrl: string;
  private readonly opts: MusicOptions;
  private readonly rng: Rng;
  private order = new PlayOrder([], () => 0);
  private byId = new Map<string, Track>();
  private cur: Slot | null = null;
  private prev: Slot | null = null;
  private pre: { track: Track; el: HTMLAudioElement } | null = null;
  private freed = new WeakSet<HTMLAudioElement>();
  private unlocked = false;
  private level = 0; // the smoothed gain: slider, mute and pause folded together
  private timer: ReturnType<typeof setInterval> | null = null;
  private last = 0;
  private gone = false;
  private preloadAt = 0;
  private preloadWait = PRELOAD_WAIT_MS.first;
  private retryAt = Infinity;
  private retryWait = RETRY_WAIT_MS.first;
  private listAt = Infinity; // when to ask for tracks.json again, while there is no list
  private listWait = LIST_WAIT_MS.first;
  private listLoading = false;
  private readonly onVisibility = () => this.tick();
  private readonly onOnline = () => {
    this.preloadAt = 0;
    this.preloadWait = PRELOAD_WAIT_MS.first;
    this.retryWait = RETRY_WAIT_MS.first;
    this.listWait = LIST_WAIT_MS.first;
    if (this.status !== 'ready') void this.load();
    this.retryFailed();
    this.tick();
  };

  constructor(opts: MusicOptions) {
    this.opts = opts;
    this.baseUrl = opts.baseUrl ?? 'music/';
    this.rng = opts.rng ?? seededRng(randomSeed());
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('online', this.onOnline);
    void this.load();
  }

  // ---- What the rest of the game sees ----
  get track(): Track | null { return this.cur?.track ?? null; }
  get playing(): boolean { return !!this.cur && this.cur.playing && !this.cur.el.paused && !this.cur.el.ended; }
  /** Waiting for the first key or click before it may start. */
  get waitingForInput(): boolean { return this.status === 'ready' && this.enabled && !this.cur && !this.unlocked; }
  /** The element's real volume right now, 0 to 1. */
  get volume(): number { return this.cur?.el.volume ?? 0; }

  snapshot() {
    const el = this.cur?.el;
    return {
      status: this.status, enabled: this.enabled, step: this.step, unlocked: this.unlocked,
      trackId: this.cur?.track.id ?? null, title: this.cur?.track.title ?? '', artist: this.cur?.track.artist ?? '', playing: this.playing, volume: el?.volume ?? 0, level: this.level,
      position: el?.currentTime ?? 0, duration: el && Number.isFinite(el.duration) ? el.duration : 0,
      preloaded: this.pre?.track.id ?? null, history: [...this.history], failed: [...this.failed],
      tracks: this.tracks.map((t) => t.id), crossfading: !!this.prev,
      unlockedAt: this.unlockedAt, firstSoundAt: this.firstSoundAt,
    };
  }

  // ---- Controls ----
  /** Call on any key press or click. Browsers only allow sound after one. */
  input(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    if (this.unlockedAt < 0) this.unlockedAt = performance.now();
    this.tick();
  }

  toggle(): void {
    this.enabled = !this.enabled;
    remember(ON_KEY, this.enabled ? '1' : '0');
    this.tick();
  }

  setStep(step: number): void {
    this.step = Math.max(0, Math.min(MAX_STEP, Math.round(step)));
    remember(VOLUME_KEY, String(this.step));
  }
  stepVolume(by: number): void { this.setStep(this.step + by); }

  /** The next shuffled track, run in over a second. Does nothing while the music is off. */
  skip(): void {
    if (!this.enabled || !this.cur || this.status !== 'ready') return;
    this.startNext(SKIP_FADE);
  }

  /** The track before this one, or the start of this one once it has played a few seconds (or is the first). */
  back(): void {
    if (!this.enabled || !this.cur || this.status !== 'ready') return;
    const { el } = this.cur;
    const id = el.currentTime > RESTART_AFTER ? null : this.order.back();
    if (id) { this.start(id, SKIP_FADE); return; }
    this.cur.fade = 0; // run the start in, or the jump would click
    this.cur.secs = SKIP_FADE;
    try { el.currentTime = 0; } catch { /* not loaded yet, so it is at the start anyway */ }
  }

  /** Stops everything and frees the audio. Only the playtest and hot reload use it. */
  destroy(): void {
    this.gone = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('online', this.onOnline);
    if (this.timer) clearInterval(this.timer);
    for (const s of [this.cur, this.prev]) if (s) this.free(s.el);
    if (this.pre) this.free(this.pre.el);
    this.cur = this.prev = this.pre = null;
  }

  // ---- Loading the list ----
  private async load(): Promise<void> {
    if (this.listLoading || this.gone || this.tracks.length > 0) return;
    this.listLoading = true;
    this.listAt = Infinity;
    try {
      const ctl = new AbortController();
      const timeout = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
      let json: unknown;
      try {
        const res = await fetch(`${this.baseUrl}tracks.json`, { signal: ctl.signal });
        if (!res.ok) throw new Error(`tracks.json: ${res.status}`);
        json = await res.json();
      } finally { clearTimeout(timeout); }
      this.tracks = parseTracks(json);
    } catch { this.tracks = []; }
    this.listLoading = false;
    if (this.gone) return;
    if (this.tracks.length === 0) { // a lost connection looks like a missing list: ask again, a little later each time
      this.listAt = performance.now() + this.listWait;
      this.listWait = Math.min(LIST_WAIT_MS.max, this.listWait * 2);
    }
    this.byId = new Map(this.tracks.map((t) => [t.id, t]));
    this.order = new PlayOrder(this.tracks.map((t) => t.id), this.rng);
    this.status = this.tracks.length > 0 ? 'ready' : 'none';
    this.tick();
  }

  // ---- The clock ----
  private tick(): void {
    if (this.gone) return;
    const now = performance.now();
    const dt = Math.min(0.5, (now - this.last) / 1000);
    this.last = now;
    if (now >= this.retryAt) this.retryFailed();
    if (now >= this.listAt) void this.load();
    const want = this.enabled && this.unlocked && !document.hidden;

    if (want && this.status === 'ready' && !this.cur) this.startNext(START_FADE);

    // One level for the slider, mute and pause together, smoothed so none of them clicks.
    const target = want && !this.opts.muted() ? ampForStep(this.step) * (this.opts.quiet() ? QUIET : 1) : 0;
    this.level += (target - this.level) * (1 - Math.exp(-LEVEL_RATE * dt));
    if (Math.abs(target - this.level) < 0.002) this.level = target;

    for (const slot of [this.cur, this.prev]) {
      if (!slot) continue;
      const rate = dt / slot.secs;
      slot.fade = slot.fade < slot.goal ? Math.min(slot.goal, slot.fade + rate) : Math.max(slot.goal, slot.fade - rate);
      slot.el.volume = Math.max(0, Math.min(1, slot.fade * this.level));
    }
    if (this.prev && this.prev.fade <= 0) { this.free(this.prev.el); this.prev = null; }

    const cur = this.cur;
    if (cur) {
      if (want) this.resume(cur);
      else if (this.level <= 0.001 && !cur.el.paused) cur.el.pause(); // off or hidden: keep the place, stop the decoder
      const left = cur.el.duration - cur.el.currentTime;
      if (want && !cur.chained && Number.isFinite(left) && left <= CROSSFADE) this.startNext(Math.max(0.3, Math.min(CROSSFADE, left)));
      this.preload();
    }
  }

  private resume(slot: Slot): void {
    if (!slot.el.paused || slot.el.ended || this.playPending.has(slot.el)) return;
    this.playPending.add(slot.el);
    slot.el.play().then(() => {
      this.playPending.delete(slot.el);
      slot.playing = true;
      if (this.firstSoundAt < 0) this.firstSoundAt = performance.now();
    }, (err: unknown) => {
      this.playPending.delete(slot.el);
      if ((err as { name?: string } | null)?.name === 'NotAllowedError') this.unlocked = false; // wait for the next input
      else if ((err as { name?: string } | null)?.name !== 'AbortError') this.broken(slot.track.id, slot.el);
    });
  }
  private playPending = new WeakSet<HTMLAudioElement>();

  // ---- Moving between tracks ----
  private startNext(fadeSecs: number): void { this.start(this.order.next(), fadeSecs); }

  private start(id: string | null, fadeSecs: number): void {
    const track = id ? this.byId.get(id) : undefined;
    if (!track) {
      // Everything failed: leave what is playing alone, and give up quietly if nothing is.
      if (!this.cur) this.status = 'none';
      return;
    }
    let el: HTMLAudioElement;
    if (this.pre && this.pre.track.id === id) { el = this.pre.el; this.pre = null; }
    else el = this.makeEl(track);
    if (this.prev) this.free(this.prev.el); // skipping fast: the older fade-out just stops
    if (this.cur) { this.prev = this.cur; this.prev.goal = 0; this.prev.secs = fadeSecs; this.prev.chained = true; }
    this.cur = { track, el, fade: 0, goal: 1, secs: fadeSecs, chained: false, playing: false };
    this.history.push(track.id);
    el.addEventListener('ended', () => { if (this.cur?.el === el && !this.cur.chained) this.startNext(0.5); });
    el.addEventListener('playing', () => { if (this.firstSoundAt < 0) this.firstSoundAt = performance.now(); });
    this.resume(this.cur);
  }

  private makeEl(track: Track): HTMLAudioElement {
    const el = new Audio();
    el.preload = 'auto';
    el.volume = 0;
    el.addEventListener('error', () => this.broken(track.id, el));
    el.src = `${this.baseUrl}${encodeURIComponent(track.file)}`;
    return el;
  }

  /** Reads ahead: only the next track, and only once the current one is playing, so the two never fight for the network. */
  private preload(): void {
    if (!this.cur) return;
    const id = this.order.peek();
    if (this.pre && this.pre.track.id !== id) { this.free(this.pre.el); this.pre = null; } // Back changed what comes next
    if (this.pre || this.cur.el.readyState < 3 || performance.now() < this.preloadAt) return;
    const track = id ? this.byId.get(id) : undefined;
    if (!track || track.id === this.cur.track.id) return;
    const el = this.makeEl(track);
    el.addEventListener('canplay', () => { this.preloadWait = PRELOAD_WAIT_MS.first; }, { once: true });
    this.pre = { track, el };
  }

  private broken(id: string, el: HTMLAudioElement): void {
    if (this.freed.has(el) || this.gone) return;
    if (!this.failed.includes(id)) this.failed.push(id);
    this.order.fail(id);
    this.free(el);
    const now = performance.now();
    if (this.retryAt === Infinity) {
      this.retryAt = now + this.retryWait;
      this.retryWait = Math.min(RETRY_WAIT_MS.max, this.retryWait * 2);
    }
    if (this.pre?.el === el) {
      this.pre = null;
      this.preloadAt = now + this.preloadWait;
      this.preloadWait = Math.min(PRELOAD_WAIT_MS.max, this.preloadWait * 2);
    }
    if (this.prev?.el === el) this.prev = null;
    if (this.cur?.el === el) {
      this.cur = null;
      this.startNext(0.5); // the next shuffled track, now
    }
  }

  private retryFailed(): void {
    this.retryAt = Infinity;
    if (!this.failed.length) return;
    this.failed.length = 0;
    this.order.forgive();
    if (this.status === 'none') this.status = 'ready'; // the next tick starts a track
  }

  private free(el: HTMLAudioElement): void {
    this.freed.add(el);
    try { el.pause(); el.removeAttribute('src'); el.load(); } catch { /* already gone */ }
  }
}
