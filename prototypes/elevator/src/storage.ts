// Saved choices. A browser can refuse to store site data: the game still has to run, it just forgets.
export const recall = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
export const remember = (key: string, value: string): void => { try { localStorage.setItem(key, value); } catch { /* not saved */ } };
