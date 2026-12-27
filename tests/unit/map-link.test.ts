import { afterEach, expect, test, vi } from 'vitest';
import { mapLink } from '../../apps/admin/src/map-link.js';

afterEach(() => vi.unstubAllGlobals());
const place = 'Fiktivhof\n Musterweg 1 \n\n12345 Beispielstadt',
  line = 'Fiktivhof%2C%20Musterweg%201%2C%2012345%20Beispielstadt';
const on = (userAgent: string, maxTouchPoints = 0) => {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
  return mapLink(place);
};

// MAP-LINK-01: the device's own map app opens, never a foreign web page.
test('a place opens in the map app of the device', () => {
  const apple = 'https://maps.apple.com/?q=' + line,
    tab = { target: '_blank', rel: 'noopener noreferrer' };
  expect(
    on('Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)', 5),
  ).toEqual({ href: apple });
  // An iPad calls itself a Mac and is told apart by its touch screen.
  expect(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toEqual({
    href: apple,
  });
  expect(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toEqual({
    href: apple,
    ...tab,
  });
  // Android asks which of the installed map apps to use.
  expect(on('Mozilla/5.0 (Linux; Android 16; Pixel 10)', 5)).toEqual({
    href: 'geo:0,0?q=' + line,
  });
  expect(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toEqual({
    href:
      'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(place),
    ...tab,
  });
});
