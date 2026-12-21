// The shops you can build (four, or up to six once the campaign unlocks more), and the button that starts the wave.
import type Phaser from 'phaser';
import { FLOORS, kindsFor } from '../../sim/config.ts';
import type { FloorKind } from '../../sim/config.ts';
import { damageScale, floorRange, floorStats } from '../../sim/sim.ts';
import { isTouchUi } from '../../ui/device.ts';
import { COLOR, DEPTH } from '../../ui/theme.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { CARD, view, WIDE_CARD, WIDE_COLUMN } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

const HOLD_MS = 350; // a finger resting this long is asking, not buying
/** What each shop is good at, in a few letters: the touch cards have no room for the full blurb. */
const TRAIT: Record<FloorKind, string> = { pizza: 'splash', laundry: 'chain zap', bowling: 'vs armor', pigeon: 'flyers', freezer: 'slows', gym: 'boosts' };

export class BuildBar {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private cards: ReturnType<BuildBar['card']>[] = [];
  private cardsUi: Ui;
  private kinds: FloorKind[] = [];
  private readonly start: Button;
  private readonly touch = isTouchUi();
  private press: { i: number; at: number } | null = null; // the finger on a card
  private over = -1;
  private clicked = { kind: '', at: -1e9 };
  private tip: { ui: Ui; key: string; x: number; w: number } | null = null; // the sign about the shop under the pointer or finger

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    this.cardsUi = new Ui(scene);
    this.sync(kindsFor(play.run.mode, play.run.wave));
    this.start = ui.button({ ...(this.touch ? view.wide ? { x: view.right - WIDE_COLUMN, y: 612, w: 496, h: 100, size: 44 } : { x: 1004, y: CARD.y, w: 264, h: 96, size: 30 } : { x: 1012, y: 628, w: 248, h: 72, size: 26, key: 'Space' }), text: 'Start wave', color: 'green', onClick: () => { if (play.touchable) play.startWave(); } });
  }

  /** Where each card goes, for this many shops: six do not fit at the size four do. */
  private geo(n: number) {
    const many = n > 4;
    if (view.wide) return many ? { many, w: WIDE_CARD.w, h: 92, step: 94, scale: 1 } : { many, w: WIDE_CARD.w, h: WIDE_CARD.h, step: WIDE_CARD.step, scale: WIDE_CARD.scale };
    return many ? { many, w: 156, h: CARD.h, step: 162, scale: 1 } : { many, w: CARD.w, h: CARD.h, step: CARD.step, scale: 1 };
  }

  /** Shows or hides the whole bar. */
  show(on: boolean): void { this.ui.show(on); this.cardsUi.show(on); }

  /** The shops on offer changed (a new run, or the campaign unlocked one): draw the cards again. */
  private sync(kinds: FloorKind[]): void {
    if (kinds.join() === this.kinds.join()) return;
    this.kinds = kinds;
    this.cardsUi.destroy();
    this.cardsUi = new Ui(this.ui.scene);
    this.cards = kinds.map((kind, i) => this.card(kind, i));
    if (!this.ui.visible) this.cardsUi.show(false);
    this.over = -1;
    this.clearTip();
  }

  /** A finger is holding a card and its details are up, where a tip would be. */
  get explaining(): boolean { return this.touch && this.ui.visible && this.over >= 0; }

  /** Where the mouse's shop sign is, if it is up. */
  get sign(): { x: number; w: number } | null { return this.touch ? null : this.tip; }

  /** The shop has gone away: nothing is pointed at until the mouse moves over a card again. */
  rest(): void { this.over = -1; this.clearTip(); }

  private clearTip(): void { this.tip?.ui.destroy(); this.tip = null; }

  /** A small sign beside the shop: what it would do as the next floor, one stat to a line. */
  private showTip(kind: FloorKind, at: number): void {
    const key = `${kind}${at}${this.over}`;
    if (this.tip?.key === key) return;
    this.clearTip();
    const def = FLOORS[kind], { damage, rate } = floorStats(kind, 0);
    const z = view.wide ? { w: 340, title: 36, row: 28, step: 40, pad: 16 } : this.touch ? { w: 440, title: 28, row: 22, step: 32, pad: 14 } : { w: 330, title: 20, row: 15, step: 22, pad: 12 };
    const { slowFactor, supportRate } = floorStats(kind, 0);
    const rows: [string, string][] = def.support
      ? [['Neighbours fire', `${Math.round(supportRate * 100)}% faster`], ['Floors helped', 'above and below'], ['Super on it', 'twice the boost']]
      : [
        ['Damage', (damage * damageScale(at)).toFixed(1)], ['Shots a second', String(rate)], ['Range', String(floorRange(kind, at))],
        ...(def.slow ? [['Slows by', `${Math.round((1 - slowFactor) * 100)}%`] as [string, string]] : []),
      ];
    const h = z.pad * 2 + z.title * 1.3 + (rows.length + 2) * z.step;
    const g = this.geo(this.kinds.length);
    const x = view.wide ? view.left + WIDE_CARD.w + 24 : Math.max(8, Math.min(CARD.x + this.over * g.step, 1272 - z.w));
    const y = view.wide ? Math.max(8, Math.min(WIDE_CARD.y + this.over * g.step + g.h / 2 - h / 2, 712 - h)) : CARD.y - 10 - h;
    const ui = new Ui(this.ui.scene, DEPTH.tip + 10);
    ui.panel(x, y, z.w, h);
    ui.add(ui.scene.add.rectangle(x + 6, y + 6, z.w - 12, 4, def.color).setOrigin(0));
    let line = y + z.pad + 4;
    ui.text(x + z.pad, line, z.title, def.name);
    ui.text(x + z.w - z.pad, line + z.title * 0.3, z.row, def.blurb, { body: true, ox: 1, color: COLOR.gold });
    line += z.title * 1.3;
    ui.text(x + z.pad, line, z.row, `If built as floor ${at + 1}`, { body: true, color: view.wide ? COLOR.text : COLOR.dim });
    for (const [name, value] of rows) {
      line += z.step;
      ui.text(x + z.pad, line, z.row, name, { body: true });
      ui.text(x + z.w - z.pad, line - 1, z.row + 2, value, { ox: 1, color: COLOR.gold });
    }
    ui.text(x + z.pad, line + z.step, z.row, def.support ? 'Never shoots' : `Hits ${def.hits === 'air' ? 'flyers' : 'walkers'} only`, { body: true, color: COLOR.good });
    this.tip = { ui, key, x, w: z.w };
  }

  /** A double-click buys one floor, not two. */
  private buy(kind: FloorKind): void {
    const now = performance.now();
    if (this.clicked.kind === kind && now - this.clicked.at < 300) return;
    this.clicked = { kind, at: now };
    const { run } = this.play, before = run.floors.length;
    this.play.build(kind);
    if (run.floors.length !== before) this.over = -1; // bought: the sign would cover what comes up next
  }

  private card(kind: FloorKind, i: number) {
    const ui = this.cardsUi;
    const { cost, name, blurb } = FLOORS[kind];
    const { wide } = view;
    const g = this.geo(this.kinds.length);
    const x = wide ? view.left + 12 : CARD.x + i * g.step, y = wide ? WIDE_CARD.y + i * g.step : CARD.y;
    const { w, h } = g;
    const zone = ui.zone(x, y, w, h, 4).setInteractive({ useHandCursor: true });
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
      .on('pointermove', () => { this.over = i; }).on('pointerout', () => { if (this.over === i) this.over = -1; })
      .on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0 && this.play.touchable) this.buy(kind); });
    const ring = ui.add(ui.slice('ui_focus', x, y - 4, w, h + 8, 4), 2);
    if (wide) {
      if (g.many) { // six shops: a card as tall as the old one, with the text beside the icon
        const bg = ui.slice(`ui_card_${kind}`, x, y, w, h, 0), icon = ui.art(`icon_${kind}`, x + 40, y + 58);
        const parts = [ui.add(bg, 0), icon, ui.text(x + 80, y + 14, 28, name), ui.text(x + 80, y + 50, 34, `$${cost}`, { color: COLOR.gold })];
        return { kind, ring, parts, why: ui.text(x + w - 10, y + 60, 24, '', { body: true, ox: 1 }) };
      }
      const bg = ui.slice(`ui_card_${kind}`, x, y, CARD.w, CARD.h, 0);
      const icon = ui.art(`icon_${kind}`, x + 58, y + 82);
      for (const o of [bg, icon]) o.setScale(o.scaleX * WIDE_CARD.scale, o.scaleY * WIDE_CARD.scale);
      const parts = [ui.add(bg, 0), icon, ui.text(x + 110, y + 28, 34, name), ui.text(x + 110, y + 76, 42, `$${cost}`, { color: COLOR.gold })];
      return { kind, ring, parts, why: ui.text(x + 340, y + 85, 28, '', { body: true, ox: 1 }) };
    }
    if (this.touch && g.many) {
      const parts = [
        ui.add(ui.slice(`ui_card_${kind}`, x, y, w, h, 0), 0), ui.art(`icon_${kind}`, x + 30, y + 54),
        ui.text(x + 60, y + 14, 17, name), ui.text(x + 60, y + 40, 26, `$${cost}`, { color: COLOR.gold }),
      ];
      return { kind, ring, parts, why: ui.text(x + 60, y + 68, 18, '', { body: true }) };
    }
    if (this.touch) {
      const parts = [
        ui.add(ui.slice(`ui_card_${kind}`, x, y, CARD.w, CARD.h, 0), 0), ui.art(`icon_${kind}`, x + 40, y + 54),
        ui.text(x + 74, y + 18, 21, name), ui.text(x + 74, y + 48, 28, `$${cost}`, { color: COLOR.gold }),
      ];
      return { kind, ring, parts, why: ui.text(x + 226, y + 53, 19, '', { body: true, ox: 1 }) };
    }
    if (g.many) {
      const parts = [
        ui.add(ui.slice(`ui_card_${kind}`, x, y, w, h, 0), 0), ui.art(`icon_${kind}`, x + 30, y + 54),
        ui.text(x + 60, y + 24, 12, String(i + 1), { color: COLOR.dim }), ui.text(x + 72, y + 20, 15, name),
        ui.text(x + 60, y + 43, 19, `$${cost}`, { color: COLOR.gold }),
      ];
      return { kind, ring, parts, why: ui.text(x + 60, y + 67, 14, '', { body: true }) };
    }
    const parts = [
      ui.add(ui.slice(`ui_card_${kind}`, x, y, CARD.w, CARD.h, 0), 0), ui.art(`icon_${kind}`, x + 40, y + 54),
      ui.text(x + 74, y + 24, 14, String(i + 1), { color: COLOR.dim }), ui.text(x + 88, y + 22, 18, name),
      ui.text(x + 74, y + 43, 19, `$${cost}`, { color: COLOR.gold }), ui.text(x + 128, y + 46, 14, blurb, { body: true }),
    ];
    return { kind, ring, parts, why: ui.text(x + 74, y + 67, 14, '', { body: true }) };
  }

  /** `wanted` are the shops a tip says to build. */
  update(wanted: FloorKind[]): void {
    const { run } = this.play;
    this.sync(kindsFor(run.mode, run.wave));
    const full = run.floors.length >= run.maxFloors;
    if (this.touch) this.over = this.press && performance.now() - this.press.at >= HOLD_MS ? this.press.i : -1;
    this.cards.forEach((c, i) => {
      const short = FLOORS[c.kind].cost - run.gold;
      // The compact cards of five or six shops are narrow: shorter words, and the shop's trait when it is affordable.
      const compact = this.kinds.length > 4;
      const why = full ? (compact ? 'Tower full' : 'Full: sell a floor') : short > 0 ? compact ? `$${short} short` : `Need $${short} more` : '';
      const settling = this.touch && !this.play.shopSettled;
      c.parts.forEach((p, n) => p.setAlpha(settling ? 0.4 : !why ? 1 : view.wide ? (n === 0 ? 0.9 : n === 1 ? 0.4 : 1) : n === 0 ? 0.8 : 0.7));
      if (this.touch) c.why.setText(full ? 'Full' : short > 0 ? `$${short} short` : TRAIT[c.kind]).setColor(full ? '#ffb86b' : short > 0 ? COLOR.bad : COLOR.text);
      else c.why.setText(compact && !why ? TRAIT[c.kind] : why).setColor(full ? '#ffb86b' : short > 0 ? COLOR.bad : COLOR.dim);
      c.ring.setVisible(!settling && (wanted.includes(c.kind) || (this.over === i && !why)));
    });
    // What the shop under the pointer would do on the floor it would get.
    const kind = full ? undefined : this.kinds[this.over];
    if (kind) this.showTip(kind, run.floors.length); else this.clearTip();
    this.start.setEnabled(run.floors.length > 0).setText(run.floors.length ? 'Start wave' : 'Build first');
  }
}
