import Phaser from 'phaser';
import { ENEMIES, FLOORS, FLOOR_KINDS, MAX_FLOORS, MAX_TIER, TOWER_HP, WAVES } from '../sim/config.ts';
import type { EnemyKind, FloorKind } from '../sim/config.ts';
import { addFloor, canSell, sellValue, swapUp, upgradeCost, upgradeInfo } from '../sim/sim.ts';
import type { Run } from '../sim/sim.ts';
import { animFrame, artSprite, snap } from '../art/index.ts';
import { FLOOR_H, floorY, FONT, GROUND, H, SELL_X, TOWER_L, UPGRADE_X, W } from './layout.ts';
import { MusicHud } from './MusicHud.ts';
import type { PlayScene } from './PlayScene.ts';

const BAR_Y = GROUND + 60;
const BUTTON_BG = '#473d66';
const UPGRADE_BG = '#1f6f3f'; // green and wide: a different shape and colour from the purple Sell
const UPGRADE_OFF_BG = '#2b2d40';
const GUARD_MS = 300; // after anything that moves floors or spends gold, the Upgrade button ignores clicks this long
const ROW_H = 62; // one line of the wave preview
const CONFIRM_MS = 2500; // how long "Sure?" waits for the second click
const DOUBLE_CLICK_MS = 300; // a second click this soon is a double-click, not an answer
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
  private previewArt: Phaser.GameObjects.Sprite[] = [];
  private cards: { kind: FloorKind; box: Phaser.GameObjects.Rectangle; icon: Phaser.GameObjects.Sprite; name: Phaser.GameObjects.Text; info: Phaser.GameObjects.Text; why: Phaser.GameObjects.Text }[] = [];
  private swaps: Phaser.GameObjects.Text[] = [];
  private sells: Phaser.GameObjects.Text[] = [];
  private upgrades: Phaser.GameObjects.Text[] = [];
  /** Which floor (id) and tier each Upgrade button was last drawn for. A click only counts if that is still true. */
  private upShown: ({ id: number; tier: number } | null)[] = [];
  private hudHover = -1; // floor whose Sell or Upgrade button the pointer is on
  private info!: Phaser.GameObjects.Text;
  private towerSig = '';
  private sigRun: Run | null = null;
  private changedAt = -1e9; // when the tower last changed (build, swap, sale, new wave, restart)
  /** The floor waiting for a second click. `tower` is how everything looked when it was armed. */
  private armed: { run: Run; tower: string; level: number; at: number } | null = null;
  private soldAt = -1e9;
  private pigeonBtn!: Phaser.GameObjects.Text;
  private start!: Phaser.GameObjects.Text;
  private end!: Phaser.GameObjects.Container;
  private endTitle!: Phaser.GameObjects.Text;
  private endBody!: Phaser.GameObjects.Text;
  private pausedText!: Phaser.GameObjects.Text;
  private musicHud!: MusicHud;
  get music(): MusicHud { return this.musicHud; }

  constructor() { super('hud'); }

  create(): void {
    this.play = this.scene.get('play') as PlayScene;
    this.add.rectangle(0, 0, W, 54, 0x12131c, 0.85).setOrigin(0);
    this.hp = this.text(20, 13, 22);
    artSprite(this, 'coin', 316, 28);
    this.gold = this.text(332, 13, 22, { color: '#ffe66d' });
    this.wave = this.text(W / 2, 13, 22).setOrigin(0.5, 0);
    this.soundBtn = this.button(W - 422, 27, '', () => this.play.sfx.toggleMute());
    this.speed = this.button(W - 294, 27, '', () => this.play.toggleSpeed());
    this.button(W - 182, 27, 'P  Pause', () => this.play.togglePause());
    this.button(W - 70, 27, 'R  Restart', () => this.play.restart());

    this.pigeonBtn = this.button(W - 19, 78, '', () => this.play.sfx.cyclePigeonSet()).setOrigin(1, 0.5);

    this.previewTitle = this.text(24, 74, 20);
    for (let i = 0; i < 4; i++) {
      this.previewRows.push(this.text(94, 118 + i * ROW_H, 17));
      this.previewArt.push(artSprite(this, 'goon', 48, 0));
    }

    this.tips = this.text(W - 24, 102, 17, { align: 'right', lineSpacing: 4, color: '#c9cfe6' }).setOrigin(1, 0);

    FLOOR_KINDS.forEach((kind, i) => this.card(kind, i));
    for (let i = 0; i < MAX_FLOORS - 1; i++) {
      this.swaps.push(this.button(TOWER_L - 44, GROUND - FLOOR_H * (i + 1), '⇅ swap', () => swapUp(this.play.run, i)));
    }
    for (let i = 0; i < MAX_FLOORS; i++) {
      this.sells.push(this.button(SELL_X, floorY(i), '', () => this.clickSell(i)).setOrigin(0, 0.5)
        .on('pointerout', (p: Phaser.Input.Pointer) => { if (!p.wasTouch) this.armed = null; })); // a lifted finger also counts as "out"
    }
    for (let i = 0; i < MAX_FLOORS; i++) {
      this.upShown.push(null);
      this.upgrades.push(this.button(UPGRADE_X, floorY(i), '', () => this.clickUpgrade(i), 14, UPGRADE_BG).setOrigin(0, 0.5).setAlign('left').setLineSpacing(4));
    }
    [...this.sells, ...this.upgrades].forEach((b, i) => {
      b.on('pointerover', () => { this.hudHover = i % MAX_FLOORS; }).on('pointerout', () => { if (this.hudHover === i % MAX_FLOORS) this.hudHover = -1; });
    });
    this.info = this.text(W / 2, 60, 15, { align: 'center', lineSpacing: 4, backgroundColor: '#12131c', padding: { x: 10, y: 5 }, wordWrap: { width: 620 } }).setOrigin(0.5, 0);
    this.input.on('gameout', () => { this.armed = null; });
    this.start = this.button(W - 135, BAR_Y, 'SPACE  Start wave', () => this.play.startWave(), 20, '#2a9d4a');
    this.hint = this.text(W / 2, BAR_Y, 18, { color: '#c9cfe6' }).setOrigin(0.5);
    this.g = this.add.graphics();
    this.pausedText = this.text(W / 2, 130, 40, { stroke: '#14101f', strokeThickness: 8 }).setOrigin(0.5).setText('PAUSED');

    this.endTitle = this.text(0, -110, 44).setOrigin(0.5);
    this.endBody = this.text(0, 0, 20, { align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    const again = this.button(0, 120, 'R  Play again', () => this.play.restart(), 24, '#2a9d4a');
    this.musicHud = new MusicHud(this, this.play);
    this.end = this.add.container(W / 2, H / 2 - 20, [
      this.add.rectangle(0, 0, 560, 340, 0x12131c, 0.95).setStrokeStyle(4, 0xffe66d), this.endTitle, this.endBody, again]);
  }

  private text(x: number, y: number, size: number, style: Style = {}): Phaser.GameObjects.Text {
    return this.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: '#ffffff', ...style });
  }

  private button(x: number, y: number, label: string, onClick: () => void, size = 16, bg = BUTTON_BG): Phaser.GameObjects.Text {
    const b = this.text(x, y, size, { backgroundColor: bg, padding: { x: 12, y: 7 } }).setOrigin(0.5).setText(label);
    return b.setInteractive({ useHandCursor: true })
      .on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0) onClick(); })
      .on('pointerover', () => b.setAlpha(0.8))
      .on('pointerout', () => b.setAlpha(1));
  }

  private card(kind: FloorKind, i: number): void {
    const def = FLOORS[kind];
    const x = 24 + i * 245;
    const box = this.add.rectangle(x, BAR_Y - 42, 235, 84, 0x12131c).setOrigin(0).setStrokeStyle(3, def.color)
      .setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (!this.play.paused) addFloor(this.play.run, kind); });
    const name = this.text(x + 68, BAR_Y - 31, 17).setText(`${i + 1}  ${def.name}`);
    const info = this.text(x + 68, BAR_Y - 2, 16, { color: '#ffe66d' }).setText(`$${def.cost}  ${def.blurb}`);
    const why = this.text(x + 68, BAR_Y + 14, 15);
    const icon = artSprite(this, `icon_${kind}`, x + 34, BAR_Y);
    this.cards.push({ kind, box, icon, name, info, why });
  }

  // ---- Selling ----
  private towerNow(): string {
    const { run, paused } = this.play;
    return JSON.stringify([run.phase, run.wave, paused, run.floors.map((f) => [f.id, f.kind])]);
  }

  /** The level waiting for a second click, or -1 once time ran out or anything changed. */
  private armedLevel(): number {
    const a = this.armed;
    if (a && (a.run !== this.play.run || a.tower !== this.towerNow() || this.time.now - a.at > CONFIRM_MS)) this.armed = null;
    return this.armed?.level ?? -1;
  }

  private clickSell(level: number): void {
    const { run, paused } = this.play;
    if (paused || !canSell(run, level)) return;
    const { fought } = run.floors[level]!; // an unfought floor sells at full price, so it needs no second click
    if (fought && this.armedLevel() !== level) {
      this.armed = { run, tower: this.towerNow(), level, at: this.time.now };
      return;
    }
    if (fought && this.time.now - this.armed!.at < DOUBLE_CLICK_MS) return;
    // The floor above drops under the pointer, so the rest of a double-click must not sell that one too.
    if (this.time.now - this.soldAt < DOUBLE_CLICK_MS) return;
    this.soldAt = this.time.now;
    this.armed = null;
    this.play.sell(level);
  }

  /** One look at the tower: anything that changes it starts a short guard on the Upgrade buttons. */
  private watchTower(): void {
    const { run } = this.play;
    const sig = `${run.phase}|${run.wave}|${run.floors.map((f) => `${f.id}${f.kind}`).join(',')}`;
    if (sig !== this.towerSig || this.sigRun !== run) { this.towerSig = sig; this.sigRun = run; this.changedAt = this.time.now; }
  }

  private clickUpgrade(level: number): void {
    const { run, paused } = this.play;
    const floor = run.floors[level];
    const shown = this.upShown[level];
    const cost = upgradeCost(run, level);
    if (paused || !floor || run.phase !== 'build' || cost === null || run.gold < cost) return;
    // The button must still be showing this very floor and tier. After a sale the floor above drops into this slot,
    // and a click meant for the old one must not spend gold on the new one.
    if (!shown || shown.id !== floor.id || shown.tier !== floor.tier) return;
    const now = this.time.now;
    if (now - this.changedAt < GUARD_MS || now - this.soldAt < GUARD_MS) return;
    this.soldAt = now; // the same guard the Sell button uses
    this.play.upgrade(level);
  }

  private drawUpgrades(): void {
    const { run, paused } = this.play;
    this.upgrades.forEach((b, level) => {
      const floor = run.floors[level];
      const cost = upgradeCost(run, level);
      const show = !paused && run.phase === 'build' && !!floor && cost !== null;
      b.setVisible(show);
      this.upShown[level] = show ? { id: floor!.id, tier: floor!.tier } : null;
      if (!show) return;
      const what = upgradeInfo(floor!.kind, floor!.tier + 1).label;
      const short = cost! - run.gold;
      const label = short > 0 ? `Upgrade $${cost}  ${what}\nNeed $${short} more` : `Upgrade $${cost}  ${what}`;
      if (b.text !== label) b.setText(label).setAlpha(1).setBackgroundColor(short > 0 ? UPGRADE_OFF_BG : UPGRADE_BG).setColor(short > 0 ? '#b4bbd6' : '#ffffff');
    });
  }

  /** Two lines at the top of the screen for the floor under the pointer. */
  private drawInfo(): void {
    const { run } = this.play;
    const level = this.play.hovered >= 0 ? this.play.hovered : this.hudHover;
    const floor = run.floors[level];
    this.info.setVisible(!!floor && !this.play.paused);
    if (!floor) return;
    const has = Array.from({ length: floor.tier }, (_, i) => upgradeInfo(floor.kind, i + 1).label).join(', ');
    const cost = upgradeCost(run, level);
    const step = upgradeInfo(floor.kind, floor.tier + 1);
    const next = cost === null ? 'Fully upgraded.' : `Next upgrade ($${cost}): ${step.label}, ${step.blurb}.`;
    this.info.setText(`${FLOORS[floor.kind].name}, floor ${level + 1}:  tier ${floor.tier} of ${MAX_TIER}${has ? `  (${has})` : ''}\n${next}`);
  }

  private drawSells(): void {
    const { run, paused } = this.play;
    const armed = this.armedLevel();
    this.sells.forEach((b, level) => {
      const show = !paused && canSell(run, level);
      b.setVisible(show);
      if (!show) return;
      const label = `${level === armed ? 'Sure?' : 'Sell'} $${sellValue(run, level)}`;
      if (b.text !== label) b.setText(label).setAlpha(1).setBackgroundColor(level === armed ? '#b3261e' : BUTTON_BG);
    });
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
    this.pigeonBtn.setText(`B  Pigeon: ${this.play.sfx.pigeonSet.label}`);
    this.pausedText.setVisible(paused && !this.play.modal);
    this.musicHud.update();

    this.preview(building);
    const full = run.floors.length >= MAX_FLOORS;
    for (const c of this.cards) {
      const short = FLOORS[c.kind].cost - run.gold;
      const why = full ? (short > 0 ? `Full, and $${short} short` : 'Full: sell a floor first') : short > 0 ? `Need $${short} more` : '';
      c.box.setVisible(building).setStrokeStyle(3, FLOORS[c.kind].color, why ? 0.35 : 1);
      c.name.setVisible(building).setAlpha(why ? 0.6 : 1).setY(BAR_Y - (why ? 36 : 31));
      c.info.setVisible(building).setAlpha(why ? 0.6 : 1).setY(BAR_Y - (why ? 12 : 2));
      c.why.setVisible(building).setText(why).setColor(full ? '#ffb86b' : '#c9cfe6');
      c.icon.setVisible(building).setAlpha(why ? 0.5 : 1);
    }
    this.swaps.forEach((s, i) => s.setVisible(building && i < run.floors.length - 1));
    this.watchTower();
    this.drawSells();
    this.drawUpgrades();
    this.drawInfo();
    this.start.setVisible(building && run.floors.length > 0);
    this.tips.setVisible(building && !this.info.visible).setText(run.floors.length === 0
      ? [run.wave === 0 ? 'Build your first floor below.' : 'Build a floor below to go on.']
      : [
          'Higher floors reach farther.', 'Lower floors hit harder.', 'Upgrade a floor twice: point at one for details.',
          full ? 'Tower full: sell a floor to make room.' : 'Sell a floor between waves to replace it.',
        ]);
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
        s.firstRideAt === null ? 'Never rode the elevator' : `${s.rides} elevator rides, first at ${s.firstRideAt.toFixed(0)}s`,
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
      const art = this.previewArt[i]!.setVisible(building && !!entry);
      row.setVisible(building && !!entry);
      if (!building || !entry) return;
      const [kind, t] = entry;
      row.setText(`${ENEMIES[kind].name} (${ENEMIES[kind].blurb})\n${sides(t)}`);
      art.setTexture(kind, animFrame(kind, this.time.now / 1000));
      art.setY(snap(ENEMIES[kind].air ? 138 + i * ROW_H : 168 + i * ROW_H)).setOrigin(0.5, ENEMIES[kind].air ? 0.5 : 1);
    });
  }
}
