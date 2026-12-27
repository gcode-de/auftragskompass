// MAP-LINK-01: a place opens in the map app of the device. Apple devices hand
// maps.apple.com to their own Maps app, Android offers every installed map app
// for a `geo:` address, and any other computer keeps the web map.
export function mapLink(place: string): {
  href: string;
  target?: '_blank';
  rel?: 'noopener noreferrer';
} {
  const agent = navigator.userAgent,
    line = encodeURIComponent(
      place
        .split('\n')
        .map((part) => part.trim())
        .filter(Boolean)
        .join(', '),
    ),
    tab = { target: '_blank', rel: 'noopener noreferrer' } as const;
  // On a phone the app opens over this page; a new tab would stay behind empty.
  if (/Android/i.test(agent)) return { href: 'geo:0,0?q=' + line };
  const apple = 'https://maps.apple.com/?q=' + line;
  if (
    /iPhone|iPad|iPod/.test(agent) ||
    // An iPad introduces itself as a Mac, but a Mac has no touch screen.
    (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
  )
    return { href: apple };
  if (/Macintosh/.test(agent)) return { href: apple, ...tab };
  return {
    href:
      'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(place),
    ...tab,
  };
}
