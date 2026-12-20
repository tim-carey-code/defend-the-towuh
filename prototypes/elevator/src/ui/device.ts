// What kind of screen the game is on. Pure functions take the facts as arguments, so plain Node can test them.

/** Phones are narrower than this, in CSS pixels, across their short side. Tablets are wider. */
const PHONE_SHORT_SIDE = 600;

/** `?ui=touch` or `?ui=desktop` wins; otherwise a finger as the main pointer means the touch HUD. */
export function pickTouchUi(search: string, coarsePointer: boolean): boolean {
  const asked = new URLSearchParams(search).get('ui');
  return asked === 'touch' || (asked !== 'desktop' && coarsePointer);
}

/** The game is landscape only on phones. An upright tablet still has room for it. */
export const needsTurning = (touch: boolean, width: number, height: number): boolean =>
  touch && height > width && width < PHONE_SHORT_SIDE;

/** True when the touch HUD should be used. */
export const isTouchUi = (): boolean => pickTouchUi(location.search, matchMedia('(pointer: coarse)').matches);
/** A phone, which gets the wide layout. Tablets keep the 16:9 one. */
export const isWidePhone = (): boolean => isTouchUi() && Math.min(innerWidth, innerHeight) < PHONE_SHORT_SIDE;
export const isUprightPhone = (): boolean => needsTurning(isTouchUi(), innerWidth, innerHeight);

/** Calls back whenever the game should stop waiting for the player: the page is hidden, or a phone is turned upright. */
export function onInterrupted(pause: () => void): void {
  const turn = document.getElementById('turn');
  const check = () => {
    const upright = isUprightPhone();
    if (turn) turn.hidden = !upright;
    if (upright || document.hidden) pause();
  };
  addEventListener('resize', check);
  document.addEventListener('visibilitychange', check);
  check();
}
