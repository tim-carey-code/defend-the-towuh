// Signs, buttons and setting rows, drawn from the ui_* art. Every object sits directly in the scene (no containers),
// so a Ui is simply a list that can be shown, hidden or destroyed together.
import Phaser from 'phaser';
import { artSprite, PX } from '../art/index.ts';
import type { ArtKey } from '../art/index.ts';
import { sized, view } from '../scenes/layout.ts';
import { BODY, COLOR, ICON, SIGN, SIGN_SCALE } from './theme.ts';
import type { IconName } from './theme.ts';

type Shown = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible & Phaser.GameObjects.Components.Depth;
type Text = Phaser.GameObjects.Text;
type Slice = Phaser.GameObjects.NineSlice;
export type SignColor = 'green' | 'purple' | 'red' | 'blue';
const STATE = { up: 0, hover: 1, down: 2, off: 3 } as const;

/** A control the arrow keys can reach. */
export interface Control {
  setFocus(on: boolean): void;
  activate(): void;
  /** Left and right, for sliders and choices. */
  adjust?(by: number): void;
  /** Called when the pointer moves onto it. */
  onPoint?: () => void;
}

export interface TextOptions { color?: string; body?: boolean; ox?: number; oy?: number; align?: 'left' | 'center' | 'right'; wrap?: number; gap?: number }
export interface ButtonOptions {
  x: number; y: number; w: number; h?: number; text?: string; icon?: IconName; key?: string; color?: SignColor; size?: number;
  /** Shown under an icon button while the pointer is on it. */
  hint?: string;
  onClick: () => void;
}

/** Cuts a line to fit a pixel width, with an ellipsis. */
export function fit(t: Text, text: string, width: number): void {
  if (t.getData('fit') === text) return;
  t.setData('fit', text).setText(text);
  for (let n = text.length; t.width > width && n > 1; n--) t.setText(`${text.slice(0, n - 1).trimEnd()}...`);
}

export class Ui {
  readonly scene: Phaser.Scene;
  readonly depth: number;
  private objects: Shown[] = [];
  private buttons: Button[] = [];
  private shown = true;

  constructor(scene: Phaser.Scene, depth = 0) { this.scene = scene; this.depth = depth; }

  add<T extends Shown>(o: T, above = 0): T { this.objects.push(o.setDepth(this.depth + above) as T); return o; }

  text(x: number, y: number, size: number, text = '', o: TextOptions = {}): Text {
    return this.add(this.scene.add.text(x, y, text, {
      fontFamily: o.body ? BODY : SIGN, fontSize: `${o.body ? size : Math.round(size * SIGN_SCALE)}px`, fontStyle: o.body ? 'bold' : '', color: o.color ?? COLOR.text,
      align: o.align ?? 'left', lineSpacing: o.gap ?? 0, resolution: view.k, ...(o.wrap ? { wordWrap: { width: o.wrap } } : {}),
    }).setOrigin(o.ox ?? 0, o.oy ?? 0), 3);
  }
  art(key: ArtKey, x: number, y: number, frame = 0): Phaser.GameObjects.Sprite { return this.add(artSprite(this.scene, key, x, y, frame), 2); }
  icon(name: IconName, x: number, y: number): Phaser.GameObjects.Sprite { return this.art('ui_icons', x, y, ICON[name]); }
  slice(key: ArtKey, x: number, y: number, w: number, h: number, edge: number, frame = 0): Slice {
    return this.add(this.scene.add.nineslice(x, y, key, frame, w / PX, h / PX, edge, edge, edge, edge).setOrigin(0).setScale(PX));
  }
  /** A black station sign. It swallows clicks, so nothing behind it can hear one. */
  panel(x: number, y: number, w: number, h: number): { bg: Slice; zone: Phaser.GameObjects.Zone; resize: (h: number) => void } {
    const bg = this.slice('ui_panel', x, y, w, h, 6);
    const zone = this.zone(x, y, w, h);
    return { bg, zone, resize: (to) => { if (bg.height !== to / PX) { bg.setSize(w / PX, to / PX); zone.setSize(w, to); } } };
  }
  zone(x: number, y: number, w: number, h: number, above = 0): Phaser.GameObjects.Zone {
    return this.add(this.scene.add.zone(x, y, w, h).setOrigin(0).setInteractive(), above);
  }
  button(o: ButtonOptions): Button { const b = new Button(this, o); this.buttons.push(b); return b; }

  /** Shows or hides everything. Single objects can then be changed on top of that. */
  show(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    for (const o of this.objects) o.setVisible(on);
    for (const b of this.buttons) b.show(on);
  }
  get visible(): boolean { return this.shown; }

  /** Destroys everything except the objects given. */
  clear(...keep: Shown[]): void {
    this.destroy(keep);
    this.objects = [...keep];
  }
  destroy(keep: Shown[] = []): void {
    if (this.buttons.some((b) => b.hovered)) this.scene.game.canvas.style.cursor = '';
    for (const o of this.objects) if (!keep.includes(o)) o.destroy();
    this.objects = [];
    this.buttons = [];
  }
}

/** A street sign you can press. Acts on pointer down with the left button only. */
export class Button implements Control {
  onPoint?: () => void;
  readonly label: Text;
  private readonly bg: Slice;
  private readonly ring: Slice;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly keyText?: Text;
  private readonly icon?: Phaser.GameObjects.Sprite;
  private readonly hint?: Text;
  private readonly o: ButtonOptions & { h: number };
  private state: keyof typeof STATE = 'up';
  private color: SignColor;
  private enabled = true;
  private hover = false;
  private held = false;
  private visible = true;
  private focused = false;

  constructor(ui: Ui, options: ButtonOptions) {
    const o = this.o = { ...options, h: options.h ?? 40 };
    this.color = o.color ?? 'purple';
    this.bg = ui.slice(`ui_${this.color}`, o.x, o.y, o.w, o.h, 5);
    this.ring = ui.add(ui.slice('ui_focus', o.x - 4, o.y - 4, o.w + 8, o.h + 8, 4), 1).setVisible(false);
    const mid = o.y + o.h / 2 - 2;
    if (o.key) this.keyText = ui.text(o.x + 12, mid, 15, o.key, { color: COLOR.gold, oy: 0.5 });
    const left = this.keyText ? this.keyText.width + 10 : 0;
    this.label = ui.text(o.x + (o.w + left) / 2, mid, o.size ?? 18, o.text ?? '', { ox: 0.5, oy: 0.5 });
    if (o.icon) this.icon = ui.icon(o.icon, o.x + o.w / 2, mid).setScale(o.h >= 80 ? PX * 2 : PX); // finger-sized buttons get a bigger picture
    if (o.hint) this.hint = ui.add(ui.text(o.x + o.w / 2, o.y + o.h + 6, 15, o.hint, { ox: 0.5 }).setBackgroundColor('#14101f').setPadding(8, 4, 8, 4), 20).setVisible(false);
    this.zone = ui.zone(o.x, o.y, o.w, o.h, 4);
    this.zone.input!.cursor = 'pointer';
    this.zone
      .on('pointerover', () => { this.hover = true; this.onPoint?.(); this.draw(); })
      .on('pointerout', () => { this.hover = this.held = false; this.draw(); })
      .on('pointerup', (p: Phaser.Input.Pointer) => { this.held = false; if (p.wasTouch) this.hover = false; this.draw(); }) // a lifted finger points at nothing
      .on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (p.button !== 0 || !this.enabled) return;
        this.held = true;
        this.draw();
        o.onClick();
      });
  }

  get hovered(): boolean { return this.hover && this.visible; }
  setText(text: string): this { if (this.label.text !== text) this.label.setText(text); return this; }
  setIcon(name: IconName): this { this.icon?.setFrame(ICON[name]); return this; }
  setColor(color: SignColor): this { if (color !== this.color) { this.color = color; this.bg.setTexture(`ui_${color}`, STATE[this.state]); } return this; }
  setEnabled(on: boolean): this { if (on !== this.enabled) { this.enabled = on; this.draw(); } return this; }
  setFocus(on: boolean): void { this.focused = on; this.draw(); }
  activate(): void { if (this.enabled && this.visible) this.o.onClick(); }
  show(on: boolean): this {
    if (on === this.visible) return this;
    this.visible = on;
    if (!on) { if (this.hover) this.bg.scene.game.canvas.style.cursor = ''; this.hover = this.held = false; }
    for (const part of [this.bg, this.label, this.keyText, this.icon, this.zone]) part?.setVisible(on);
    this.zone.input!.enabled = on;
    this.draw();
    return this;
  }

  private draw(): void {
    if (!this.bg.scene) return; // the click closed the screen this button was on
    const state = !this.enabled ? 'off' : this.held ? 'down' : this.hover ? 'hover' : 'up';
    this.ring.setVisible(this.focused && this.visible);
    this.hint?.setVisible(this.hover && this.visible);
    this.label.setColor(this.enabled ? COLOR.text : COLOR.dim);
    this.icon?.setAlpha(this.enabled ? 1 : 0.4);
    if (state === this.state) return;
    const sink = (s: string) => (s === 'down' ? 4 : 0);
    const by = sink(state) - sink(this.state);
    for (const part of [this.label, this.keyText, this.icon]) if (part) part.y += by;
    this.state = state;
    this.bg.setFrame(STATE[state]);
  }
}

export interface RowOptions {
  x: number; y: number; w: number; label: string;
  value: () => string;
  /** 0 to 10, drawn as a bar that can also be clicked. */
  level?: () => number;
  adjust: (by: number) => void;
  /** Sized for fingers. */
  big?: boolean;
}
const ROW = {
  small: { h: 44, text: 20, value: 18, w: 38, bh: 36, left: 310, gap: 8, bar: 262, seg: 16, fill: 12, tall: 1, vol: 70, choice: 159 },
  big: { h: 92, text: 28, value: 26, w: 92, bh: 92, left: 520, gap: 0, bar: 410, seg: 26, fill: 20, tall: 2, vol: 122, choice: 260 },
} as const;

/** One line of the settings: a name, then a choice or a volume bar between two arrow buttons. */
export class Row implements Control {
  onPoint?: () => void;
  private readonly o: RowOptions;
  private readonly ring: Slice;
  private readonly value: Text;
  private readonly bar?: Phaser.GameObjects.Graphics;
  private readonly barX: number;
  private readonly size: (typeof ROW)['small' | 'big'];

  constructor(ui: Ui, o: RowOptions) {
    this.o = o;
    const z = this.size = ROW[o.big ? 'big' : 'small'];
    const right = o.x + o.w, mid = o.y + z.h / 2;
    const point = () => this.onPoint?.();
    ui.zone(o.x, o.y, o.w, z.h).on('pointerover', point);
    this.ring = ui.add(ui.slice('ui_focus', o.x - 4, o.y - 2, o.w + 8, z.h + 4, 4), 1).setVisible(false);
    ui.text(o.x + 12, mid, z.text, o.label, { oy: 0.5 });
    const volume = !!o.level;
    for (const [by, x, icon] of [[-1, right - z.left, 'left'], [1, right - z.w - z.gap, 'right']] as const) {
      ui.button({ x, y: mid - z.bh / 2, w: z.w, h: z.bh, icon, onClick: () => this.adjust(by) }).onPoint = point;
    }
    this.barX = right - z.bar;
    this.value = ui.text(right - (volume ? z.vol : z.choice), mid, sized(z.value, 28), '', { ox: 0.5, oy: 0.5, color: COLOR.gold });
    if (volume) {
      this.bar = ui.add(ui.scene.add.graphics(), 2);
      ui.zone(this.barX - 6, o.y + 6, z.seg * 10 + 12, z.h - 12, 4).on('pointerover', point).on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (p.button === 0) this.adjust(Math.max(0, Math.min(10, Math.round((ui.scene.cameras.main.getWorldPoint(p.x, p.y).x - this.barX + 6) / z.seg))) - o.level!());
      });
    }
    this.draw();
  }

  setFocus(on: boolean): void { this.ring.setVisible(on); }
  activate(): void { if (!this.o.level) this.adjust(1); }
  adjust(by: number): void { if (by) this.o.adjust(by); this.draw(); }
  /** Also called every frame by the screen: M, T and the volume keys can change a value from outside. */
  draw(): void {
    const value = this.o.value();
    if (this.value.text !== value) this.value.setText(value);
    const level = this.o.level?.() ?? 0;
    this.bar?.clear();
    const { h, seg, fill, tall } = this.size;
    for (let i = 0; i < 10; i++) this.bar?.fillStyle(i < level ? 0xffe66d : 0x473d66).fillRect(this.barX + i * seg, this.o.y + h / 2 + 10 * tall - (11 + i) * tall + tall - 1, fill, (11 + i) * tall);
  }
}
