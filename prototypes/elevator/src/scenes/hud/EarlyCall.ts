// "Next wave now": while the last of a wave is still walking, the player may bring the next one in for a bonus.
import type Phaser from 'phaser';
import { EARLY_CALL_BONUS } from '../../sim/config.ts';
import { canCallEarly, goldScale } from '../../sim/sim.ts';
import { isTouchUi } from '../../ui/device.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { view } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

export class EarlyCall {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly button: Button;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    const touch = isTouchUi();
    // The corner under the top bar is empty during a fight, whatever the layout.
    const box = touch ? { x: view.right - 330, y: view.wide ? 160 : 108, w: 320, h: 90, size: 28 } : { x: 1012, y: 628, w: 248, h: 72, size: 20 };
    this.button = ui.button({ ...box, text: 'Next wave now', color: 'blue', key: touch ? undefined : 'G', onClick: () => { if (play.touchable) play.callEarly(); } });
    ui.show(false);
  }

  /** Shown only while it would work. */
  update(): void {
    const { run } = this.play;
    const on = canCallEarly(run) && this.play.touchable;
    this.ui.show(on);
    if (on) this.button.setText(`Next wave now  +$${Math.round(EARLY_CALL_BONUS * goldScale(run))}`);
  }
}
