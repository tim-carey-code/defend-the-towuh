import { beforeEach, describe, expect, it } from 'vitest';
import { recall, remember } from './storage.ts';

// A fresh in-memory Storage each test, standing in for the browser's site data.
const memory = (): Storage => {
  let m: Record<string, string> = {};
  return {
    get length() { return Object.keys(m).length; },
    clear: () => { m = {}; },
    getItem: (k) => (k in m ? m[k]! : null),
    key: (i) => Object.keys(m)[i] ?? null,
    removeItem: (k) => { delete m[k]; },
    setItem: (k, v) => { m[k] = String(v); },
  };
};

describe('saved choices', () => {
  beforeEach(() => { Object.defineProperty(globalThis, 'localStorage', { value: memory(), configurable: true }); });

  it('reads and writes the new keys plainly', () => {
    expect(recall('floored-best')).toBeNull();
    remember('floored-best', '{"won":true}');
    expect(recall('floored-best')).toBe('{"won":true}');
  });

  it('migrates an old towuh value to the new key, once', () => {
    localStorage.setItem('towuh-best', '{"won":false}');
    expect(recall('floored-best')).toBe('{"won":false}');
    expect(localStorage.getItem('floored-best')).toBe('{"won":false}');
    expect(localStorage.getItem('towuh-best')).toBeNull();
    expect(recall('floored-best')).toBe('{"won":false}');
  });

  it('prefers the new key when both exist', () => {
    localStorage.setItem('towuh-tips', 'build');
    localStorage.setItem('floored-tips', 'build,start');
    expect(recall('floored-tips')).toBe('build,start');
    expect(localStorage.getItem('towuh-tips')).toBe('build');
  });

  it('leaves keys the game never renamed alone', () => {
    localStorage.setItem('other', 'x');
    expect(recall('other')).toBe('x');
    expect(recall('never-saved')).toBeNull();
  });
});
