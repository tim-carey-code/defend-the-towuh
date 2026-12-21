// Repetitive art drawn by deterministic code. Each generator fills a Grid; colours are palette keys.
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// wall, wall shade, trim; then the same three when overcharged.
const ROOMS = {
  pizza: ['d', 'c', 'e', 'e', 'd', 'g'],
  laundry: ['l', 'k', 'm', 'm', 'l', 'n'],
  bowling: ['o', '2', 'p', 'p', 'o', 'v'],
  pigeon: ['r', '2', 's', 's', 'r', 'i'],
  freezer: ['9', '8', 'n', 'a', '9', 'b'],
  gym: ['4', '3', 'f', '5', '4', 'g'],
};

/** One tower floor: brick edges, tinted room, sign board, charge slot and elevator shaft. */
function room(g, args) {
  const [kind, lit] = args;
  const [wall, shade, trim] = ROOMS[kind].slice(lit ? 3 : 0);
  g.rect(0, 0, 110, 33, '0');
  g.rect(3, 1, 83, 26, wall);
  if (kind === 'pizza') for (let y = 2; y < 27; y += 4) for (let x = 3; x < 86; x++) if (x % 6 === (y % 8 === 2 ? 0 : 3)) g.rect(x, y, 1, 3, shade);
  if (kind === 'laundry') { for (let x = 8; x < 86; x += 6) g.rect(x, 1, 1, 26, shade); for (let y = 6; y < 27; y += 6) g.rect(3, y, 83, 1, shade); }
  if (kind === 'bowling') for (let y = 2; y < 27; y += 5) for (let x = 5 + (y % 2) * 4; x < 86; x += 8) { g.rect(x, y, 2, 1, shade); g.rect(x + 1, y + 1, 2, 1, shade); }
  if (kind === 'freezer') { for (let x = 6; x < 86; x += 8) g.rect(x, 1, 1, 26, shade); for (let y = 2; y < 27; y += 5) for (let x = 3; x < 86; x += 8) g.set(x + 3, y, lit ? 'b' : 'a'); }
  if (kind === 'gym') { for (let y = 5; y < 27; y += 7) g.rect(3, y, 83, 1, shade); for (let x = 3; x < 86; x += 12) g.rect(x, 1, 1, 26, shade); }
  if (kind === 'pigeon') for (let x = 7; x < 86; x += 5) g.rect(x, 1, 1, 26, shade);
  g.rect(3, 1, 83, 1, trim);
  g.rect(3, 26, 83, 1, shade);
  // Sign board: the name is drawn over it as a normal font.
  g.rect(3, 1, 56, 11, '0'); g.rect(4, 2, 54, 9, trim); g.rect(5, 3, 52, 7, '1');
  // Charge slot.
  g.rect(3, 27, 83, 6, '0');
  g.rect(4, 29, 82, 3, '2');
  // Shaft with rails and a landing lamp.
  g.rect(88, 0, 20, 33, '1');
  g.rect(89, 0, 1, 33, '3'); g.rect(106, 0, 1, 33, '3');
  for (let y = 4; y < 33; y += 11) { g.rect(88, y, 3, 1, '4'); g.rect(105, y, 3, 1, '4'); }
  g.rect(91, 5, 14, 23, '2'); g.rect(92, 6, 12, 22, '1'); g.rect(97, 2, 2, 1, lit ? 'i' : 'f');
  // Brick skin on both outer edges.
  for (const x of [0, 108]) for (let y = 0; y < 33; y++) for (let i = 0; i < 2; i++) g.set(x + i, y, y % 3 === 2 ? 'c' : (y + i) % 6 < 3 ? 'C' : 'f');
  g.rect(86, 0, 1, 33, 'C'); g.rect(87, 0, 1, 33, '0');
}

function car(g) {
  g.rect(9, 0, 2, 2, '9');
  g.rect(0, 1, 20, 31, '0');
  g.rect(1, 2, 18, 29, 'a');
  g.rect(1, 2, 18, 1, 'b'); g.rect(1, 2, 1, 28, 'b');
  g.rect(2, 4, 16, 24, '0');
  g.rect(3, 5, 14, 23, 'h');
  g.rect(3, 5, 14, 9, 'i'); g.rect(6, 5, 8, 1, 'j');
  g.rect(3, 22, 14, 1, 'f');
  g.rect(3, 28, 14, 1, '8');
  for (let x = 2; x < 18; x++) g.set(x, 30, x % 4 < 2 ? 'i' : '0');
}

function lane(g) {
  g.rect(0, 11, 56, 4, 'g'); g.rect(0, 11, 56, 1, 'K'); g.rect(0, 14, 56, 1, 'f');
  for (let x = 4; x < 56; x += 9) g.rect(x, 12, 4, 1, 'f');
  g.rect(29, 0, 27, 11, '0'); g.rect(29, -1, 27, 1, 'v');
}

function window_(g, [lit]) {
  g.rect(1, 0, 27, 25, 'C'); g.rect(2, 1, 25, 23, lit ? '6' : '4'); g.rect(2, 12, 25, 12, lit ? '7' : '6');
  for (let y = 1; y < 24; y++) for (let x = 2; x < 27; x++) if ((x + y) % 6 === 0 || (x - y + 60) % 6 === 0) g.set(x, y, lit ? 'g' : '5');
}

function parapet(g) {
  // Elevator machine room above the shaft, then the cornice that caps whichever floor is on top.
  g.rect(90, 26, 24, 18, '0'); g.rect(91, 27, 22, 16, 'C'); g.rect(89, 25, 26, 2, 'a');
  for (let y = 29; y < 43; y += 3) for (let x = 91; x < 113; x++) if (y % 2 || x % 5) g.set(x, y, 'c');
  g.rect(97, 31, 9, 12, '0'); g.rect(98, 32, 7, 11, '8'); g.rect(103, 37, 1, 2, 'i');
  g.rect(0, 42, 118, 10, '0');
  g.rect(1, 43, 116, 2, 'K'); g.rect(1, 45, 116, 1, 'f');
  g.rect(3, 46, 112, 5, 'C');
  for (let x = 5; x < 113; x += 6) { g.rect(x, 46, 3, 3, 'f'); g.rect(x, 49, 3, 1, 'c'); }
  for (const x of [0, 1, 2, 3, 114, 115, 116, 117]) for (let y = 46; y < 52; y++) g.set(x, y, '.');
}

/** A floor that has not been built: see-through, quiet, stacks on itself. */
function scaffold(g) {
  for (const x of [2, 36, 72, 106]) { g.rect(x, 0, 2, 33, '3'); g.rect(x, 0, 1, 33, '4'); }
  g.rect(0, 28, 110, 2, 'C'); g.rect(0, 30, 110, 1, '1');
  for (let x = 12; x < 110; x += 17) g.rect(x, 28, 1, 2, 'c');
  g.rect(2, 14, 106, 1, '3');
  for (let i = 0; i < 27; i++) { g.set(4 + Math.round(i * 1.2), 27 - i, '3'); g.set(74 + Math.round(i * 1.2), i, '3'); }
}

function lot(g) {
  const r = rng(7);
  g.rect(0, 30, 134, 3, '2');
  for (let i = 0; i < 26; i++) { // rubble
    const x = 8 + Math.floor(r() * 112), w = 3 + Math.floor(r() * 6), h = 2 + Math.floor(r() * 4);
    g.rect(x, 31 - h, w, h, '0'); g.rect(x, 30 - h, w, h, r() < 0.5 ? 'C' : '4'); g.rect(x, 30 - h, w, 1, r() < 0.5 ? 'f' : '5');
  }
  for (let y = 5; y < 31; y++) for (let x = 2; x < 132; x++) if ((x + y) % 6 === 0 || (x - y + 120) % 6 === 0) g.set(x, y, '4');
  for (let x = 1; x < 134; x += 22) { g.rect(x, 2, 2, 31, '9'); g.rect(x, 2, 1, 31, 'a'); }
  g.rect(1, 4, 131, 1, '9');
  g.rect(50, 10, 34, 12, '0'); g.rect(51, 11, 32, 10, 'i'); // hazard board, no lettering
  for (let y = 11; y < 21; y++) for (let x = 51; x < 83; x++) if ((x + y) % 8 < 4 && (y < 14 || y > 17)) g.set(x, y, '0');
}

function burst(g, [f]) {
  // Uneven comic-book star: each ray has its own length, so it does not read as a snowflake.
  const n = Number(f), rays = [1, 0.62, 0.9, 0.5, 0.82, 0.68, 1, 0.55, 0.78], grow = [0.5, 1, 1, 1][n], hole = [0, 0, 0.5, 0.78][n];
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const dx = x - 11.5, dy = y - 11.5, d = Math.hypot(dx, dy) / (11.5 * grow);
    const a = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1.04) % 1) * rays.length, k = Math.floor(a);
    const edge = 0.36 + (rays[k] - 0.36) * (1 - Math.abs((a % 1) - 0.5) * 2);
    if (d > edge || d < hole) continue;
    g.set(x, y, n === 3 ? 'f' : d < edge * 0.5 ? 'b' : d < edge * 0.8 ? 'i' : 'e');
  }
}

/** Sauce splash: flat ring of drops along the pavement, as wide as the real splash radius. */
function splat(g, [f]) {
  const n = Number(f), r = rng(21);
  const R = [12, 22, 29, 30][n];
  if (n < 3) for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) {
    const dx = (x - 31.5) / R, dy = (y - 31) / (R * 0.28), d = Math.hypot(dx, dy) + 0.12 * Math.sin(Math.atan2(dy, dx) * 9);
    if (d < 1 && (n < 2 || d > 0.55)) g.set(x, y, d < 0.45 ? 'i' : d < 0.8 ? 'e' : 'd');
  }
  for (let i = 0; i < 16; i++) {
    const a = Math.PI * (1.05 + 0.9 * r()), s = R * (0.5 + r() * 0.5), big = r() < 0.5 && n < 3 ? 3 : 2;
    g.rect(Math.round(31 + Math.cos(a) * s), Math.round(28 + Math.sin(a) * s * 0.85 + n * 2), big, big, r() < 0.3 ? 'i' : r() < 0.6 ? 'e' : 'd');
  }
}

/** Overcharge frame: a ring of chasing sign bulbs around a floor. */
function marquee(g, [f]) {
  const W = 118, H = 37;
  g.rect(0, 0, W, H, '0'); g.rect(1, 1, W - 2, H - 2, 'h'); g.rect(3, 3, W - 6, H - 6, '0'); g.rect(4, 4, W - 8, H - 8, '.');
  const bulb = (x, y, i) => { g.rect(x, y, 3, 3, i % 2 === Number(f) ? 'j' : 'e'); };
  let i = 0;
  for (let x = 0; x <= 115; x += 5) { bulb(x, 0, i); bulb(x, H - 3, i + 1); i++; }
  for (let y = 6, j = 1; y < 32; y += 6, j++) { bulb(0, y, j); bulb(W - 3, y, j); }
}

/** Tier border over a room (x3-85, y1-26). Tier 1: thin silver rim. Tier 2: thick gold rim and a spark that moves between frames. */
function tierframe(g, [tier, f]) {
  const [x0, y0, x1, y1] = [3, 1, 85, 26];
  const rim = (inset, top, side, low) => {
    g.rect(x0 + inset, y0 + inset, x1 - x0 + 1 - 2 * inset, 1, top); g.rect(x0 + inset, y1 - inset, x1 - x0 + 1 - 2 * inset, 1, low);
    g.rect(x0 + inset, y0 + inset, 1, y1 - y0 + 1 - 2 * inset, side); g.rect(x1 - inset, y0 + inset, 1, y1 - y0 + 1 - 2 * inset, low);
  };
  const corners = (inset, c) => { for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) g.rect(x + (x === x0 ? inset : -inset), y + (y === y0 ? inset : -inset), 1, 1, c); };
  if (Number(tier) === 1) { rim(0, 'a', 'a', '9'); corners(0, 'b'); return; }
  rim(0, 'i', 'i', 'h'); rim(1, 'j', 'i', 'h'); corners(0, 'j'); corners(1, 'j');
  const [sx, sy] = Number(f) ? [60, y1 - 1] : [26, y0 + 1];
  g.rect(sx - 2, sy, 5, 1, 'b'); g.rect(sx, sy - 2, 1, 5, 'b');
}

// ---- Backgrounds: 640 wide and they wrap, so they can drift. ----
function sky(g) {
  const stops = [[0, '1'], [78, '2'], [158, '3'], [196, '6']];
  for (let y = 0; y < g.h; y++) {
    let k = 0;
    while (k < stops.length - 1 && y >= stops[k + 1][0]) k++;
    const next = stops[k + 1];
    const t = next ? Math.max(0, 1 - (next[0] - y) / 14) : 0;
    for (let x = 0; x < g.w; x++) g.set(x, y, BAYER[(y % 4) * 4 + (x % 4)] / 16 < t * 0.9 ? next[1] : stops[k][1]);
  }
  const r = rng(3);
  for (let i = 0; i < 46; i++) g.set(Math.floor(r() * 640), Math.floor(r() * 120), r() < 0.3 ? '5' : '3');
  const cloud = (x, y, w, c) => { for (let i = 0; i < 4; i++) { const p = Math.floor(r() * w * 0.3), q = Math.floor(r() * w * 0.3); for (let k = p; k < w - q; k++) g.set((x + k) % 640, y + i, c); } };
  for (let i = 0; i < 9; i++) cloud(Math.floor(r() * 640), 112 + Math.floor(r() * 44), 40 + Math.floor(r() * 70), '3');
  for (let i = 0; i < 8; i++) cloud(Math.floor(r() * 640), 166 + Math.floor(r() * 26), 40 + Math.floor(r() * 60), '4');
  for (let y = -20; y <= 20; y++) for (let x = -20; x <= 20; x++) if (x * x + y * y <= 230) g.set(131 + x, 201 + y, y > 3 && y % 4 === 0 ? '6' : '7');
}

function far(g) {
  const r = rng(11);
  const base = g.h;
  // Suspension bridge, left of centre.
  for (const tx of [60, 190]) { g.rect(tx, 34, 12, base, '4'); g.rect(tx + 4, 44, 4, 20, '.'); g.rect(tx - 1, 32, 14, 3, '4'); }
  for (let x = 66; x <= 196; x++) { const t = (x - 131) / 65; const y = Math.round(36 + 38 * (1 - t * t)); g.set(x, y, '4'); if (x % 6 === 0) g.rect(x, y, 1, 80 - y, '4'); }
  for (let x = 0; x < 66; x++) { const y = Math.round(78 - 42 * (x / 66) ** 2); g.set(x, y, '4'); if (x % 6 === 0) g.rect(x, y, 1, 80 - y, '4'); }
  for (let x = 196; x < 262; x++) { const y = Math.round(78 - 42 * ((262 - x) / 66) ** 2); g.set(x, y, '4'); if (x % 6 === 0) g.rect(x, y, 1, 80 - y, '4'); }
  g.rect(0, 78, 262, 3, '4');
  for (let x = 250; x < 640;) {
    const w = 12 + Math.floor(r() * 20), h = 26 + Math.floor(r() * 56);
    g.rect(x, base - h, Math.min(w, 640 - x), h, '4');
    if (r() < 0.4) g.rect(x + (w >> 1), base - h - 9, 1, 9, '4');
    if (r() < 0.35 && x + w < 640) g.rect(x + 3, base - h - 4, w - 6, 4, '4');
    for (let wy = base - h + 4; wy < base - 4; wy += 5) for (let wx = x + 3; wx < Math.min(x + w, 640) - 2; wx += 4) if (r() < 0.2) g.set(wx, wy, '5');
    x += w + (r() < 0.3 ? 3 : 0);
  }
  for (let x = 0; x < 250;) { const w = 14 + Math.floor(r() * 18), h = 14 + Math.floor(r() * 20); g.rect(x, base - h, w, h, '4'); x += w; }
}

/** Row houses behind the pavement. Dark and flat, because enemies walk in front of them. */
function near(g) {
  const r = rng(5);
  const base = g.h;
  for (let x = 0; x < 640;) {
    let w = 34 + Math.floor(r() * 22);
    if (640 - x - w < 34) w = 640 - x;
    const h = 52 + Math.floor(r() * 40), top = base - h, body = r() < 0.5 ? '2' : '1';
    g.rect(x, top, w, h, body);
    g.rect(x - (x ? 1 : 0), top, w + 1, 2, '3'); g.rect(x, top + 2, w, 1, '0');
    g.rect(x + w - 1, top + 2, 1, h, '0');
    if (r() < 0.45) { // water tower
      const tx = x + 6 + Math.floor(r() * (w - 22));
      g.rect(tx, top - 15, 12, 10, '2'); g.rect(tx, top - 15, 2, 10, '3');
      for (let i = 0; i < 5; i++) g.rect(tx - 1 + i, top - 16 - i, 14 - i * 2, 1, '2');
      g.rect(tx + 1, top - 5, 2, 5, '2'); g.rect(tx + 9, top - 5, 2, 5, '2'); g.rect(tx + 1, top - 3, 10, 1, '2');
    } else if (r() < 0.5) { g.rect(x + 8, top - 9, 1, 9, '2'); g.rect(x + 5, top - 8, 7, 1, '2'); g.rect(x + 6, top - 5, 5, 1, '2'); }
    const other = body === '1' ? '2' : '1';
    const cols = Math.floor((w - 6) / 9), pad = (w - cols * 9 + 3) >> 1;
    for (let wy = top + 8; wy < base - 34; wy += 13) for (let c = 0; c < cols; c++) {
      const wx = x + pad + c * 9, lit = r() < 0.16;
      g.rect(wx - 1, wy - 1, 8, 1, '3');
      g.rect(wx, wy, 6, 8, lit ? 'C' : other); if (lit) { g.rect(wx + 1, wy + 1, 4, 3, 'f'); } g.rect(wx, wy + 4, 6, 1, '0');
    }
    // Ground level: shutter or stoop.
    const shop = r() < 0.5;
    if (shop) {
      g.rect(x + 3, base - 25, w - 7, 25, '0');
      for (let y = base - 22; y < base; y += 3) g.rect(x + 4, y, w - 9, 2, body === '1' ? '2' : '1');
      g.rect(x + 2, base - 27, w - 5, 4, ['c', 'k', 'o', '3'][Math.floor(r() * 4)]);
      // tag scribble on the shutter
      if (r() < 0.6) { const sx = x + 8 + Math.floor(r() * 5); for (const [i, j, a, b] of [[0, 0, 2, 7], [2, 0, 4, 2], [4, 3, 2, 4], [8, 1, 2, 6], [10, 5, 4, 2], [12, 0, 2, 5]]) g.rect(sx + i, base - 15 + j, a, b, '3'); }
    } else {
      const dx = x + (w >> 1) - 5;
      g.rect(dx - 1, base - 28, 12, 22, '3'); g.rect(dx, base - 27, 10, 21, '0'); g.rect(dx + 1, base - 25, 8, 6, body === '1' ? '2' : '1');
      for (let i = 0; i < 3; i++) { g.rect(dx - 3 - i * 2, base - 6 + i * 2, 16 + i * 4, 2, '3'); g.rect(dx - 3 - i * 2, base - 5 + i * 2, 16 + i * 4, 1, '2'); }
    }
    x += w;
  }
}

function street(g) {
  const r = rng(9);
  g.rect(0, 0, 640, 58, '1');
  g.rect(0, 0, 640, 11, '3'); g.rect(0, 0, 640, 1, '5'); g.rect(0, 1, 640, 1, '4');
  for (let x = 0; x < 640; x += 32) g.rect(x, 2, 1, 9, '2');
  for (let i = 0; i < 70; i++) g.rect(Math.floor(r() * 640), 3 + Math.floor(r() * 7), 1 + Math.floor(r() * 3), 1, r() < 0.5 ? '2' : '4');
  g.rect(0, 11, 640, 2, '4'); g.rect(0, 13, 640, 2, '0');
  for (let i = 0; i < 260; i++) g.rect(Math.floor(r() * 640), 16 + Math.floor(r() * 42), 1 + Math.floor(r() * 4), 1, r() < 0.7 ? '2' : '0');
  for (let x = 16; x < 640; x += 64) g.rect(x, 34, 30, 2, '3');
}

// ---- Street-sign UI ----
/** A rectangle with its corner pixels cut. */
const plate = (g, x, y, w, h, c) => { g.rect(x + 1, y, w - 2, h, c); g.rect(x, y + 1, w, h - 2, c); };

/** Black subway sign: the white line under the top edge is the station-sign one. Stretch the middle, keep 6 px edges. */
function uipanel(g) {
  plate(g, 0, 0, g.w, g.h, '0');
  plate(g, 1, 1, g.w - 2, g.h - 2, '4');
  g.rect(2, 2, g.w - 4, g.h - 4, '1');
  g.rect(2, 4, g.w - 4, 1, 'b');
}

const SIGNS = { green: 'r', purple: '3', red: 'd', blue: 'k' };
/** Enamel street sign. States: up, hover, down, off. Keep 4 px edges. */
function uibutton(g, [color, state]) {
  const y = state === 'down' ? 2 : 0;
  const h = g.h - 2;
  plate(g, 0, state === 'down' ? 2 : 0, g.w, state === 'down' ? h : g.h, '0');
  plate(g, 1, y + 1, g.w - 2, h - 2, state === 'off' ? '3' : state === 'hover' ? 'i' : state === 'down' ? 'i' : color === 'purple' ? '5' : 'b');
  plate(g, 2, y + 2, g.w - 4, h - 4, state === 'off' ? '1' : SIGNS[color]);
}
function uifocus(g) {
  plate(g, 0, 0, g.w, g.h, 'i');
  for (let y = 2; y < g.h - 2; y++) for (let x = 2; x < g.w - 2; x++) g.set(x, y, '.');
}

const SHOPS = { pizza: ['e', 'b', 'd'], laundry: ['m', 'b', 'l'], bowling: ['p', 'j', 'o'], pigeon: ['s', 'b', 'r'], freezer: ['n', 'b', 'm'], gym: ['f', 'g', 'c'] };
/** A shopfront build card: striped awning with a scalloped hem over a dark window. */
function uicard(g, [kind]) {
  const [a, b, dark] = SHOPS[kind];
  g.rect(2, 4, g.w - 4, g.h - 4, '0');
  g.rect(3, 4, g.w - 6, g.h - 5, dark);
  g.rect(4, 4, g.w - 8, g.h - 6, '1');
  g.rect(0, 0, g.w, 1, '0');
  for (let x = 0; x < g.w; x++) {
    const i = Math.floor((x + 1) / 8), at = (x + 1) % 8;
    const hem = at === 0 || at === 7 ? 6 : at === 1 || at === 6 ? 7 : 8;
    g.rect(x, 1, 1, hem, i % 2 ? b : a);
    g.rect(x, hem, 1, 1, i % 2 ? (kind === 'bowling' ? 'h' : 'a') : dark);
    g.set(x, hem + 1, '0');
  }
  g.rect(0, 1, 1, 6, '0'); g.rect(g.w - 1, 1, 1, 6, '0');
}

/** Subway route bullet: next, now, done. */
function uibullet(g, [state]) {
  const [rim, fill] = { next: ['5', '1'], now: ['j', 'i'], done: ['s', 'r'] }[state];
  const c = (g.w - 1) / 2;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const d = Math.hypot(x - c, y - c);
    if (d <= c + 0.3) g.set(x, y, d > c - 0.9 ? '0' : d > c - 2 ? rim : fill);
  }
}

/** FLOORED in brick, each letter a building with a few lights on. */
function logo(g) {
  const r = rng(11), H = 44, S = 13, TOP = 4;
  const letters = [
    [40, [[0, 0, S, H], [0, 0, 40, S], [0, 16, 34, S]]],                                   // F
    [40, [[0, 0, S, H], [0, H - S, 40, S]]],                                               // L
    [40, [[0, 0, 40, S], [0, 0, S, H], [27, 0, S, H], [0, H - S, 40, S]]],                 // O
    [40, [[0, 0, 40, S], [0, 0, S, H], [27, 0, S, H], [0, H - S, 40, S]]],                 // O
    [40, [[0, 0, S, H], [0, 0, 40, S], [27, 0, S, 29], [0, 16, 40, S], [24, 29, S, 15]]],  // R
    [40, [[0, 0, S, H], [0, 0, 40, S], [0, 16, 34, S], [0, H - S, 40, S]]],                // E
    [40, [[0, 0, S, H], [0, 0, 30, S], [27, 8, S, H - 16], [0, H - S, 30, S]]],           // D, right side stepped in so it never matches the O
  ];
  let x0 = 3;
  for (const [w, bars] of letters) {
    const inside = (x, y) => bars.some(([bx, by, bw, bh]) => x >= bx && x < bx + bw && y >= by && y < by + bh);
    for (let y = -2; y < H + 5; y++) for (let x = -2; x < w + 2; x++) {
      let near = false;
      for (let j = -5; j <= 2; j++) for (let i = -2; i <= 2; i++) if (inside(x + i, y + j)) near = true;
      if (near) g.set(x0 + x, TOP + y, '0');
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      const brick = y % 3 === 2 || (x + (Math.floor(y / 3) % 2) * 3) % 6 === 0;
      g.set(x0 + x, TOP + y, !inside(x, y - 1) ? 'j' : !inside(x, y - 2) ? 'g' : !inside(x + 1, y) ? 'c' : brick ? 'd' : 'e');
      if (inside(x, y) && !inside(x, y + 1)) for (let k = 1; k <= 3; k++) if (!inside(x, y + k)) g.set(x0 + x, TOP + y + k, 'c');
    }
    // Windows sit on a grid, only where a whole one fits inside the letter.
    for (let y = 4; y < H - 5; y += 9) for (const x of w === 53 ? [4, 24, 44] : [4, 18, 31]) {
      const fits = [[-2, -2], [6, -2], [-2, 6], [6, 6]].every(([i, j]) => inside(x + i, y + j));
      if (!fits) continue;
      const lit = r() < 0.65;
      g.rect(x0 + x, TOP + y, 5, 5, '0');
      g.rect(x0 + x + 1, TOP + y + 1, 3, 3, lit ? 'i' : '2');
      if (lit) g.set(x0 + x + 1, TOP + y + 1, 'j');
    }
    x0 += w + 6;
  }
}

export const GENERATORS = { uipanel, uibutton, uifocus, uicard, uibullet, logo, room, car, lane, window: window_, parapet, scaffold, lot, burst, splat, marquee, tierframe, sky, far, near, street };
