// DESIGN-112: on a phone a swipe to the right goes back, and one that starts
// at the left edge opens the menu. The gesture only repeats controls that are
// on the page anyway, so nothing depends on it.

// The outermost strip belongs to Android and iOS, which use it for their own
// back gesture and never hand those touches to a page. The menu strip is
// therefore wide enough to be hit just inside of it.
const menuEdge = 56;
const bareEdge = 24;
const commitDistance = 72;
const slop = 12;

type Start = { x: number; y: number; run: () => void; kind: string };

/** The hashes on the way here; returning to the one before shortens it, no
 * matter whether a button, a link or the browser led back. */
export function nextTrail(trail: readonly string[], hash: string): string[] {
  const place = hash.split('?')[0] || '#events';
  if (trail.at(-1) === place) return [...trail];
  if (trail.at(-2) === place) return trail.slice(0, -1);
  return [...trail, place].slice(-50);
}

/** A swipe that begins here already means something else. */
function hasOwnGesture(target: Element | null): boolean {
  if (
    target?.closest(
      'input, textarea, select, iframe, canvas, [contenteditable="true"], [draggable="true"]',
    )
  )
    return true;
  for (let node = target; node; node = node.parentElement) {
    if (
      node.scrollWidth > node.clientWidth + 1 &&
      /auto|scroll/.test(getComputedStyle(node).overflowX)
    )
      return true;
  }
  return false;
}
const visible = (element: HTMLElement) => element.getClientRects().length > 0;

export function installSwipeNavigation({
  menuTrigger,
  openMenu,
  closeMenu,
  indicator,
}: {
  menuTrigger: () => HTMLElement | null;
  openMenu: () => void;
  closeMenu: () => void;
  indicator: () => HTMLElement | null;
}): () => void {
  let trail = nextTrail([], window.location.hash);
  let start: Start | null = null;
  // A form box with something typed into it is only left by its own buttons.
  const edited = new WeakSet<Element>();

  const moved = () => {
    trail = nextTrail(trail, window.location.hash);
  };
  const typed = (event: Event) => {
    const box =
      event.target instanceof Element ? event.target.closest('dialog') : null;
    if (box) edited.add(box);
  };

  function back(): (() => void) | null {
    const boxes = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
    const box = boxes[boxes.length - 1];
    if (box) {
      if (edited.has(box)) return null;
      // The path Escape takes: the box decides itself, e.g. while it saves.
      return () => {
        if (box.dispatchEvent(new Event('cancel', { cancelable: true })))
          box.close();
      };
    }
    const buttons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button[data-back]'),
    ).filter(visible);
    // A view without an address of its own is closed before the page is left.
    const view = buttons.find((button) => button.dataset.back === 'view');
    if (view) return view.disabled ? null : () => view.click();
    const previous = trail.at(-2);
    if (previous)
      return () => {
        window.location.hash = previous;
      };
    const record = buttons.at(-1);
    return record && !record.disabled ? () => record.click() : null;
  }

  function show(distance: number) {
    const mark = indicator();
    if (!mark) return;
    const active = start !== null && distance > slop;
    mark.hidden = !active;
    if (!active) return;
    mark.dataset.kind = start!.kind;
    mark.dataset.ready = String(distance >= commitDistance);
    mark.style.setProperty(
      '--swipe',
      String(Math.min(1, distance / commitDistance)),
    );
  }
  function reset() {
    start = null;
    show(0);
  }
  function began(event: TouchEvent) {
    reset();
    const touch = event.touches[0];
    if (
      !touch ||
      event.touches.length > 1 ||
      (window.visualViewport?.scale ?? 1) > 1.05
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    const x = touch.clientX;
    const from = { x, y: touch.clientY };
    if (target?.closest('.mobile-menu')) {
      start = { ...from, run: closeMenu, kind: 'close' };
      return;
    }
    if (x > bareEdge && hasOwnGesture(target)) return;
    const trigger = menuTrigger();
    if (
      x <= menuEdge &&
      trigger &&
      visible(trigger) &&
      !document.querySelector('dialog[open]')
    ) {
      start = { ...from, run: openMenu, kind: 'menu' };
      return;
    }
    const run = back();
    if (run) start = { ...from, run, kind: 'back' };
  }
  function distanceOf(touch: Touch): number {
    const across = touch.clientX - start!.x;
    return start!.kind === 'close' ? -across : across;
  }
  function moves(event: TouchEvent) {
    if (!start) return;
    const touch = event.touches[0]!;
    const down = Math.abs(touch.clientY - start.y);
    const distance = distanceOf(touch);
    if (
      event.touches.length > 1 ||
      (down > slop && down > distance * 0.6) ||
      window.getSelection()?.isCollapsed === false
    )
      return reset();
    if (start.kind !== 'close') show(distance);
  }
  function ended(event: TouchEvent) {
    const done = start;
    const touch = event.changedTouches[0];
    const enough = done && touch && distanceOf(touch) >= commitDistance;
    reset();
    if (enough) done.run();
  }

  window.addEventListener('hashchange', moved);
  window.addEventListener('popstate', moved);
  document.addEventListener('input', typed, true);
  document.addEventListener('touchstart', began, { passive: true });
  document.addEventListener('touchmove', moves, { passive: true });
  document.addEventListener('touchend', ended);
  document.addEventListener('touchcancel', reset);
  return () => {
    window.removeEventListener('hashchange', moved);
    window.removeEventListener('popstate', moved);
    document.removeEventListener('input', typed, true);
    document.removeEventListener('touchstart', began);
    document.removeEventListener('touchmove', moves);
    document.removeEventListener('touchend', ended);
    document.removeEventListener('touchcancel', reset);
  };
}
