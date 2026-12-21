// The playtest log's button and panel, plain HTML over the game. Only made with `?playtest` in the address.
// The button shows while the pause menu or the results are up, never mid-fight, so a tester does not tap it by accident.
import type { PlaytestLog } from '../playtest.ts';

const CSS = `
#playtest-log-button { position: fixed; z-index: 20; top: calc(env(safe-area-inset-top) + 8px); left: calc(env(safe-area-inset-left) + 8px);
  font: 600 14px/1 system-ui, sans-serif; color: #fff; background: #3b2f63; border: 2px solid #a5e3f2; border-radius: 6px; padding: 8px 12px; }
#playtest-log { position: fixed; z-index: 21; inset: 0; display: grid; place-items: center; background: rgba(10, 8, 20, 0.85); }
#playtest-log > div { width: min(760px, 94vw); height: min(560px, 90vh); display: flex; flex-direction: column; gap: 8px;
  background: #241d3c; border: 2px solid #a5e3f2; border-radius: 8px; padding: 12px; box-sizing: border-box; }
#playtest-log p { margin: 0; color: #fff; font: 15px/1.35 system-ui, sans-serif; }
#playtest-log textarea { flex: 1; resize: none; font: 12px/1.4 ui-monospace, monospace; color: #e8e8f0; background: #14101f; border: 1px solid #555; user-select: text; -webkit-user-select: text; }
#playtest-log button { font: 600 16px/1 system-ui, sans-serif; padding: 10px 16px; border-radius: 6px; border: 0; color: #fff; background: #3c8d4f; }
#playtest-log button + button { background: #554a7a; }
#playtest-log[hidden], #playtest-log-button[hidden] { display: none; }
`;

/** `header` is read when the panel opens; `showButton` is asked four times a second. */
export function mountPlaytestPanel(log: PlaytestLog, header: () => string[], showButton: () => boolean): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const button = document.createElement('button');
  button.id = 'playtest-log-button';
  button.textContent = 'Playtest log';
  button.hidden = true;

  const panel = document.createElement('div');
  panel.id = 'playtest-log';
  panel.hidden = true;
  panel.innerHTML = `<div><p>Playtest log. Copy it and paste it into a message to whoever sent you the game. Nothing was sent anywhere.</p>
    <textarea readonly></textarea><div><button>Copy</button> <button>Close</button></div></div>`;
  const text = panel.querySelector('textarea')!;
  const [copy, close] = panel.querySelectorAll('button');
  // Keys and clicks here must not reach the game underneath: Phaser also listens on the window, so a press on the
  // button would count as a press on the pause menu's shade, which closes the menu.
  for (const el of [button, panel]) {
    for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'touchcancel', 'wheel']) el.addEventListener(type, (e) => e.stopPropagation());
  }

  button.addEventListener('click', () => {
    text.value = log.text(header());
    panel.hidden = false;
    button.hidden = true;
    button.blur(); // a later Space in the game must not press it again
  });
  copy!.addEventListener('click', async () => {
    text.select();
    try { await navigator.clipboard.writeText(text.value); copy!.textContent = 'Copied'; } catch {
      copy!.textContent = document.execCommand('copy') ? 'Copied' : 'Select the text and copy it';
    }
    setTimeout(() => { copy!.textContent = 'Copy'; }, 2000);
  });
  close!.addEventListener('click', () => { panel.hidden = true; close!.blur(); });
  document.body.append(button, panel);
  setInterval(() => { button.hidden = !panel.hidden || !showButton(); }, 250);
}
