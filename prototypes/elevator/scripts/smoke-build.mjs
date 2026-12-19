// Opens the production build and checks it draws, has no errors and hides the test hook.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ART } from '../src/art/manifest.ts';
const server = await preview({ preview: { host: '127.0.0.1', port: 4199 }, logLevel: 'error' });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  const pictures = new Set();
  page.on('response', (r) => { if (r.url().startsWith('http') && r.ok() && r.headers()['content-type'] === 'image/png') pictures.add(new URL(r.url()).pathname.slice(1)); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('canvas').waitFor();
  await page.waitForTimeout(800);
  for (const k of ['1', '2', 'Space']) { await page.keyboard.press(k); await page.waitForTimeout(150); }
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'playtest-out/production.png' });
  // window.game is also the #game element, so look for the Phaser part of it.
  assert.equal(await page.evaluate(() => typeof window.game?.scene), 'undefined');
  assert.deepEqual([...pictures].sort(), Object.values(ART).map((a) => a.file).sort(), 'every art file should load');
  assert.deepEqual(problems, []);
  console.log('[production] ok');
} finally { await browser.close(); await server.close(); }
