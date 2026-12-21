// Health, gold, the wave line and the music, speed and menu buttons. Always on screen during a run.
import type Phaser from 'phaser';
import { animFrame } from '../../art/index.ts';
import { TOWER_HP, WAVES } from '../../sim/config.ts';
import { MAX_STEP } from '../../music/tracks.ts';
import { waveLine } from './waveLine.ts';
import { COLOR } from '../../ui/theme.ts';
import { fit, Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import type { PlayScene } from '../PlayScene.ts';
import type { Screens } from '../Screens.ts';

const STOP = 34; // pixels between wave bullets
const FIRST = 572;

export class TopBar {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly hp: Phaser.GameObjects.Text;
  private readonly gold: Phaser.GameObjects.Text;
  private readonly coin: Phaser.GameObjects.Sprite;
  private readonly left: Phaser.GameObjects.Text;
  private readonly count: Phaser.GameObjects.Text;
  private readonly stops: { dot: Phaser.GameObjects.Sprite; n: Phaser.GameObjects.Text }[];
  private readonly note: Phaser.GameObjects.Sprite;
  private readonly song: Phaser.GameObjects.Text;
  private readonly back: Button;
  private readonly onOff: Button;
  private readonly next: Button;
  private readonly speed: Button;
  private lastStep: number;
  private stepAt = -1e9;

  constructor(scene: Phaser.Scene, play: PlayScene, screens: Screens) {
    this.play = play;
    const { music } = play;
    const ui = this.ui = new Ui(scene);
    ui.add(scene.add.rectangle(0, 0, 1280, 54, 0x14101f, 0.9).setOrigin(0));
    ui.add(scene.add.rectangle(0, 54, 1280, 2, 0xeef1ea, 0.85).setOrigin(0));
    this.g = ui.add(scene.add.graphics(), 1);
    ui.icon('heart', 32, 28);
    this.hp = ui.text(52, 28, 22, '', { oy: 0.5 });
    this.coin = ui.art('coin', 290, 28);
    this.gold = ui.text(308, 28, 24, '', { oy: 0.5, color: COLOR.gold });

    ui.text(FIRST - 28, 28, 20, 'Wave', { ox: 1, oy: 0.5 });
    this.stops = WAVES.map((_, i) => ({ dot: ui.art('ui_bullet', FIRST + i * STOP, 28), n: ui.text(FIRST + i * STOP, 27, 18, String(i + 1), { ox: 0.5, oy: 0.5 }) }));
    this.left = ui.text(FIRST + WAVES.length * STOP - 8, 28, 17, '', { oy: 0.5, color: COLOR.dim });
    this.count = ui.text(FIRST, 28, 20, '', { oy: 0.5 });

    this.note = ui.icon('note', 816, 28);
    this.song = ui.text(832, 28, 14, '', { oy: 0.5, body: true });
    this.back = ui.button({ x: 1008, y: 9, w: 36, h: 38, icon: 'prev', hint: 'Back (B)', onClick: () => music.back() });
    this.onOff = ui.button({ x: 1048, y: 9, w: 36, h: 38, icon: 'pause', hint: 'Music on or off (T)', onClick: () => music.toggle() });
    this.next = ui.button({ x: 1088, y: 9, w: 36, h: 38, icon: 'next', hint: 'Next (N)', onClick: () => music.skip() });
    this.speed = ui.button({ x: 1136, y: 9, w: 56, h: 38, text: '1x', color: 'blue', hint: 'Speed (F)', onClick: () => play.toggleSpeed() });
    ui.button({ x: 1198, y: 9, w: 72, h: 38, text: 'Menu', onClick: () => screens.open('menu') });
    this.lastStep = music.step;
  }

  update(now: number): void {
    const { run, music, sfx, speed } = this.play;
    const low = run.hp <= 6;
    this.hp.setText(`${run.hp}/${TOWER_HP}`).setColor(low ? COLOR.bad : COLOR.text);
    this.g.clear().fillStyle(0x473d66).fillRect(132, 20, 132, 16).fillStyle(low ? 0xe4572e : 0x8ac926).fillRect(134, 22, Math.round((64 * run.hp) / TOWER_HP) * 2, 12);
    this.gold.setText(`$${run.gold}`);
    this.coin.setFrame(animFrame('coin', now / 1000));
    const classic = run.mode === 'classic';
    if (classic) this.g.fillStyle(0x8d7796).fillRect(FIRST, 26, STOP * (WAVES.length - 1), 4); // the line between the stops
    else this.count.setText(waveLine(this.g, run, FIRST + 56, 25, 108, 6));
    this.count.setVisible(!classic);
    this.left.setX(classic ? FIRST + WAVES.length * STOP - 8 : FIRST + 176);
    const won = run.phase === 'won';
    this.stops.forEach(({ dot, n }, i) => {
      dot.setVisible(classic);
      n.setVisible(classic);
      const state = won || i < run.wave ? 2 : i === run.wave ? 1 : 0;
      dot.setFrame(state);
      n.setColor(state === 1 ? COLOR.ink : COLOR.text);
    });
    const enemies = run.spawnQueue.length + run.enemies.length;
    this.left.setText(run.phase === 'fight' ? `${enemies} left` : '');
    this.speed.setText(`${speed}x`);

    const has = music.status === 'ready';
    if (music.step !== this.lastStep) { this.lastStep = music.step; this.stepAt = now; }
    this.note.setVisible(has);
    this.song.setVisible(has);
    for (const b of [this.back, this.onOff, this.next]) b.show(has);
    if (!has) return;
    const text = now - this.stepAt < 1500 ? `Volume ${music.step}/${MAX_STEP}` : sfx.muted ? 'Muted: press M'
      : !music.enabled ? 'Music off' : music.track ? music.track.title : 'Music ready';
    fit(this.song, text, 168);
    this.onOff.setIcon(music.enabled ? 'pause' : 'play');
    const playing = music.enabled && !!music.track;
    this.back.setEnabled(playing);
    this.next.setEnabled(playing);
  }
}
