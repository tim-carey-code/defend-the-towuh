# Floored (Defend the Towuh)

A tower defense game about one Brooklyn high-rise, built floor by floor. You are the Super: ride the elevator to the floor that matters right now and overcharge it while pizza, laundry, bowling and pigeon floors hold off the street.

**Status:** release candidate, not yet published. A free browser game with three ways to play: a 15-wave **campaign** (three bosses, a tower that grows to nine floors, two shops that unlock along the way, Normal and Hard), an **endless** mode, and the original five-wave **classic**. Progress is saved in the browser. Automated players measure balance and bugs; whether riding the elevator is *fun* has not been tested by a person (see `game/PLAYTEST.md`).

## Play it

Needs Node.js.

```sh
cd game
npm install
npm run dev        # http://127.0.0.1:5173
```

Controls: `1` to `6` (or a click on a card) build a floor, click a floor between waves to upgrade, move or sell it. `W`/`S` (or a click) ride the elevator. `Space` starts the wave, `G` calls the next wave early for a bonus (campaign and endless only), a gamble: you skip the shop before that wave and the old wave is still walking, `Esc` opens the menu, which lists every key. `B` and `N` go back and forward a music track. Phones and tablets get a touch layout.

## Develop

All commands run in `game`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check and production build to `dist/` (`npm run build:preview` for a preview hidden from search, see Releasing) |
| `npm test` | Rule checks and simulated players (Vitest) |
| `npm run playtest` | Automated browser run (about 5 minutes), screenshots in `playtest-out/` |
| `npm run playtest:touch` | The touch layouts, played with taps only |
| `npm run gate` and `npm run gate:campaign` | Balance gates: riding must matter, and the campaign must be winnable but not trivial |
| `npm run perf` | Frame times on the heaviest waves |
| `npm run smoke` and `npm run smoke:hosting` | The production build and the music worker |
| `node scripts/balance.mjs` | Balance table for different builds and riding styles |

Tuning values live in `src/sim/config.ts`. `BRIEF.md` has the game's question, results and balance notes. `CHANGELOG.md` lists what the release contains.

Stack: Phaser 4, TypeScript, Vite. Pixel art is authored as text in `art/pixel/` and built to PNGs in `public/art/` with `node scripts/build-art.mjs`.

## Privacy

The game collects nothing and sends nothing anywhere. It stores only your settings, tips seen and progress in your browser's own storage on your device.

## Hosting

The game is static files plus one small Cloudflare Worker that serves the music in pieces (`worker/`). Cloudflare's Workers Free plan allows 100,000 requests a day (checked 2026-12-20); a Cloudflare preview page says static asset requests are free and unlimited, which I could not confirm on the main pricing page. Each music track is fetched in a few ranged requests, so a few thousand players a day is the rough ceiling before music requests would hit that cap.

## Releasing

Publishing is done by the owner, from `game`. Both commands run the tests and both smoke checks before uploading.

- **A preview** that search engines should leave alone: `npm run deploy:preview`. The page gets a `robots` `noindex` tag and every file an `X-Robots-Tag: noindex` header (`dist/_headers`). Anyone with the link can still play it.
- **The release:** `FLOORED_URL=https://the-real-address/ npm run deploy`. Without `FLOORED_PREVIEW` the page is open to search engines. `FLOORED_URL` is where the game will live: sharing previews need the full address of the picture (`public/og-image.png`, 1200x630), so the `og:image` and large Twitter card tags are only written when it is set. The build warns when it is missing.

## Credits and licences

Music is free-licensed (CC0 and CC BY), sound effects are AI-generated with Stable Audio 3 Small-SFX, and the font is Jersey 10 (SIL OFL). Full attributions, which CC BY requires to appear in the game and on any store page, are in [`game/CREDITS.md`](game/CREDITS.md).

The source code (TypeScript, JavaScript and config under `game/`) is MIT licensed: see [`LICENSE-CODE`](LICENSE-CODE).

Everything else is **not** under that licence and stays all rights reserved: the pixel art (`art/pixel/`, `public/art/`), the sound effects, and the game's name and design. The music and font keep their own licences, listed in `CREDITS.md`.
