// Playtest recorder. With `?playtest` in the address, the game notes when the moments on the playtest sheet
// (PLAYTEST.md) happen, so a remote tester can paste them back and an observer in the room gets exact times.
// It only watches: it reads the run, the open screen and the tip on show once a frame and keeps lines in memory.
// Nothing is saved or sent anywhere; the log is gone when the tab closes.
import { gotIn, lesson } from './best.ts';
import { FLOORS, TOWER_HP } from './sim/config.ts';
import type { Run, SimEvent } from './sim/sim.ts';
import { totalWaves } from './sim/sim.ts';

export const isPlaytest = (search: string): boolean => new URLSearchParams(search).has('playtest');

/** What the recorder looks at, once a frame. */
export interface Snapshot {
  run: Run;
  /** The screen on top (title, menu, end...), or null while playing. */
  screen: string | null;
  /** The tip sign on show, or null. */
  tip: string | null;
  /** A floor's panel is open. */
  panel: boolean;
  /** Game speed: 1 or 2. */
  speed: number;
}

interface RunLog {
  n: number;
  run: Run;
  started: number;
  ended: number | null;
  how: string | null; // won, lost, or left
  ridesWithTip: number;
  drainedLeaves: number;
  panels: number; upgrades: number; moves: number; sells: number;
}

/** m:ss */
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const MODE: Record<string, string> = { classic: 'Classic', campaign: 'Campaign', endless: 'Endless' };
const setupName = (run: Run) => `${MODE[run.mode] ?? run.mode}${run.mode === 'classic' ? '' : `, ${run.difficulty === 'hard' ? 'Hard' : 'Normal'}`}`;
const floorName = (kind: string) => (FLOORS as Record<string, { name: string }>)[kind]?.name ?? kind;
/** What got in, or null when nothing did. */
const worstLeak = (run: Run): string | null => (run.stats.leaks ? `got in: ${gotIn(run)}` : null);

export class PlaytestLog {
  private readonly now: () => number;
  private readonly t0: number;
  private readonly lines: string[] = [];
  private readonly runs: RunLog[] = [];
  private readonly once = new Set<string>();
  private readonly screens = new Map<string, number>();
  private last: { run: Run; phase: string; floors: string[]; tiers: number; rides: number; target: number; screen: string | null; tip: string | null; panel: boolean; earlyCalls: number; wave: number } | null = null;
  private drained: { floor: number; at: number } | null = null;
  private seen: string[] = [];

  /** `now` is in seconds. */
  constructor(now: () => number, seen: string[] = []) {
    this.now = now;
    this.t0 = now();
    this.seen = seen;
    this.add('Page opened');
  }

  private get t(): number { return this.now() - this.t0; }
  private add(text: string): void { this.lines.push(`${clock(this.t)}  ${text}`); }
  /** Adds a line the first time only. */
  private first(key: string, text: string): void { if (!this.once.has(key)) { this.once.add(key); this.add(text); } }
  private get current(): RunLog | undefined { const r = this.runs[this.runs.length - 1]; return r && r.run === this.last?.run && r.ended === null ? r : undefined; }

  /** Something the frame-by-frame look cannot see, such as a press of "Skip tips". */
  note(text: string): void { this.add(text); }

  observe(s: Snapshot, events: readonly SimEvent[] = []): void {
    const { run } = s;
    const prev = this.last;
    if (prev && prev.run !== run) this.leave(prev.run);
    if (s.screen !== (prev?.screen ?? null) && s.screen) {
      const count = (this.screens.get(s.screen) ?? 0) + 1;
      this.screens.set(s.screen, count);
      if (s.screen === 'menu') this.first('menu', 'Opened the pause menu');
      if (s.screen === 'settings') this.first('settings', 'Opened Settings');
      if (s.screen === 'modes') this.first('modes', 'Opened the mode screen');
    }
    // A run counts from the moment the player is in it with no screen on top.
    let log = prev?.run === run ? this.current : undefined;
    if (!log && !s.screen && (run.phase === 'build' || run.phase === 'fight') && !this.runs.some((r) => r.run === run)) {
      log = { n: this.runs.length + 1, run, started: this.t, ended: null, how: null, ridesWithTip: 0, drainedLeaves: 0, panels: 0, upgrades: 0, moves: 0, sells: 0 };
      this.runs.push(log);
      this.add(`Run ${log.n} started: ${setupName(run)}`);
    }
    const floors = run.floors.map((f) => `${f.id}`);
    const tiers = run.floors.reduce((a, f) => a + f.tier, 0);
    const same = prev?.run === run;
    if (log && same && prev) {
      // Building, selling, moving and upgrading, told apart by how the floors changed.
      if (run.floors.length > prev.floors.length) {
        const kind = run.floors[run.floors.length - 1]!.kind;
        this.first('build', `Built the first floor: ${floorName(kind)}`);
      } else if (run.floors.length < prev.floors.length && run.phase === 'build') {
        log.sells++; this.first('sell', 'Sold a floor');
      } else if (floors.join() !== prev.floors.join() && [...floors].sort().join() === [...prev.floors].sort().join()) {
        log.moves++; this.first('move', 'Moved a floor');
      }
      if (tiers > prev.tiers && run.floors.length >= prev.floors.length) { log.upgrades += tiers - prev.tiers; this.first('upgrade', 'Upgraded a floor'); }
      if (s.panel && !prev.panel) { log.panels++; this.first('panel', "Opened a floor's panel"); }
      if (run.stats.earlyCalls > prev.earlyCalls) this.first('early', `Called a wave early (wave ${run.wave + 1})`);
      if (run.stats.earlyCalls > prev.earlyCalls && run.stats.chainedCalls > 0) this.first('chained', `Called again on the red Skip another shop button (wave ${run.wave + 1})`);
      if (prev.phase === 'build' && run.phase === 'fight') {
        this.first('start', 'Pressed Start wave for the first time');
        this.add(`Wave ${run.wave + 1} started, health ${run.hp}/${TOWER_HP}`);
      }
      if (run.stats.rides > prev.rides) this.rode(log, s, prev.target, prev.tip === 'ride' || s.tip === 'ride');
    }
    for (const e of events) {
      if (e.type === 'drained') this.drained = { floor: e.floor, at: this.t };
      if (e.type === 'drained') this.first('drained', 'A floor ran out of charge with the Super on it');
    }
    if (s.speed > 1) this.first('speed', 'Turned on 2x speed');
    if (log && same && prev && prev.phase !== run.phase && (run.phase === 'won' || run.phase === 'lost')) this.end(log, run.phase);
    this.last = { run, phase: run.phase, floors, tiers, rides: run.stats.rides, target: run.elevator.target, screen: s.screen, tip: s.tip, panel: s.panel, earlyCalls: run.stats.earlyCalls, wave: run.wave };
  }

  /** `prompted`: the ride tip was on show just before. The tip goes as the ride happens, so this frame may no longer show it. */
  private rode(log: RunLog, s: Snapshot, from: number, prompted: boolean): void {
    const { run } = s;
    if (prompted) log.ridesWithTip++;
    const into = run.stats.firstRideAt ?? 0;
    const again = this.once.has('ride'); // the sheet asks whether they ride *again* without being prompted
    this.first('ride', `First elevator ride, ${into.toFixed(1)} s into the fight${prompted ? ' (the ride tip was up)' : ' (no tip on show)'}`);
    if (!prompted && again) this.first('ride-free', 'Rode again with no tip on show');
    if (this.drained && this.drained.floor === from) {
      log.drainedLeaves++;
      this.first('left-drained', `Left a floor ${(this.t - this.drained.at).toFixed(1)} s after its charge ran out`);
      this.drained = null;
    }
  }

  private end(log: RunLog, phase: 'won' | 'lost'): void {
    log.ended = this.t; log.how = phase;
    const { run } = log;
    const total = totalWaves(run);
    const where = Number.isFinite(total) ? `wave ${Math.min(run.wave + 1, total)} of ${total}` : `wave ${run.wave + 1}`;
    this.add(phase === 'won' ? `Run ${log.n} won with ${run.hp}/${TOWER_HP} health` : `Run ${log.n} lost on ${where}${worstLeak(run) ? `: ${worstLeak(run)}` : ''}`);
  }

  /** The player left a run that was still going: restart, quit to title, or a new mode. */
  private leave(run: Run): void {
    const log = this.runs.find((r) => r.run === run && r.ended === null);
    if (!log) return;
    log.ended = this.t; log.how = 'left';
    this.add(`Run ${log.n} left at wave ${run.wave + 1} (restart or quit)`);
  }

  /** Everything so far, as plain text to paste into a message. */
  text(header: string[] = []): string {
    const runs = this.runs.map((r) => {
      const { run } = r;
      const total = totalWaves(run);
      const end = r.ended ?? this.t;
      const how = r.how === 'won' ? 'won' : r.how === 'lost' ? 'lost' : r.how === 'left' ? 'left early' : 'still going';
      const s = run.stats;
      const free = s.rides - r.ridesWithTip;
      return [
        `Run ${r.n}: ${setupName(run)}, ${how}, wave ${run.wave + 1}${Number.isFinite(total) ? ` of ${total}` : ''}, ${clock(end - r.started)} long, health ${run.hp}/${TOWER_HP}`,
        `  rides ${s.rides} (${free} with no tip on show), first ride ${s.firstRideAt === null ? 'never' : `${s.firstRideAt.toFixed(1)} s into the first fight`}, boosted ${Math.round((100 * s.overchargeTime) / Math.max(1, s.fightTime))}% of the fight`,
        `  left an empty floor ${r.drainedLeaves} times; panels opened ${r.panels}, upgrades ${r.upgrades}, moves ${r.moves}, sells ${r.sells}, early calls ${s.earlyCalls} (${s.chainedCalls} on the red button)`,
        `  ${worstLeak(run) ?? 'nothing got in'}; gold left $${run.gold}${lesson(run) ? `; the results said "${lesson(run)}"` : ''}`,
      ].join('\n');
    });
    const screens = [...this.screens].filter(([id]) => id !== 'title' && id !== 'end').map(([id, n]) => `${id} ${n}`).join(', ');
    return [
      'Floored playtest log',
      ...header,
      `Tips already seen on this device when the page opened: ${this.seen.length ? this.seen.join(', ') : 'none'}`,
      'Times are minutes:seconds since the page opened.',
      '',
      ...this.lines,
      `${clock(this.t)}  (log opened)`,
      '',
      ...(runs.length ? runs : ['No run was started.']),
      '',
      `Screens opened: ${screens || 'none'}`,
    ].join('\n');
  }
}
