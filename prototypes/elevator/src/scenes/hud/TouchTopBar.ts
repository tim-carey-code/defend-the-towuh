// The top bar for fingers: bigger health, gold and wave, and only two buttons. Music moves to the pause menu.
import type Phaser from 'phaser';
import { animFrame, PX } from '../../art/index.ts';
import { TOWER_HP, WAVES } from '../../sim/config.ts';
import { COLOR } from '../../ui/theme.ts';
import { waveLine } from './waveLine.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { sized, TOUCH_BAR, view } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';
import type { Screens } from '../Screens.ts';


export class TouchTopBar {
  readonly ui: Ui;
  private readonly play: PlayScene;
  // The wide layout has two short rows in the corner instead of one long one.
  private readonly x = view.left;
  private readonly first = view.wide ? view.left + 122 : 500;
  private readonly mid = view.wide ? 118 : TOUCH_BAR / 2;
  private readonly stop = sized(44, 50); // between wave bullets
  private readonly barY = sized(60, 66);
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly hp: Phaser.GameObjects.Text;
  private readonly gold: Phaser.GameObjects.Text;
  private readonly coin: Phaser.GameObjects.Sprite;
  private readonly left: Phaser.GameObjects.Text;
  private readonly count: Phaser.GameObjects.Text;
  private readonly stops: { dot: Phaser.GameObjects.Sprite; n: Phaser.GameObjects.Text }[];
  private readonly speed: Button;

  constructor(scene: Phaser.Scene, play: PlayScene, screens: Screens) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    const { x, first: FIRST, mid: MID, stop: STOP } = this;
    if (view.wide) ui.add(scene.add.rectangle(x, 0, 480, 146, 0x14101f, 0.8).setOrigin(0));
    else {
      ui.add(scene.add.rectangle(0, 0, 1280, TOUCH_BAR, 0x14101f, 0.9).setOrigin(0));
      ui.add(scene.add.rectangle(0, TOUCH_BAR, 1280, 2, 0xeef1ea, 0.85).setOrigin(0));
    }
    this.g = ui.add(scene.add.graphics(), 1);
    ui.icon('heart', x + 40, 32);
    this.hp = ui.text(x + 64, 31, sized(28, 40), '', { oy: 0.5 });
    this.coin = ui.art('coin', x + 244, TOUCH_BAR / 2);
    this.gold = ui.text(x + 264, TOUCH_BAR / 2, sized(34, 44), '', { oy: 0.5, color: COLOR.gold });
    ui.text(FIRST - 28, MID, sized(26, 30), 'Wave', { ox: 1, oy: 0.5 });
    this.stops = WAVES.map((_, i) => ({ dot: ui.art('ui_bullet', FIRST + i * STOP, MID).setScale(sized(PX, PX * 1.5)), n: ui.text(FIRST + i * STOP, MID - 1, sized(20, 28), String(i + 1), { ox: 0.5, oy: 0.5 }) }));
    this.left = ui.text(FIRST + WAVES.length * STOP - sized(0, 8), MID, sized(28, 32), '', { oy: 0.5 });
    this.count = ui.text(FIRST, MID, sized(28, 32), '', { oy: 0.5 });
    this.speed = ui.button({ x: view.right - 328, y: 1, w: 140, h: 94, size: sized(32, 40), text: '1x', color: 'blue', onClick: () => play.toggleSpeed() });
    ui.button({ x: view.right - 176, y: 1, w: 168, h: 94, size: sized(30, 38), text: 'Menu', onClick: () => screens.open('menu') });
  }

  update(now: number): void {
    const { run, speed } = this.play;
    const { x, first: FIRST, mid: MID, stop: STOP, barY } = this;
    const low = run.hp <= 6;
    this.hp.setText(`${run.hp}/${TOWER_HP}`).setColor(low ? COLOR.bad : COLOR.text);
    this.g.clear().fillStyle(0x473d66).fillRect(x + 26, barY, 172, 20).fillStyle(low ? 0xe4572e : 0x8ac926).fillRect(x + 28, barY + 2, Math.round((84 * run.hp) / TOWER_HP) * 2, 16);
    this.gold.setText(`$${run.gold}`);
    this.coin.setFrame(animFrame('coin', now / 1000));
    const classic = run.mode === 'classic';
    if (classic) this.g.fillStyle(0x8d7796).fillRect(FIRST, MID - 2, STOP * (WAVES.length - 1), 4);
    else this.count.setText(waveLine(this.g, run, FIRST + 90, MID - 4, 150, 8));
    this.count.setVisible(!classic);
    this.left.setX(classic ? FIRST + WAVES.length * STOP - sized(0, 8) : FIRST + 256);
    const won = run.phase === 'won';
    this.stops.forEach(({ dot, n }, i) => {
      dot.setVisible(classic);
      n.setVisible(classic);
      const state = won || i < run.wave ? 2 : i === run.wave ? 1 : 0;
      dot.setFrame(state);
      n.setColor(state === 1 ? COLOR.ink : COLOR.text);
    });
    this.left.setText(run.phase === 'fight' ? `${run.spawnQueue.length + run.enemies.length} left` : '');
    this.speed.setText(`${speed}x`);
  }
}
