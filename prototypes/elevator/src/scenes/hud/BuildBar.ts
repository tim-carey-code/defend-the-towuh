// The four shops you can build, and the button that starts the wave.
import type Phaser from 'phaser';
import { FLOORS, FLOOR_KINDS, MAX_FLOORS } from '../../sim/config.ts';
import type { FloorKind } from '../../sim/config.ts';
import { damageScale, floorRange, floorStats } from '../../sim/sim.ts';
import { isTouchUi } from '../../ui/device.ts';
import { COLOR, DEPTH } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { CARD } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

const HOLD_MS = 350; // a finger resting this long is asking, not buying

export class BuildBar {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly cards;
  private readonly start: Button;
  private readonly touch = isTouchUi();
  private press: { i: number; at: number } | null = null; // the finger on a card
  private over = -1;
  private clicked = { kind: '', at: -1e9 };
  private readonly about: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    this.cards = FLOOR_KINDS.map((kind, i) => this.card(kind, i));
    this.about = ui.text(0, CARD.y - 8, this.touch ? 22 : 14, '', { body: true, oy: 1, ...(this.touch ? { wrap: 600, gap: 4 } : {}) }).setBackgroundColor(COLOR.ink).setPadding(10, 5, 10, 5).setDepth(DEPTH.tip + 10);
    this.start = ui.button({ ...(this.touch ? { x: 1004, y: CARD.y, w: 264, h: 96, size: 30 } : { x: 1012, y: 628, w: 248, h: 72, size: 26, key: 'Space' }), text: 'Start wave', color: 'green', onClick: () => { if (play.touchable) play.startWave(); } });
  }

  /** A finger is holding a card and its details are up, where a tip would be. */
  get explaining(): boolean { return this.touch && this.ui.visible && this.over >= 0; }

  /** A double-click buys one floor, not two. */
  private buy(kind: FloorKind): void {
    const now = performance.now();
    if (this.clicked.kind === kind && now - this.clicked.at < 300) return;
    this.clicked = { kind, at: now };
    this.play.build(kind);
  }

  private card(kind: FloorKind, i: number) {
    const { ui } = this;
    const { cost, name, blurb } = FLOORS[kind];
    const x = CARD.x + i * CARD.step, y = CARD.y;
    const zone = ui.zone(x, y, CARD.w, CARD.h, 4).setInteractive({ useHandCursor: true });
    // A finger has no hover: a tap buys when it lifts, and holding shows what the shop would do instead.
    if (this.touch) {
      zone.on('pointerdown', () => { this.press = this.play.touchable && this.play.shopSettled ? { i, at: performance.now() } : null; })
        .on('pointerout', () => { this.press = null; })
        .on('pointerup', () => {
          const quick = this.press?.i === i && performance.now() - this.press.at < HOLD_MS;
          this.press = null;
          if (quick && this.play.touchable) this.buy(kind);
        });
    } else zone
      .on('pointerover', () => { this.over = i; }).on('pointerout', () => { if (this.over === i) this.over = -1; })
      .on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0 && this.play.touchable) this.buy(kind); });
    const ring = ui.add(ui.slice('ui_focus', x, y - 4, CARD.w, CARD.h + 8, 4), 2);
    if (this.touch) {
      const parts = [
        ui.add(ui.slice(`ui_card_${kind}`, x, y, CARD.w, CARD.h, 0), 0), ui.art(`icon_${kind}`, x + 40, y + 54),
        ui.text(x + 74, y + 18, 21, name), ui.text(x + 74, y + 48, 28, `$${cost}`, { color: COLOR.gold }),
      ];
      return { kind, ring, parts, why: ui.text(x + 226, y + 53, 19, '', { body: true, ox: 1 }) };
    }
    const parts = [
      ui.add(ui.slice(`ui_card_${kind}`, x, y, CARD.w, CARD.h, 0), 0), ui.art(`icon_${kind}`, x + 40, y + 54),
      ui.text(x + 74, y + 24, 14, String(i + 1), { color: COLOR.dim }), ui.text(x + 88, y + 22, 18, name),
      ui.text(x + 74, y + 43, 19, `$${cost}`, { color: COLOR.gold }), ui.text(x + 128, y + 46, 14, blurb, { body: true }),
    ];
    return { kind, ring, parts, why: ui.text(x + 74, y + 67, 13, '', { body: true }) };
  }

  update(): void {
    const { run } = this.play;
    const full = run.floors.length >= MAX_FLOORS;
    if (this.touch) this.over = this.press && performance.now() - this.press.at >= HOLD_MS ? this.press.i : -1;
    this.cards.forEach((c, i) => {
      const short = FLOORS[c.kind].cost - run.gold;
      const why = full ? 'Full: sell a floor' : short > 0 ? `Need $${short} more` : '';
      const settling = this.touch && !this.play.shopSettled;
      c.parts.forEach((p, n) => p.setAlpha(settling ? 0.4 : why ? (n === 0 ? 0.8 : 0.7) : 1));
      if (this.touch) c.why.setText(full ? 'Full' : short > 0 ? `$${short} short` : FLOORS[c.kind].hits === 'air' ? 'flyers' : 'walkers').setColor(full ? '#ffb86b' : short > 0 ? COLOR.bad : COLOR.text);
      else c.why.setText(why).setColor(full ? '#ffb86b' : COLOR.dim);
      c.ring.setVisible(this.over === i && !why && !settling);
    });
    // What the shop under the pointer would do on the floor it would get.
    const kind = full ? undefined : FLOOR_KINDS[this.over];
    this.about.setVisible(!!kind);
    if (kind) {
      const at = run.floors.length, { damage, rate } = floorStats(kind, 0);
      this.about.setText(`${this.touch ? `${FLOORS[kind].name}: ${FLOORS[kind].blurb}. ` : ''}As floor ${at + 1}: ${(damage * damageScale(at)).toFixed(1)} damage, ${rate} shots a second, range ${floorRange(kind, at)}. Hits ${FLOORS[kind].hits === 'air' ? 'flyers' : 'walkers'} only.`)
        .setX(Math.min(CARD.x + this.over * CARD.step, this.touch ? 640 : 1280));
    }
    this.start.setEnabled(run.floors.length > 0).setText(run.floors.length ? 'Start wave' : 'Build first');
  }
}
