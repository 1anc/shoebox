type OutsideEvent = { detail: { originalEvent: PointerEvent } };

/**
 * For a menu's `onPointerDownOutside`: a tap outside only closes the menu.
 *
 * With a finger, the menu closes as the finger goes down, and the tap's click
 * then lands on whatever was underneath (an Archive button, another
 * bookmark). This drops that one click. A mouse doesn't need it.
 */
export function swallowTap(e: OutsideEvent) {
  if (e.detail.originalEvent.pointerType === "mouse") return;
  const drop = (click: MouseEvent) => {
    click.preventDefault();
    click.stopPropagation();
    stop();
  };
  const stop = () => {
    document.removeEventListener("click", drop, true);
    window.removeEventListener("pointerdown", stop, true);
  };
  document.addEventListener("click", drop, true);
  // The finger slid instead of tapping, so no click came: the next tap counts.
  window.addEventListener("pointerdown", stop, true);
}
