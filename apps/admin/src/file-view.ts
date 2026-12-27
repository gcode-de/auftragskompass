// APP-INSTALL-01: an installed app on an Apple device has no browser bar. A
// PDF opened there replaces the whole app and offers no way back, so files are
// shown inside the app instead. Every other browser keeps its own viewer.
export type FileRequest =
  | { name: string; href: string }
  | {
      name: string;
      blob: Blob;
    };
export const isAppleApp = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

let show: ((file: FileRequest) => void) | null = null;

/** Shows a file inside the installed app; false leaves it to the browser. */
export function showFile(file: FileRequest): boolean {
  if (!show || !isAppleApp()) return false;
  show(file);
  return true;
}

/** One listener serves every file link of the page, also future ones. */
export function installFileView(open: (file: FileRequest) => void) {
  show = open;
  const pressed = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('a[href]')
        : null;
    if (!link || (link.target !== '_blank' && !link.hasAttribute('download')))
      return;
    const url = new URL(link.href);
    if (
      url.origin !== window.location.origin ||
      (url.protocol !== 'blob:' && !url.pathname.startsWith('/api/'))
    )
      return;
    if (showFile({ href: link.href, name: link.download }))
      event.preventDefault();
  };
  document.addEventListener('click', pressed);
  return () => {
    show = null;
    document.removeEventListener('click', pressed);
  };
}

/** The name the server gave the file, else the link's own, else a plain one. */
export function fileName(
  disposition: string | null,
  linkName: string,
  type: string,
): string {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1];
  if (encoded)
    try {
      return decodeURIComponent(encoded);
    } catch {
      /* A broken name falls back to the plain one. */
    }
  const plain = /filename="?([^";]+)"?/i.exec(disposition ?? '')?.[1];
  return (
    plain || linkName || (type === 'application/pdf' ? 'Dokument.pdf' : 'Datei')
  );
}
