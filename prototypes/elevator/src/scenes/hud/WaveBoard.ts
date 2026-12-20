// "Coming next": who the next wave brings, and from which side.
import type Phaser from 'phaser';
import { animFrame, snap } from '../../art/index.ts';
import { ENEMIES, FLOORS, WAVES } from '../../sim/config.ts';
import type { EnemyKind } from '../../sim/config.ts';
import { isTouchUi } from '../../ui/device.ts';
import { COLOR } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import type { PlayScene } from '../PlayScene.ts';

const X = 16;
// l and r are the centres of the two count columns.
const SMALL = { y: 76, w: 400, row: 62, top: 56, l: X + 258, r: X + 346, title: 22, side: 14, name: 19, trait: 13, n: 24, wrap: 140 };
const BIG = { y: 108, w: 496, row: 74, top: 60, l: X + 350, r: X + 444, title: 28, side: 20, name: 25, trait: 20, n: 34, wrap: 0 };

export class WaveBoard {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly board: ReturnType<Ui['panel']>;
  private readonly rows;
  private readonly z = isTouchUi() ? BIG : SMALL;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    const { z } = this;
    this.board = ui.panel(X, z.y, z.w, z.top + 4 * z.row);
    ui.text(X + 18, z.y + 18, z.title, 'Coming next');
    for (const [x, side] of [[z.l, 'From left'], [z.r, 'From right']] as const) ui.text(x, z.y + 24, z.side, z === BIG ? side.slice(5) : side, { body: true, ox: 0.5, color: COLOR.dim });
    this.rows = [0, 1, 2, 3].map((i) => {
      const y = z.y + z.top + i * z.row;
      return {
        y, art: ui.art('goon', X + 48, y),
        name: ui.text(X + 94, y + 4, z.name), trait: ui.text(X + 94, y + z.name + 8, z.trait, '', { body: true, color: COLOR.dim, wrap: z.wrap }),
        l: ui.text(z.l, y + 26, z.n, '', { ox: 0.5, oy: 0.5 }), r: ui.text(z.r, y + 26, z.n, '', { ox: 0.5, oy: 0.5 }),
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
    this.board.resize(this.z.top + list.length * this.z.row + 8);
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
