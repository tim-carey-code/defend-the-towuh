# Changelog

## Unreleased

- The music always opens with Dragged Through Hellfire (Zander Noriega) when the game is first loaded. It keeps playing into the first game, and the shuffle takes over after it. The opening track is `first` in `game/public/music/tracks.json`; leave it out to shuffle from the start.

## Release candidate 1 (2026-12-20, not published)

**New to play**
- Campaign: 15 waves, bosses at waves 5, 10 and 15 (The Landlord, The Inspector, Demolition Crew), a tower that grows from six to nine floors, repairs between waves, Normal and Hard.
- Endless mode: the campaign's waves, then waves that keep scaling. Best wave saved.
- Two new shops, Cold Storage (slows enemies) and the Gym (boosts the floors beside it), unlocked at waves 6 and 9 of the campaign. A third upgrade tier in the campaign and endless mode.
- A new enemy, the Scrapper, which heals.
- Call the next wave early (key `G`, or the button) for a bonus. It is a gamble: the enemies still walking keep walking, and you skip the shop before that wave (no building, upgrades or trades). Calling again inside a called wave skips a second shop, and simulated players who call twice in a row early in the campaign win about a third as often (24% of runs against 63%), so the button turns red and says "Skip another shop", a first-time tip explains the cost, and the results say so after a loss. Campaign and endless only.
- Choose-your-game screen, saved progress with stars, a wave line for 15 waves with boss notches, boss and new-shop banners.
- Classic (the original five waves) is kept. Classic is a little harder than before: waves 1 and 2 are denser (wave 1 has 28 goons, not 18), so a player who never rides now loses health, and old best-run records are not comparable. Waves 1 and 2 now pressure a player who never rides, and the end screen says what got in and how much gold was left.
- 20 new sound effects (16 play, 4 are spare for now), 11 new sprites (two floors, four enemies, icons, cards, a shot). Reduce motion setting; the mixed-up pigeon sound option was removed.
- From an automated newcomer playthrough: after a loss, the results say what would have stopped what got in ("Next time: ride to the Pigeon Coop when The Inspector comes, or build another."); a fight tip sends the Super to the Pigeon Coop the first time flyers come; the Gym's results row says what it does instead of "0 stopped".
- `?playtest` in the address adds a Playtest log (pause menu and results) for outside testers to copy; `game/PLAYTEST.md` says how to run a test.

**Under the hood**
- The game moved from `prototypes/elevator/` to `game/`, and the npm package is now `floored`: it is past being a prototype.
- Modes, difficulty, bosses, regeneration, slow and support floors are rules in `src/sim`, with tests; simulated players (`src/sim/bots.ts`) drive two balance gates.
- Saves are versioned and migrate the old best-run record; a corrupt save starts fresh.
- Public page: no longer hidden from search, real title, description and sharing tags. A sharing picture (`game/public/og-image.png`, 1200x630). `npm run deploy:preview` publishes a preview that search engines are asked to skip; `npm run deploy` with `FLOORED_URL` set publishes the release with full sharing tags.

**Known limits**
- Only the owner has played it so far: no outside playtest yet. The balance gates and playtests are automated. The new art, sounds and names were approved by the owner (see `game/TASTE-REVIEW.md`).
- Only one new regular enemy was added (the plan allowed 3 or 4), besides the three bosses.
- Phone checks are Chromium emulation, not a real iPhone.
- Sharing previews show the picture only when the release is built with `FLOORED_URL` (its full address), which waits for the final domain.
