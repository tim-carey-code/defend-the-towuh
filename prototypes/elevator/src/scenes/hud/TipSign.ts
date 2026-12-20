// Draws the current tip near the thing it talks about.
import type Phaser from 'phaser';
import { isTouchUi } from '../../ui/device.ts';
import { DEPTH } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import { sized, view, WIDE_COLUMN } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';
import type { FloorKind } from '../../sim/config.ts';
import { shopFor } from '../tips.ts';
import type { TipId } from '../tips.ts';

const W = 440, H = 62;
type Sign = { x: number; y: number; w?: number; h?: number; text: string; arrow?: [number, number, 'down' | 'right'] };
const SIGNS: Record<TipId, Sign> = {
  build: { x: 24, y: 520, text: 'Pick a shop to build your first floor.\nEach one goes on top.', arrow: [142, 598, 'down'] },
  start: { x: 816, y: 520, text: 'Build more if you can afford it,\nthen start the wave.', arrow: [1136, 598, 'down'] },
  ride: { x: 420, y: 636, text: 'Click a floor, or press W and S, to ride.\nIt fires 2.5x faster until its bar runs out.' },
  manage: { x: 24, y: 520, text: 'Click a floor to upgrade, move or sell it.', arrow: [484, 551, 'right'] },
  mover: { x: 24, y: 520, text: 'Movers wear armor.\nBuild a Bowling Alley.' },
  drone: { x: 24, y: 520, text: 'Drones fly.\nBuild a Pigeon Coop to hit them.' },
};

const TOUCH_SIGNS: Record<TipId, Sign> = {
  build: { x: 24, y: 482, w: 494, text: 'Tap a shop to build a floor.\nHold one to read about it.', arrow: [142, 596, 'down'] },
  start: { x: 764, y: 482, w: 504, text: 'Add more if you can pay,\nthen start the wave.', arrow: [1136, 596, 'down'] },
  ride: { x: 300, y: 108, w: 680, text: 'Tap a floor below to send the Super.\nIt fires 2.5x faster until its bar runs out.' },
  manage: { x: 24, y: 482, w: 452, text: 'Tap a floor to upgrade,\nmove or sell it.', arrow: [500, 551, 'right'] },
  mover: { x: 24, y: 482, w: 452, text: 'Movers wear armor.\nBuild a Bowling Alley.' },
  drone: { x: 24, y: 482, w: 452, text: 'Drones fly. Build a\nPigeon Coop to hit them.' },
};

/** Made when shown, because the right edge depends on the phone. */
const wideSigns = (): Record<TipId, Sign> => {
  const x = view.right - WIDE_COLUMN, w = 496;
  return {
    build: { x: view.left + 378, y: 500, w, text: 'Tap a shop to build it.\nHold one to read more.' },
    start: { x, y: 484, w, text: 'Add more shops, then\nstart the wave.', arrow: [view.right - 140, 596, 'down'] },
    ride: { x, y: 108, w, h: 140, text: 'Tap a floor to send the\nSuper. It fires 2.5x faster\nuntil its bar runs out.' },
    manage: { x, y: 484, w, text: 'Tap a floor to upgrade,\nmove or sell it.' },
    mover: { x, y: 508, w, h: 98, text: 'Movers wear armor.\nBuild a Bowling Alley.' },
    drone: { x, y: 508, w, h: 98, text: 'Drones fly. Build a\nPigeon Coop to hit them.' },
  };
};

export class TipSign {
  private readonly scene: Phaser.Scene;
  private readonly play: PlayScene;
  private readonly touch = isTouchUi();
  private readonly signs = view.wide ? wideSigns() : this.touch ? TOUCH_SIGNS : SIGNS;
  private ui: Ui | null = null;
  private shown: TipId | null = null;
  private arrow: Phaser.GameObjects.Sprite | null = null;

  constructor(scene: Phaser.Scene, play: PlayScene) { this.scene = scene; this.play = play; }

  /** The shop the sign says to build. */
  get shop(): FloorKind | null { return shopFor(this.shown); }

  update(visible: boolean, now: number): void {
    const { run, tips, selected } = this.play;
    const next = visible ? tips.next(run, selected !== null) : null;
    const tip = this.touch && selected !== null ? null : next; // the touch floor panel covers the sign's place
    if (tip !== this.shown) this.show(tip);
    if (!tip || !this.arrow) return;
    const [x, y, way] = this.signs[tip].arrow!;
    const push = Math.floor(now / 400) % 2 ? 4 : 0;
    this.arrow.setPosition(x + (way === 'right' ? push : 0), y + (way === 'down' ? push : 0));
  }

  private show(tip: TipId | null): void {
    this.ui?.destroy();
    this.ui = this.arrow = null;
    this.shown = tip;
    if (!tip) return;
    const { x, y, w = W, h: tall, text, arrow } = this.signs[tip];
    const { touch } = this;
    const h = tall ?? (touch ? 100 : H);
    const ui = this.ui = new Ui(this.scene, DEPTH.tip);
    ui.slice('ui_green', x, y, w, h, 5);
    ui.zone(x, y, w, h);
    ui.text(x + 16, y + h / 2 - 2, touch ? sized(21, 28) : 15, text, { body: true, oy: 0.5, gap: 3 });
    ui.button({ ...(touch ? view.wide ? { x: x + w - 96, y: y + 2, w: 92, h: h - 6, size: 30 } : { x: x + w - 128, y: y + 2, w: 124, h: 94, size: 22 } : { x: x + w - 84, y: y + 12, w: 72, h: 34, size: 15 }), text: view.wide ? 'Skip' : 'Skip tips', onClick: () => this.play.tips.skip() });
    if (arrow) this.arrow = ui.icon(arrow[2], arrow[0], arrow[1]);
  }
}
