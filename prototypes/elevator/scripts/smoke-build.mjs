// Opens the production build and checks it draws, has no errors and hides the test hook.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { existsSync } from 'node:fs';
import { ART } from '../src/art/manifest.ts';
import { routeStubs } from './music-stubs.mjs';
const server = await preview({ preview: { host: '127.0.0.1', port: 4199 }, logLevel: 'error' });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  // The production build has no debug hook, so watch the audio elements the game plays instead.
  await page.addInitScript(() => {
    window.__media = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { window.__media.push(this); return play.apply(this, a); };
  });
  // The real tracks when they are in public/music, otherwise short stand-in tones.
  const real = existsSync(new URL('../public/music/tracks.json', import.meta.url));
  if (!real) await routeStubs(page);
  const music = [];
  page.on('response', (r) => { if (new URL(r.url()).pathname.startsWith('/music/')) music.push({ name: decodeURIComponent(new URL(r.url()).pathname.split('/').pop()), status: r.status(), type: r.headers()['content-type'] }); });
  const pictures = new Set(); // not the tab icon
  page.on('response', (r) => { if (r.url().startsWith('http') && !r.url().includes('/icons/') && r.ok() && r.headers()['content-type'] === 'image/png') pictures.add(new URL(r.url()).pathname.slice(1)); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('canvas').waitFor();
  await page.waitForTimeout(800);
  assert.ok(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Jersey 10') && f.status === 'loaded')), 'the sign font should load');
  await page.keyboard.press('Enter'); // Play
  for (const k of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(k); // Classic, on the screen that asks which game
  await page.waitForTimeout(300);
  for (const k of ['1', '2', 'Space']) { await page.keyboard.press(k); await page.waitForTimeout(150); }
  // Music starts on the first key press: the list is fetched and a track plays.
  await page.waitForFunction(() => window.__media.some((m) => m.currentTime > 0.5 && !m.paused), null, { timeout: 15000 });
  const list = music.find((m) => m.name === 'tracks.json');
  assert.ok(list && list.status === 200 && /json/.test(list.type), `tracks.json should load: ${JSON.stringify(list)}`);
  const files = music.filter((m) => m.name !== 'tracks.json');
  assert.ok(files.length >= 1 && files.every((m) => [200, 206].includes(m.status) && /audio|ogg|octet/.test(m.type)), `a track should load: ${JSON.stringify(files)}`);
  assert.ok(files.length <= 3, `only the playing and the next track load, not ${files.length} requests`);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: 'playtest-out/production.png' });
  // window.game is also the #game element, so look for the Phaser part of it.
  assert.equal(await page.evaluate(() => typeof window.game?.scene), 'undefined');
  assert.deepEqual([...pictures].sort(), Object.values(ART).map((a) => a.file).sort(), 'every art file should load');
  assert.deepEqual(problems, []);
  console.log(`[production] ok (music: ${real ? 'real files' : 'stand-in tones'}, ${files.map((m) => m.name).join(', ')})`);
} finally { await browser.close(); await server.close(); }
