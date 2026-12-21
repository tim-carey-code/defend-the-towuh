// Runs the built game in Cloudflare's own local server and checks that music can be fetched in pieces, as Safari needs.
// Usage: npm run build && npm run smoke:hosting
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { unstable_dev } from 'wrangler';

const tracks = readdirSync('dist/music').filter((f) => /\.(mp3|ogg)$/.test(f));
assert.ok(tracks.length, 'dist/music has no tracks');
const worker = await unstable_dev('worker/index.ts', { config: 'wrangler.jsonc', local: true, logLevel: 'error', experimental: { disableExperimentalWarning: true } });
try {
  const get = (path, headers = {}) => worker.fetch(path, { headers });
  for (const type of ['mp3', 'ogg']) {
    const name = tracks.find((f) => f.endsWith(type));
    const file = readFileSync(`dist/music/${name}`), path = `/music/${encodeURIComponent(name)}`;
    for (const [range, a, b] of [['bytes=0-1', 0, 1], ['bytes=1000-1999', 1000, 1999], ['bytes=1000-', 1000, file.length - 1]]) {
      const r = await get(path, { range });
      assert.equal(r.status, 206, `${name} ${range}`);
      assert.equal(r.headers.get('content-range'), `bytes ${a}-${b}/${file.length}`);
      assert.match(r.headers.get('content-type'), /audio|ogg/);
      assert.ok(Buffer.from(await r.arrayBuffer()).equals(file.subarray(a, b + 1)), `${name} ${range}: wrong bytes`);
    }
    const whole = await get(path);
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('accept-ranges'), 'bytes');
    assert.ok(Buffer.from(await whole.arrayBuffer()).equals(file), `${name}: wrong file`);
  }
  assert.ok(Array.isArray((await (await get('/music/tracks.json')).json()).tracks ?? []), 'tracks.json loads');
  assert.equal((await get('/music/not-there.mp3')).status, 404);
  const home = await get('/');
  assert.equal((await get('/og-image.png')).headers.get('content-type'), 'image/png', 'the sharing picture is served');
  assert.match(await home.text(), /<title>Floored/);
  console.log('[hosting] ok  music is served in pieces, and the rest of the game is unchanged');
  // A preview build (FLOORED_PREVIEW=1) asks search engines to stay away, on the page and on every file; a release does not.
  const preview = existsSync('dist/_headers');
  for (const path of ['/', `/music/${encodeURIComponent(tracks[0])}`]) assert.equal((await get(path)).headers.get('x-robots-tag'), preview ? 'noindex' : null, `${path}: X-Robots-Tag`);
  console.log(`[hosting] ok  ${preview ? 'a preview: kept out of search results' : 'a release: open to search engines'}`);
} finally { await worker.stop(); }
