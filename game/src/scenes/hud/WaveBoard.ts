// "Coming next": who the next wave brings, and from which side.
import type Phaser from 'phaser';
import { animFrame, snap } from '../../art/index.ts';
import { ENEMIES, FLOORS } from '../../sim/config.ts';
import { waveAt } from '../../sim/sim.ts';
import type { EnemyKind } from '../../sim/config.ts';
import { isTouchUi } from '../../ui/device.ts';
import { COLOR } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import { view, WIDE_COLUMN } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

// l and r are the centres, from the left edge, of the two count columns.
const SMALL = { y: 76, w: 400, row: 66, top: 56, l: 258, r: 346, title: 22, side: 14, name: 19, trait: 14, n: 24, wrap: 140 };
const BIG = { y: 108, w: 496, row: 74, top: 60, l: 350, r: 444, title: 28, side: 20, name: 25, trait: 20, n: 34, wrap: 0 };
const WIDE = { y: 108, w: 496, row: 80, top: 68, l: 376, r: 454, title: 36, side: 28, name: 34, trait: 28, n: 42, wrap: 0 };

export class WaveBoard {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly board: ReturnType<Ui['panel']>;
  private readonly rows;
  private readonly warn: Phaser.GameObjects.Text;
  private readonly z = view.wide ? WIDE : isTouchUi() ? BIG : SMALL;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    const { z } = this;
    const X = view.wide ? view.right - WIDE_COLUMN : 16;
    this.board = ui.panel(X, z.y, z.w, z.top + 5 * z.row);
    ui.text(X + 18, z.y + 18, z.title, 'Coming next');
    for (const [x, side] of [[X + z.l, 'From left'], [X + z.r, 'From right']] as const) ui.text(x, z.y + (z === WIDE ? 18 : 24), z.side, z === SMALL ? side : side.slice(5), { body: true, ox: 0.5, color: COLOR.dim });
    this.warn = ui.text(X + 18, z.y + z.top + 5 * z.row, z.name, '', { color: '#ffb86b', wrap: z.w - 36 });
    this.rows = [0, 1, 2, 3, 4].map((i) => {
      const y = z.y + z.top + i * z.row;
      return {
        y, art: ui.art('goon', X + 48, y),
        name: ui.text(X + 94, y + 4, z.name), trait: ui.text(X + 94, y + z.name + 8, z.trait, '', { body: true, color: COLOR.dim, wrap: z.wrap }),
        l: ui.text(X + z.l, y + 26, z.n, '', { ox: 0.5, oy: 0.5 }), r: ui.text(X + z.r, y + 26, z.n, '', { ox: 0.5, oy: 0.5 }),
      };
    });
  }

  update(now: number): void {
    const totals = new Map<EnemyKind, [number, number]>();
    const coming = waveAt(this.play.run, this.play.run.wave);
    for (const { kind, side, count } of coming?.groups ?? []) {
      const t = totals.get(kind) ?? [0, 0];
      t[0] += side === 0 ? Math.ceil(count / 2) : side === -1 ? count : 0;
      t[1] += side === 0 ? Math.floor(count / 2) : side === 1 ? count : 0;
      totals.set(kind, t);
    }
    const list = [...totals];
    // A boss or a new enemy is named here a wave ahead.
    const note = coming?.warn ?? '';
    // The board must stop short of what sits under it: the Start wave button on a wide phone,
    // the build cards on a touch screen, the street on a desktop.
    const maxBottom = view.wide ? 604 : isTouchUi() ? 474 : 600;
    const noteH = note ? this.z.name + 12 : 0;
    const rowH = Math.max(52, Math.min(this.z.row, Math.floor((maxBottom - this.z.y - this.z.top - 8 - noteH) / Math.max(1, list.length))));
    this.warn.setText(note).setY(this.board.bg.y + this.z.top + list.length * rowH + 4);
    this.board.resize(this.z.top + list.length * rowH + 8 + noteH);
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
      const safe = floors.length > 0 && !floors.some((f) => !FLOORS[f.kind].support && (FLOORS[f.kind].hits === 'air') === def.air);
      row.trait.setText(safe ? 'Nothing hits it yet!' : def.blurb).setColor(safe ? COLOR.bad : view.wide ? COLOR.text : COLOR.dim);
      for (const [o, n] of [[row.l, l], [row.r, r]] as const) o.setText(n ? String(n) : '-').setAlpha(n ? 1 : 0.4);
      const y = this.z.y + this.z.top + i * rowH;
      row.name.setY(y + 4);
      row.trait.setY(y + this.z.name + 8);
      row.l.setY(y + rowH / 2).setX(this.board.bg.x + this.z.l);
      row.r.setY(y + rowH / 2).setX(this.board.bg.x + this.z.r);
      // The portrait must stay inside its row: a boss is twice the height of a goon.
      row.art.setTexture(def.look, animFrame(def.look, now / 1000));
      // Whole or half steps only, so the pixels stay close to even (a half step is exact only where the screen is 2x).
      const fit = Math.max(1, Math.min(2, Math.floor(((rowH - 10) / row.art.height) * 2) / 2));
      row.art.setScale(fit).setOrigin(0.5, 0.5).setY(snap(y + rowH / 2));
    });
  }
}
