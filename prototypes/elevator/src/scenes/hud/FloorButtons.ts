// Touch only: one big button per floor during a fight, ground floor on the left. Tapping one sends the Super there.
// Each shows the floor's charge, because that is what you choose by. Tapping the tower itself still works too.
import type Phaser from 'phaser';
import { FLOORS, MAX_FLOORS } from '../../sim/config.ts';
import { isOvercharged, superFloor } from '../../sim/sim.ts';
import { reduceMotion } from '../../prefs.ts';
import { Ui } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { floorButton } from '../layout.ts';
import type { PlayScene } from '../PlayScene.ts';

interface Slot { button: Button; icon: Phaser.GameObjects.Sprite; n: Phaser.GameObjects.Text; name: Phaser.GameObjects.Text }

export class FloorButtons {
  readonly ui: Ui;
  private readonly play: PlayScene;
  private readonly g: Phaser.GameObjects.Graphics;
  private slots: Slot[] = [];
  private count = 0;

  constructor(scene: Phaser.Scene, play: PlayScene) {
    this.play = play;
    const ui = this.ui = new Ui(scene);
    this.g = ui.add(scene.add.graphics(), 3);
    ui.show(false);
  }

  /** The row is centred, so it is laid out again when the number of floors changes. That never happens mid-fight. */
  private build(count: number): void {
    this.count = count;
    this.ui.clear(this.g);
    const { ui, play } = this;
    this.slots = Array.from({ length: Math.min(count, MAX_FLOORS) }, (_, i) => {
      const { x, y, w, h } = floorButton(i, count);
      return {
        button: ui.button({ x, y, w, h, onClick: () => { if (play.touchable) play.pick(i); } }),
        n: ui.text(x + 10, y + 8, 20, String(i + 1)), icon: ui.art('icon_pizza', x + 54, y + 46), name: ui.text(x + 88, y + 14, 20),
      };
    });
  }

  update(now: number): void {
    const { run } = this.play;
    if (run.floors.length !== this.count) this.build(run.floors.length);
    const here = superFloor(run);
    this.g.clear();
    this.slots.forEach((slot, i) => {
      const floor = run.floors[i]!;
      const target = run.elevator.target === i;
      const { x, y } = floorButton(i, this.count);
      slot.button.setColor(target ? 'green' : 'purple').setFocus(target);
      slot.icon.setTexture(`icon_${floor.kind}`);
      slot.name.setText(FLOORS[floor.kind].name.split(' ')[0]!);
      const empty = here === i && floor.charge <= 0;
      this.g.fillStyle(empty && (reduceMotion() || Math.floor(now / 300) % 2) ? 0xe4572e : 0x14101f).fillRect(x + 86, y + 52, 104, 22);
      this.g.fillStyle(isOvercharged(run, i) || floor.charge >= 1 ? 0xffe66d : 0xd1953a).fillRect(x + 88, y + 54, Math.round(50 * floor.charge) * 2, 18);
    });
  }
}
