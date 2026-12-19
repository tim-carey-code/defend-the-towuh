# Elevator prototype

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
            gold has no use once the sixth floor is built.

All tuning values are in `src/sim/config.ts`.

- `npm run dev`: play it
- `npm test`: rule checks and simulated players
- `npm run playtest`: automated browser run, screenshots in `playtest-out/`
- `node scripts/balance.mjs`: balance table for different builds and riding styles
