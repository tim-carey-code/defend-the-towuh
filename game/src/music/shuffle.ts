// Random shuffle for the music player. No Phaser, no DOM: plain data in, plain data out, so tests can seed it.
//
// A "bag" is every playable track in a random order. The player takes from the bag until it is empty, then makes
// a new one, so nothing repeats until every track has played. A new bag never starts with the track that just ended.
// The list may name a first track: it opens the very first bag, and the rest of that bag is shuffled as usual.

export type Rng = () => number;

/** A small seeded generator (mulberry32). Same seed, same sequence. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh seed for a real session. Math.random is enough: nothing here is secret. */
export const randomSeed = (): number => Math.floor(Math.random() * 4294967296);

/** Fisher-Yates on a copy. */
export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export class Shuffler {
  private bag: string[] = [];
  private bad = new Set<string>();
  private last: string | null = null;
  private readonly ids: string[];
  private readonly rng: Rng;

  constructor(ids: readonly string[], rng: Rng, first: string | null = null) {
    this.rng = rng;
    this.ids = [...new Set(ids)]; // a repeated id would play twice per bag
    if (first !== null && this.ids.includes(first)) this.bag = [first, ...shuffled(this.ids.filter((id) => id !== first), rng)];
  }

  /** Tracks still allowed to play. */
  get playable(): string[] { return this.ids.filter((id) => !this.bad.has(id)); }

  /** The track that comes next, without taking it. Null when nothing can play. */
  peek(): string | null {
    this.fill();
    return this.bag[0] ?? null;
  }

  /** Takes the next track. Null when every track has failed (or there were none). */
  next(): string | null {
    this.fill();
    const id = this.bag.shift() ?? null;
    if (id !== null) this.last = id;
    return id;
  }

  /** A track that would not load: it is dropped from this bag and every later one until forgive(), and play carries on. */
  fail(id: string): void {
    this.bad.add(id);
    this.bag = this.bag.filter((b) => b !== id);
  }

  /** Gives every failed track another chance, later in this bag. */
  forgive(): void {
    this.bag.push(...shuffled([...this.bad], this.rng));
    this.bad.clear();
    if (this.bag.length > 1 && this.bag[0] === this.last) this.bag.push(this.bag.shift()!);
  }

  private fill(): void {
    this.bag = this.bag.filter((id) => !this.bad.has(id));
    if (this.bag.length > 0) return;
    const bag = shuffled(this.playable, this.rng);
    // Never open a bag with the track that closed the last one. With one track left there is no choice.
    if (bag.length > 1 && bag[0] === this.last) {
      const k = 1 + Math.floor(this.rng() * (bag.length - 1));
      [bag[0], bag[k]] = [bag[k]!, bag[0]!];
    }
    this.bag = bag;
  }
}

/** The shuffle with a memory, so the player can go back and then forward again through the same tracks. */
export class PlayOrder {
  private past: string[] = [];
  private ahead: string[] = []; // tracks stepped back over, nearest first
  private cur: string | null = null;
  private readonly shuffler: Shuffler;
  private static readonly KEEP = 200;

  constructor(ids: readonly string[], rng: Rng, first: string | null = null) { this.shuffler = new Shuffler(ids, rng, first); }

  get current(): string | null { return this.cur; }
  get canBack(): boolean { return this.past.length > 0; }

  /** What next() would give, without taking it. */
  peek(): string | null { return this.ahead[0] ?? this.shuffler.peek(); }

  /** Forward: first through tracks stepped back over, then on with the shuffle. Null when nothing can play. */
  next(): string | null {
    const id = this.ahead.shift() ?? this.shuffler.next();
    if (id === null) return null;
    if (this.cur !== null) this.past.push(this.cur);
    if (this.past.length > PlayOrder.KEEP) this.past.shift();
    this.cur = id;
    return id;
  }

  /** The track before this one, or null at the first. */
  back(): string | null {
    const id = this.past.pop();
    if (id === undefined) return null;
    if (this.cur !== null) this.ahead.unshift(this.cur);
    this.cur = id;
    return id;
  }

  /** A track that would not load disappears from both directions. */
  fail(id: string): void {
    this.past = this.past.filter((p) => p !== id);
    this.ahead = this.ahead.filter((a) => a !== id);
    if (this.cur === id) this.cur = null;
    this.shuffler.fail(id);
  }

  /** Failed tracks may come up in the shuffle again. */
  forgive(): void { this.shuffler.forgive(); }
}
