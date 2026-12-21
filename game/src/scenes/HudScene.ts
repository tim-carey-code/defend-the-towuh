// Puts the interface together, decides what shows in each phase, and is the one place that handles key presses.
import Phaser from 'phaser';
import { kindsFor } from '../sim/config.ts';
import type { Run } from '../sim/sim.ts';
import { shortcutKey } from '../ui/keys.ts';
import { BuildBar } from './hud/BuildBar.ts';
import { EarlyCall } from './hud/EarlyCall.ts';
import { FloorButtons } from './hud/FloorButtons.ts';
import { FloorPanel } from './hud/FloorPanel.ts';
import { TipSign } from './hud/TipSign.ts';
import { TopBar } from './hud/TopBar.ts';
import { TouchTopBar } from './hud/TouchTopBar.ts';
import { WaveBoard } from './hud/WaveBoard.ts';
import { H, view, W } from './layout.ts';
import { isTouchUi } from '../ui/device.ts';
import type { PlayScene } from './PlayScene.ts';
import { settleRun } from './progressStore.ts';
import { Screens } from './Screens.ts';

const END_DELAY = 900; // let the last hit be seen before the results cover it

export class HudScene extends Phaser.Scene {
  private play!: PlayScene;
  private top!: TopBar | TouchTopBar;
  private floors: FloorButtons | null = null; // touch only
  private board!: WaveBoard;
  private bar!: BuildBar;
  private early!: EarlyCall;
  private panel!: FloorPanel;
  private tip!: TipSign;
  private screens!: Screens;
  private over: { run: Run; at: number } | null = null;

  constructor() { super('hud'); }

  create(): void {
    this.play = this.scene.get('play') as PlayScene;
    this.cameras.main.setSize(view.w * view.k, H * view.k).setZoom(view.k).centerOn(W / 2, H / 2); // 0 to 1280 stays in the middle
    this.screens = new Screens(this, this.play);
    const touch = isTouchUi();
    this.top = new (touch ? TouchTopBar : TopBar)(this, this.play, this.screens);
    this.floors = touch && !view.wide ? new FloorButtons(this, this.play) : null;
    this.board = new WaveBoard(this, this.play);
    this.bar = new BuildBar(this, this.play);
    this.early = new EarlyCall(this, this.play);
    this.panel = new FloorPanel(this, this.play);
    this.tip = new TipSign(this, this.play);
    // A click on nothing closes the floor panel. This runs before the tower hears the click, so a click on a floor reopens it there.
    this.input.on('pointerdown', (_p: Phaser.Input.Pointer, hit: unknown[]) => { if (hit.length === 0 && this.play.touchable) this.play.selected = null; });
    this.input.keyboard!.on('keydown', (e: KeyboardEvent) => this.key(e));
  }

  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+R, Ctrl+S and friends belong to the browser
    const { play, screens, panel } = this;
    const { music, sfx } = play;
    const key = shortcutKey(e);
    if (key === '[' || key === ']') { music.stepVolume(key === ']' ? 1 : -1); return; }
    if (e.repeat && !(screens.top && key.startsWith('Arrow'))) return;
    // These work everywhere.
    if (key === 'm') { sfx.toggleMute(); return; }
    if (key === 't') { music.toggle(); return; }
    if (key === 'n') { music.skip(); return; }
    if (key === 'b') { music.back(); return; }
    if (screens.top) { screens.key(key); return; }
    switch (key) {
      case 'Escape': if (play.selected !== null) play.selected = null; else screens.open('menu'); break;
      case 'p': screens.open('menu'); break;
      case 'c': screens.open('credits'); break;
      case 'r': screens.askRestart(); break;
      case 'g': play.callEarly(); break;
      case 'f': play.toggleSpeed(); break;
      case ' ': play.startWave(); break;
      case 'w': case 'ArrowUp': play.ride(1); break;
      case 's': case 'ArrowDown': play.ride(-1); break;
      case 'Enter': panel.ready(); break;
      case 'u': if (panel.ready()) panel.upgrade(); break;
      case 'x': if (panel.ready()) panel.sell(); break;
      case 'e': if (panel.ready()) play.move(1); break;
      case 'q': if (panel.ready()) play.move(-1); break;
      default: { const kind = kindsFor(play.run.mode, play.run.wave)[Number(key) - 1]; if (kind) play.build(kind); }
    }
  }

  override update(): void {
    const { play, screens } = this;
    const { run } = play;
    const now = performance.now();
    if (run.phase === 'won' || run.phase === 'lost') {
      if (this.over?.run !== run) { this.over = { run, at: now }; settleRun(run); } // saved now: the results come up a moment later
      else if (!screens.top && now - this.over.at > END_DELAY) screens.open('end');
    }
    const title = play.screens.has('title');
    const building = !title && run.phase === 'build';
    this.top.ui.show(!title);
    const board = building && !(view.wide && play.selectedLevel >= 0); // the wide floor panel takes its place
    this.board.ui.show(board);
    this.bar.show(building);
    if (!building) this.bar.rest();
    const fighting = !title && run.phase === 'fight';
    this.floors?.ui.show(fighting);
    if (fighting) this.floors?.update(now);
    if (!title) this.top.update(now);
    if (board) this.board.update(now);
    if (building) this.bar.update(this.tip.shops);
    this.early.update();
    this.panel.update();
    this.tip.update(!title && !this.bar.explaining, now, this.bar.sign);
    screens.update();
  }
}
