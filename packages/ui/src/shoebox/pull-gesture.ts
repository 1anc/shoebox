/**
 * The arithmetic of pull to refresh, kept apart from the screen so it can be
 * tested on its own (spec 1b, design-decisions.md "Pull to refresh").
 */

/** How far down the circle must be, in CSS pixels, for letting go to refresh. */
export const PULL_TRIGGER = 56;
/** The furthest the circle moves down, however far the finger goes. */
export const PULL_MAX = 112;

/**
 * How far the circle follows a finger that has moved `dy` pixels down. It
 * follows at half speed, so the pull feels heavy, and stops at PULL_MAX.
 */
export function pullDistance(dy: number): number {
  if (dy <= 0) return 0;
  return Math.min(PULL_MAX, dy / 2);
}

/** True when letting go at this distance should refresh. */
export function pullReady(distance: number): boolean {
  return distance >= PULL_TRIGGER;
}

/**
 * True when a pull may start: the page and every box the finger is in are
 * scrolled to the very top, so a downward swipe isn't meant to scroll.
 */
export function atTop(target: Element | null, pageScrollY: number): boolean {
  if (pageScrollY > 0) return false;
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return false;
  }
  return true;
}
