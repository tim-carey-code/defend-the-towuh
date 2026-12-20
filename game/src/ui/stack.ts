// Which screens are open, top last. No Phaser: the drawing side is src/scenes/Screens.ts.
// The game stands still whenever this is not empty, so there is no separate paused flag to get out of step.
export class ScreenStack<Id extends string> {
  private items: { id: Id; focus: number; page: number }[] = [];
  /** Goes up on every change, so the drawing side knows when to rebuild. */
  version = 0;

  get top(): Id | null { return this.items.at(-1)?.id ?? null; }
  get depth(): number { return this.items.length; }
  has(id: Id): boolean { return this.items.some((s) => s.id === id); }

  /** The focused control of the top screen. It is kept while another screen covers it. */
  get focus(): number { return this.items.at(-1)?.focus ?? 0; }
  set focus(i: number) { const t = this.items.at(-1); if (t) t.focus = i; }

  /** The page the top screen is on. It outlives a redraw, such as when a phone's browser bars change the size. */
  get page(): number { return this.items.at(-1)?.page ?? 0; }
  set page(i: number) { const t = this.items.at(-1); if (t) t.page = i; }

  /** Opens a screen over the rest. Opening the one already on top does nothing. */
  open(id: Id): void {
    if (this.top === id) return;
    this.items.push({ id, focus: 0, page: 0 });
    this.version++;
  }
  /** Closes the top screen. False when none was open. */
  back(): boolean {
    if (!this.items.pop()) return false;
    this.version++;
    return true;
  }
  /** Closes everything, then opens `id` if one is given. */
  reset(id?: Id): void {
    this.items = id ? [{ id, focus: 0, page: 0 }] : [];
    this.version++;
  }
}
