import { expect, test } from 'vitest';
import Fastify from 'fastify';
import {
  renderGalleryPage,
  renderPortalPage,
} from '../../packages/core/src/portal-gateway.js';
import { perLink } from '../../packages/core/src/portal-limits.js';
import { confirmationMail } from '../../packages/core/src/portal-booking.js';
import type { PortalContent } from '../../packages/core/src/portal.js';

const content: PortalContent = {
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
};
const until = new Date('2031-09-12T10:00:00Z');

test('element rules never reach the photo viewer outside the page', () => {
  const css = /<style>([\s\S]*?)<\/style>/.exec(
    renderPortalPage('t', content, until),
  )![1]!;
  // PhotoSwipe draws its viewer from section and button elements; a bare rule
  // once painted it white and hid the controls.
  expect(css).not.toMatch(/(^|[},])\s*(section|button|ul|li)\b/m);
});

test('the page names the business contact, the guest gallery does not', () => {
  const contact = { email: 'hallo@example.invalid', phone: '+49 (0) 00 12' };
  const html = renderPortalPage('t', { ...content, contact }, until);
  expect(html).toContain('href="tel:+4900012"');
  expect(html).toContain('href="mailto:hallo@example.invalid"');
  expect(renderPortalPage('t', content, until)).not.toContain('Fragen?');
  expect(renderGalleryPage('t', { ...content, gallery: true })).not.toContain(
    'Fragen?',
  );
});

test.each([
  ['offer', 'das Angebot'],
  ['invoice', 'die Rechnung'],
] as const)('a confirmed %s reads naturally', (kind, text) => {
  const html = renderPortalPage(
    't',
    {
      ...content,
      booking: {
        state: 'confirmed',
        kind,
        number: 'SYN-1',
        name: 'Erika Beispiel',
        confirmedAt: '2031-01-12T10:00:00Z',
      },
    },
    until,
  );
  expect(html).toContain(`hat ${text} SYN-1 am`);
  expect(
    confirmationMail(
      {
        document: { kind, number: 'SYN-1' },
        terms: { label: 'x', url: '' },
        earlyStart: { requested: true, text: 'x', agreement: null },
        summary: null,
        withdrawalUrl: '',
        signerName: 'Erika Beispiel',
        confirmedAt: '2031-01-12T10:00:00Z',
      },
      'hash',
    ).text,
  ).toContain(`Uhr ${text} SYN-1`);
});

test('every link is counted for itself, anything else by address', async () => {
  const { keyGenerator } = perLink(1),
    app = Fastify();
  app.get('/:token', async (request) => ({ key: keyGenerator(request) }));
  const key = async (token: string) =>
    (await app.inject('/' + token)).json().key as string;
  expect(await key('a'.repeat(43))).not.toBe(await key('b'.repeat(43)));
  expect(await key('kein-link')).toBe(await key('auch-keiner'));
  await app.close();
});
