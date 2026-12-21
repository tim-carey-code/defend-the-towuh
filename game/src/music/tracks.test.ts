import { describe, expect, it } from 'vitest';
import { ampForStep, DEFAULT_STEP, MAX_STEP, parseFirst, parseOn, parseStep, parseTracks } from './tracks.ts';
import list from '../../public/music/tracks.json';

describe('parseTracks', () => {
  it('reads a good list', () => {
    const t = parseTracks({ version: 1, tracks: [{ id: 'a', title: 'A', artist: 'X', license: 'CC0', licenseUrl: 'u', sourceUrl: 's', creditLine: 'c', file: 'a.ogg', seconds: 120 }] });
    expect(t).toEqual([{ id: 'a', title: 'A', artist: 'X', license: 'CC0', licenseUrl: 'u', sourceUrl: 's', creditLine: 'c', file: 'a.ogg', seconds: 120 }]);
  });
  it('gives nothing for anything that is not a list', () => {
    for (const bad of [null, undefined, 5, 'x', [], {}, { tracks: 3 }, { tracks: {} }]) expect(parseTracks(bad)).toEqual([]);
  });
  it('drops entries without an id and repeated ids, and fills gaps', () => {
    const t = parseTracks({ tracks: [null, 7, {}, { id: 'a' }, { id: 'a', title: 'again' }, { id: 'b', title: 'B', file: 'dir/b.ogg' }] });
    expect(t.map((x) => x.id)).toEqual(['a', 'b']);
    expect(t[0]).toMatchObject({ title: 'a', artist: 'Unknown artist', file: 'a.ogg', seconds: 0 });
    expect(t[1]!.file).toBe('b.ogg');
  });
  it('never lets a file name leave the music folder', () => {
    expect(parseTracks({ tracks: [{ id: 'a', file: '../../secret.ogg' }] })[0]!.file).toBe('secret.ogg');
  });
});

describe('parseFirst', () => {
  const tracks = parseTracks({ tracks: [{ id: 'a' }, { id: 'b' }] });
  it('names a listed track', () => {
    expect(parseFirst({ first: 'b', tracks: [] }, tracks)).toBe('b');
    expect(parseFirst({ first: ' a ' }, tracks)).toBe('a');
  });
  it('is null when missing, malformed or not in the list', () => {
    for (const bad of [null, undefined, 5, {}, { first: 7 }, { first: '' }, { first: 'c' }]) expect(parseFirst(bad, tracks)).toBeNull();
  });
  it('the real list opens with Dragged Through Hellfire', () => {
    expect(parseFirst(list, parseTracks(list))).toBe('dragged-through-hellfire');
  });
});

describe('volume and saved choices', () => {
  it('maps steps to a squared amplitude', () => {
    expect(ampForStep(0)).toBe(0);
    expect(ampForStep(MAX_STEP)).toBe(1);
    expect(ampForStep(5)).toBeCloseTo(0.25);
    expect(ampForStep(-3)).toBe(0);
    expect(ampForStep(99)).toBe(1);
  });
  it('tolerates bad saved volumes', () => {
    for (const bad of [null, '', 'loud', '11', '-1', '5.5', 'NaN', '99999']) expect(parseStep(bad)).toBe(DEFAULT_STEP);
    expect(parseStep('0')).toBe(0);
    expect(parseStep('10')).toBe(10);
    expect(parseStep('7')).toBe(7);
  });
  it('is on unless saved as 0', () => {
    expect(parseOn(null)).toBe(true);
    expect(parseOn('1')).toBe(true);
    expect(parseOn('garbage')).toBe(true);
    expect(parseOn('0')).toBe(false);
  });
});
