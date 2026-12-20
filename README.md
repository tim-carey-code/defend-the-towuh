# Defend the Towuh

A tower defense game about one Brooklyn high-rise, built floor by floor. You are the Super: ride the elevator to the floor that matters right now and overcharge it while pizza, laundry, bowling and pigeon floors hold off the street.

**Status:** early prototype. The elevator prototype answers one question: does riding the elevator to overcharge floors make defending active and fun? It is throwaway; if the idea stays, the real game is a rewrite.

## Play it

Needs Node.js.

```sh
cd prototypes/elevator
npm install
npm run dev        # http://127.0.0.1:5173
```

Controls: click a floor between waves to upgrade, move or sell it. `W`/`S` (or a click) ride the elevator. `Space` starts the wave, `Esc` opens the menu, which lists every key. `B` and `N` go back and forward a music track.

## Develop

All commands run in `prototypes/elevator`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check and production build to `dist/` |
| `npm test` | Rule checks and simulated players (Vitest) |
| `npm run playtest` | Automated browser run, screenshots in `playtest-out/` |
| `node scripts/balance.mjs` | Balance table for different builds and riding styles |

Tuning values live in `src/sim/config.ts`. `BRIEF.md` has the prototype's question, scope, results and balance notes.

Stack: Phaser 4, TypeScript, Vite. Pixel art is authored as text in `art/pixel/` and built to PNGs in `public/art/` with `node scripts/build-art.mjs`.

## Credits and licences

Music is free-licensed (CC0 and CC BY), sound effects are AI-generated with Stable Audio 3 Small-SFX, and the font is Jersey 10 (SIL OFL). Full attributions, which CC BY requires to appear in the game and on any store page, are in [`prototypes/elevator/CREDITS.md`](prototypes/elevator/CREDITS.md).

The source code (TypeScript, JavaScript and config under `prototypes/elevator/`) is MIT licensed: see [`LICENSE-CODE`](LICENSE-CODE).

Everything else is **not** under that licence and stays all rights reserved: the pixel art (`art/pixel/`, `public/art/`), the sound effects, and the game's name and design. The music and font keep their own licences, listed in `CREDITS.md`.
