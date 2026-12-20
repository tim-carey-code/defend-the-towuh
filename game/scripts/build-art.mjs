// Turns the sprite text in art/pixel/ into PNG sheets in public/art/ and src/art/manifest.ts.
// Usage: node scripts/build-art.mjs [--force]
// A PNG you edited by hand (in Pixelorama, say) is never overwritten unless you pass --force.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { GENERATORS } from '../art/pixel/generators.mjs';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const SRC = root('art/pixel/');
const OUT = root('public/art/');
const HASHES = `${SRC}built-hashes.json`;
const force = process.argv.includes('--force');

const palette = JSON.parse(readFileSync(`${SRC}palette.json`, 'utf8'));
const rgb = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]));

class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.px = Array(w * h).fill('.'); }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? '.' : this.px[y * this.w + x]; }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c; }
  rect(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c); }
  stamp(src, x, y) { src.px.forEach((c, i) => { if (c !== '.') this.set(x + (i % src.w), y + Math.floor(i / src.w), c); }); }
  map(w, h, from) { const g = new Grid(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g.set(x, y, this.get(...from(x, y))); return g; }
  flip() { return this.map(this.w, this.h, (x, y) => [this.w - 1 - x, y]); }
  turn() { return this.map(this.h, this.w, (x, y) => [y, this.h - 1 - x]); }
  /** One pixel line around the shape, on the outside. */
  outlined(c) {
    const g = this.map(this.w + 2, this.h + 2, (x, y) => [x - 1, y - 1]);
    const was = (x, y) => this.get(x - 1, y - 1) !== '.';
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      if (!was(x, y) && (was(x - 1, y) || was(x + 1, y) || was(x, y - 1) || was(x, y + 1))) g.set(x, y, c);
    }
    return g;
  }
}

// ---- Reading the text files ----
function parse(file) {
  const sprites = [];
  const parts = {}; // shared by every sprite in the file; a later part of the same name replaces it
  let sprite, rows;
  readFileSync(SRC + file, 'utf8').split('\n').forEach((raw, n) => {
    const line = raw.trim();
    const fail = (msg) => { throw new Error(`${file}:${n + 1} ${msg}`); };
    if (!line || line.startsWith('# ')) return;
    if (!line.includes(' ')) {
      if (!rows) fail('pixel row outside a part');
      for (const c of line) if (c !== '.' && !palette[c]) fail(`"${c}" is not in palette.json`);
      rows.push(line);
      return;
    }
    const [word, ...rest] = line.split(/\s+/);
    if (word === 'part') {
      rows = [];
      if (sprite) sprite.parts[rest[0]] = rows; else parts[rest[0]] = rows;
    } else if (word === 'sprite') {
      const opts = Object.fromEntries(rest.slice(1).map((o) => o.split('=')));
      const [w, h] = opts.size.split('x').map(Number);
      const [ox, oy] = (opts.origin ?? '0.5,0.5').split(',').map(Number);
      sprite = { key: rest[0], w, h, originX: ox, originY: oy, fps: Number(opts.fps ?? 0), outline: opts.outline, parts: { ...parts }, frames: [], anims: {}, at: `${file}:${n + 1}` };
      sprites.push(sprite);
      rows = undefined;
    } else if (word === 'frame') { sprite.frames.push(rest); rows = undefined;
    } else if (word === 'anim') {
      const [start, end] = rest[1].split('-').map(Number);
      sprite.anims[rest[0]] = { start, end, fps: Number(rest[2]?.split('=')[1] ?? sprite.fps) };
    } else fail(`unknown word "${word}"`);
  });
  return sprites;
}

/** A layer is `part@x,y` or `gen.name@x,y`, then optional changes: h flip, r1-r3 quarter turns, o ink outline, m=ab+cd recolour. */
function layer(sprite, text) {
  const [, name, x, y, mods = ''] = text.match(/^([\w.]+)@(-?\d+),(-?\d+)(?::(.+))?$/) ?? (() => { throw new Error(`${sprite.at} bad layer ${text}`); })();
  if (name.startsWith('gen.')) {
    const gen = GENERATORS[name.slice(4)];
    if (!gen) throw new Error(`${sprite.at} no generator ${name}`);
    const g = new Grid(sprite.w, sprite.h);
    gen(g, mods.split('+'));
    return { g, x: +x, y: +y };
  }
  const rows = sprite.parts[name];
  if (!rows) throw new Error(`${sprite.at} no part ${name}`);
  let g = new Grid(Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((r, j) => [...r].forEach((c, i) => g.set(i, j, c)));
  let off = 0;
  for (const mod of mods ? mods.split(':') : []) {
    if (mod === 'h') g = g.flip();
    else if (/^r[123]$/.test(mod)) for (let i = 0; i < +mod[1]; i++) g = g.turn();
    else if (mod === 'o') { g = g.outlined('0'); off = 1; }
    else if (mod.startsWith('m=')) { const to = Object.fromEntries(mod.slice(2).split('+').map((p) => [p[0], p[1]])); g.px = g.px.map((c) => to[c] ?? c); }
    else throw new Error(`${sprite.at} unknown change "${mod}"`);
  }
  return { g, x: +x - off, y: +y - off };
}

function render(sprite) {
  const sheet = new Grid(sprite.w * sprite.frames.length, sprite.h);
  sprite.frames.forEach((layers, i) => {
    let f = new Grid(sprite.w, sprite.h);
    for (const text of layers) { const { g, x, y } = layer(sprite, text); f.stamp(g, x, y); }
    if (sprite.outline) {
      const o = f.outlined(sprite.outline);
      f = o.map(sprite.w, sprite.h, (x, y) => [x + 1, y + 1]);
    }
    sheet.stamp(f, i * sprite.w, 0);
  });
  return sheet;
}

// ---- PNG ----
function png(grid) {
  const raw = Buffer.alloc((grid.w * 4 + 1) * grid.h);
  grid.px.forEach((c, i) => {
    if (c === '.') return;
    raw.set([...rgb[c], 255], Math.floor(i / grid.w) * (grid.w * 4 + 1) + 1 + (i % grid.w) * 4);
  });
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(grid.w, 0); head.writeUInt32BE(grid.h, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---- Writing ----
const sprites = readdirSync(SRC).filter((f) => f.endsWith('.txt')).sort().flatMap(parse);
const twice = sprites.find((s, i) => sprites.findIndex((t) => t.key === s.key) !== i);
if (twice) throw new Error(`${twice.at} sprite ${twice.key} is defined twice`);

mkdirSync(OUT, { recursive: true });
mkdirSync(root('src/art'), { recursive: true });
const hashes = existsSync(HASHES) ? JSON.parse(readFileSync(HASHES, 'utf8')) : {};
const hash = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
const kept = [];
const built = sprites.map((s) => [s, png(render(s))]); // all of it first, so a typo writes nothing
for (const [s, data] of built) {
  const file = `${OUT}${s.key}.png`;
  if (!force && existsSync(file)) {
    const now = readFileSync(file);
    if (hash(now) !== hashes[s.key] && !now.equals(data)) {
      kept.push(s.key);
      if (now.readUInt32BE(16) !== s.w * s.frames.length || now.readUInt32BE(20) !== s.h) {
        console.error(`${s.key}.png is ${now.readUInt32BE(16)}x${now.readUInt32BE(20)} but the game expects ${s.w * s.frames.length}x${s.h}`);
      }
      continue;
    }
  }
  writeFileSync(file, data);
  hashes[s.key] = hash(data);
}
writeFileSync(HASHES, `${JSON.stringify(hashes, null, 2)}\n`);

const entries = sprites.map((s) => {
  const anims = s.frames.length > 1 && !Object.keys(s.anims).length ? { play: { start: 0, end: s.frames.length - 1, fps: s.fps } } : s.anims;
  return `  ${s.key}: ${JSON.stringify({ file: `art/${s.key}.png`, w: s.w, h: s.h, frames: s.frames.length, originX: s.originX, originY: s.originY, anims })},`;
});
writeFileSync(root('src/art/manifest.ts'), `// Written by scripts/build-art.mjs from art/pixel/. Edit those files, not this one.
// Sizes are art pixels; the game shows them at exactly 2x.
export interface ArtDef {
  file: string; w: number; h: number; frames: number; originX: number; originY: number;
  anims: Record<string, { start: number; end: number; fps: number }>;
}

export const ART = {
${entries.join('\n')}
} as const satisfies Record<string, ArtDef>;

export type ArtKey = keyof typeof ART;
`);

console.log(`${sprites.length} sprites, ${Object.keys(palette).length} colours, ${sprites.length - kept.length} PNGs written`);
if (kept.length) {
  console.error(`Left alone because they were edited by hand: ${kept.map((k) => `${k}.png`).join(', ')}\nRun again with --force to replace them.`);
  process.exitCode = 1;
}
