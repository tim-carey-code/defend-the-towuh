// Saved choices. A browser can refuse to store site data: the game still has to run, it just forgets.
// Keys were renamed from 'towuh-*' to 'floored-*': the first recall of a new key migrates the old value across.
const LEGACY: Record<string, string> = {
  'floored-best': 'towuh-best',
  'floored-tips': 'towuh-tips',
  'floored-muted': 'towuh-muted',
  'floored-pigeon-sound': 'towuh-pigeon-sound',
  'floored-sound-volume': 'towuh-sound-volume',
  'floored-music-on': 'towuh-music-on',
  'floored-music-volume': 'towuh-music-volume',
};

export const recall = (key: string): string | null => {
  try {
    const value = localStorage.getItem(key);
    if (value !== null || !(key in LEGACY)) return value;
    const old = localStorage.getItem(LEGACY[key]!);
    if (old === null) return null;
    try {
      localStorage.setItem(key, old);
      localStorage.removeItem(LEGACY[key]!);
    } catch { /* the copy is retried on the next read */ }
    return old;
  } catch { return null; }
};
export const remember = (key: string, value: string): void => { try { localStorage.setItem(key, value); } catch { /* not saved */ } };
