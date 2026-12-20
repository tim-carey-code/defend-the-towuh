// The top bar for fingers: bigger health, gold and wave, and only two buttons. Music moves to the pause menu.
import type Phaser from 'phaser';
import { animFrame } from '../../art/index.ts';
import { TOWER_HP, WAVES } from '../../sim/config.ts';
import { COLOR } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { TOUCH_BAR } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';
import type { Screens } from '../Screens.ts';

const STOP = 44; // pixels between wave bullets
const FIRST = 500;
const MID = TOUCH_BAR / 2;

export class TouchTopBar {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly hp: Phaser.GameObjects.Text;
  private readonly gold: Phaser.GameObjects.Text;
  private readonly coin: Phaser.GameObjects.Sprite;
  private readonly left: Phaser.GameObjects.Text;
  private readonly stops: { dot: Phaser.GameObjects.Sprite; n: Phaser.GameObjects.Text }[];
  private readonly speed: Button;

  constructor(scene: Phaser.Scene, play: PlayScene, screens: Screens) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    ui.add(scene.add.rectangle(0, 0, 1280, TOUCH_BAR, 0x14101f, 0.9).setOrigin(0));
    ui.add(scene.add.rectangle(0, TOUCH_BAR, 1280, 2, 0xeef1ea, 0.85).setOrigin(0));
    this.g = ui.add(scene.add.graphics(), 1);
    ui.icon('heart', 40, 32);
    this.hp = ui.text(64, 31, 28, '', { oy: 0.5 });
    this.coin = ui.art('coin', 244, MID);
    this.gold = ui.text(264, MID, 34, '', { oy: 0.5, color: COLOR.gold });
    ui.text(FIRST - 28, MID, 26, 'Wave', { ox: 1, oy: 0.5 });
    this.stops = WAVES.map((_, i) => ({ dot: ui.art('ui_bullet', FIRST + i * STOP, MID), n: ui.text(FIRST + i * STOP, MID - 1, 20, String(i + 1), { ox: 0.5, oy: 0.5 }) }));
    this.left = ui.text(FIRST + WAVES.length * STOP, MID, 28, '', { oy: 0.5 });
    this.speed = ui.button({ x: 952, y: 1, w: 140, h: 94, size: 32, text: '1x', color: 'blue', onClick: () => play.toggleSpeed() });
    ui.button({ x: 1104, y: 1, w: 168, h: 94, size: 30, text: 'Menu', onClick: () => screens.open('menu') });
  }

  update(now: number): void {
    const { run, speed } = this.play;
    const low = run.hp <= 6;
    this.hp.setText(`${run.hp}/${TOWER_HP}`).setColor(low ? COLOR.bad : COLOR.text);
    this.g.clear().fillStyle(0x473d66).fillRect(26, 60, 172, 20).fillStyle(low ? 0xe4572e : 0x8ac926).fillRect(28, 62, Math.round((84 * run.hp) / TOWER_HP) * 2, 16);
    this.gold.setText(`$${run.gold}`);
    this.coin.setFrame(animFrame('coin', now / 1000));
    this.g.fillStyle(0x8d7796).fillRect(FIRST, MID - 2, STOP * (WAVES.length - 1), 4);
    const won = run.phase === 'won';
    this.stops.forEach(({ dot, n }, i) => {
      const state = won || i < run.wave ? 2 : i === run.wave ? 1 : 0;
      dot.setFrame(state);
      n.setColor(state === 1 ? COLOR.ink : COLOR.text);
    });
    this.left.setText(run.phase === 'fight' ? `${run.spawnQueue.length + run.enemies.length} left` : '');
    this.speed.setText(`${speed}x`);
  }
}
