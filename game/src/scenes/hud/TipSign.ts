// Draws the current tip near the thing it talks about.
import type Phaser from 'phaser';
import { isTouchUi } from '../../ui/device.ts';
import { DEPTH } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import { sized, view, WIDE_COLUMN } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';
import { ENEMIES, FLOORS } from '../../sim/config.ts';
import type { FloorKind } from '../../sim/config.ts';
import type { Run } from '../../sim/sim.ts';
import { canBuildMore, shopsFor } from '../tips.ts';
import type { TipId } from '../tips.ts';

const W = 440, H = 62;
/** Where the touch mid-build tips sit: the free column right of the tower, matching the floor panel. */
const TOUCH_TIP_X = 772, TOUCH_TIP_W = 496;
type Sign = { x: number; y: number; w?: number; h?: number; text: string | ((run: Run) => string); arrow?: [number, number, 'down' | 'right'] };
/** The tip before the first wave: suggests more shops only if one can be bought. */
const start = (more: string, none: string) => (run: Run) => (canBuildMore(run) ? more : none);
const second = (run: Run) => `You have $${run.gold} left.\nBuild a second shop!`;
/** With no gold for another shop, the way out is selling: a shop that has not fought sells for its full price. */
const walkers = (run: Run) => (shopsFor('walkers', run).length ? 'No flyers yet. Build a\nshop that hits walkers.' : 'No flyers yet. Sell one\nand build another shop.');
const mustSell = (run: Run, kind: FloorKind) => run.floors.length >= run.maxFloors || run.gold < FLOORS[kind].cost;
const mover = (run: Run) => (mustSell(run, 'bowling') ? 'Movers wear armor. Sell\none for a Bowling Alley.' : 'Movers wear armor.\nBuild a Bowling Alley.');
const drone = (run: Run) => (mustSell(run, 'pigeon') ? 'Drones fly. Sell one\nfor a Pigeon Coop.' : 'Drones fly. Build a\nPigeon Coop to hit them.');
/** Names the flyer that is up: Drones, or a flying boss. */
const flyer = (run: Run) => {
  const e = ENEMIES[run.enemies.find((x) => ENEMIES[x.kind].air)?.kind ?? 'drone'];
  return e.boss ? { who: e.name, them: 'it' } : { who: `${e.name}s`, them: 'them' };
};
const flyers = (say: (who: string, them: string) => string) => (run: Run) => { const { who, them } = flyer(run); return say(who, them); };
const SIGNS: Record<TipId, Sign> = {
  build: { x: 24, y: 520, text: 'Pick a shop to build your first floor.\nEach one goes on top.', arrow: [142, 598, 'down'] },
  start: { x: 816, y: 520, text: start('Build more if you can afford it,\nthen start the wave.', 'No gold for another shop.\nStart the wave!'), arrow: [1136, 598, 'down'] },
  ride: { x: 420, y: 636, text: 'Click a floor, or press W and S, to ride.\nIt fires 2.5x faster until its bar runs out.' },
  flyers: { x: 420, y: 636, text: flyers((who, them) => `${who}! Click the Pigeon Coop to ride\nthere: only it can hit ${them}.`) },
  early: { x: 540, y: 636, text: 'Next wave now pays, but skips the shop.\nTwice in a row and the tower falls behind.', arrow: [996, 667, 'right'] },
  manage: { x: 24, y: 520, text: 'Click a floor to upgrade, move or sell it.', arrow: [484, 551, 'right'] },
  mover: { x: 24, y: 520, text: mover },
  drone: { x: 24, y: 520, text: drone },
  second: { x: 850, y: 520, w: 410, text: second }, // clear of the sign about the shop just bought, which the mouse is still on
  walkers: { x: 24, y: 520, text: walkers },
};

const TOUCH_SIGNS: Record<TipId, Sign> = {
  // The right column, where the touch floor panel sits when it is up: mid-build tips must clear
  // the wave board on the left, which grows taller as the campaign goes on.
  build: { x: 24, y: 482, w: 494, text: 'Tap a shop to build a floor.\nHold one to read about it.', arrow: [142, 596, 'down'] },
  start: { x: TOUCH_TIP_X, y: 482, w: TOUCH_TIP_W, text: start('Add more if you can pay,\nthen start the wave.', 'No gold for another shop.\nStart the wave!'), arrow: [1136, 596, 'down'] },
  ride: { x: 300, y: 108, w: 680, text: 'Tap a floor below to send the Super.\nIt fires 2.5x faster until its bar runs out.' },
  flyers: { x: 300, y: 108, w: 680, text: flyers((who, them) => `${who}! Send the Super to the Pigeon\nCoop below: only it can hit ${them}.`) },
  early: { x: 300, y: 108, w: 660, text: 'Next wave now pays, but skips the shop.\nTwice in a row and the tower falls behind.' },
  // Mid-build tips live on the right, beside the tower: the "Coming next" board on the left grows
  // with the wave list and would be covered (a tablet shows waves 1 to 15).
  manage: { x: TOUCH_TIP_X, y: 482, w: TOUCH_TIP_W, text: 'Tap a floor to upgrade,\nmove or sell it.' },
  mover: { x: TOUCH_TIP_X, y: 482, w: TOUCH_TIP_W, text: mover },
  drone: { x: TOUCH_TIP_X, y: 482, w: TOUCH_TIP_W, text: drone },
  second: { x: TOUCH_TIP_X, y: 482, w: TOUCH_TIP_W, text: second },
  walkers: { x: TOUCH_TIP_X, y: 482, w: TOUCH_TIP_W, text: walkers },
};

/** Made when shown, because the right edge depends on the phone. */
const wideSigns = (): Record<TipId, Sign> => {
  const x = view.right - WIDE_COLUMN, w = 496;
  return {
    build: { x: view.left + 378, y: 500, w, text: 'Tap a shop to build it.\nHold one to read more.' },
    start: { x, y: 484, w, text: start('Add more shops, then\nstart the wave.', 'No gold for another shop.\nStart the wave!'), arrow: [view.right - 140, 596, 'down'] },
    ride: { x, y: 108, w, h: 140, text: 'Tap a floor to send the\nSuper. It fires 2.5x faster\nuntil its bar runs out.' },
    flyers: { x, y: 108, w, h: 140, text: flyers((who, them) => `${who}! Send the Super\nto the Pigeon Coop: only\nit can hit ${them}.`) },
    early: { x, y: 460, w, h: 140, text: 'Next wave now pays,\nbut skips the shop.\nNot twice in a row!' },
    manage: { x, y: 484, w, text: 'Tap a floor to upgrade,\nmove or sell it.' },
    mover: { x, y: 508, w, h: 98, text: mover },
    drone: { x, y: 508, w, h: 98, text: drone },
    second: { x, y: 508, w, h: 98, text: second },
    walkers: { x, y: 508, w, h: 98, text: walkers },
  };
};

export class TipSign {
  private readonly scene: Phaser.Scene;
  private readonly play: PlayScene;
  private readonly touch = isTouchUi();
  private readonly signs = view.wide ? wideSigns() : this.touch ? TOUCH_SIGNS : SIGNS;
  private ui: Ui | null = null;
  private shown: TipId | null = null;
  private text = '';
  private arrow: Phaser.GameObjects.Sprite | null = null;

  constructor(scene: Phaser.Scene, play: PlayScene) { this.scene = scene; this.play = play; }

  /** The shops the sign says to build. */
  get shops(): FloorKind[] { return shopsFor(this.shown, this.play.run); }

  /** `over` is another sign that may be on top of this one, which then steps aside. */
  update(visible: boolean, now: number, over: { x: number; w: number } | null): void {
    const { run, tips, selected } = this.play;
    const next = visible ? tips.next(run, selected !== null) : null;
    const tip = this.touch && selected !== null ? null : next; // the touch floor panel covers the sign's place
    const text = tip && this.signs[tip].text;
    const words = typeof text === 'function' ? text(run) : text ?? ''; // some mention the gold left
    if (tip !== this.shown || words !== this.text) this.show(tip, words);
    if (!tip) return;
    const { x: left, w = W } = this.signs[tip];
    this.ui?.show(!over || over.x >= left + w || over.x + over.w <= left);
    if (!this.arrow) return;
    const [x, y, way] = this.signs[tip].arrow!;
    const push = Math.floor(now / 400) % 2 ? 4 : 0;
    this.arrow.setPosition(x + (way === 'right' ? push : 0), y + (way === 'down' ? push : 0));
  }

  private show(tip: TipId | null, text: string): void {
    this.ui?.destroy();
    this.ui = this.arrow = null;
    this.shown = tip;
    this.play.tipShown = tip;
    this.text = text;
    if (!tip) return;
    const { x, y, w = W, h: tall, arrow } = this.signs[tip];
    const { touch } = this;
    const h = tall ?? (touch ? 100 : H);
    const ui = this.ui = new Ui(this.scene, DEPTH.tip);
    ui.slice('ui_green', x, y, w, h, 5);
    ui.zone(x, y, w, h);
    ui.text(x + 16, y + h / 2 - 2, touch ? sized(21, 28) : 15, text, { body: true, oy: 0.5, gap: 3 });
    ui.button({ ...(touch ? view.wide ? { x: x + w - 96, y: y + 2, w: 92, h: h - 6, size: 30 } : { x: x + w - 128, y: y + 2, w: 124, h: 94, size: 22 } : { x: x + w - 84, y: y + 12, w: 72, h: 34, size: 15 }), text: view.wide ? 'Skip' : 'Skip tips', onClick: () => { this.play.playtest?.note(`Pressed Skip tips on the "${tip}" tip`); this.play.tips.skip(); } });
    if (arrow) this.arrow = ui.icon(arrow[2], arrow[0], arrow[1]);
  }
}
