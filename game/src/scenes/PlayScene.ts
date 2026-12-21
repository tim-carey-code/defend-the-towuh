import Phaser from 'phaser';
import { ENEMIES, FLOORS, kindsFor, maxTier, STEP, TALLEST_TOWER } from '../sim/config.ts';
import type { Difficulty, FloorKind, Look, Mode, Side } from '../sim/config.ts';
import { addFloor, callEarly, createRun, floorRange, isOvercharged, sellFloor, sellValue, sendElevator, startWave, step, superFloor, swapUp, upgradeCost, upgradeFloor, waveAt } from '../sim/sim.ts';
import type { Enemy, Point, Run, SimEvent } from '../sim/sim.ts';
import { isTouchUi } from '../ui/device.ts';
import { reduceMotion } from '../prefs.ts';
import { FONT_FILE } from '../ui/theme.ts';
import { ScreenStack } from '../ui/stack.ts';
import type { ScreenId } from './Screens.ts';
import { Tips, TIPS_KEY } from './tips.ts';
import { isPlaytest, PlaytestLog } from '../playtest.ts';
import { recall } from '../storage.ts';
import { Sfx, SOUNDS } from './audio.ts';
import { MusicPlayer } from '../music/player.ts';
import { animFrame, ART, artSprite, FLOOR_SLOTS, loadArt, pixelBolt, PX, snap } from '../art/index.ts';
import type { ArtKey } from '../art/index.ts';
import { SIGN } from '../ui/theme.ts';
import { AIR_Y, enemyX, FEET_Y, FLOOR_H, floorY, FONT, GROUND, H, ROOF_H, SHAFT_W, TOP_OF_TOWER, TOWER_L, TOWER_R, TOWER_W, sized, view, W, wallX, WORLD } from './layout.ts';

const PLATE = { x: 6, y: 2, w: 168, h: 26 }; // shop name on a wide phone, from the floor's top left corner

type Sprite = Phaser.GameObjects.Sprite;
const BANNER_TIME = 2.6;
const BANNER_GAP = 70; // world units between stacked banner lines

/** A short effect on the game's clock. `draw` gets 0 to 1; its objects are destroyed when it ends. */
interface Fx { age: number; time: number; draw: (t: number) => void; objects: Phaser.GameObjects.GameObject[]; then?: () => void }
/** What is on screen for one enemy. `enemy` stays readable after the sim drops it. */
interface View { enemy: Enemy; sprite: Sprite; hp: number; hurtAt: number; lane: number }

const FLIGHT = 0.18; // the sim hits at once; the picture of the shot takes this long to land
const FLASH = 0.08;
const STRIDE: Record<Look, number> = { goon: 8, scooter: 13, mover: 7, drone: 0, scrapper: 8, landlord: 7, inspector: 0, crew: 7 }; // pixels walked per frame, by the sprite an enemy uses
const LANES = [0, 8, 4]; // pixels nearer to the camera, so a crowd does not merge into one shape
// Draw order
const D = { sky: 0, range: 5, lot: 6, floor: 10, meter: 11, car: 12, frame: 14, ground: 18, enemy: 20, shot: 40, top: 50, text: 60 };
const HOLD_DELAY = 0.25; // holding a key keeps the elevator going after this long
const SHAFT_X = TOWER_R - SHAFT_W / 2 - 4;

export class PlayScene extends Phaser.Scene {
  /** How the next run is set up: the mode and difficulty chosen on the title screen. */
  setup: { mode: Mode; difficulty: Difficulty } = { mode: 'classic', difficulty: 'normal' };
  /** The difficulty picked on the mode screen. Classic always runs on Normal, and must not change this. */
  preferredDifficulty: Difficulty = 'normal';
  run: Run = createRun();
  /** Open screens. While there is one, the game stands still and nothing below it reacts. */
  readonly screens = new ScreenStack<ScreenId>();
  readonly tips = new Tips();
  /** The tip sign on show, set by the HUD. The playtest recorder reads it. */
  tipShown: string | null = null;
  /** Notes playtest moments with `?playtest` in the address; null otherwise. */
  readonly playtest = isPlaytest(location.search) ? new PlaytestLog(() => performance.now() / 1000, (recall(TIPS_KEY) ?? '').split(',').filter(Boolean)) : null;
  /** Id of the floor whose panel is open, or null. Build phase only. */
  selected: number | null = null;
  private builtAt = -1e9; // when the last wave was cleared (performance.now)
  closedAt = -1e9; // when the last screen closed (performance.now)
  speed = 1;
  sfx!: Sfx;
  music!: MusicPlayer;
  private bank = 0;
  private clock = 0;
  /** When each banner slot, from the top, is free again. */
  private bannerUntil: number[] = [];
  private fx: Fx[] = [];
  private views = new Map<Enemy, View>();
  private doorFlash: Record<Side, number> = { [-1]: 0, 1: 0 };
  hovered = -1; // the floor under the pointer; the HUD reads it for the info line
  private held = { dir: 0, time: 0 };
  private range!: Phaser.GameObjects.Graphics; // under the tower
  private meters!: Phaser.GameObjects.Graphics; // on the tower, under the elevator car
  private top!: Phaser.GameObjects.Graphics; // health bars and lightning
  private rooms: Sprite[] = [];
  private shopsSeen = 4; // how many shops were on offer, to say so when the campaign adds one
  private capSeen = 6; // the tower's height limit, to say so when it rises
  private fittedCap = 6; // the tower height the camera was last fitted to
  private badges: Sprite[] = []; // tier plaque on each floor
  private tierFrames: Sprite[] = []; // border on upgraded floors
  private scaffolds: Sprite[] = [];
  private lot!: Sprite;
  private roof!: Sprite;
  private car!: Sprite;
  private hero!: Sprite;
  private glow!: Sprite;
  private doors!: Record<Side, Sprite>;
  private labels: Phaser.GameObjects.Text[] = [];
  private floorZones: Phaser.GameObjects.Zone[] = [];
  private upKeys: Phaser.Input.Keyboard.Key[] = [];
  private downKeys: Phaser.Input.Keyboard.Key[] = [];

  constructor() { super('play'); }

  /** The setting that stops screen shake and white flashes. The browser playtest reads it here. */
  get reduceMotion(): boolean { return reduceMotion(); }
  get paused(): boolean { return this.screens.depth > 0; }
  /** False while a screen is open and just after, so the second half of a double-click on "Resume" does nothing here. */
  get touchable(): boolean { return !this.paused && performance.now() - this.closedAt > 200; }
  /** The selected floor's level, or -1. */
  get selectedLevel(): number { return this.selected === null ? -1 : this.run.floors.findIndex((f) => f.id === this.selected); }

  preload(): void {
    this.load.font(FONT_FILE.key, FONT_FILE.url, 'truetype');
    loadArt(this);
    for (const name of SOUNDS) this.load.audio(name, [`audio/${name}.ogg`, `audio/${name}.mp3`]);
  }

  create(): void {
    this.screens.reset('title');
    this.sfx = new Sfx(this);
    // Music follows the M key and drops to a murmur under the pause menu (not in Settings, where you set its volume); it starts on the first key or click (browsers need one).
    this.music = new MusicPlayer({ muted: () => this.sfx.muted, quiet: () => this.screens.top === 'menu' || this.screens.top === 'restart' || this.screens.top === 'quit' });
    // On a touch screen only lifting the finger counts as permission, so pressing it down is ignored there.
    const first = (e: Event) => { if (e.type !== 'pointerdown' || (e as PointerEvent).pointerType === 'mouse') this.music.input(); };
    const unlocks = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
    for (const type of unlocks) window.addEventListener(type, first, true);
    this.events.once('shutdown', () => {
      for (const type of unlocks) window.removeEventListener(type, first, true);
      this.music.destroy();
    });
    this.createArt();
    this.fitCamera();
    for (let i = 0; i < TALLEST_TOWER; i++) {
      this.labels.push(this.add.text(TOWER_L + FLOOR_SLOTS.label.x, floorY(i) - FLOOR_H / 2 + FLOOR_SLOTS.label.y, '', { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setDepth(D.meter));
      if (view.wide) this.labels[i]!.setPosition(TOWER_L + PLATE.x + PLATE.w / 2, floorY(i) - FLOOR_H / 2 + PLATE.y + PLATE.h / 2 - 1).setFontFamily(SIGN).setFontStyle('').setFontSize(24).setResolution(view.k * WORLD.zoom);
      this.floorZones.push(this.add.zone(W / 2, floorY(i), TOWER_W, FLOOR_H).setInteractive()
        .on('pointerdown', () => { if (this.touchable && i < this.run.floors.length) this.pick(i); })
        .on('pointerover', () => { this.hovered = i; })
        .on('pointerout', () => { if (this.hovered === i) this.hovered = -1; })
        .on('pointerup', (p: Phaser.Input.Pointer) => { if (p.wasTouch) this.hovered = -1; })); // a lifted finger points at nothing
    }

    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    // Only for holding a key to keep riding. Every key press is handled in one place: HudScene.key.
    this.upKeys = [kb.addKey(K.W), kb.addKey(K.UP)];
    this.downKeys = [kb.addKey(K.S), kb.addKey(K.DOWN)];

    this.scene.launch('hud');
  }

  /**
   * The wide phone layout looks closer at the tower. A tall tower (the campaign grows to nine floors) is shown from
   * further away so all of it stays on screen: the ground stays where it is and the roof comes down.
   * The fit includes the roof itself (water tower and all), which is taller than a floor.
   */
  fitCamera(): void {
    const SKY = 16;
    const cam = this.cameras?.main;
    if (!cam) return;
    const cap = this.run?.maxFloors ?? 6;
    if (cap > this.fittedCap && this.fittedCap !== 0) this.sfx?.play('tower_grows');
    this.fittedCap = cap;
    const roofTop = GROUND - cap * FLOOR_H - ROOF_H;
    const far = Math.min(1, (view.wide ? 500 : 450) / (cap * FLOOR_H)); // 1 for up to six floors; this zoom-out also keeps the roof in view
    if (view.wide) {
      const zoom = Math.min(WORLD.zoom * far, (H - SKY) / (GROUND + 20 - roofTop)); // sixteen pixels of sky stay over the roof
      cam.setSize(view.w * view.k, 720 * view.k).setZoom(zoom * view.k).centerOn(W / 2, GROUND + 20 - H / 2 / zoom);
      for (const label of this.labels) label.setResolution(view.k * zoom);
    } else {
      cam.setZoom(far).centerOn(W / 2, GROUND - (GROUND - 360) / far);
      // A tall tower is drawn smaller: keep the floor names readable by undoing the camera on them.
      for (const label of this.labels) label.setFontSize(Math.round(13 / far)).setResolution(Math.max(1, Math.round(1 / far)));
    }
  }

  private art(key: ArtKey, x: number, y: number, depth: number): Sprite {
    return artSprite(this, key, x, y).setDepth(depth);
  }

  private createArt(): void {
    // The sky, scenery and street repeat to both sides, and the camera's colour matches their top and bottom,
    // so a tall tower that is shown from further away has no bare edge.
    this.cameras.main.setBackgroundColor(0x221d36);
    for (const x of [-W, 0, W]) {
      this.art('bg_sky', x, 0, D.sky);
      this.art('bg_far', x, GROUND - 120, D.sky + 1);
      this.art('bg_near', x, GROUND, D.sky + 2);
      this.art('bg_street', x, GROUND, D.sky + 3);
    }
    this.range = this.add.graphics().setDepth(D.range);
    this.lot = this.art('lot', W / 2, GROUND, D.lot);
    for (let i = 0; i < TALLEST_TOWER; i++) {
      const top = floorY(i) - FLOOR_H / 2;
      this.scaffolds.push(this.art('scaffold', TOWER_L, top, D.lot).setAlpha(0.55));
      this.rooms.push(this.art('floor_pizza', TOWER_L, top, D.floor));
      this.tierFrames.push(this.art('tier_frame', TOWER_L, top, D.meter + 0.4));
      this.badges.push(this.art('tier_badge', TOWER_L + 62 * PX, top + sized(PX, PLATE.y + PLATE.h + 2), D.meter + 0.5));
    }
    this.roof = this.art('roof', W / 2, GROUND, D.floor);
    this.meters = this.add.graphics().setDepth(D.meter);
    this.car = this.art('elevator_car', SHAFT_X, 0, D.car);
    this.hero = this.art('super', SHAFT_X, 0, D.car + 1);
    this.glow = this.art('overcharge', W / 2, 0, D.frame);
    this.doors = {
      [-1]: this.art('door', TOWER_L, GROUND, D.floor).setFlipX(true).setOrigin(1, 1),
      1: this.art('door', TOWER_R, GROUND, D.floor),
    };
    this.top = this.add.graphics().setDepth(D.top);
  }

  // ---- Actions, shared by keys and HUD buttons ----
  restart(setup?: { mode: Mode; difficulty: Difficulty }): void {
    if (setup) this.setup = { ...setup };
    this.run = createRun(this.setup);
    this.speed = 1;
    this.bannerUntil = [];
    this.shopsSeen = kindsFor(this.run.mode, this.run.wave).length;
    this.capSeen = this.run.maxFloors;
    this.selected = null;
    this.builtAt = -1e9;
    this.bank = 0;
    for (const f of this.fx) for (const o of f.objects) o.destroy();
    this.fx = [];
    for (const v of this.views.values()) v.sprite.destroy();
    this.views.clear();
    this.doorFlash = { [-1]: 0, 1: 0 };
    this.cameras.main.resetFX();
    this.fitCamera();
  }
  /** Not for a moment after a wave: a press meant for the fight must not skip the whole build phase. */
  get canStart(): boolean { return !this.paused && this.run.phase === 'build' && this.run.floors.length > 0 && performance.now() - this.builtAt > 900; }
  /** On a phone the floor buttons and the shop share a spot: a tap meant for the fight must not buy a floor as the wave ends. Same clock as canStart. */
  get shopSettled(): boolean { return performance.now() - this.builtAt > 900; }
  /** Test hook: touch.mjs restarts the guard before scripted taps so a long build does not fail its own assertion. */
  restartShopGuard(): void { this.builtAt = performance.now(); }
  startWave(): void { if (this.canStart && startWave(this.run)) this.selected = null; }
  build(kind: FloorKind): void { if (!this.paused) addFloor(this.run, kind); }
  /** Sends the Super to a floor. Between waves that also opens the floor's panel. */
  pick(level: number): void {
    sendElevator(this.run, level);
    if (this.run.phase === 'build') this.selected = this.run.floors[level]?.id ?? null;
  }
  /** Swaps the selected floor with its neighbour. The selection stays on the floor, not the slot. */
  move(by: 1 | -1): void {
    const at = this.selectedLevel;
    if (!this.paused && at >= 0 && swapUp(this.run, by === 1 ? at : at - 1)) this.sfx.play('elevator_ding');
  }
  /** Brings the next wave in now, for a bonus. */
  callEarly(): void {
    if (this.paused) return;
    callEarly(this.run);
  }
  toggleSpeed(): void { this.speed = this.speed === 1 ? 2 : 1; }
  sell(level: number): void {
    if (this.paused) return;
    const value = sellValue(this.run, level);
    if (!sellFloor(this.run, level)) return;
    this.selected = null;
    this.sfx.play('kill_pop'); // the sound that already goes with "+$" when an enemy drops gold
    this.float(`+$${value}`, TOWER_L - 80, floorY(level), 44, 1.1, 30, '#ffe66d');
  }
  /** Buys the next tier of a floor. Build phase only; the rules decide whether it is allowed. */
  upgrade(level: number): void {
    if (this.paused) return;
    const cost = upgradeCost(this.run, level);
    if (cost === null || !upgradeFloor(this.run, level)) return;
    const tier = this.run.floors[level]!.tier;
    this.sfx.play(tier >= 3 ? 'upgrade_tier3' : tier >= maxTier(this.run.mode) ? 'overcharge_start' : 'elevator_ding');
    const y = floorY(level), top = y - FLOOR_H / 2;
    this.float(`Upgraded  -$${cost}`, TOWER_L - 110, y, // beside the tower, so the floor's name stays readable
       36, 1.2, 24, tier >= maxTier(this.run.mode) ? '#ffe66d' : '#b8f5c4');
    this.once('impact', TOWER_L + 150, top + 14, 0.2);
    this.once('impact', TOWER_L + 36, top + 40, 0.2);
    // A burst of pixel sparks and a fading white flash, on the game's clock like every other effect.
    const gold = tier >= maxTier(this.run.mode);
    this.addFx(0.6, (t) => {
      if (!reduceMotion()) this.top.fillStyle(0xffffff, 0.55 * Math.max(0, 1 - t * 2)).fillRect(TOWER_L, top, 172, FLOOR_H);
      for (let i = 0; i < 14; i++) {
        const sx = TOWER_L + 8 + ((i * 53) % 156), rise = 10 + ((i * 29) % 40) * t * 1.4;
        this.top.fillStyle(i % 3 === 0 ? 0xffffff : gold ? 0xffe66d : 0xa5e3f2, 1 - t)
          .fillRect(snap(sx), snap(top + FLOOR_H - 8 - rise), PX * (1 + (i % 2)), PX * (1 + (i % 2)));
      }
    });
  }
  ride(dir: number): void {
    if (this.paused) return;
    if (this.selected !== null) this.pick(Math.max(0, Math.min(this.run.floors.length - 1, this.run.elevator.target + dir))); // the open panel follows
    else sendElevator(this.run, this.run.elevator.target + dir);
  }

  update(_time: number, delta: number): void {
    // A long stall (hidden tab) should not fast-forward the fight.
    const real = Math.min(delta / 1000, 0.1);
    if (this.run.maxFloors !== this.fittedCap) this.fitCamera(); // the campaign raised the tower
    if (!this.paused) {
      this.holdToRide(real);
      this.bank += real * this.speed;
      while (this.bank >= STEP) { step(this.run, STEP); this.bank -= STEP; }
      const dt = real * this.speed;
      this.clock += dt;
      this.ageFx(dt);
      const events = this.run.events.splice(0);
      this.playtest?.observe(this.snapshot, events);
      for (const ev of events) this.show(ev);
      this.syncEnemies();
      for (const side of [-1, 1] as Side[]) this.doorFlash[side] = Math.max(0, this.doorFlash[side] - dt);
    }
    // HUD buttons swallow the pointer, so the tower can miss its "out" event.
    const { activePointer: p } = this.input;
    const { x, y } = this.cameras.main.getWorldPoint(p.x, p.y);
    if (x < TOWER_L || x > TOWER_R || y < TOP_OF_TOWER || y > GROUND) this.hovered = -1;
    if (this.run.phase !== 'build' || this.selectedLevel < 0) this.selected = null;
    if (this.paused) this.playtest?.observe(this.snapshot);
    this.draw();
  }

  private get snapshot() { return { run: this.run, screen: this.screens.top, tip: this.tipShown, panel: this.selected !== null, speed: this.speed }; }

  private holdToRide(dt: number): void {
    const dir = (this.upKeys.some((k) => k.isDown) ? 1 : 0) - (this.downKeys.some((k) => k.isDown) ? 1 : 0);
    this.held = dir === this.held.dir ? { dir, time: this.held.time + dt } : { dir, time: 0 };
    const { pos, target } = this.run.elevator;
    if (dir && this.held.time > HOLD_DELAY && pos === target) this.ride(dir);
  }

  // ---- Effects ----
  private addFx(time: number, draw: Fx['draw'], objects: Fx['objects'] = [], then?: Fx['then']): void {
    this.fx.push({ age: 0, time, draw, objects, then });
  }

  private ageFx(dt: number): void {
    const ended: Fx[] = [];
    this.fx = this.fx.filter((f) => {
      f.age += dt;
      if (f.age >= f.time) ended.push(f);
      return f.age < f.time;
    });
    for (const f of ended) {
      for (const o of f.objects) o.destroy();
      f.then?.();
    }
  }

  /** Plays a sheet once. */
  private once(key: ArtKey, x: number, y: number, time: number, depth = D.shot): void {
    const s = this.art(key, x, y, depth);
    this.addFx(time, (t) => s.setFrame(Math.min(ART[key].frames - 1, Math.floor(t * ART[key].frames))), [s]);
  }

  /** Text that rises and fades, with a coin beside it for money. */
  private float(text: string, x: number, y: number, rise: number, time: number, size: number, color: string, coin = false): void {
    const label = this.add.text(x, y, text, {
      fontFamily: FONT, fontSize: `${isTouchUi() ? Math.max(size, sized(24, 28)) : size}px`, resolution: view.wide ? view.k * WORLD.zoom : 1, fontStyle: 'bold', color, stroke: '#14101f', strokeThickness: size > 20 ? 6 : 4,
    }).setOrigin(0.5).setDepth(D.text);
    // Big banner text sits over the tower roof: a dark pill keeps it readable.
    let back: Phaser.GameObjects.Graphics | undefined;
    if (size > 30) {
      back = this.add.graphics().setDepth(D.text - 1).setPosition(x, y);
      const pad = 18;
      // Drawn around the object's own origin, so the rise moves the pill with the words.
      back.fillStyle(0x14101f, 0.62).fillRoundedRect(-label.width / 2 - pad, -label.height / 2 - 8, label.width + pad * 2, label.height + 16, 10);
    }
    const c = coin ? this.art('coin', x - label.width / 2 - 10, y, D.text) : undefined;
    this.addFx(time, (t) => {
      label.setY(y - rise * t).setAlpha(Math.min(1, 2 - 2 * t));
      back?.setPosition(x, y - rise * t).setAlpha(label.alpha);
      c?.setY(snap(y - rise * t)).setAlpha(label.alpha).setFrame(animFrame('coin', t * time));
    }, back ? [back, label, ...(c ? [c] : [])] : c ? [label, c] : [label]);
  }

  /** Things the player must notice when shopping opens: a new shop on offer, a taller tower allowed. */
  private announceShops(): void {
    const shops = kindsFor(this.run.mode, this.run.wave);
    if (shops.length > this.shopsSeen) this.banner(`New shop: ${FLOORS[shops[shops.length - 1]!].name}`, '#7fd1e8');
    // Several can happen at once: banner() puts each under the one before.
    if (this.run.maxFloors > this.capSeen) this.banner(`The tower can grow to ${this.run.maxFloors} floors`, '#ffe66d');
    this.shopsSeen = shops.length;
    this.capSeen = this.run.maxFloors;
  }

  /** A boss wave starts with its name, its sound and a short shake. */
  private announceWave(): void {
    const boss = waveAt(this.run, this.run.wave)?.groups.find((g) => ENEMIES[g.kind].boss)?.kind;
    if (!boss) return;
    this.sfx.play(`boss_${boss}_intro`);
    this.banner(`Boss: ${ENEMIES[boss].name}`, '#ff6b6b');
    if (!reduceMotion()) this.cameras.main.shake(260, 0.004 / view.k);
  }

  /** A line of big text near the top of the scene, for what the player must not miss. */
  private banner(text: string, color: string): void {
    // The tower can grow in the same update that shows this line, and the camera is only refitted at the top of the next one.
    if (this.run.maxFloors !== this.fittedCap) this.fitCamera();
    // Each line takes the first slot not in use, so lines from one event stack instead of printing over each other.
    let slot = 0;
    while ((this.bannerUntil[slot] ?? 0) > this.clock) slot++;
    this.bannerUntil[slot] = this.clock + BANNER_TIME;
    // Anchored to what the camera shows, not to the world: a tall tower is seen from further away and would put a fixed height on its floors.
    // worldView is only refreshed when the camera renders, so the top comes from the midpoint, which moves at once.
    const cam = this.cameras.main, zoom = view.wide ? cam.zoom / view.k : cam.zoom;
    const top = cam.midPoint.y - cam.height / 2 / cam.zoom;
    // The gap between lines is in world units, like the text, so it holds at any zoom; a banner pill is about this tall.
    this.float(text, W / 2, top + (view.wide ? 56 : 150) / zoom + slot * BANNER_GAP, 24, BANNER_TIME, 40, color);
  }

  private at(p: Point): { x: number; y: number } {
    return { x: enemyX(p.side, p.dist), y: p.air ? AIR_Y : FEET_Y - 26 };
  }

  /** Follows the enemy nearest to where the sim hit. Its object keeps its last position after it dies. */
  private aim(p: Point): () => { x: number; y: number } {
    let best: Enemy | undefined;
    for (const e of this.views.keys()) {
      if (e.side !== p.side || ENEMIES[e.kind].air !== p.air || Math.abs(e.dist - p.dist) > 50) continue;
      if (!best || Math.abs(e.dist - p.dist) < Math.abs(best.dist - p.dist)) best = e;
    }
    return () => this.at(best ? { ...p, dist: Math.max(0, best.dist) } : p);
  }

  private showShot(ev: Extract<SimEvent, { type: 'shot' }>): void {
    const { side } = ev.targets[0]!;
    const from = { x: wallX(side), y: floorY(ev.floor) };
    const aims = ev.targets.map((p) => this.aim(p));
    if (ev.kind === 'laundry') {
      const sparks = aims.map(() => this.art('shot_zap', 0, 0, D.shot));
      const seed = this.clock * 10;
      const wide = ev.overcharged ? 2 : 1;
      this.addFx(0.2, (t) => {
        const step = Math.floor(t * 4);
        let a = from;
        aims.forEach((aim, i) => {
          const b = aim();
          sparks[i]!.setPosition(snap(b.x), snap(b.y)).setFrame((step + i) % 4);
          const bolt = pixelBolt(a.x, a.y, b.x, b.y, seed + i + (step >> 1));
          this.top.fillStyle(0x3fa7d6);
          for (const p of bolt) this.top.fillRect(p.x - PX * wide, p.y, PX * (1 + 2 * wide), PX * (1 + wide));
          this.top.fillStyle(0xeef1ea);
          for (const p of bolt) this.top.fillRect(p.x, p.y, PX, PX);
          a = b;
        });
      }, sparks);
      return;
    }
    const aim = aims[0]!;
    if (ev.kind === 'gym') return; // the Gym never shoots
    const key = `shot_${ev.kind}` as const;
    const s = this.art(key, from.x, from.y, D.shot);
    if (ev.kind === 'pigeon') s.setFlipX(side === -1);
    const lift = ev.kind === 'pizza' ? 44 : ev.kind === 'bowling' ? 16 : -18;
    this.addFx(FLIGHT, (t) => {
      const to = aim();
      s.setPosition(snap(from.x + (to.x - from.x) * t), snap(from.y + (to.y - from.y) * t - lift * 4 * t * (1 - t)));
      s.setFrame(animFrame(key, t * FLIGHT * 1.6));
    }, [s], () => {
      const to = aim();
      if (ev.kind === 'pizza') this.once('splat', to.x, GROUND + 8, 0.32, D.ground);
      this.once('impact', to.x, to.y, 0.2);
    });
  }

  private show(ev: SimEvent): void {
    if (ev.type === 'shot') {
      this.sfx.play(ev.kind === 'freezer' ? 'cold_shot' : `shot_${ev.kind}`);
      // A shot that lands on a boss is heard as a heavier hit.
      if (ev.targets.some((t) => this.run.enemies.some((e) => ENEMIES[e.kind].boss && e.side === t.side && Math.abs(e.dist - t.dist) < 2))) this.sfx.play('boss_hit');
      this.showShot(ev);
    } else if (ev.type === 'kill') {
      this.sfx.play(ENEMIES[ev.kind].boss ? 'boss_defeated' : ev.kind === 'scrapper' ? 'scrapper_die' : 'kill_pop');
      const { x, y } = this.at(ev.at);
      this.addFx(FLIGHT, () => {}, [], () => this.float(`+$${ev.bounty}`, x + 8, y - 44, 28, 0.7, 15, '#ffe66d', true));
    } else if (ev.type === 'leak') {
      this.sfx.play(ENEMIES[ev.kind].boss ? 'boss_leak' : 'door_hit');
      this.doorFlash[ev.side] = 0.25;
      if (!reduceMotion()) this.cameras.main.shake(140, (0.003 + ev.damage * 0.001) / view.k);
      this.once('impact', wallX(ev.side) + ev.side * 20, GROUND - 26, 0.25);
      this.float(`-${ev.damage}`, wallX(ev.side) + ev.side * 34, GROUND - 60, 50, 0.8, 26, '#ff6b6b');
    } else if (ev.type === 'phase') {
      if (ev.phase === 'build') {
        this.builtAt = performance.now();
        const next = waveAt(this.run, this.run.wave);
        if (next?.warn) this.sfx.play('wave_warning');
        this.announceShops();
      } else if (ev.phase === 'fight') this.announceWave();
      else if (ev.phase === 'won' && this.run.mode === 'campaign') this.sfx.play('campaign_clear');
    } else if (ev.type === 'repaired') {
      this.sfx.play('repair_tick');
    } else if (ev.type === 'called') {
      // The next wave started while the last was still walking: it still gets its warnings.
      this.sfx.play('early_call');
      const warn = waveAt(this.run, this.run.wave)?.warn;
      if (warn) {
        this.sfx.play('wave_warning');
        if (!warn.startsWith('Boss')) this.banner(warn, '#ffe66d'); // a boss wave gets its own banner below
      }
      this.announceShops();
      this.announceWave();
    } else if (ev.type === 'drained') {
      this.sfx.play('empty_warning');
    } else if (ev.type === 'arrive') {
      this.sfx.play('elevator_ding');
      if (this.run.phase !== 'fight') return;
      this.sfx.play(ev.charge > 0 ? (this.run.floors[ev.floor]?.kind === 'gym' ? 'gym_overcharge' : 'overcharge_start') : 'empty_warning');
      const y = floorY(ev.floor);
      this.addFx(0.25, (t) => {
        const o = snap(4 + 12 * t);
        this.top.lineStyle(PX * 2, ev.charge > 0 ? 0xffe66d : 0xe4572e, 1 - t).strokeRect(TOWER_L - o, y - FLOOR_H / 2 - o, TOWER_W + 2 * o, FLOOR_H + 2 * o);
      });
    }
  }

  // ---- Enemies: one sprite each, made and removed as the sim adds and drops them ----
  private syncEnemies(): void {
    for (const enemy of this.run.enemies) {
      if (this.views.has(enemy)) continue;
      const lane = LANES[enemy.id % LANES.length]!;
      const sprite = this.art(ENEMIES[enemy.kind].look, 0, 0, D.enemy + lane + (enemy.id % 50) / 100).setFlipX(enemy.side === 1);
      this.views.set(enemy, { enemy, sprite, hp: enemy.hp, hurtAt: -1, lane });
    }
    const here = new Set(this.run.enemies);
    for (const v of this.views.values()) {
      // A hit shows when the shot lands. One flash at a time, or fast floors would leave it white.
      if (v.enemy.hp < v.hp && this.clock > v.hurtAt + FLASH * 2.5) v.hurtAt = this.clock + FLIGHT;
      v.hp = v.enemy.hp;
      if (here.has(v.enemy)) continue;
      this.views.delete(v.enemy);
      if (v.enemy.hp > 0) v.sprite.destroy(); // got in through the door
      else this.showDeath(v);
    }
  }

  /** The enemy stands until the shot lands, then turns white and is knocked back. */
  private showDeath({ enemy, sprite, lane }: View): void {
    const x = snap(enemyX(enemy.side, enemy.dist));
    this.placeEnemy(enemy, sprite, lane);
    const { y } = sprite;
    const time = FLIGHT + 0.16;
    this.addFx(time, (t) => {
      const hit = (t * time - FLIGHT) / 0.16;
      if (hit < 0) return;
      sprite.setTint(reduceMotion() ? 0xb0b0c0 : 0xffffff).setTintMode(Phaser.TintModes.FILL).setPosition(x + enemy.side * snap(14 * hit), y - snap(10 * hit)).setVisible(reduceMotion() || Math.floor(hit * 6) % 3 !== 2);
    }, [sprite]);
  }

  private placeEnemy(e: Enemy, sprite: Sprite, lane: number): void {
    const air = ENEMIES[e.kind].air;
    const bob = air ? Math.sin(this.clock * 5 + e.id) * 4 - 4 + lane : lane;
    sprite.setPosition(snap(enemyX(e.side, e.dist)), snap((air ? AIR_Y : FEET_Y) + bob));
    // Walkers step by distance covered, so feet keep up with the ground at any speed.
    const look = ENEMIES[e.kind].look;
    sprite.setFrame(air ? animFrame(look, this.clock) : (Math.floor((1000 - e.dist) / STRIDE[look]) + e.id) % ART[look].frames);
  }

  // ---- Drawing: sprites and bars are set from the run each frame ----
  private draw(): void {
    const { run } = this;
    const built = run.floors.length;
    this.range.clear();
    this.meters.clear();
    this.top.clear();
    this.drawRange();

    this.lot.setVisible(built === 0);
    this.floorZones.forEach((z, i) => { z.input!.cursor = i < built ? 'pointer' : ''; });
    this.scaffolds.forEach((s, i) => s.setVisible(i >= Math.max(1, built) && i < this.run.maxFloors && !this.screens.has('title')));
    this.roof.setVisible(built > 0).setY(GROUND - built * FLOOR_H);
    this.glow.setVisible(false);
    this.rooms.forEach((room, level) => {
      room.setVisible(level < built);
      if (level < built) this.drawFloor(level, room);
      const tier = run.floors[level]?.tier ?? 0;
      this.tierFrames[level]!.setVisible(tier > 0).setFrame(tier >= maxTier(run.mode) ? 1 + (animFrame('tier_frame', this.clock) % 2) : 0);
      this.badges[level]!.setVisible(tier > 0).setFrame(tier >= maxTier(run.mode) ? 1 + (animFrame('tier_badge', this.clock) % 2) : 0);
    });
    this.labels.forEach((label, i) => label.setText(run.floors[i] ? FLOORS[run.floors[i].kind].name : ''));
    this.outline(this.hovered < built ? this.hovered : -1, 0xffffff);
    this.outline(this.selectedLevel, 0xffe66d);
    this.drawElevator();
    for (const side of [-1, 1] as Side[]) this.doors[side].setVisible(built > 0).setFrame(this.doorFlash[side] > 0 ? 1 : 0);

    for (const { enemy: e, sprite, hurtAt, lane } of this.views.values()) {
      this.placeEnemy(e, sprite, lane);
      const white = this.clock >= hurtAt && this.clock < hurtAt + FLASH && hurtAt > 0 && !reduceMotion();
      sprite.setTintMode(white ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY);
      const full = e.maxHp;
      if (e.hp < full) {
        const art = ART[ENEMIES[e.kind].look];
        const y = sprite.y - (ENEMIES[e.kind].air ? art.h : art.h * PX) - 8;
        this.top.fillStyle(0x14101f).fillRect(sprite.x - 18, y, 36, 8);
        this.top.fillStyle(0x8ac926).fillRect(sprite.x - 16, y + 2, snap(32 * Math.max(0, e.hp / full)), 4);
      }
    }
    for (const f of this.fx) f.draw(Math.min(1, f.age / f.time));
  }

  private drawFloor(level: number, room: Sprite): void {
    const { meters: g, run } = this;
    const floor = run.floors[level]!;
    const key = `floor_${floor.kind}` as const;
    const y = floorY(level);
    const top = y - FLOOR_H / 2;
    const over = isOvercharged(run, level);
    const here = superFloor(run) === level;
    room.setTexture(key, over ? 1 + (animFrame(key, this.clock) % 2) : 0);
    if (over) this.glow.setVisible(true).setY(y).setFrame(animFrame('overcharge', this.clock));

    if (view.wide) { // a bigger name plate than the one in the art
      g.fillStyle(0x14101f).fillRect(TOWER_L + PLATE.x, top + PLATE.y, PLATE.w, PLATE.h);
      g.fillStyle(FLOORS[floor.kind].color).fillRect(TOWER_L + PLATE.x, top + PLATE.y + PLATE.h - PX, PLATE.w, PX);
    }

    // Charge: quiet while it waits, with a bright tip once full; bright in use; red when the Super stands on an empty one.
    const { x: mx, y: my, w, h } = FLOOR_SLOTS.meter;
    const x = TOWER_L + mx;
    // Between waves every floor shows full: starting the wave refills them all, so a half-empty bar would only mislead.
    const charge = run.phase === 'fight' ? floor.charge : 1;
    const empty = here && charge <= 0 && run.phase === 'fight';
    // A dark track behind the bar, so how empty it is shows: the bar alone was a 6 px strip that vanished into the floor.
    g.fillStyle(0x14101f).fillRect(x - 2, top + my - 2, w + 4, h + 4);
    if (empty) { g.fillStyle(reduceMotion() || Math.floor(this.clock * 3) % 2 ? 0xe4572e : 0xb03336).fillRect(x, top + my - 1, w, h + 2); return; }
    g.fillStyle(over ? 0xffe66d : charge >= 1 ? 0xd1953a : 0xc06a35).fillRect(x, top + my - 1, snap(w * charge), h + 2);
    if (charge >= 1 && !over) g.fillStyle(0xffe66d).fillRect(x + w - 10, top + my - 1, 10, h + 2);
  }

  /** A frame around a floor, outside the floor's own border so an upgrade's silver or gold edge stays visible. */
  private outline(level: number, color: number): void {
    if (level < 0) return;
    const top = floorY(level) - FLOOR_H / 2;
    this.top.lineStyle(PX * 3, 0x14101f, 1).strokeRect(TOWER_L - 5, top - 3, TOWER_W + 10, FLOOR_H + 6);
    this.top.lineStyle(PX, color, 1).strokeRect(TOWER_L - 5, top - 3, TOWER_W + 10, FLOOR_H + 6);
  }

  private drawElevator(): void {
    const { run, car, hero } = this;
    const { pos, target } = run.elevator;
    const show = run.floors.length > 0;
    car.setVisible(show);
    hero.setVisible(show);
    if (!show) return;
    const bottom = snap(floorY(pos) + FLOOR_H / 2 - 2);
    const top = GROUND - run.floors.length * FLOOR_H;
    if (bottom - 62 > top) this.meters.fillStyle(0x6b7a92).fillRect(SHAFT_X - 1, top, PX, bottom - 62 - top);
    if (pos !== target) this.meters.lineStyle(PX, 0xffe66d, 1).strokeRect(SHAFT_X - SHAFT_W / 2 + 1, floorY(target) - FLOOR_H / 2 + 3, SHAFT_W - 2, FLOOR_H - 6);
    car.setY(bottom - 32);
    const mood = pos !== target ? 'ride' : isOvercharged(run, target) ? 'cheer' : 'idle';
    hero.setY(bottom - 8).setFrame(animFrame('super', this.clock, mood));
  }

  /** Reach of the floor under the pointer, else the selected one, else the one the Super is on. */
  private drawRange(): void {
    const { range: g, run } = this;
    const level = this.hovered >= 0 && this.hovered < run.floors.length ? this.hovered : this.selectedLevel >= 0 ? this.selectedLevel : superFloor(run);
    const floor = run.floors[level];
    if (!floor) return;
    const def = FLOORS[floor.kind];
    if (def.support) return; // a shop that never shoots has no reach to show
    const reach = floorRange(floor.kind, level);
    const y = def.hits === 'air' ? AIR_Y - 40 : GROUND - 66;
    const h = def.hits === 'air' ? 80 : 66;
    g.fillStyle(def.color, 0.1).fillRect(TOWER_L - reach, y, reach, h).fillRect(TOWER_R, y, reach, h);
    g.lineStyle(2, def.color, 0.7).lineBetween(TOWER_L - reach, y, TOWER_L - reach, y + h).lineBetween(TOWER_R + reach, y, TOWER_R + reach, y + h);
  }
}
