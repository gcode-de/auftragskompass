import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import Fastify, { type FastifyInstance } from 'fastify';
import sharp from 'sharp';
import {
  photoKey,
  sealPhoto,
  type PhotoVariant,
} from '../../packages/core/src/photo-deliveries.js';
import { registerPhotoGateway } from '../../packages/core/src/photo-gateway.js';
import { renderPortalPage } from '../../packages/core/src/portal-gateway.js';
import type { PortalContent } from '../../packages/core/src/portal.js';

// PORTAL-12: the gallery in a real browser: choosing several photos, the
// phone's share sheet and the guest link with its QR code.
const token = 'a'.repeat(43),
  key = Buffer.alloc(32, 7);
let app: FastifyInstance, address: string, content: PortalContent;

test.beforeAll(async () => {
  const files = new Map<string, Buffer>();
  const photos = await Promise.all(
    ['#1d5191', '#8b5a2b', '#3c6e47', '#7a3b69', '#b08d2f', '#444'].map(
      async (background, index) => {
        const id = randomUUID(),
          bytes = await sharp({
            create: { width: 900, height: 600, channels: 3, background },
          })
            .jpeg()
            .toBuffer();
        for (const variant of ['thumb', 'view', 'original'] as PhotoVariant[])
          files.set(photoKey(id, variant), sealPhoto(key, id, variant, bytes));
        return {
          id,
          name: `fiktiv-${index + 1}.jpg`,
          mediaType: 'image/jpeg' as const,
          sizeBytes: bytes.byteLength,
          width: 900,
          height: 600,
          ...(index === 5 ? { hidden: true as const } : {}),
        };
      },
    ),
  );
  content = {
    version: 1,
    business: 'Fiktive Fotobox',
    event: {
      date: '2031-06-14',
      startsAt: null,
      endsAt: null,
      timeZone: 'Europe/Berlin',
      place: null,
    },
    documents: [],
    printLayout: false,
    uploads: [],
    uploadedBytes: 0,
    informal: true,
    links: { review: 'https://example.invalid/bewerten', website: '' },
    photos: { key: key.toString('base64'), files: photos },
    galleryToken: 'g'.repeat(43),
  };
  app = Fastify();
  registerPhotoGateway(app, {
    open: async (value) => (value === token ? { content } : null),
    openGallery: async () => null,
    store: {
      read: async (name) => files.get(name)!,
      put: async () => {},
      remove: async () => {},
    },
  });
  app.get('/kundenportal/:token', (_request, reply) =>
    reply.type('text/html').send(
      renderPortalPage(token, content, new Date('2031-09-12T10:00:00Z'), {
        galleryOnline: true,
        origin: address,
      }),
    ),
  );
  address = await app.listen({ port: 0, host: '127.0.0.1' });
});
test.afterAll(() => app.close());

test('several photos are chosen, shared, downloaded and kept from guests', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The first tap ends before the photos are loaded; the second one shares.
  await page.addInitScript(() => {
    const shared: string[][] = [];
    let refused = false;
    Object.assign(window, { shared });
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', {
      value: async (data: { files: File[] }) => {
        if (!refused) {
          refused = true;
          throw new DOMException('late', 'NotAllowedError');
        }
        shared.push(data.files.map((file) => file.name));
      },
    });
  });
  await page.goto(`${address}/kundenportal/${token}`);
  await expect(page.getByText('Zufrieden mit uns?')).toBeVisible();
  await page.getByText('QR-Code zeigen').click();
  await expect(
    page.getByRole('img', { name: 'QR-Code zur Galerie für Gäste' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Auswählen' }).click();
  const photo = (number: number) =>
    page.getByRole('checkbox', { name: `Foto ${number} von 6` });
  await photo(1).click();
  await photo(3).press('Space');
  await expect(page.getByText('2 Fotos ausgewählt')).toBeVisible();
  await page.screenshot({ path: 'tests/test-results/photo-select-390.png' });
  const share = page.locator('[data-select-share]');
  await share.click();
  await expect(share).toHaveText('Bereit: noch einmal tippen');
  await share.click();
  await expect(share).toHaveText('Sichern oder teilen');
  expect(
    await page.evaluate(
      () => (window as unknown as { shared: string[][] }).shared,
    ),
  ).toEqual([['fiktiv-1.jpg', 'fiktiv-3.jpg']]);
  const href = await page
    .getByRole('link', { name: 'Herunterladen (ZIP)', exact: true })
    .getAttribute('href');
  const zip = await page.request.get(address + href);
  const names = (await zip.body()).toString('latin1');
  expect(names).toContain('fiktiv-3.jpg');
  expect(names).not.toContain('fiktiv-2.jpg');
  expect(
    (
      await page.request.get(
        `${address}/kundenportal/${token}/fotos.zip?fotos=alle`,
      )
    ).status(),
  ).toBe(404);
  // Hiding is offered for visible photos, showing again for hidden ones.
  const hide = page.getByRole('button', { name: 'Für Gäste ausblenden' }),
    show = page.getByRole('button', { name: 'Gästen wieder zeigen' });
  await expect(hide).toBeVisible();
  await expect(show).toBeHidden();
  await photo(6).click();
  await expect(show).toBeVisible();
  await expect(
    page.locator('form[data-for=visible] input[name=fotos]'),
  ).toHaveValue(
    [0, 2].map((index) => content.photos!.files[index]!.id.slice(0, 8)).join(),
  );
  // Done: the photos open in the viewer again, with its own share button.
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('link', { name: 'Foto 2 von 6' }).click();
  await page.getByTitle('Sichern oder teilen').click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { shared: string[][] }).shared.at(-1),
      ),
    )
    .toEqual(['fiktiv-2.jpg']);
  await page.screenshot({ path: 'tests/test-results/photo-viewer-390.png' });
});
