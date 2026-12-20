// "Coming next": who the next wave brings, and from which side.
import type Phaser from 'phaser';
import { animFrame, snap } from '../../art/index.ts';
import { ENEMIES, FLOORS, WAVES } from '../../sim/config.ts';
import type { EnemyKind } from '../../sim/config.ts';
import { COLOR } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import type { PlayScene } from '../PlayScene.ts';

const X = 16, Y = 76, ROW = 62, TOP = 56;
const LEFT = X + 258, RIGHT = X + 346; // the two count columns

export class WaveBoard {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly board: ReturnType<Ui['panel']>;
  private readonly rows;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    this.board = ui.panel(X, Y, 400, TOP + 4 * ROW);
    ui.text(X + 18, Y + 18, 22, 'Coming next');
    for (const [x, side] of [[LEFT, 'From left'], [RIGHT, 'From right']] as const) ui.text(x, Y + 24, 14, side, { body: true, ox: 0.5, color: COLOR.dim });
    this.rows = [0, 1, 2, 3].map((i) => {
      const y = Y + TOP + i * ROW;
      return {
        y, art: ui.art('goon', X + 48, y),
        name: ui.text(X + 94, y + 4, 19), trait: ui.text(X + 94, y + 27, 13, '', { body: true, color: COLOR.dim, wrap: 140 }),
        l: ui.text(LEFT, y + 26, 24, '', { ox: 0.5, oy: 0.5 }), r: ui.text(RIGHT, y + 26, 24, '', { ox: 0.5, oy: 0.5 }),
      };
    });
  }

  update(now: number): void {
    const totals = new Map<EnemyKind, [number, number]>();
    for (const { kind, side, count } of WAVES[this.play.run.wave]?.groups ?? []) {
      const t = totals.get(kind) ?? [0, 0];
      t[0] += side === 0 ? Math.ceil(count / 2) : side === -1 ? count : 0;
      t[1] += side === 0 ? Math.floor(count / 2) : side === 1 ? count : 0;
      totals.set(kind, t);
    }
    const list = [...totals];
    this.board.resize(TOP + list.length * ROW + 8);
    this.rows.forEach((row, i) => {
      const entry = list[i];
      for (const o of [row.art, row.name, row.trait]) o.setVisible(!!entry);
      const [l, r] = entry?.[1] ?? [0, 0];
      for (const o of [row.l, row.r]) o.setVisible(!!entry);
      if (!entry) return;
      const def = ENEMIES[entry[0]];
      row.name.setText(def.name);
      // Said where the enemy is listed, before the wave starts: this is how runs are lost without knowing why.
      const { floors } = this.play.run;
      const safe = floors.length > 0 && !floors.some((f) => (FLOORS[f.kind].hits === 'air') === def.air);
      row.trait.setText(safe ? 'Nothing hits it yet!' : def.blurb).setColor(safe ? COLOR.bad : COLOR.dim);
      for (const [o, n] of [[row.l, l], [row.r, r]] as const) o.setText(n ? String(n) : '-').setAlpha(n ? 1 : 0.4);
      row.art.setTexture(entry[0], animFrame(entry[0], now / 1000)).setOrigin(0.5, def.air ? 0.5 : 1).setY(snap(row.y + (def.air ? 26 : 54)));
    });
  }
}
