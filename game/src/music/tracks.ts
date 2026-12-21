// The track list file (public/music/tracks.json) and the saved music choices. Pure functions: no DOM, no Phaser.

export interface Track {
  id: string;
  title: string;
  artist: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  creditLine: string;
  /** File name inside the music folder. */
  file: string;
  seconds: number;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Reads the parsed tracks.json. Anything malformed is dropped rather than thrown: no list means no music. */
export function parseTracks(json: unknown): Track[] {
  const list = (json as { tracks?: unknown } | null)?.tracks;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const raw of list) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = str(r.id).trim();
    // Only the file name counts: the list can never point the player outside the music folder.
    const named = str(r.file).trim().replace(/^.*[\\/]/, '');
    const file = named && named !== '.' && named !== '..' ? named : (id ? `${id}.ogg` : '');
    if (!id || !file || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, file,
      title: str(r.title) || id, artist: str(r.artist) || 'Unknown artist',
      license: str(r.license), licenseUrl: str(r.licenseUrl), sourceUrl: str(r.sourceUrl), creditLine: str(r.creditLine),
      seconds: typeof r.seconds === 'number' && r.seconds > 0 ? r.seconds : 0,
    });
  }
  return out;
}

/** The track that opens every session (`first` in tracks.json), or null when it is missing or names no listed track. */
export function parseFirst(json: unknown, tracks: readonly Track[]): string | null {
  const first = str((json as { first?: unknown } | null)?.first).trim();
  return tracks.some((t) => t.id === first) ? first : null;
}

/** Every .ogg has an .mp3 beside it, for browsers that cannot play Ogg Vorbis (Safari before 18.4). */
export const fileToPlay = (file: string, ogg: boolean): string => (ogg ? file : file.replace(/\.ogg$/i, '.mp3'));

export const MAX_STEP = 10;
export const DEFAULT_STEP = 5;

/** Slider steps are 0 to 10. The sound is the square of the slider, so each step feels about as big as the last. */
export const ampForStep = (step: number): number => (Math.max(0, Math.min(MAX_STEP, step)) / MAX_STEP) ** 2;

/** A saved volume step. Anything that is not a whole number from 0 to 10 falls back to the default. */
export function parseStep(raw: string | null, fallback = DEFAULT_STEP): number {
  if (raw === null || !/^\d{1,2}$/.test(raw.trim())) return fallback;
  const n = Number(raw);
  return n >= 0 && n <= MAX_STEP ? n : fallback;
}

/** A saved on/off choice. Only an explicit '0' turns music off. */
export const parseOn = (raw: string | null): boolean => raw !== '0';
