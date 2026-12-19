import Phaser from 'phaser';
import { ENEMIES, FLOORS, FLOOR_KINDS, MAX_FLOORS, STEP } from '../sim/config.ts';
import type { Side } from '../sim/config.ts';
import { addFloor, createRun, floorRange, isOvercharged, sendElevator, startWave, step, superFloor } from '../sim/sim.ts';
import type { Point, Run, SimEvent } from '../sim/sim.ts';
import { Sfx, SOUNDS } from './audio.ts';
import { drawEnemy, drawFloorIcon } from './draw.ts';
import { AIR_Y, enemyX, enemyY, FLOOR_H, floorY, FONT, GROUND, SHAFT_W, TOP_OF_TOWER, TOWER_L, TOWER_R, TOWER_W, W, wallX } from './layout.ts';

interface Fx { life: number; max: number; draw: (g: Phaser.GameObjects.Graphics, t: number) => void }
const HOLD_DELAY = 0.25; // holding a key keeps the elevator going after this long
const SHAFT_X = TOWER_R - SHAFT_W / 2 - 4;

export class PlayScene extends Phaser.Scene {
  run: Run = createRun();
  paused = false;
  speed = 1;
  sfx!: Sfx;
  private bank = 0;
  private clock = 0;
  private fx: Fx[] = [];
  private doorFlash = 0;
  private hovered = -1;
  private held = { dir: 0, time: 0 };
  private g!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private up: Phaser.Input.Keyboard.Key[] = [];
  private down: Phaser.Input.Keyboard.Key[] = [];

  constructor() { super('play'); }

  preload(): void {
    for (const name of SOUNDS) this.load.audio(name, [`audio/${name}.ogg`, `audio/${name}.mp3`]);
  }

  create(): void {
    this.sfx = new Sfx(this);
    this.g = this.add.graphics();
    for (let i = 0; i < MAX_FLOORS; i++) {
      this.labels.push(this.add.text(TOWER_L + 52, floorY(i) - 12, '', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#ffffff' }));
      this.add.zone(W / 2, floorY(i), TOWER_W, FLOOR_H).setInteractive()
        .on('pointerdown', () => { if (!this.paused && i < this.run.floors.length) sendElevator(this.run, i); })
        .on('pointerover', () => { this.hovered = i; })
        .on('pointerout', () => { if (this.hovered === i) this.hovered = -1; });
    }

    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.up = [kb.addKey(K.W), kb.addKey(K.UP)];
    this.down = [kb.addKey(K.S), kb.addKey(K.DOWN)];
    for (const k of this.up) k.on('down', () => this.ride(1));
    for (const k of this.down) k.on('down', () => this.ride(-1));
    kb.addKey(K.SPACE).on('down', () => this.startWave());
    kb.addKey(K.R).on('down', () => this.restart());
    kb.addKey(K.P).on('down', () => this.togglePause());
    kb.addKey(K.F).on('down', () => this.toggleSpeed());
    kb.addKey(K.M).on('down', () => this.sfx.toggleMute());
    [K.ONE, K.TWO, K.THREE, K.FOUR].forEach((code, i) =>
      kb.addKey(code).on('down', () => { if (!this.paused) addFloor(this.run, FLOOR_KINDS[i]!); }));

    this.scene.launch('hud');
  }

  // ---- Actions, shared by keys and HUD buttons ----
  restart(): void {
    this.run = createRun();
    this.paused = false;
    this.bank = 0;
    this.fx = [];
    this.doorFlash = 0;
  }
  startWave(): void { if (!this.paused) startWave(this.run); }
  togglePause(): void { if (this.run.phase === 'fight' || this.paused) this.paused = !this.paused; }
  toggleSpeed(): void { this.speed = this.speed === 1 ? 2 : 1; }
  private ride(dir: number): void { if (!this.paused) sendElevator(this.run, this.run.elevator.target + dir); }

  update(_time: number, delta: number): void {
    // A long stall (hidden tab) should not fast-forward the fight.
    const real = Math.min(delta / 1000, 0.1);
    if (!this.paused) {
      this.holdToRide(real);
      this.bank += real * this.speed;
      while (this.bank >= STEP) { step(this.run, STEP); this.bank -= STEP; }
      this.clock += real * this.speed;
      for (const ev of this.run.events.splice(0)) this.show(ev);
      for (const f of this.fx) f.life -= real;
      this.fx = this.fx.filter((f) => f.life > 0);
      this.doorFlash = Math.max(0, this.doorFlash - real * 3);
    }
    this.draw();
  }

  private holdToRide(dt: number): void {
    const dir = (this.up.some((k) => k.isDown) ? 1 : 0) - (this.down.some((k) => k.isDown) ? 1 : 0);
    this.held = dir === this.held.dir ? { dir, time: this.held.time + dt } : { dir, time: 0 };
    const { pos, target } = this.run.elevator;
    if (dir && this.held.time > HOLD_DELAY && pos === target) this.ride(dir);
  }

  // ---- Effects ----
  private addFx(max: number, draw: Fx['draw']): void { this.fx.push({ life: max, max, draw }); }

  private show(ev: SimEvent): void {
    const at = (p: Point) => ({ x: enemyX(p.side, p.dist), y: p.air ? AIR_Y : GROUND - 18 });
    if (ev.type === 'shot') {
      this.sfx.play(`shot_${ev.kind}`);
      const first = ev.targets[0]!;
      const { color, splash } = FLOORS[ev.kind];
      const start = { x: wallX(first.side), y: floorY(ev.floor) };
      const pts = ev.targets.map(at);
      const width = ev.overcharged ? 6 : 3;
      this.addFx(0.14, (g, t) => {
        g.lineStyle(width, ev.overcharged ? 0xfff3b0 : color, t);
        if (splash) {
          g.lineBetween(start.x, start.y, pts[0]!.x, pts[0]!.y);
          g.fillStyle(color, 0.45 * t).fillCircle(pts[0]!.x, pts[0]!.y, splash * (1.1 - 0.4 * t));
        } else {
          let from = start;
          for (const p of pts) { g.lineBetween(from.x, from.y, p.x, p.y); from = p; }
        }
        g.fillStyle(0xffffff, t);
        for (const p of pts) g.fillCircle(p.x, p.y, 7 * t);
      });
    } else if (ev.type === 'kill') {
      this.sfx.play('kill_pop');
      const p = at(ev.at);
      this.addFx(0.3, (g, t) => g.lineStyle(4, ENEMIES[ev.kind].color, t).strokeCircle(p.x, p.y, 30 * (1 - t) + 6));
      const label = this.add.text(p.x, p.y - 34, `+$${ev.bounty}`, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#ffe66d' }).setOrigin(0.5);
      this.tweens.add({ targets: label, y: p.y - 62, alpha: 0, duration: 600, onComplete: () => label.destroy() });
    } else if (ev.type === 'leak') {
      this.sfx.play('door_hit');
      this.doorFlash = 1;
      this.cameras.main.shake(140, 0.003 + ev.damage * 0.001);
      const label = this.add.text(wallX(ev.side) + ev.side * 34, GROUND - 60, `-${ev.damage}`, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ff5d5d' }).setOrigin(0.5);
      this.tweens.add({ targets: label, y: GROUND - 110, alpha: 0, duration: 800, onComplete: () => label.destroy() });
    } else if (ev.type === 'drained') {
      this.sfx.play('empty_warning');
    } else if (ev.type === 'arrive') {
      this.sfx.play('elevator_ding');
      if (this.run.phase !== 'fight') return;
      this.sfx.play(ev.charge > 0 ? 'overcharge_start' : 'empty_warning');
      const y = floorY(ev.floor);
      this.addFx(0.25, (g, t) => g.lineStyle(5, 0xffe66d, t).strokeRect(TOWER_L - 14 * (1 - t), y - FLOOR_H / 2 - 8 * (1 - t), TOWER_W + 28 * (1 - t), FLOOR_H + 16 * (1 - t)));
    }
  }

  // ---- Drawing: everything is redrawn from the run each frame ----
  private draw(): void {
    const { g, run } = this;
    g.clear();
    g.fillStyle(0x2a2d42).fillRect(0, GROUND, W, 120);
    g.fillStyle(0x3b3f5c).fillRect(0, GROUND, W, 5);

    // Outline of the space still free to build in.
    g.lineStyle(2, 0x3b3f5c, 1).strokeRect(TOWER_L, TOP_OF_TOWER, TOWER_W, GROUND - TOP_OF_TOWER);
    this.drawRange();
    run.floors.forEach((_, level) => this.drawFloor(level));
    this.labels.forEach((label, i) => label.setText(run.floors[i] ? FLOORS[run.floors[i].kind].name : ''));
    if (run.floors.length) this.drawElevator();

    for (const side of [-1, 1] as Side[]) {
      const x = wallX(side);
      g.fillStyle(this.doorFlash > 0 ? 0xff5d5d : 0x8d99ae).fillRect(side === 1 ? x : x - 8, GROUND - 46, 8, 46);
    }
    for (const e of run.enemies) {
      const x = enemyX(e.side, e.dist);
      const y = enemyY(e.kind);
      drawEnemy(g, e.kind, x, y, e.side, this.clock);
      const full = ENEMIES[e.kind].hp;
      if (e.hp < full) {
        g.fillStyle(0x12131c).fillRect(x - 17, y - 42, 34, 6);
        g.fillStyle(0x80ed99).fillRect(x - 16, y - 41, 32 * Math.max(0, e.hp / full), 4);
      }
    }
    for (const f of this.fx) f.draw(g, f.life / f.max);
  }

  private drawFloor(level: number): void {
    const { g, run } = this;
    const floor = run.floors[level]!;
    const y = floorY(level);
    const top = y - FLOOR_H / 2;
    const over = isOvercharged(run, level);
    const here = superFloor(run) === level;
    g.fillStyle(FLOORS[floor.kind].color, over ? 1 : 0.62).fillRect(TOWER_L, top, TOWER_W, FLOOR_H);
    if (over) {
      const pulse = 5 + Math.sin(this.clock * 18) * 2;
      g.lineStyle(pulse, 0xffe66d, 1).strokeRect(TOWER_L - 3, top + 2, TOWER_W + 6, FLOOR_H - 4);
    } else {
      g.lineStyle(3, this.hovered === level ? 0xffffff : 0x12131c, 1).strokeRect(TOWER_L, top, TOWER_W, FLOOR_H);
    }
    drawFloorIcon(g, floor.kind, TOWER_L + 28, y);

    // Charge meter: bright when ready, red when the Super is standing on an empty one.
    const barW = TOWER_W - SHAFT_W - 66;
    const x = TOWER_L + 52;
    g.fillStyle(0x12131c, 0.75).fillRect(x, y + 12, barW, 9);
    const color = here && floor.charge <= 0 ? 0xff5d5d : floor.charge >= 1 ? 0xffe66d : 0xd9b84a;
    g.fillStyle(color).fillRect(x + 1, y + 13, (barW - 2) * floor.charge, 7);
    if (here && floor.charge <= 0) g.lineStyle(2, 0xff5d5d, 1).strokeRect(x, y + 12, barW, 9);
  }

  private drawElevator(): void {
    const { g, run } = this;
    const top = GROUND - run.floors.length * FLOOR_H;
    g.fillStyle(0x12131c, 0.7).fillRect(SHAFT_X - SHAFT_W / 2, top + 2, SHAFT_W, GROUND - top - 4);
    const y = floorY(run.elevator.pos);
    if (run.elevator.pos !== run.elevator.target) {
      g.lineStyle(2, 0xffe66d, 0.8).strokeRect(SHAFT_X - 16, floorY(run.elevator.target) - 26, 32, 52);
    }
    g.fillStyle(0xf8f9fa).fillRect(SHAFT_X - 16, y - 26, 32, 52);
    // The Super: cap, head, overalls.
    g.fillStyle(0xf2c9a1).fillCircle(SHAFT_X, y - 6, 8);
    g.fillStyle(0xd62828).fillRect(SHAFT_X - 9, y - 17, 18, 7).fillRect(SHAFT_X + 2, y - 12, 12, 3);
    g.fillStyle(0x1d4e89).fillRect(SHAFT_X - 8, y + 2, 16, 20);
  }

  /** Reach of the floor under the pointer, or the one the Super is on. */
  private drawRange(): void {
    const { g, run } = this;
    const level = this.hovered >= 0 && this.hovered < run.floors.length ? this.hovered : superFloor(run);
    const floor = run.floors[level];
    if (!floor) return;
    const def = FLOORS[floor.kind];
    const reach = floorRange(floor.kind, level);
    const y = def.hits === 'air' ? AIR_Y - 40 : GROUND - 66;
    const h = def.hits === 'air' ? 80 : 66;
    g.fillStyle(def.color, 0.13).fillRect(TOWER_L - reach, y, reach, h).fillRect(TOWER_R, y, reach, h);
    g.lineStyle(2, def.color, 0.7).lineBetween(TOWER_L - reach, y, TOWER_L - reach, y + h).lineBetween(TOWER_R + reach, y, TOWER_R + reach, y + h);
  }
}
