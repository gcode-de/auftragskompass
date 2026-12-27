import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const html = () => read('../../apps/admin/index.html').toString('utf8');

test('admin HTML declares the original SVG compass favicon, PNG fallback and touch icon', () => {
  const source = html();
  expect(source).toContain(
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
  );
  expect(source).toContain(
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />',
  );
  expect(source).toContain(
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
  );
  expect(source).toContain('<title>AuftragsKompass</title>');
});

test('SVG favicon is self-contained 32-unit compass geometry with a title', () => {
  const svg = read('../../apps/admin/public/favicon.svg').toString('utf8');
  expect(svg).toContain('viewBox="0 0 32 32"');
  expect(svg).toContain('<title>AuftragsKompass</title>');
  // Self-contained: no embedded images and no reference outside the file;
  // the needle's gradient is a local fragment reference.
  expect(svg).not.toMatch(/<image\b|href=|url\((?!#needle\))/i);
  expect(svg).toContain('<linearGradient id="needle"');
  // BRAND-02 geometry: the open ring and the needle out of its gap.
  expect(svg).toMatch(/<path[^>]+M16 7a9 9 0 1 1-9 9/);
  expect(svg).toMatch(/<path[^>]+M7\.5 7\.5 19 13l-6 6Z[^>]+url\(#needle\)/);
});

test('PNG fallback and touch icon are real PNGs of their declared size', () => {
  for (const [file, size] of [
    ['favicon-32.png', 32],
    ['apple-touch-icon.png', 180],
  ] as const) {
    const png = read('../../apps/admin/public/' + file);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
  }
});

// APP-INSTALL-01: what a browser needs to offer the installation.
test('the manifest describes an installable app whose icons are real', () => {
  const manifest = JSON.parse(
    read('../../apps/admin/public/manifest.json').toString('utf8'),
  ) as {
    display: string;
    start_url: string;
    scope: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(html()).toContain('rel="manifest" href="/manifest.json"');
  expect(manifest).toMatchObject({
    display: 'standalone',
    start_url: '/',
    scope: '/',
  });
  expect(manifest.icons.map(({ sizes }) => sizes)).toEqual([
    '192x192',
    '512x512',
    '512x512',
  ]);
  for (const icon of manifest.icons) {
    const png = read('../../apps/admin/public' + icon.src),
      size = Number(icon.sizes.split('x')[0]);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
  }
  // The delivered page may load the manifest under its own content policy.
  expect(read('../../infrastructure/nginx.conf').toString('utf8')).toContain(
    "manifest-src 'self'",
  );
});
