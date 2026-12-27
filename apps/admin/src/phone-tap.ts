import { useSyncExternalStore } from 'react';

// PHONE-TAP-01: what a press on a telephone number does. Calling is the
// device's own way; copying serves a second telephone app that does not take
// `tel:` links, for example one used for business calls only. The choice stays
// on the device: a phone may copy while the desk still calls.
export type PhoneTap = 'call' | 'copy';
const key = 'ak-phone-tap',
  changed = 'ak-phone-tap-change';

export function readPhoneTap(): PhoneTap {
  try {
    return localStorage.getItem(key) === 'copy' ? 'copy' : 'call';
  } catch {
    return 'call';
  }
}
export function savePhoneTap(tap: PhoneTap): boolean {
  try {
    if (tap === 'copy') localStorage.setItem(key, tap);
    else localStorage.removeItem(key);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changed));
  return true;
}
function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener('storage', listener);
  };
}
/** True while a press copies; every label then says so. */
export const useCopiesPhone = () =>
  useSyncExternalStore(subscribe, readPhoneTap) === 'copy';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** One listener serves every `tel:` link of the page, also future ones. */
export function installPhoneTap(notify: (message: string) => void) {
  const pressed = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('a[href^="tel:"]')
        : null;
    if (!link || readPhoneTap() !== 'copy') return;
    event.preventDefault();
    const number = link.getAttribute('href')!.slice('tel:'.length);
    void copyText(number).then((copied) =>
      notify(
        copied
          ? 'Telefonnummer kopiert: ' + number
          : 'Kopieren nicht möglich. Die Nummer ist ' + number,
      ),
    );
  };
  document.addEventListener('click', pressed);
  return () => document.removeEventListener('click', pressed);
}
