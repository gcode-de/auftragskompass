/**
 * FOCUS-01: remembers whether the page is being operated with the keyboard.
 *
 * Browsers decide for themselves whether a scripted focus shows its ring, and
 * they disagree: Safari shows it after most taps, Chromium after any earlier
 * key press. The stylesheet therefore draws rings on controls only while
 * `data-keyboard` is set on the root element. Text fields keep their ring.
 */
const moving = new Set([
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);
const typing =
  'textarea, select, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="file"])';

export function trackInputModality(target: Window = window): () => void {
  const root = target.document.documentElement;
  const onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const activates = event.key === 'Enter' || event.key === ' ';
    const inField =
      event.target instanceof Element && event.target.matches(typing);
    // Writing and sending a form is no keyboard navigation, Escape neither.
    if (moving.has(event.key) || (activates && !inField))
      root.setAttribute('data-keyboard', '');
  };
  const onPointer = () => root.removeAttribute('data-keyboard');
  target.addEventListener('keydown', onKey, true);
  target.addEventListener('pointerdown', onPointer, true);
  return () => {
    target.removeEventListener('keydown', onKey, true);
    target.removeEventListener('pointerdown', onPointer, true);
  };
}
