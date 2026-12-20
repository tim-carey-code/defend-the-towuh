import type { Built, ScreenContext } from '../Screens.ts';
import { COLOR } from '../../ui/theme.ts';
import { fit, Ui } from '../../ui/widgets.ts';

const PER_PAGE = 5;
const SFX_LINES = [
  'Sound effects: AI-generated on this computer with Stable Audio 3 Small-SFX (Stability AI).',
  'Model weights: Stability AI Community License, https://stability.ai/license. Text encoder: T5Gemma from Google (Gemma terms).',
];
const ART_LINES = [
  'Pixel art: sprites drawn as text files and built into PNG sheets by this project\'s own build script; they stay editable in Pixelorama.',
  'Font: Jersey 10, copyright 2023 The Soft Type Project Authors, SIL Open Font License 1.1.',
  'Everything else (code, layout, design): made for Floored.',
];

/** Bigger text that wraps instead of being cut, so two tracks to a page. */
function touchCredits({ ui, play, go }: ScreenContext): Built {
  // The list may still be loading when this opens, so it is read again on every render.
  const left = 70, wide = 1140, perPage = 2;
  let page = play.screens.page, pages = 2, listed = 0;
  let sheet = new Ui(ui.scene, ui.depth);
  ui.panel(30, 6, 1220, 708);
  ui.text(left, 20, 38, 'Credits');
  const label = ui.text(640, 654, 24, '', { ox: 0.5, oy: 0.5, color: COLOR.dim });
  const render = () => {
    sheet.destroy();
    sheet = new Ui(ui.scene, ui.depth);
    const { tracks } = play.music, music = Math.ceil(tracks.length / perPage);
    pages = music + 2;
    listed = tracks.length;
    if (page >= pages) page = pages - 1;
    play.screens.page = page;
    label.setText(`Page ${page + 1} of ${pages}`);
    let y = 84;
    const line = (text: string, color: string = COLOR.text) => {
      const t = sheet.text(left, y, 21, text, { body: true, color, wrap: wide });
      t.setWordWrapWidth(wide, true); // links have no spaces to break at
      y += t.height + 6;
    };
    const head = (text: string) => { fit(sheet.text(left, y, 27, '', { color: COLOR.gold }), text, wide); y += 42; };
    if (page < music) {
      const first = page * perPage, list = tracks.slice(first, first + perPage);
      for (const t of list) {
        head(`${t.title}  by  ${t.artist}`);
        line(`Credit: ${t.creditLine || `${t.title} by ${t.artist}`}`);
        line(`Licence: ${t.license}${t.licenseUrl ? `   ${t.licenseUrl}` : ''}`);
        if (!t.sourceUrl || !t.creditLine.includes(t.sourceUrl)) line(`Source: ${t.sourceUrl || 'not recorded'}`, COLOR.dim);
        y += 26;
      }
    } else if (page === music) {
      head('Sound effects');
      SFX_LINES.forEach((l) => line(l));
      y += 26;
      head('Music');
      line(tracks.length ? `${tracks.length} tracks on the earlier pages, each credited to its artist under its own licence.` : 'No music is installed.');
      if (tracks.length) line('Tracks were trimmed, faded in and out, and loudness-normalised. No other changes were made.');
    } else {
      head('Art');
      ART_LINES.forEach((l) => line(l));
    }
  };
  const turn = (by: number) => { page = (page + by + pages) % pages; render(); };
  render();
  const b = (x: number, text: string, onClick: () => void, green = false) => ui.button({ x, y: 606, w: 220, h: 96, size: 28, text, color: green ? 'green' : 'purple', onClick });
  return {
    controls: [b(1018, 'Close', () => go.back(), true), b(42, 'Prev', () => turn(-1)), b(270, 'Next', () => turn(1))],
    key: (k) => { if (k !== 'ArrowLeft' && k !== 'ArrowRight') return false; turn(k === 'ArrowRight' ? 1 : -1); return true; },
    update: () => { if (play.music.tracks.length !== listed) render(); }, // the list arrived, perhaps after a retry
    destroy: () => sheet.destroy(),
  };
}

export function creditsScreen(c: ScreenContext): Built {
  if (c.touch) return touchCredits(c);
  const { ui, play, go } = c;
  // The list may still be loading when this opens, so both are read again on every render.
  let tracks = play.music.tracks;
  let pages = Math.ceil(tracks.length / PER_PAGE) + 1; // the last one is sound effects and art
  const left = 84, wide = 1112;
  let page = play.screens.page, sounds = 0, gone = false;
  let sheet = new Ui(ui.scene, ui.depth);

  ui.panel(50, 34, 1180, 652);
  ui.text(640, 54, 32, 'Credits', { ox: 0.5 });
  const label = ui.text(640, 654, 17, '', { ox: 0.5, oy: 0.5, color: COLOR.dim });

  const render = () => {
    tracks = play.music.tracks;
    pages = Math.ceil(tracks.length / PER_PAGE) + 1;
    if (page >= pages) page = pages - 1;
    play.screens.page = page;
    sheet.destroy();
    sheet = new Ui(ui.scene, ui.depth);
    label.setText(`Page ${page + 1} of ${pages}   (left and right arrows)`);
    const line = (x: number, y: number, size: number, text: string, color: string = COLOR.text, body = true) => fit(sheet.text(x, y, size, '', { color, body }), text, wide - (x - left));
    if (page < pages - 1) {
      const first = page * PER_PAGE;
      const list = tracks.slice(first, first + PER_PAGE);
      line(left, 98, 15, `Music, played in a random order. Tracks ${first + 1} to ${first + list.length} of ${tracks.length}.`, COLOR.dim);
      list.forEach((t, i) => {
        const y = 126 + i * 100;
        line(left, y, 21, `${t.title}  by  ${t.artist}`, COLOR.gold, false);
        // The wording the artist asked for. A long one takes two lines, and the source line when it already holds that link.
        const credit = sheet.text(left + 14, y + 28, 14, `Credit: ${t.creditLine || `${t.title} by ${t.artist}`}`, { body: true });
        const long = credit.width > wide - 14;
        if (long) credit.setWordWrapWidth(wide - 14);
        const down = long ? 20 : 0;
        line(left + 14, y + 48 + down, 14, `Licence: ${t.license}${t.licenseUrl ? `   ${t.licenseUrl}` : ''}`);
        if (!t.sourceUrl || !t.creditLine.includes(t.sourceUrl)) line(left + 14, y + 68 + down, 14, `Source: ${t.sourceUrl || 'not recorded'}`, COLOR.dim);
      });
      return;
    }
    let y = 112;
    const block = (title: string, lines: string[]) => {
      line(left, y, 22, title, COLOR.gold, false);
      y += 34;
      for (const l of lines) { line(left + 14, y, 15, l); y += 26; }
      y += 22;
    };
    block('Sound effects', [...SFX_LINES, ...(sounds ? [`${sounds} sounds, each with a record of its prompt, seed and file hash in public/audio/sfx-credits.json.`] : [])]);
    block('Art', ART_LINES);
    block('Music', [
      tracks.length ? `${tracks.length} tracks on the earlier pages, each credited to its artist under its own licence.` : 'No music is installed.',
      ...(tracks.length ? ['Tracks were trimmed, faded in and out, and loudness-normalised. No other changes were made.'] : []),
    ]);
  };
  const turn = (by: number) => { page = (page + by + pages) % pages; render(); };
  render();
  void fetch('audio/sfx-credits.json').then((r) => r.json()).then((json: object) => {
    sounds = Object.keys(json).length;
    if (!gone && page === pages - 1) render();
  }).catch(() => { /* the count is a nicety */ });

  return {
    controls: [
      ui.button({ x: 1036, y: 632, w: 164, h: 42, text: 'Close', color: 'green', onClick: () => go.back() }),
      ui.button({ x: 80, y: 632, w: 110, h: 42, text: 'Prev', onClick: () => turn(-1) }),
      ui.button({ x: 202, y: 632, w: 110, h: 42, text: 'Next', onClick: () => turn(1) }),
    ],
    key: (k) => {
      if (k === 'ArrowRight' || k === 'PageDown') turn(1);
      else if (k === 'ArrowLeft' || k === 'PageUp') turn(-1);
      else return false;
      return true;
    },
    update: () => { if (play.music.tracks !== tracks && play.music.tracks.length !== tracks.length) render(); }, // the list arrived, perhaps after a retry
    destroy: () => { gone = true; sheet.destroy(); },
  };
}
