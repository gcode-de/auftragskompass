import { useEffect } from 'react';

// Keep the background still for modals, including stacked pickers. An inline
// native dialog (the event mail composer) explicitly marks itself non-modal.
const openDialogs =
  'dialog[open]:not([aria-modal="false"]), [role="dialog"][aria-modal="true"]';

let installs = 0;
let observer: MutationObserver | null = null;
let previousOverflow: string | null = null;

function syncLock() {
  const anyOpen = document.querySelectorAll(openDialogs).length > 0;
  if (anyOpen && previousOverflow === null) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  } else if (!anyOpen && previousOverflow !== null) {
    document.body.style.overflow = previousOverflow;
    previousOverflow = null;
  }
}

/** Idempotent install; the returned function releases it again. */
export function installModalScrollLock(): () => void {
  installs += 1;
  if (installs === 1) {
    observer = new MutationObserver(syncLock);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'role', 'aria-modal'],
    });
    syncLock();
  }
  return () => {
    installs -= 1;
    if (installs !== 0) return;
    observer?.disconnect();
    observer = null;
    if (previousOverflow !== null) {
      document.body.style.overflow = previousOverflow;
      previousOverflow = null;
    }
  };
}

/** The app shell installs the lock once for its lifetime. */
export function useModalScrollLock(): void {
  useEffect(() => installModalScrollLock(), []);
}
