import { describe, expect, it } from 'vitest';
import { randomSeed, seededRng, Shuffler, shuffled, PlayOrder } from './shuffle.ts';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const take = (s: Shuffler, n: number) => Array.from({ length: n }, () => s.next());

describe('seededRng', () => {
  it('repeats for one seed and differs between seeds', () => {
    const a = seededRng(7), b = seededRng(7), c = seededRng(8);
    const run = (r: () => number) => Array.from({ length: 5 }, r);
    expect(run(a)).toEqual(run(b));
    expect(run(seededRng(7))).not.toEqual(run(c));
    expect(run(seededRng(1)).every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it('randomSeed is a usable seed', () => {
    const s = randomSeed();
    expect(Number.isInteger(s) && s >= 0).toBe(true);
  });
});

describe('shuffled', () => {
  it('keeps every item once and leaves the input alone', () => {
    const src = ids(10);
    const out = shuffled(src, seededRng(3));
    expect([...out].sort()).toEqual([...src].sort());
    expect(src).toEqual(ids(10));
  });
});

describe('Shuffler', () => {
  it('plays every track once per bag, in a random order', () => {
    const all = ids(21);
    for (let seed = 1; seed <= 20; seed++) {
      const s = new Shuffler(all, seededRng(seed));
      for (let bag = 0; bag < 3; bag++) {
        const got = take(s, all.length);
        expect([...got].sort()).toEqual([...all].sort());
      }
    }
  });

  it('is not the listed order', () => {
    const all = ids(21);
    const got = take(new Shuffler(all, seededRng(5)), 21);
    expect(got).not.toEqual(all);
  });

  it('opens the first bag with the named first track, then shuffles', () => {
    const all = ids(8);
    const seconds = new Set<string | null>(), later = new Set<string | null>();
    for (let seed = 1; seed <= 50; seed++) {
      const s = new Shuffler(all, seededRng(seed), 't5');
      expect(s.peek()).toBe('t5');
      const bag = take(s, all.length);
      expect(bag[0]).toBe('t5');
      expect([...bag].sort()).toEqual([...all].sort());
      seconds.add(bag[1]!);
      later.add(s.next()); // the second bag is shuffled as usual
    }
    expect(seconds.size).toBeGreaterThan(3);
    expect(later.size).toBeGreaterThan(3);
  });

  it('ignores a first track that is not in the list, and skips it if it fails', () => {
    expect(take(new Shuffler(ids(4), seededRng(1), 'nope'), 4).sort()).toEqual(ids(4));
    const s = new Shuffler(ids(4), seededRng(1), 't2');
    s.fail('t2');
    const got = take(s, 3);
    expect(got).not.toContain('t2');
    expect([...got].sort()).toEqual(['t0', 't1', 't3']);
  });

  it('never opens a bag with the track that closed the last one', () => {
    for (const n of [2, 3, 5, 21]) {
      for (let seed = 1; seed <= 300; seed++) {
        const s = new Shuffler(ids(n), seededRng(seed));
        const got = take(s, n * 4);
        for (let i = 1; i < got.length; i++) if (i % n === 0) expect(got[i]).not.toBe(got[i - 1]);
      }
    }
  });

  it('gives different first tracks on different seeds', () => {
    const firsts = new Set<string | null>();
    for (let seed = 1; seed <= 40; seed++) firsts.add(new Shuffler(ids(21), seededRng(seed)).next());
    expect(firsts.size).toBeGreaterThan(8);
  });

  it('gives different orders on different seeds', () => {
    const a = take(new Shuffler(ids(21), seededRng(1)), 21).join();
    const b = take(new Shuffler(ids(21), seededRng(2)), 21).join();
    expect(a).not.toBe(b);
  });

  it('repeats a single track and alternates two', () => {
    expect(take(new Shuffler(['a'], seededRng(1)), 4)).toEqual(['a', 'a', 'a', 'a']);
    const two = take(new Shuffler(['a', 'b'], seededRng(9)), 8);
    for (let i = 1; i < two.length; i++) expect(two[i]).not.toBe(two[i - 1]);
  });

  it('returns null for an empty list and ignores repeated ids', () => {
    expect(new Shuffler([], seededRng(1)).next()).toBeNull();
    expect(new Shuffler([], seededRng(1)).peek()).toBeNull();
    const s = new Shuffler(['a', 'a', 'b'], seededRng(1));
    expect(take(s, 2).sort()).toEqual(['a', 'b']);
  });

  it('peek shows what next takes', () => {
    const s = new Shuffler(ids(6), seededRng(4));
    for (let i = 0; i < 20; i++) { const p = s.peek(); expect(s.peek()).toBe(p); expect(s.next()).toBe(p); }
  });

  it('skips a failed track at once and in every later bag, without stalling', () => {
    const s = new Shuffler(ids(5), seededRng(11));
    const upNext = s.peek()!;
    s.fail(upNext); // the preloaded next track failed
    const got = take(s, 4);
    expect(got).not.toContain(upNext);
    expect([...got].sort()).toEqual(ids(5).filter((i) => i !== upNext));
    expect(take(s, 8).every((t) => t !== upNext && t !== null)).toBe(true);
  });

  it('plays failed tracks again once forgiven, without repeating the last one', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const s = new Shuffler(ids(4), seededRng(seed));
      const playing = s.next()!;
      for (const id of ids(4)) if (id !== playing) s.fail(id);
      expect(s.peek()).toBe(playing); // the only one left
      s.forgive();
      expect(s.next()).not.toBe(playing);
    }
    const all = new Shuffler(ids(3), seededRng(2));
    for (const id of ids(3)) all.fail(id);
    expect(all.next()).toBeNull();
    all.forgive();
    expect(take(all, 3).sort()).toEqual(ids(3));
  });

  it('returns null once everything has failed, and recovers nothing by itself', () => {
    const s = new Shuffler(ids(3), seededRng(2));
    for (const id of ids(3)) s.fail(id);
    expect(s.next()).toBeNull();
    expect(s.peek()).toBeNull();
  });

  it('copes with failing the only track, and with failing the one that just played', () => {
    const one = new Shuffler(['a'], seededRng(1));
    expect(one.next()).toBe('a');
    one.fail('a');
    expect(one.next()).toBeNull();
    const two = new Shuffler(['a', 'b'], seededRng(1));
    const first = two.next()!;
    two.fail(first);
    expect(take(two, 3)).toEqual(['b', 'b', 'b']);
  });
});

describe('going back and forward', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const fresh = (seed = 3) => new PlayOrder(ids, seededRng(seed));

  it('has nothing before the first track', () => {
    const o = fresh();
    expect([o.canBack, o.back()]).toEqual([false, null]);
    const first = o.next();
    expect([o.canBack, o.back(), o.current]).toEqual([false, null, first]);
  });
  it('retraces the same tracks, then carries on with the same shuffle', () => {
    const plain = fresh(), o = fresh();
    const expected = Array.from({ length: 12 }, () => plain.next());
    const got = [o.next(), o.next(), o.next(), o.next()];
    expect([o.back(), o.back(), o.back()]).toEqual([got[2], got[1], got[0]]);
    expect(o.back()).toBeNull();
    for (let i = 1; i < 4; i++) { expect(o.peek()).toBe(got[i]); expect(o.next()).toBe(got[i]); }
    while (got.length < 12) { const up = o.peek(); got.push(o.next()); expect(got.at(-1)).toBe(up); }
    expect(got).toEqual(expected);
  });
  it('forgets a broken track in both directions', () => {
    const o = fresh();
    const [a, b, c] = [o.next()!, o.next()!, o.next()!];
    o.fail(b);
    expect(o.back()).toBe(a);
    expect(o.next()).toBe(c);
    o.back();
    o.fail(a); // the one now playing breaks: forward goes to the track stepped back over
    expect(o.current).toBeNull();
    expect(o.next()).toBe(c);
    expect(o.canBack).toBe(false);
  });
  it('keeps playing the last one standing, and gives up when none is', () => {
    const o = new PlayOrder(['x', 'y'], seededRng(1));
    const x = o.next()!;
    o.fail(x === 'x' ? 'y' : 'x');
    expect(o.next()).toBe(x);
    o.fail(x);
    expect([o.peek(), o.next(), o.back()]).toEqual([null, null, null]);
    o.forgive();
    expect([o.next(), o.next()].sort()).toEqual(['x', 'y']);
  });
});
