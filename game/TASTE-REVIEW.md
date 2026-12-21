# Taste review

Every new look, sound or name waits here for your approval. The release goal is finished only when every item is marked **approved**. Change a status to `approved` (or `changes: <what>`) and save.

Contact sheets live in `taste-review/`.

| # | Milestone | Item | Status |
| --- | --- | --- | --- |
| 1 | M0 | Logo: the final D now has a stepped right side, so it no longer matches the O. See `taste-review/logo-4x.png` (4x). Change: `logo()` in `art/pixel/generators.mjs`. | approved |
| 2 | M2 | Enemy names (the art is item 5): Scrapper (heals), The Landlord (boss, wave 5), The Inspector (flying boss, wave 10), Demolition Crew (final boss, wave 15). Change: `ENEMIES` in `src/sim/config.ts`. | approved |
| 3 | M2 | Third upgrade tier names: Blast radius, Surge, Perfect strike, Flock frenzy. Change: `UPGRADES` in `src/sim/config.ts`. | approved |
| 4 | M3 | Art for Cold Storage and Gym (floors, icons, shop cards, the Cold Storage shot): `taste-review/m3-art-sheet.png`. Drawn by a helper agent; I looked at the sheet but this is your call. Sources: `# BEGIN m3` blocks in `art/pixel/*.txt`. | approved |
| 5 | M3 | Art for the enemies: Scrapper, The Landlord (boss), The Inspector (flying boss), Demolition Crew (final boss), same sheet. Known weak spots: the Landlord's face is beak-like and the Scrapper's sack hides most of its body. | approved |
| 6 | M3 | 20 new sound effects, none of them heard by anyone yet (generated locally, picked by loudness and tail only). Files in `public/audio/`, records in `sfx-credits.json`. Loudest outliers, levelled down in code to match the older sounds: `wave_warning`, `boss_inspector_intro`. Many short ones were hard-cut at their length limit and may end abruptly: `cold_shot`, `scrapper_heal`, `scrapper_die`, `boss_hit`, `early_call`, `repair_tick`, `endless_best`, `tower_grows`, `gym_pulse`, `gym_overcharge`, `campaign_clear`. `boss_inspector_intro` is only 0.68 s. They play on game events (shots, kills, bosses, wave warnings, early call, repairs, tier 3, tower growth, campaign clear). Made but not loaded or played (no game event fits yet): `cold_slow`, `gym_pulse`, `scrapper_hit`, `scrapper_heal`. | approved |
| 7 | M6 | The names of the new shops (Cold Storage, Gym), the modes (Campaign, Endless, Classic) and the banners ("Boss: ...", "New shop: ...", "The tower can grow to N floors"). | approved |
| 8 | M6 | The public page words in `index.html` (title "Floored: a tower defense you ride", the description and sharing text) and the README and CHANGELOG wording. | approved |
| 9 | M6 | Whether to keep the name "Floored". A web search found no browser game of that exact name (the closest was an older free elevator tower defense, "The Next Floor"). That is a quick look, not a trademark search. | approved |
| 10 | Release | The sharing picture shown when a link is posted: `public/og-image.png` (1200x630, also `taste-review/og-image.png`). A wave 10 campaign fight (the Inspector, Drones, a chain zap, the Super overcharging the Pigeon Coop) with the screen text hidden, the camera moved left, the logo at 2x and "A tower defense you ride" in Jersey 10. Made by hand from a screenshot with ImageMagick: to change it, take a new 1280x720 shot, crop 1200x630 and lay the logo over it. | approved |
| 11 | Release | New player-facing words from the release playtest: the results lesson ("Next time: ...", five forms in `lesson()` in `src/best.ts`), the flyers tip ("Drones! Click the Pigeon Coop to ride there: only it can hit them.") and the early-call tip and red button ("Next wave now pays, but skips the shop. Twice in a row and the tower falls behind.", "Skip another shop"), in `src/scenes/hud/TipSign.ts` and `src/scenes/hud/EarlyCall.ts`. | approved |
