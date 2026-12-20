// Stand-in music for the browser tests: short tones as WAV files, served in place of public/music/ by a
// Playwright route. Nothing here ships, and the game has no test-only code path for it.
// Set MUSIC_REAL=1 to skip the stand-ins and run against the real files in public/music/.

/** A mono 8-bit sine WAV. Small, and Chromium plays it whatever the URL says. */
export function wav(seconds, hz, rate = 8000) {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate, 28); buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34);
  buf.write('data', 36); buf.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) buf[44 + i] = 128 + Math.round(40 * Math.sin((2 * Math.PI * hz * i) / rate));
  return buf;
}

export const STUB_SECONDS = [5, 6, 7, 8, 5, 6, 7, 8];
export const stubTracks = STUB_SECONDS.map((seconds, i) => ({
  id: `stub${i + 1}`, title: `Stub Tone ${i + 1}`, artist: `Test Artist ${i + 1}`,
  license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  sourceUrl: `https://example.invalid/music/stub${i + 1}`, creditLine: `Stub Tone ${i + 1} by Test Artist ${i + 1}`,
  file: `stub${i + 1}.ogg`, seconds, lufs: -16, genre: 'test', retrieved: '2026-12-19', originalSha256: '0',
}));
const files = new Map(stubTracks.map((t, i) => [t.file, wav(t.seconds, 220 + 55 * i)]));

/**
 * Serves tracks.json and the tone files for any /music/ request on this page.
 * `tracksJson` replaces the list (a string is sent as is, to test broken files; null answers 404); `missing` lists files that answer 404.
 * Returns what was asked for, so a test can check what loaded.
 */
export async function routeStubs(page, { tracksJson, missing = [] } = {}) {
  const asked = [];
  await page.route((u) => /^\/music\/[^/]+$/.test(u.pathname), async (route) => {
    const url = new URL(route.request().url());
    const name = decodeURIComponent(url.pathname.split('/').pop());
    asked.push(name);
    if (name === 'tracks.json') {
      if (tracksJson === null) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      const body = tracksJson === undefined ? JSON.stringify({ version: 1, tracks: stubTracks }) : typeof tracksJson === 'string' ? tracksJson : JSON.stringify(tracksJson);
      return route.fulfill({ status: 200, contentType: 'application/json', body });
    }
    const data = files.get(name);
    if (!data || missing.includes(name)) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    // Media elements ask for byte ranges; answer them so seeking and duration work.
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
    const headers = { 'content-type': 'audio/wav', 'accept-ranges': 'bytes' };
    if (!range) return route.fulfill({ status: 200, headers, body: data });
    const from = Number(range[1]), to = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
    return route.fulfill({ status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${data.length}` }, body: data.subarray(from, to + 1) });
  });
  return asked;
}
