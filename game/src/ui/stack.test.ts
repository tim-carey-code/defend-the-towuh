import { describe, expect, it } from 'vitest';
import { ScreenStack } from './stack.ts';

describe('screen stack', () => {
  it('goes back through covered screens, each with the focus it had', () => {
    const s = new ScreenStack<'menu' | 'settings'>();
    expect([s.top, s.depth, s.back()]).toEqual([null, 0, false]);
    s.open('menu'); s.focus = 1;
    s.open('settings'); s.focus = 4;
    expect([s.top, s.depth, s.has('menu')]).toEqual(['settings', 2, true]);
    expect(s.back()).toBe(true);
    expect([s.top, s.focus]).toEqual(['menu', 1]);
    s.open('settings');
    expect(s.focus).toBe(0);
  });
  it('opening the top screen again changes nothing; reset clears or replaces', () => {
    const s = new ScreenStack<'title' | 'menu'>();
    s.open('menu');
    const v = s.version;
    s.open('menu');
    expect([s.depth, s.version]).toEqual([1, v]);
    s.reset('title');
    expect([s.top, s.depth]).toEqual(['title', 1]);
    s.reset();
    expect(s.top).toBeNull();
    expect(s.version).toBeGreaterThan(v);
  });

  it('keeps the page of a screen while another covers it, and starts again at the first', () => {
    const s = new ScreenStack<string>();
    s.open('credits'); s.page = 3;
    s.open('other'); expect(s.page).toBe(0);
    s.back(); expect(s.page).toBe(3);
    s.back(); s.open('credits'); expect(s.page).toBe(0);
  });
});
