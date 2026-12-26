// CALL-APP-01: which app opens when a telephone number is pressed. The choice
// belongs to the device, not to the business: a phone may call with satellite
// while the desk keeps its own telephone. Every number stays a plain `tel:`
// link; the press alone is redirected, so new links follow without any work.
export type CallApp =
  { kind: 'device' } | { kind: 'satellite' } | { kind: 'custom'; link: string };

const key = 'ak-call-app';
export const numberSlot = '{nummer}';

/** A link pattern must name an app scheme and the place of the number. */
export function customLinkProblem(link: string): string {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(link.trim())?.[1]?.toLowerCase();
  if (!scheme)
    return 'Der Link braucht vorne den Namen der App, zum Beispiel „sip:“.';
  if (['javascript', 'data', 'vbscript', 'blob', 'file'].includes(scheme))
    return 'Dieser Linktyp ist nicht erlaubt.';
  if (!link.includes(numberSlot))
    return `Der Link braucht den Platzhalter ${numberSlot}.`;
  return '';
}

export function readCallApp(): CallApp {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    if (value && typeof value === 'object' && 'kind' in value) {
      if (value.kind === 'satellite') return { kind: 'satellite' };
      if (
        value.kind === 'custom' &&
        'link' in value &&
        typeof value.link === 'string' &&
        !customLinkProblem(value.link)
      )
        return { kind: 'custom', link: value.link };
    }
  } catch {
    /* A blocked or damaged store leaves the telephone of the device. */
  }
  return { kind: 'device' };
}
export function saveCallApp(app: CallApp): boolean {
  try {
    if (app.kind === 'device') localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(app));
    return true;
  } catch {
    return false;
  }
}

export const isAndroid = () => /Android/i.test(navigator.userAgent);

/** The address to open instead of the `tel:` link; null keeps the link. */
export function callTarget(
  telHref: string,
  app: CallApp,
  android = isAndroid(),
): string | null {
  const number = telHref.replace(/^tel:/i, '');
  if (app.kind === 'custom')
    return app.link.trim().replaceAll(numberSlot, number);
  // Android can name the app that shall take the number. sipgate documents no
  // such link for the iPhone or a computer; there the system setting decides,
  // and it follows the plain link.
  if (app.kind === 'satellite' && android)
    return (
      'intent:' +
      number +
      '#Intent;scheme=tel;action=android.intent.action.DIAL;package=de.sipgate.app.satellite;end'
    );
  return null;
}

/** Redirects every press on a telephone link of the page. */
export function installCallApp(
  open: (url: string) => void = (url) => window.location.assign(url),
): () => void {
  const pressed = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('a[href^="tel:"]')
        : null;
    const target =
      link && callTarget(link.getAttribute('href')!, readCallApp());
    if (!target) return;
    event.preventDefault();
    open(target);
  };
  document.addEventListener('click', pressed);
  return () => document.removeEventListener('click', pressed);
}
