// Draws the top screen of the stack (title, menu, settings, credits, confirm, end) and sends it keys and clicks.
// A screen's objects are made when it comes to the top and destroyed when it is covered or closed.
import Phaser from 'phaser';
import type { Difficulty, Mode } from '../sim/config.ts';
import { saveRun, settleRun } from './progressStore.ts';
import { isTouchUi } from '../ui/device.ts';
import { DEPTH } from '../ui/theme.ts';
import { Ui } from '../ui/widgets.ts';
import type { Control } from '../ui/widgets.ts';
import { H, view } from './layout.ts';
import type { PlayScene } from './PlayScene.ts';
import { confirmScreen } from './screens/confirm.ts';
import { creditsScreen } from './screens/credits.ts';
import { endScreen } from './screens/end.ts';
import { menuScreen } from './screens/menu.ts';
import { modesScreen } from './screens/modes.ts';
import { settingsScreen } from './screens/settings.ts';
import { titleScreen } from './screens/title.ts';

export type ScreenId = 'title' | 'modes' | 'menu' | 'settings' | 'credits' | 'restart' | 'quit' | 'end';

export interface Built {
  /** In the order the up and down keys walk them. The first is focused when the screen opens. */
  controls: Control[];
  /** True when the key was used here. */
  key?: (key: string) => boolean;
  update?: () => void;
  destroy?: () => void;
}
export interface ScreenContext { ui: Ui; play: PlayScene; go: Screens; touch: boolean }

const BUILD: Record<ScreenId, (c: ScreenContext) => Built> = {
  title: titleScreen, modes: modesScreen, menu: menuScreen, settings: settingsScreen, credits: creditsScreen, end: endScreen,
  restart: (c) => confirmScreen(c, 'Start over?', 'This run will be lost.', 'Restart', () => c.go.restart()),
  quit: (c) => confirmScreen(c, 'Quit to title?', 'This run will be lost.', 'Quit', () => c.go.toTitle()),
};
const STAYS = new Set<ScreenId>(['title', 'end']); // Esc and a click outside do not close these

export class Screens {
  private readonly scene: Phaser.Scene;
  private readonly play: PlayScene;
  private ui: Ui | null = null;
  private built: Built | null = null;
  private version = -1;
  private downOnShade = false;
  private readonly touch = isTouchUi();
  private keyed = !this.touch; // the focus ring is for keys: on a touch screen it waits for the first one

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.scene = scene; this.play = play; this.sync();
    window.addEventListener('pagehide', () => this.bankProgress()); // closing the tab mid-run still counts how far it got
    // Phones often skip pagehide when an app is swiped away, but they do tell the page it was hidden. Saving twice is harmless.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.bankProgress(); });
  }

  get top(): ScreenId | null { return this.play.screens.top; }
  private get finished(): boolean { const { phase } = this.play.run; return phase === 'won' || phase === 'lost'; }
  /** A run worth asking about before it is thrown away. */
  private get underway(): boolean { const { run } = this.play; return (run.phase === 'build' || run.phase === 'fight') && (run.wave > 0 || run.phase === 'fight' || run.floors.length > 0); }

  /** Once a run is over, the results are the only screen that may come up by itself. */
  open(id: ScreenId): void { if (!this.top && id !== 'end' && this.finished) return; this.play.screens.open(id); this.sync(); }
  back(): void { if (this.top && !STAYS.has(this.top)) { this.play.screens.back(); this.sync(); } }
  start(): void { this.play.screens.reset(); this.sync(); }
  /** A campaign or endless run that is left half way still records how far it got, and a run that has ended is saved without waiting for the results. */
  private bankProgress(): void {
    const { run } = this.play;
    if (this.finished) settleRun(run);
    else if (this.underway && run.mode !== 'classic') saveRun(run);
  }
  restart(): void { this.bankProgress(); this.play.restart(); this.start(); }
  /** Starts a new run in the chosen mode. */
  begin(setup: { mode: Mode; difficulty: Difficulty }): void { this.bankProgress(); this.play.restart(setup); this.start(); }
  toTitle(): void { this.bankProgress(); this.play.restart(); this.play.screens.reset('title'); this.sync(); }
  /** Ignored between the end of a run and its results, so a key pressed in the last fight does not skip them. */
  askRestart(): void { if (!this.top && this.finished) return; if (this.underway) this.open('restart'); else this.restart(); }
  askQuit(): void { if (this.underway) this.open('quit'); else this.toTitle(); }

  /** Keys while a screen is open. */
  key(key: string): void {
    const { top, built } = this;
    if (!this.keyed) { this.keyed = true; this.focus(this.play.screens.focus); }
    if (!top || !built || built.key?.(key)) return;
    if (key === 'Escape') this.back();
    else if (key === 'c') { if (top === 'credits') this.back(); else if (top !== 'restart' && top !== 'quit') this.open('credits'); }
    else if (key === 'ArrowDown' || key === 's') this.focus(this.play.screens.focus + 1);
    else if (key === 'ArrowUp' || key === 'w') this.focus(this.play.screens.focus - 1);
    else if (key === 'ArrowLeft' || key === 'a') this.step(-1);
    else if (key === 'ArrowRight' || key === 'd') this.step(1);
    else if (key === 'Enter' || key === ' ') built.controls[this.play.screens.focus]?.activate();
  }
  private step(by: number): void {
    const c = this.built!.controls[this.play.screens.focus];
    if (c?.adjust) c.adjust(by); else this.focus(this.play.screens.focus + by);
  }
  private focus(i: number): void {
    const { controls } = this.built!;
    if (!controls.length) return;
    const at = (i + controls.length) % controls.length;
    this.play.screens.focus = at;
    controls.forEach((c, n) => c.setFocus(this.keyed && n === at));
  }

  update(): void { this.sync(); this.built?.update?.(); }

  private sync(): void {
    const { screens } = this.play;
    if (screens.version === this.version) return;
    this.version = screens.version;
    this.built?.destroy?.();
    this.ui?.destroy();
    this.ui = this.built = null;
    this.downOnShade = false;
    const id = screens.top;
    if (!id) { this.play.closedAt = performance.now(); return; }
    const ui = this.ui = new Ui(this.scene, DEPTH.screen);
    // The shade covers the whole game and takes every click, so nothing underneath can hear one.
    const shade = ui.add(this.scene.add.rectangle(view.left, 0, view.w, H, 0x14101f, id === 'title' ? 0.25 : 0.72).setOrigin(0).setInteractive(), -1);
    shade.on('pointerdown', () => { this.downOnShade = true; });
    shade.on('pointerup', () => { if (this.downOnShade) this.back(); this.downOnShade = false; });
    this.built = BUILD[id]({ ui, play: this.play, go: this, touch: this.touch });
    this.built.controls.forEach((c, i) => { c.onPoint = () => this.focus(i); });
    this.focus(screens.focus);
  }
}
