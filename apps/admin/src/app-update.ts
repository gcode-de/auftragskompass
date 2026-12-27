// APP-INSTALL-01: an installed app stays open for days and has no reload
// button, so it asks for a newer release whenever it comes back into view.
const pause = 5 * 60 * 1000;
const entry = /<script type="module"[^>]*\ssrc="([^"]+)"/;

export function installUpdateCheck(found: () => void) {
  const running = document
    .querySelector('script[type="module"][src]')
    ?.getAttribute('src');
  let last = Date.now();
  const check = async () => {
    if (
      !running ||
      document.visibilityState !== 'visible' ||
      Date.now() - last < pause
    )
      return;
    last = Date.now();
    try {
      const response = await fetch('/', { cache: 'no-store' });
      const served = response.ok && entry.exec(await response.text())?.[1];
      if (served && served !== running) found();
    } catch {
      /* Offline: the next return asks again. */
    }
  };
  const returned = () => void check();
  document.addEventListener('visibilitychange', returned);
  return () => document.removeEventListener('visibilitychange', returned);
}
