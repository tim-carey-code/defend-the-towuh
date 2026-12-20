import { describe, expect, it } from 'vitest';
import { shortcutKey } from './keys.ts';

const k = (key: string, keyCode: number) => shortcutKey({ key, keyCode });

describe('shortcutKey', () => {
  it('passes letters, digits, space and brackets through, in lower case', () => {
    expect([k('w', 87), k('W', 87), k('1', 49), k(' ', 32), k('[', 219), k(']', 221)]).toEqual(['w', 'w', '1', ' ', '[', ']']);
  });
  it('leaves named keys alone', () => {
    expect([k('Enter', 13), k('ArrowUp', 38), k('Escape', 27), k('Dead', 221)]).toEqual(['Enter', 'ArrowUp', 'Escape', 'Dead']);
  });
  it('goes by the key on a Cyrillic layout', () => {
    expect([k('ц', 87), k('Ц', 87), k('ы', 83), k('к', 82), k('х', 219), k('ъ', 221)]).toEqual(['w', 'w', 's', 'r', '[', ']']);
  });
  it('reads the unshifted digit row of a French layout', () => {
    expect([k('&', 49), k('é', 50), k('"', 51), k("'", 52)]).toEqual(['1', '2', '3', '4']);
    expect(k(')', 219)).toBe(')');
  });
  it('trusts the typed letter over the key code', () => expect(k('a', 81)).toBe('a'));
});
