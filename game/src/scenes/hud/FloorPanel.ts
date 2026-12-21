// Everything about the selected floor: what it does, upgrading, moving and selling it.
import type Phaser from 'phaser';
import { CHARGE_SECONDS, FLOORS, maxTier, OVERCHARGE_RATE, UPGRADE_DAMAGE_BONUS, UPGRADES } from '../../sim/config.ts';
import { canSell, damageScale, floorRange, floorStats, sellValue, upgradeCost } from '../../sim/sim.ts';
import type { Run } from '../../sim/sim.ts';
import { isTouchUi } from '../../ui/device.ts';
import { COLOR } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { PANEL, sized, TOUCH_PANEL, view, WIDE_COLUMN } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

const CONFIRM_MS = 2500; // how long "Sure?" waits for the second click
const DOUBLE_MS = 300; // a second click this soon is a double-click, not an answer
const num = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''));

export class FloorPanel {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly touch = isTouchUi();
  private readonly title: Phaser.GameObjects.Text;
  private readonly sub: Phaser.GameObjects.Text;
  private readonly stars: Phaser.GameObjects.Sprite[];
  private readonly rows: { name: Phaser.GameObjects.Text; now: Phaser.GameObjects.Text; next: Phaser.GameObjects.Text }[];
  private readonly up: Button;
  private readonly upNote: Phaser.GameObjects.Text;
  private readonly higher: Button;
  private readonly lower: Button;
  private readonly sellBtn: Button;
  /** Touch only: what moving up or down gains, under the label of each move button. */
  private readonly captions: Phaser.GameObjects.Text[] = [];
  /** The sale waiting for a second click. `tower` is how everything looked when it was armed. */
  private armed: { run: Run; tower: string; id: number; at: number } | null = null;
  private tower = '';
  private changedAt = -1e9; // when floors last moved
  private spentAt = -1e9; // the last sale or upgrade

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    const act = (fn: () => void) => () => { if (play.touchable) fn(); };
    if (this.touch) {
      const { y: Y, w: W, h: H } = TOUCH_PANEL;
      const X = view.wide ? view.right - WIDE_COLUMN : TOUCH_PANEL.x;
      ui.panel(X, Y, W, H);
      const sub = view.wide ? COLOR.text : COLOR.dim;
      this.title = ui.text(X + 18, Y + sized(14, 8), sized(32, 40));
      this.stars = Array.from({ length: 3 }, (_, i) => ui.icon('star', X + W - 188 + i * 28, Y + 36));
      ui.button({ x: X + W - 100, y: Y + 8, w: 92, h: 92, size: 34, text: 'x', onClick: () => { play.selected = null; } });
      this.sub = ui.text(X + 18, Y + 62, sized(20, 28), '', { body: true, color: sub });
      this.rows = (view.wide ? [0, 1, 2] : [0, 1, 2, 3, 4]).map((i) => {
        const y = Y + sized(106, 112) + i * sized(32, 46);
        return { name: ui.text(X + 18, y, sized(21, 28), '', { body: true, color: sub }), now: ui.text(X + sized(210, 264), y - 1, sized(23, 32)), next: ui.text(X + sized(330, 370), y - 1, sized(23, 32), '', { color: COLOR.good }) };
      });
      this.upNote = ui.text(X + W / 2, Y + sized(268, 254), sized(19, 28), '', { body: true, ox: 0.5, color: sub });
      this.up = ui.button({ x: X + 10, y: Y + 298, w: W - 20, h: 96, size: sized(30, 38), color: 'green', onClick: act(() => this.upgrade()) });
      const b = (i: number, o: { text?: string; onClick: () => void }) => ui.button({ x: X + 10 + i * 160, y: Y + 400, w: 156, h: 94, size: sized(22, 29), ...o });
      this.lower = b(0, { text: 'Move down', onClick: act(() => play.move(-1)) });
      this.higher = b(1, { text: 'Move up', onClick: act(() => play.move(1)) });
      this.sellBtn = b(2, { onClick: act(() => this.sell()) });
      // Moving up reaches farther and hits softer; moving down is the other way round. Say so where the finger is.
      for (const [i, words] of [[0, 'more damage'], [1, 'more range']] as const) {
        this.captions.push(ui.text(X + 10 + i * 160 + 78, Y + 400 + 64, sized(18, 20), words, { body: true, ox: 0.5, color: COLOR.gold }));
      }
      ui.show(false);
      return;
    }
    const { x: X, y: Y, w: W } = PANEL;
    ui.panel(X, Y, W, PANEL.h);
    this.title = ui.text(X + 20, Y + 18, 28);
    this.stars = Array.from({ length: 3 }, (_, i) => ui.icon('star', X + W - 136 + i * 28, Y + 34));
    ui.button({ x: X + W - 48, y: Y + 16, w: 34, h: 36, text: 'x', onClick: () => { play.selected = null; } });
    this.sub = ui.text(X + 20, Y + 54, 15, '', { body: true, color: COLOR.dim });
    this.rows = [0, 1, 2, 3, 4].map((i) => {
      const y = Y + 84 + i * 26;
      return { name: ui.text(X + 20, y, 16, '', { body: true, color: COLOR.dim }), now: ui.text(X + 180, y - 1, 18), next: ui.text(X + 270, y - 1, 18, '', { color: COLOR.good }) };
    });
    this.up = ui.button({ x: X + 16, y: Y + 222, w: W - 32, h: 48, size: 21, key: 'U', color: 'green', onClick: act(() => this.upgrade()) });
    this.upNote = ui.text(X + W / 2, Y + 274, 14, '', { body: true, ox: 0.5, color: COLOR.dim });
    const half = (W - 44) / 2;
    this.higher = ui.button({ x: X + 16, y: Y + 304, w: half, h: 42, key: 'E', text: 'Move up', onClick: act(() => play.move(1)) });
    this.lower = ui.button({ x: X + 28 + half, y: Y + 304, w: half, h: 42, key: 'Q', text: 'Move down', onClick: act(() => play.move(-1)) });
    ui.text(X + W / 2, Y + 350, 14, 'Higher reaches farther. Lower hits harder.', { body: true, ox: 0.5, color: COLOR.dim });
    this.sellBtn = ui.button({ x: X + 16, y: Y + 380, w: W - 32, h: 44, size: 20, key: 'X', onClick: act(() => this.sell()) });
    ui.show(false);
  }

  /** The floor the panel is about, or -1 when it should be closed. */
  private get level(): number { const { run, selectedLevel } = this.play; return run.phase === 'build' ? selectedLevel : -1; }
  /** The keys work without opening the panel first: they open it on the Super's floor, and the next press acts. */
  ready(): boolean {
    if (this.level >= 0) return true;
    const { run } = this.play;
    if (run.phase === 'build' && run.floors.length) this.play.selected = run.floors[run.elevator.target]?.id ?? null;
    return false;
  }

  private look(): string {
    const { run, paused } = this.play;
    return JSON.stringify([run.phase, run.wave, paused, run.floors.map((f) => [f.id, f.tier])]);
  }
  private get sure(): boolean {
    const a = this.armed;
    if (a && (a.run !== this.play.run || a.tower !== this.look() || a.id !== this.play.selected || performance.now() - a.at > CONFIRM_MS)) this.armed = null;
    return !!this.armed;
  }

  sell(): void {
    const { run } = this.play;
    const { level } = this;
    const floor = run.floors[level];
    const now = performance.now();
    if (!floor || !canSell(run, level) || now - this.spentAt < DOUBLE_MS) return;
    if (floor.fought && !this.sure) { this.armed = { run, tower: this.look(), id: floor.id, at: now }; return; }
    if (floor.fought && now - this.armed!.at < DOUBLE_MS) return;
    this.armed = null;
    this.spentAt = now;
    this.play.sell(level);
  }

  upgrade(): void {
    const now = performance.now();
    // A click meant for the floor shown a moment ago must not spend gold on this one, nor a double-click buy two tiers.
    if (this.level < 0 || this.tower !== this.look() || now - this.changedAt < DOUBLE_MS || now - this.spentAt < DOUBLE_MS) return;
    const before = this.play.run.gold;
    this.play.upgrade(this.level);
    if (this.play.run.gold !== before) this.spentAt = now;
  }

  update(): void {
    const { run } = this.play;
    const { level } = this;
    const look = this.look();
    if (look !== this.tower) { this.tower = look; this.changedAt = performance.now(); }
    const floor = run.floors[level];
    this.ui.show(!!floor);
    if (!floor) { this.armed = null; return; }
    const def = FLOORS[floor.kind];
    this.title.setText(def.name);
    const hits = def.support ? 'helps its neighbours' : `hits ${def.hits === 'air' ? 'flyers' : 'walkers'}`;
    if (view.wide) this.sub.setText(`Floor ${level + 1} of ${run.floors.length}, ${hits}`);
    else this.sub.setText(`Floor ${level + 1} of ${run.floors.length}.  ${this.touch ? '' : `Tier ${floor.tier} of ${maxTier(run.mode)}.  `}${def.support ? 'Helps the floors beside it.' : def.hits === 'air' ? 'Hits flyers only.' : 'Hits walkers only.'}`);
    this.stars.forEach((s, i) => s.setVisible(i < maxTier(run.mode)).setAlpha(i < floor.tier ? 1 : 0.25));

    const cost = upgradeCost(run, level);
    const a = floorStats(floor.kind, floor.tier), b = floorStats(floor.kind, cost === null ? floor.tier : floor.tier + 1);
    const scale = damageScale(level);
    const pct = (x: number): string => `${Math.round(x * 100)}%`;
    const special: [string, string, string] = def.slow ? ['Slows by', pct(1 - a.slowFactor), pct(1 - b.slowFactor)]
      : def.splash ? ['Splash radius', num(a.splash), num(b.splash)]
      : def.chain ? ['Enemies zapped', num(a.chainTargets), num(b.chainTargets)]
      : def.ignoresArmor ? ['Armor', 'Ignored', ''] : ['Best against', 'Drones', ''];
    const support: [string, string, string][] = [
      ['Neighbours fire', `${pct(a.supportRate)} faster`, `${pct(b.supportRate)} faster`],
      ['Floors helped', 'above and below', ''],
      ['With the Super', 'twice the boost', ''],
    ];
    const rows: [string, string, string][] = def.support ? support : [
      ['Damage', (a.damage * scale).toFixed(1), (b.damage * scale).toFixed(1)],
      ['Shots a second', a.rate.toFixed(2), b.rate.toFixed(2)],
      ['Range', num(floorRange(floor.kind, level)), num(floorRange(floor.kind, level))],
      special,
      ['With the Super', `${OVERCHARGE_RATE}x speed for ${CHARGE_SECONDS}s`, ''],
    ];
    // Three rows on a wide phone: the last is the shop's special, or the fire rate when that is what an upgrade changes.
    const shown = def.support ? support : view.wide ? [rows[0]!, rows[2]!, rows[1]![1] !== rows[1]![2] ? rows[1]! : special] : rows;
    this.rows.forEach((row, i) => {
      const [name, now, next] = shown[i] ?? ['', '', ''];
      row.name.setText(name);
      row.now.setText(now);
      row.next.setText(next && next !== now ? `to ${next}` : '');
    });

    if (cost === null) {
      this.up.setText('Fully upgraded').setEnabled(false);
      this.upNote.setText(view.wide ? 'As good as it gets.' : 'This floor is as good as it gets.');
    } else {
      const short = cost - run.gold;
      const step = UPGRADES[floor.kind][floor.tier]!;
      const more = `${Math.round(((step.damage ?? 0) + UPGRADE_DAMAGE_BONUS) * 100)}% more damage`;
      // A shop that never shoots gains no damage, so its note says what the step does instead.
      const what = def.support ? `${step.label}: ${step.blurb}` : step.damage ? more : `${step.label}, ${more}`;
      this.up.setText(view.wide && short > 0 ? `Need $${short} more` : `Upgrade $${cost}`).setEnabled(short <= 0);
      this.upNote.setText(`${short > 0 && !view.wide ? `Need $${short} more.  ` : ''}${what}`);
    }
    this.higher.setEnabled(level < run.floors.length - 1);
    this.lower.setEnabled(level > 0);
    // A shop that never shoots gains neither damage nor range by moving, so it gets no caption promising them.
    this.captions[0]?.setAlpha(def.support ? 0 : level > 0 ? 1 : 0.35);
    this.captions[1]?.setAlpha(def.support ? 0 : level < run.floors.length - 1 ? 1 : 0.35);
    const sure = this.sure;
    const can = canSell(run, level);
    this.sellBtn.setEnabled(can).setColor(sure ? 'red' : 'purple')
      .setText(!can ? (this.touch ? 'Last floor' : 'Your last floor') : sure ? `Sure? $${sellValue(run, level)}` : `Sell $${sellValue(run, level)}`);
    if (!this.touch && this.armed && !this.sellBtn.hovered && this.byPointer) this.armed = null;
    this.byPointer = this.sellBtn.hovered;
  }
  private byPointer = false; // the pointer was on Sell last frame: leaving it takes the question back
}
