// Turns a key press into the name the shortcuts use, whatever the keyboard layout. Pure, so tests can feed it plain objects.
export interface Press { key: string; keyCode: number }

/**
 * Latin letters come back in lower case, and digits, space, brackets and named keys (Enter, ArrowUp) as they are.
 * Anything else goes by key code: that is how a Cyrillic or Greek layout still reports W, and a French one
 * reports 1 for the key that types "&".
 */
export function shortcutKey({ key, keyCode }: Press): string {
  if (key.length !== 1) return key;
  if (/^[a-z0-9 [\]]$/i.test(key)) return key.toLowerCase();
  if ((keyCode >= 48 && keyCode <= 57) || (keyCode >= 65 && keyCode <= 90)) return String.fromCharCode(keyCode).toLowerCase();
  // Only for non-Latin letters: on a French layout code 219 is the ")" key.
  if (key > '\x7f') { if (keyCode === 219) return '['; if (keyCode === 221) return ']'; }
  return key;
}
