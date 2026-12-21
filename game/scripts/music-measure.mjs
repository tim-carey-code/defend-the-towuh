// Memory and start-up time: Web Audio decoding (what Phaser's sound manager does) vs streaming through <audio>,
// on a full-length real track from public/music. Usage: node scripts/music-measure.mjs [file.ogg]
// Numbers are the resident memory of every Chromium process, so the baseline of a bare page is subtracted.
import { createServer as http } from 'node:http';
import { createReadStream, rmSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
const FILE = process.argv[2] ?? 'the-rigged-game.ogg';
const dir = new URL('../public/music/', import.meta.url).pathname;
const srv = http((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0].slice(1));
  if (name === '') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>m</title>'); }
  if (!name.endsWith('.ogg')) { res.writeHead(404); return res.end(); }
  const path = dir + name; const size = statSync(path).size;
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
  if (m) { const a = +m[1], b = m[2] ? +m[2] : size - 1; res.writeHead(206, { 'content-type': 'audio/ogg', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); return createReadStream(path, { start: a, end: b }).pipe(res); }
  res.writeHead(200, { 'content-type': 'audio/ogg', 'accept-ranges': 'bytes', 'content-length': size }); createReadStream(path).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.on('listening', r));
const url = `http://127.0.0.1:${srv.address().port}/`;
const rssOf = (tag) => {
  const rows = execSync('ps -eo rss=,args=').toString().trim().split('\n').map((l) => l.trim());
  let sum = 0; for (const l of rows) if (l.includes(tag)) sum += Number(l.split(/\s+/)[0]);
  return Math.round(sum / 1024);
};
let n = 0;
async function run(kind) {
  const tag = `mtag${process.pid}x${n++}`;
  const browser = await chromium.launchPersistentContext(`${process.env.TMPDIR ?? '/tmp'}/${tag}`, { executablePath: '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
  const pid = tag;
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForTimeout(1500);
  const base = rssOf(pid);
  const t = await page.evaluate(async ([kind, f]) => {
    const t0 = performance.now();
    if (kind === 'webaudio') {
      const ctx = new AudioContext();
      const buf = await (await fetch(f)).arrayBuffer();
      const tF = performance.now();
      const dec = await ctx.decodeAudioData(buf);
      window.keep = dec;
      const src = ctx.createBufferSource(); src.buffer = dec; src.connect(ctx.destination); src.start();
      return { fetchMs: tF - t0, toStartMs: performance.now() - t0, seconds: dec.duration, rate: dec.sampleRate, channels: dec.numberOfChannels, floatMB: dec.length * dec.numberOfChannels * 4 / 1048576 };
    }
    const el = new Audio(f); window.keep = el;
    await new Promise((res, rej) => { el.addEventListener('playing', res, { once: true }); el.addEventListener('error', rej, { once: true }); el.play(); });
    return { toStartMs: performance.now() - t0, seconds: el.duration };
  }, [kind, FILE]);
  await page.waitForTimeout(kind === 'stream' ? 8000 : 3000);
  const after = rssOf(pid);
  const pos = kind === 'stream' ? await page.evaluate(() => window.keep.currentTime) : null;
  await browser.close();
  rmSync(`${process.env.TMPDIR ?? '/tmp'}/${tag}`, { recursive: true, force: true });
  return { kind, baselineMB: base, afterMB: after, deltaMB: after - base, ...t, pos };
}
for (const kind of ['webaudio', 'stream', 'webaudio', 'stream']) console.log(JSON.stringify(await run(kind)));
srv.close();
