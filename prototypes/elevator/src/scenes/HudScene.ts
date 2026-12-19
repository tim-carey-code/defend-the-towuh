import Phaser from 'phaser';
import { ENEMIES, FLOORS, FLOOR_KINDS, MAX_FLOORS, TOWER_HP, WAVES } from '../sim/config.ts';
import type { EnemyKind, FloorKind } from '../sim/config.ts';
import { addFloor, swapUp } from '../sim/sim.ts';
import { drawEnemy, drawFloorIcon } from './draw.ts';
import { FLOOR_H, FONT, GROUND, H, TOWER_L, W } from './layout.ts';
import type { PlayScene } from './PlayScene.ts';

const BAR_Y = GROUND + 60;
type Style = Phaser.Types.GameObjects.Text.TextStyle;
const sides = (t: { left: number; right: number }) =>
  [t.left && `${t.left} from left`, t.right && `${t.right} from right`].filter(Boolean).join(', ');

export class HudScene extends Phaser.Scene {
  private play!: PlayScene;
  private g!: Phaser.GameObjects.Graphics;
  private hp!: Phaser.GameObjects.Text;
  private gold!: Phaser.GameObjects.Text;
  private wave!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private speed!: Phaser.GameObjects.Text;
  private soundBtn!: Phaser.GameObjects.Text;
  private tips!: Phaser.GameObjects.Text;
  private previewTitle!: Phaser.GameObjects.Text;
  private previewRows: Phaser.GameObjects.Text[] = [];
  private cards: { kind: FloorKind; box: Phaser.GameObjects.Rectangle; all: Phaser.GameObjects.Text[] }[] = [];
  private swaps: Phaser.GameObjects.Text[] = [];
  private start!: Phaser.GameObjects.Text;
  private end!: Phaser.GameObjects.Container;
  private endTitle!: Phaser.GameObjects.Text;
  private endBody!: Phaser.GameObjects.Text;
  private pausedText!: Phaser.GameObjects.Text;

  constructor() { super('hud'); }

  create(): void {
    this.play = this.scene.get('play') as PlayScene;
    this.add.rectangle(0, 0, W, 54, 0x12131c, 0.85).setOrigin(0);
    this.hp = this.text(20, 13, 22);
    this.gold = this.text(310, 13, 22, { color: '#ffe66d' });
    this.wave = this.text(W / 2, 13, 22).setOrigin(0.5, 0);
    this.soundBtn = this.button(W - 470, 27, '', () => this.play.sfx.toggleMute());
    this.speed = this.button(W - 330, 27, '', () => this.play.toggleSpeed());
    this.button(W - 200, 27, 'P  Pause', () => this.play.togglePause());
    this.button(W - 70, 27, 'R  Restart', () => this.play.restart());

    this.previewTitle = this.text(24, 74, 20);
    for (let i = 0; i < 4; i++) this.previewRows.push(this.text(78, 118 + i * 52, 17));

    this.tips = this.text(W - 24, 74, 17, { align: 'right', lineSpacing: 8, color: '#c9cfe6' }).setOrigin(1, 0);

    FLOOR_KINDS.forEach((kind, i) => this.card(kind, i));
    for (let i = 0; i < MAX_FLOORS - 1; i++) {
      this.swaps.push(this.button(TOWER_L - 44, GROUND - FLOOR_H * (i + 1), '⇅ swap', () => swapUp(this.play.run, i)));
    }
    this.start = this.button(W - 135, BAR_Y, 'SPACE  Start wave', () => this.play.startWave(), 20, '#2a9d4a');
    this.hint = this.text(W / 2, BAR_Y, 18, { color: '#c9cfe6' }).setOrigin(0.5);
    this.g = this.add.graphics();
    this.pausedText = this.text(W / 2, 130, 40).setOrigin(0.5).setText('PAUSED');

    this.endTitle = this.text(0, -110, 44).setOrigin(0.5);
    this.endBody = this.text(0, 0, 20, { align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    const again = this.button(0, 120, 'R  Play again', () => this.play.restart(), 24, '#2a9d4a');
    this.end = this.add.container(W / 2, H / 2 - 20, [
      this.add.rectangle(0, 0, 560, 340, 0x12131c, 0.95).setStrokeStyle(4, 0xffe66d), this.endTitle, this.endBody, again]);
  }

  private text(x: number, y: number, size: number, style: Style = {}): Phaser.GameObjects.Text {
    return this.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: '#ffffff', ...style });
  }

  private button(x: number, y: number, label: string, onClick: () => void, size = 16, bg = '#3b3f5c'): Phaser.GameObjects.Text {
    const b = this.text(x, y, size, { backgroundColor: bg, padding: { x: 12, y: 7 } }).setOrigin(0.5).setText(label);
    return b.setInteractive({ useHandCursor: true })
      .on('pointerdown', onClick)
      .on('pointerover', () => b.setAlpha(0.8))
      .on('pointerout', () => b.setAlpha(1));
  }

  private card(kind: FloorKind, i: number): void {
    const def = FLOORS[kind];
    const x = 24 + i * 245;
    const box = this.add.rectangle(x, BAR_Y - 42, 235, 84, 0x12131c).setOrigin(0).setStrokeStyle(3, def.color)
      .setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (!this.play.paused) addFloor(this.play.run, kind); });
    const name = this.text(x + 62, BAR_Y - 31, 17).setText(`${i + 1}  ${def.name}`);
    const info = this.text(x + 62, BAR_Y - 2, 16, { color: '#ffe66d' }).setText(`$${def.cost}  ${def.blurb}`);
    this.cards.push({ kind, box, all: [name, info] });
  }

  update(): void {
    const { run, paused, speed } = this.play;
    const building = run.phase === 'build';
    this.g.clear();
    this.hp.setText(`Towuh  ${run.hp}/${TOWER_HP}`).setColor(run.hp <= 6 ? '#ff5d5d' : '#ffffff');
    this.g.fillStyle(0x3b3f5c).fillRect(170, 21, 120, 12);
    this.g.fillStyle(run.hp <= 6 ? 0xff5d5d : 0x80ed99).fillRect(170, 21, (120 * run.hp) / TOWER_HP, 12);
    this.gold.setText(`$${run.gold}`);
    const left = run.spawnQueue.length + run.enemies.length;
    this.wave.setText(`Wave ${run.wave + 1} of ${WAVES.length}${run.phase === 'fight' ? `   ${left} left` : ''}`);
    this.speed.setText(`F  Speed ${speed}x`);
    this.soundBtn.setText(`M  Sound ${this.play.sfx?.muted ? 'off' : 'on'}`);
    this.pausedText.setVisible(paused);

    this.preview(building);
    const full = run.floors.length >= MAX_FLOORS;
    for (const c of this.cards) {
      const ok = !full && run.gold >= FLOORS[c.kind].cost;
      const alpha = ok ? 1 : 0.35;
      c.box.setVisible(building).setAlpha(alpha);
      for (const o of c.all) o.setVisible(building).setAlpha(alpha);
      if (building) { this.g.setAlpha(1); drawFloorIcon(this.g, c.kind, c.box.x + 34, BAR_Y); }
    }
    this.swaps.forEach((s, i) => s.setVisible(building && i < run.floors.length - 1));
    this.start.setVisible(building && run.floors.length > 0);
    this.tips.setVisible(building).setText(run.floors.length === 0
      ? ['Build your first floor below.']
      : ['Higher floors reach farther.', 'Lower floors hit harder.', 'Point at a floor to see its reach.']);
    this.hint.setVisible(run.phase === 'fight')
      .setText('W / S or click a floor: ride the elevator.   The floor you ride to fires faster until its charge runs out.');

    const over = run.phase === 'won' || run.phase === 'lost';
    this.end.setVisible(over);
    if (over) {
      const s = run.stats;
      this.endTitle.setText(run.phase === 'won' ? 'THE TOWUH STANDS' : 'THE TOWUH FELL');
      this.endBody.setText([
        run.phase === 'won' ? `Survived all ${WAVES.length} waves with ${run.hp}/${TOWER_HP} health` : `Reached wave ${run.wave + 1} of ${WAVES.length}`,
        `${s.kills} stopped, ${s.leaks} got in`,
        `${s.rides} elevator rides, first at ${s.firstRideAt === null ? 'never' : `${s.firstRideAt.toFixed(0)}s`}`,
        `Overcharging ${Math.round((100 * s.overchargeTime) / Math.max(1, s.fightTime))}% of the fight`,
      ]);
    }
  }

  private preview(building: boolean): void {
    const { run } = this.play;
    this.previewTitle.setVisible(building).setText('Coming next');
    const totals = new Map<EnemyKind, { left: number; right: number }>();
    for (const group of WAVES[run.wave]?.groups ?? []) {
      const t = totals.get(group.kind) ?? { left: 0, right: 0 };
      if (group.side === 0) { t.left += Math.ceil(group.count / 2); t.right += Math.floor(group.count / 2); }
      else if (group.side === -1) t.left += group.count;
      else t.right += group.count;
      totals.set(group.kind, t);
    }
    const rows = [...totals];
    this.previewRows.forEach((row, i) => {
      const entry = rows[i];
      row.setVisible(building && !!entry);
      if (!building || !entry) return;
      const [kind, t] = entry;
      row.setText(`${ENEMIES[kind].name} (${ENEMIES[kind].blurb})\n${sides(t)}`);
      drawEnemy(this.g, kind, 46, 144 + i * 52, 1, 0);
    });
  }
}
