// DESIGN-70: going back from a record returns to the hit that opened it. The
// browser restores the scroll position while the list is still hidden and far
// shorter, so it lands too high. The place is therefore taken at the click;
// once the address has changed the list is already gone.
export type OpenedHit = { target: HTMLElement; top: number | null };

let clicked: { target: HTMLElement; top: number } | null = null;
document.addEventListener(
  'click',
  (event) => {
    const link =
      event.target instanceof Element ? event.target.closest('a') : null;
    if (link) clicked = { target: link, top: link.getBoundingClientRect().top };
  },
  true,
);

export function rememberHit(
  target: HTMLElement | null | undefined,
): OpenedHit | null {
  if (!target) return null;
  return { target, top: clicked?.target === target ? clicked.top : null };
}

export function returnToHit(hit: OpenedHit | null) {
  if (!hit) return;
  requestAnimationFrame(() => {
    const { target, top } = hit;
    if (!target.isConnected) return;
    target.focus({ preventScroll: true });
    // Another page may be showing by now; it must not move.
    if (document.activeElement !== target) return;
    if (top !== null)
      window.scrollBy({
        top: target.getBoundingClientRect().top - top,
        behavior: 'instant',
      });
    // Opened from elsewhere: keep the place unless the hit is out of sight.
    else target.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  });
}
