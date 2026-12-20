// Pictures for judging the art: a contact sheet (game size and 3x) and mock game screens drawn by Phaser.
// Usage: node scripts/build-art.mjs && node scripts/art-sheet.mjs      Output: playtest-out/art/
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { ART } from '../src/art/manifest.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${root}playtest-out/art/`;
mkdirSync(OUT, { recursive: true });
const server = await createServer({
  root, logLevel: 'error', cacheDir: `${OUT}.vite`, server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{ name: 'art-mock', configureServer: (s) => { s.middlewares.use('/__art', async (req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(await s.transformIndexHtml('/__art', '<link rel="icon" href="data:,"><body style="margin:0"><div id="game"></div><script type="module" src="/scripts/art-mock.ts"></script>'));
  }); } }],
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) problems.push(`${m.text()} ${m.location().url}`); });
  for (const mode of ['fight', 'build', 'empty']) {
    await page.goto(`${server.resolvedUrls.local[0]}__art?mode=${mode}`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
    await page.screenshot({ path: `${OUT}mock-${mode}.png` });
  }
  if (problems.length) throw new Error(problems.join('\n'));

  const img = (key, scale) => {
    const { file, w, h, frames } = ART[key];
    const data = readFileSync(`${root}public/${file}`).toString('base64');
    return `<img src="data:image/png;base64,${data}" style="width:${w * frames * scale}px;height:${h * scale}px">`;
  };
  const groups = {
    characters: ['goon', 'scooter', 'mover', 'drone', 'scrapper', 'landlord', 'inspector', 'crew', 'super', 'elevator_car', 'door'],
    floors: ['floor_pizza', 'floor_laundry', 'floor_bowling', 'floor_pigeon', 'floor_freezer', 'floor_gym', 'roof', 'scaffold', 'lot'],
    effects: ['shot_pizza', 'shot_zap', 'shot_bowling', 'shot_pigeon', 'shot_freezer', 'coin', 'impact', 'splat', 'overcharge', 'icon_pizza', 'icon_laundry', 'icon_bowling', 'icon_pigeon', 'icon_freezer', 'icon_gym'],
    interface: ['tier_badge', 'tier_frame', ...Object.keys(ART).filter((k) => k.startsWith('ui_'))],
    background: ['bg_sky', 'bg_far', 'bg_near', 'bg_street'],
  };
  const missing = Object.keys(ART).filter((k) => !Object.values(groups).flat().includes(k));
  if (missing.length) throw new Error(`not on any sheet: ${missing}`);
  for (const [name, keys] of Object.entries(groups)) {
    const big = name === 'background' ? 1 : 2; // the 3x view is three times the size on screen in game
    await page.setContent(`<style>body{margin:0;padding:16px;background:#322b4e;color:#fff;font:bold 13px system-ui;width:max-content}
      img{image-rendering:pixelated;display:block}.r{display:flex;gap:28px;align-items:end;margin:4px 0 18px}</style>
      ${keys.map((k) => `${k}  ${ART[k].w}x${ART[k].h} art px, ${ART[k].frames} frame(s)<div class="r">${img(k, big)}${name === 'background' ? '' : img(k, 6)}</div>`).join('')}`);
    await page.screenshot({ path: `${OUT}sheet-${name}.png`, fullPage: true });
  }
  console.log(`pictures in ${OUT}`);
} finally {
  await browser.close();
  await server.close();
}
