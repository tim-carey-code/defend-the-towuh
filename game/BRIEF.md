# Floored: the elevator game

The prototype below answered its question well enough to be built out, and the finished game now lives in `game/` (code kept, not rewritten: the rules in `src/sim` are separate from the screen, tested, and tuned as data). Its original record follows the release notes.

## Release candidate results (2026-12-20)

MEASURED BY SIMULATED PLAYERS (`npm run gate`, `npm run gate:campaign`):
- Classic: a rider who moves on purpose wins 72.2% of 920 tip-following builds, parked riders 15.2%, a player who never rides 8.3%; the first ride comes a median 6.6 s into the first fight.
- Campaign, Normal (200 builds): the smart rider wins 65.5%; never riding 0%; parked riders 0%. Free full upgrades still cost 8.7 health at wave 10 and 8.2 at wave 15. Median gold left before wave 15 is $69. Cold Storage and the Gym help without being required (85.9% vs 66.1%, 76.9% vs 73.0% win rate with versus without). Hard (100 builds) is about 19%.
- Frame time (`npm run perf`, software-rendered Chromium): median 16.7 ms and 99th percentile 28 ms on the heaviest wave at 4x speed.

NOT MEASURED: whether it is fun, whether riding feels like a chore, how real people read the tips, real iPhone behaviour. The KEEP and KILL tests below still need a person; `PLAYTEST.md` says how.

DEVIATIONS FROM THE PLAN: the curve checker could not model the floor cap, so its 0.6 to 0.95 band is unconfirmed and the bots are the evidence. "No kind in over 70% of winners" became "no kind is required except the forced counters" (the Pigeon Coop and Bowling Alley are forced by flyers and armour). Repairs between waves, a campaign gold bonus and a third upgrade tier were added to make the campaign winnable. One new regular enemy instead of three or four.

---

## Original prototype brief

QUESTION:   Does riding the elevator to overcharge floors make defending active and fun?
CORE VERB:  Move the Super to the floor that matters right now.
THROWAWAY:  Yes. If we keep the idea, the real game is a rewrite, not a copy of this folder.
TIMEBOX:    None set. Scope is fixed instead: 4 floors, 4 enemies, 5 waves.
KEEP IF:    The player rides on purpose within about 30 s of the first fight without being
            reminded, and wants another run.
KILL IF:    Riding feels like a chore, gets ignored, or only makes sense once explained.
RESULT:     2026-12-19 PROVISIONAL. Needs a human playtest; nothing below measures fun.
            Simulated players, 3 sensible builds: moving around won all 3. Never riding won 0.
            Parking on one floor won with only 1 of the 3 builds, with less health left.
            Watch for: the simulated rider moves about every 2.5 s, which may feel hectic;
            gold now has a use after the sixth floor: floor upgrades (see below). Whether
            upgrade, swap or save feels like a real choice also needs a human.

FLOOR UPGRADES: each floor can be upgraded twice, build phase only. Tier 1 costs 70% of the
floor's price, tier 2 costs 120%. Each kind improves its own way (pizza +20 splash radius per tier,
laundry +1 chain target, bowling +20% damage, pigeon +15% fire rate) and every tier adds 5% damage.
Upgrades stay on the floor through swaps, and drop with it when a floor below is sold. Selling pays
70% of everything paid for the floor once it has fought, in full if it never has. Swapping a floor
for a different kind loses its upgrades (they sell at the refund rate), so upgrade and swap compete
for the same late gold. Height still trades range for damage; overcharge multiplies fire rate on top.
Balance (4,096 build orders): moving wins 47% before and 52% with an upgrading bot; never riding
wins 4% before and 8% with upgrades; fully upgrading everything for free lifts wave 5 wins from
80% to 95% of the builds that reach it, so it does not trivialise it.

CONTROLS: click a floor between waves to upgrade, move or sell it. W and S (or a click) ride.
Space starts the wave, Esc opens the menu, which lists every key. B and N are music back and next.

TOUCH: phones and tablets get their own layout (`?ui=touch` or `?ui=desktop` forces one). Tap a shop to build,
hold it to read about it. In a fight, tap a floor button or the tower to send the Super. Music is in the menu.

All tuning values are in `src/sim/config.ts`.

- `npm run dev`: play it
- `npm test`: rule checks and simulated players
- `npm run playtest`: automated browser run, screenshots in `playtest-out/`
- `npm run playtest:touch`: the touch layout, played with taps only
- `node scripts/balance.mjs`: balance table for different builds and riding styles
