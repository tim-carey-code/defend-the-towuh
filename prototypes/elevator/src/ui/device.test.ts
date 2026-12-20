import { expect, test } from 'vitest';
import { needsTurning, pickTouchUi } from './device.ts';

test('the main pointer picks the HUD, and ?ui= overrides it', () => {
  expect(pickTouchUi('', true)).toBe(true);
  expect(pickTouchUi('', false)).toBe(false);
  expect(pickTouchUi('?ui=touch', false)).toBe(true);
  expect(pickTouchUi('?ui=desktop', true)).toBe(false);
  expect(pickTouchUi('?ui=nonsense', true)).toBe(true);
});

test('only an upright phone has to be turned', () => {
  expect(needsTurning(true, 390, 844)).toBe(true);
  expect(needsTurning(true, 844, 390)).toBe(false);
  expect(needsTurning(true, 768, 1024)).toBe(false); // upright tablet
  expect(needsTurning(false, 390, 844)).toBe(false); // narrow desktop window
});
