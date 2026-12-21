// "Next wave now": while the last of a wave is still walking, the player may bring the next one in for a bonus.
import type Phaser from 'phaser';
import { EARLY_CALL_BONUS } from '../../sim/config.ts';
import { canCallEarly, goldScale } from '../../sim/sim.ts';
import { isTouchUi } from '../../ui/device.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { view, WIDE_COLUMN } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

export class EarlyCall {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly button: Button;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    const touch = isTouchUi();
    // In a fight the shop is gone, so its corner is free: the Start wave button's place on a phone, the top corner on a tablet.
    const box = touch ? (view.wide ? { x: view.right - WIDE_COLUMN, y: 612, w: 496, h: 100, size: 40 } : { x: view.right - 300, y: 108, w: 290, h: 92, size: 26 }) : { x: 1012, y: 628, w: 248, h: 72, size: 20 };
    this.button = ui.button({ ...box, text: 'Next wave now', color: 'blue', key: touch ? undefined : 'G', onClick: () => { if (play.touchable) play.callEarly(); } });
    ui.show(false);
  }

  /** Shown only while it would work. */
  update(): void {
    const { run } = this.play;
    const on = canCallEarly(run) && this.play.touchable;
    this.ui.show(on);
    // Calling again inside a called wave skips a second shop: simulated players who do it win about a third as often.
    if (on) this.button.setText(`${run.calledEarly ? 'Skip another shop' : 'Next wave now'}  +$${Math.round(EARLY_CALL_BONUS * goldScale(run))}`).setColor(run.calledEarly ? 'red' : 'blue');
  }
}
