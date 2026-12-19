// The music corner of the HUD (now playing, on/off, volume, skip) and the credits screen.
// Keys: T music on/off, [ and ] volume, N next track, C credits (C or Esc closes; arrows turn pages).
import Phaser from 'phaser';
import type { Track } from '../music/tracks.ts';
import { MAX_STEP } from '../music/tracks.ts';
import { FONT } from './layout.ts';
import type { PlayScene } from './PlayScene.ts';

const BG = '#473d66';
const PANEL_X = 24;
const PANEL_Y = 372; // under the "Coming next" list, left of the swap buttons: nothing else lives here
const PANEL_W = 330;
const ROWS_PER_PAGE = 6;
const DEPTH = 1000;

// What the credits say about the sound effects and art. The sound file records are read when the screen opens.
const SFX_LINES = [
  'Sound effects: AI-generated on this computer with Stable Audio 3 Small-SFX (Stability AI).',
  'Model weights: Stability AI Community License, https://stability.ai/license. Text encoder: T5Gemma from Google (Gemma terms).',
];
const ART_LINES = [
  'Pixel art: sprites drawn as text files and built into PNG sheets by this project\'s own build script; they stay editable in Pixelorama.',
  'Everything else (code, layout, design): this prototype.',
];

type Style = Phaser.Types.GameObjects.Text.TextStyle;

export class MusicHud {
  private readonly scene: Phaser.Scene;
  private readonly play: PlayScene;
  private title!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private box!: Phaser.GameObjects.Rectangle;
  private onBtn!: Phaser.GameObjects.Text;
  private nextBtn!: Phaser.GameObjects.Text;
  private volDown!: Phaser.GameObjects.Text;
  private volLabel!: Phaser.GameObjects.Text;
  private volUp!: Phaser.GameObjects.Text;
  private creditsBtn!: Phaser.GameObjects.Text;

  // Credits screen. Objects are made when it opens and destroyed when it closes, so nothing stale is left to see or click.
  private open: Phaser.GameObjects.GameObject[] = [];
  private page = 0;
  private wasPaused = false;
  private sfxCount = 0;
  private pageText: Phaser.GameObjects.Text[] = [];
  private pageLabel?: Phaser.GameObjects.Text;
  private downOnShade = false;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.scene = scene;
    this.play = play;
    this.build();
    const kb = scene.input.keyboard!;
    kb.on('keydown', (e: KeyboardEvent) => this.key(e));
  }

  get creditsOpen(): boolean { return this.open.length > 0; }

  private text(x: number, y: number, size: number, style: Style = {}): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: '#ffffff', ...style });
  }

  private button(label: string, onClick: () => void, size = 14): Phaser.GameObjects.Text {
    const b = this.text(0, 0, size, { backgroundColor: BG, padding: { x: 9, y: 5 } }).setOrigin(0, 0.5).setText(label);
    return b.setInteractive({ useHandCursor: true })
      .on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0) onClick(); })
      .on('pointerover', () => b.setAlpha(0.8))
      .on('pointerout', () => b.setAlpha(1));
  }

  private build(): void {
    const { music } = this.play;
    this.box = this.scene.add.rectangle(PANEL_X - 8, PANEL_Y - 8, PANEL_W + 16, 120, 0x12131c, 0.8).setOrigin(0);
    this.title = this.text(PANEL_X, PANEL_Y, 15);
    this.sub = this.text(PANEL_X, PANEL_Y + 21, 13, { color: '#c9cfe6' });
    this.onBtn = this.button('', () => music.toggle());
    this.nextBtn = this.button('N  Next', () => music.skip());
    this.volDown = this.button('[  -', () => music.stepVolume(-1));
    this.volLabel = this.text(0, 0, 14, { color: '#c9cfe6' }).setOrigin(0, 0.5);
    this.volUp = this.button(']  +', () => music.stepVolume(1));
    this.creditsBtn = this.button('C  Credits', () => this.toggleCredits());
  }

  /** Puts buttons side by side from the left edge, with a small gap. */
  private row(y: number, items: Phaser.GameObjects.Text[]): void {
    let x = PANEL_X;
    for (const o of items) { o.setPosition(x, y); x += o.width + (o === this.volLabel ? 6 : 8); }
  }

  /** Cuts a line to fit a pixel width, with an ellipsis. */
  private fit(t: Phaser.GameObjects.Text, text: string, width: number): void {
    t.setText(text);
    for (let n = text.length; t.width > width && n > 1; n--) t.setText(`${text.slice(0, n - 1).trimEnd()}...`);
  }

  update(): void {
    const { music } = this.play;
    const has = music.status === 'ready';
    for (const o of [this.title, this.sub, this.volDown, this.volLabel, this.volUp, this.onBtn, this.nextBtn]) o.setVisible(has);
    this.box.setSize(PANEL_W + 16, has ? 108 : 44).setPosition(PANEL_X - 8, PANEL_Y - (has ? 8 : 0));
    if (!has) { this.row(PANEL_Y + 22, [this.creditsBtn]); return; }
    const muted = this.play.sfx.muted;
    if (music.track && music.enabled) {
      this.fit(this.title, `\u266a ${music.track.title}`, PANEL_W);
      this.fit(this.sub, `${music.track.artist}${muted ? '   (sound is muted: M)' : ''}`, PANEL_W);
    } else if (!music.enabled) {
      this.title.setText('\u266a Music off');
      this.sub.setText('Press T to turn it on');
    } else {
      this.title.setText('\u266a Music is ready');
      this.sub.setText('It starts on your first key or click');
    }
    this.onBtn.setText(`T  Music ${music.enabled ? 'on' : 'off'}`);
    this.volLabel.setText(`Volume ${music.step}/${MAX_STEP}`).setColor(music.enabled ? '#ffffff' : '#7f86a3');
    this.row(PANEL_Y + 56, [this.onBtn, this.nextBtn, this.creditsBtn]);
    this.row(PANEL_Y + 90, [this.volDown, this.volLabel, this.volUp]);
    this.nextBtn.setAlpha(music.enabled && music.track ? 1 : 0.45);
  }

  // ---- Keys ----
  private key(e: KeyboardEvent): void {
    if (e.repeat && e.key !== '[' && e.key !== ']') return;
    const { music } = this.play;
    switch (e.key) {
      case 't': case 'T': music.toggle(); break;
      case 'n': case 'N': music.skip(); break;
      case '[': music.stepVolume(-1); break;
      case ']': music.stepVolume(1); break;
      case 'c': case 'C': this.toggleCredits(); break;
      case 'Escape': if (this.creditsOpen) this.close(); break;
      case 'ArrowRight': case 'PageDown': if (this.creditsOpen) this.turn(1); break;
      case 'ArrowLeft': case 'PageUp': if (this.creditsOpen) this.turn(-1); break;
      default: break;
    }
  }

  // ---- Credits ----
  toggleCredits(): void { if (this.creditsOpen) this.close(); else this.show(); }

  private pages(): Track[][] {
    const out: Track[][] = [];
    const list = this.play.music.tracks;
    for (let i = 0; i < list.length; i += ROWS_PER_PAGE) out.push(list.slice(i, i + ROWS_PER_PAGE));
    return out;
  }
  private get lastPage(): number { return this.pages().length; } // the page after the music pages: sound effects and art

  private show(): void {
    const { play, scene } = this;
    this.wasPaused = play.paused;
    play.paused = true; // the fight freezes under the screen
    play.modal = true;
    this.page = 0;
    this.downOnShade = false;
    void this.readSfxCount();
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { this.open.push(o); return o; };
    // The shade covers the whole game and takes every click, so nothing underneath can hear one.
    const shade = add(scene.add.rectangle(0, 0, 1280, 720, 0x000000, 0.72).setOrigin(0).setDepth(DEPTH).setInteractive());
    shade.on('pointerdown', () => { this.downOnShade = true; });
    shade.on('pointerup', () => { if (this.downOnShade) this.close(); });
    // The panel swallows clicks too, but only the Close button ends the screen.
    const panel = add(scene.add.rectangle(640, 360, 1180, 650, 0x12131c, 1).setStrokeStyle(4, 0xffe66d).setDepth(DEPTH + 1).setInteractive());
    panel.on('pointerdown', () => { this.downOnShade = false; });
    add(this.text(640, 58, 28).setOrigin(0.5).setDepth(DEPTH + 2).setText('Credits'));
    const mk = (label: string, x: number, y: number, fn: () => void) => {
      const b = this.button(label, fn, 16).setPosition(x, y).setDepth(DEPTH + 2);
      b.on('pointerdown', () => { this.downOnShade = false; });
      return add(b);
    };
    mk('<  Prev', 70, 664, () => this.turn(-1));
    mk('Next  >', 190, 664, () => this.turn(1));
    mk('C / Esc  Close', 1010, 664, () => this.close());
    this.pageLabel = add(this.text(640, 664, 16, { color: '#c9cfe6' }).setOrigin(0.5).setDepth(DEPTH + 2));
    this.render();
  }

  private close(): void {
    if (!this.creditsOpen) return;
    for (const o of this.open) o.destroy();
    this.open = [];
    this.pageText = [];
    this.pageLabel = undefined;
    this.play.paused = this.wasPaused;
    // Clicks that began on the screen finish before the game hears anything: the game ignores input for a beat.
    this.scene.time.delayedCall(0, () => { this.play.modal = false; });
  }

  private turn(by: number): void {
    if (!this.creditsOpen) return;
    const count = this.lastPage + 1;
    this.page = (this.page + by + count) % count;
    this.render();
  }

  private render(): void {
    for (const t of this.pageText) { this.open.splice(this.open.indexOf(t), 1); t.destroy(); }
    this.pageText = [];
    const add = (t: Phaser.GameObjects.Text): Phaser.GameObjects.Text => { t.setDepth(DEPTH + 2); this.open.push(t); this.pageText.push(t); return t; };
    const count = this.lastPage + 1;
    this.pageLabel?.setText(`Page ${this.page + 1} of ${count}   (arrow keys or the buttons)`);
    const left = 80, maxW = 1120;
    const line = (x: number, y: number, size: number, text: string, color = '#ffffff') => {
      const t = add(this.text(x, y, size, { color }));
      this.fit(t, text, maxW);
      return t;
    };
    if (this.page < this.lastPage) {
      line(left, 96, 15, `Music, played in a random order. Tracks ${this.page * ROWS_PER_PAGE + 1} to ${this.page * ROWS_PER_PAGE + this.pages()[this.page]!.length} of ${this.play.music.tracks.length}.`, '#c9cfe6');
      this.pages()[this.page]!.forEach((t, i) => {
        const y = 130 + i * 86;
        line(left, y, 20, `${t.title}  by  ${t.artist}`, '#ffe66d');
        line(left + 14, y + 28, 14, `Licence: ${t.license}${t.licenseUrl ? `   ${t.licenseUrl}` : ''}`);
        line(left + 14, y + 48, 14, `Source: ${t.sourceUrl || 'not recorded'}`, '#c9cfe6');
      });
      return;
    }
    let y = 110;
    line(left, y, 20, 'Sound effects', '#ffe66d');
    y += 34;
    const sfx = [...SFX_LINES, this.sfxCount ? `${this.sfxCount} sounds, each with a record of its prompt, seed and file hash in public/audio/sfx-credits.json.` : ''];
    for (const s of sfx.filter(Boolean)) { line(left + 14, y, 15, s); y += 26; }
    y += 24;
    line(left, y, 20, 'Art', '#ffe66d');
    y += 34;
    for (const s of ART_LINES) { line(left + 14, y, 15, s); y += 26; }
    y += 24;
    line(left, y, 20, 'Music', '#ffe66d');
    y += 34;
    line(left + 14, y, 15, this.play.music.tracks.length > 0
      ? `${this.play.music.tracks.length} tracks on the earlier pages, each credited to its artist under its own licence.`
      : 'No music is installed.');
  }

  private async readSfxCount(): Promise<void> {
    try {
      const res = await fetch('audio/sfx-credits.json');
      const json = (await res.json()) as Record<string, unknown>;
      this.sfxCount = Object.keys(json).length;
      if (this.creditsOpen && this.page === this.lastPage) this.render();
    } catch { this.sfxCount = 0; }
  }
}
