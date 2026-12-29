import { expect, test } from 'vitest';
import Fastify from 'fastify';
import {
  renderGalleryPage,
  renderPortalPage,
} from '../../packages/core/src/portal-gateway.js';
import { perLink } from '../../packages/core/src/portal-limits.js';
import { confirmationMail } from '../../packages/core/src/portal-booking.js';
import { withdrawalMail } from '../../packages/core/src/portal-withdrawal.js';
import { layoutMail } from '../../packages/core/src/print-layout-drafts.js';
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
const until = new Date('2031-09-12T10:00:00Z'),
  token = 'a'.repeat(43);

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

// PORTAL-09 to 11: what the page offers depends on what the operator set.
const open = {
  state: 'open' as const,
  documentId: '00000000-0000-4000-8000-000000000001',
  kind: 'offer' as const,
  number: 'SYN-1',
  pdfHash: 'a'.repeat(64),
  introText: '',
  termsLabel: 'Fiktive AGB',
  termsUrl: '',
  consentText: 'Fiktive Zustimmung',
  withdrawalUrl: '',
};
const pdfOnly = {
  hash: 'b'.repeat(64),
  title: 'Fiktive Vereinbarung',
  body: '',
  file: { id: 'file-1', name: 'Fiktiv.pdf', sha256: 'c'.repeat(64) },
};
test('the consent is asked for as set: required, voluntary or not at all', () => {
  const page = (booking: Record<string, unknown>) =>
    renderPortalPage(
      token,
      { ...content, booking: { ...open, ...booking } } as PortalContent,
      until,
    );
  // Content published before the setting existed asks for it.
  expect(page({})).toContain('name="consent" value="ja" required');
  const voluntary = page({ consentMode: 'optional', agreement: pdfOnly });
  expect(voluntary).toContain('name="consent" value="ja">');
  expect(voluntary).toContain('(freiwillig)');
  expect(voluntary).toContain('Fiktiv.pdf (PDF)');
  expect(voluntary).not.toContain('class="agreement-text"');
  expect(page({ consentMode: 'off' })).not.toContain('name="consent"');
  const bare = page({
    summary: {
      items: [],
      grossMinor: 10000,
      taxed: false,
      date: null,
      place: null,
    },
  });
  expect(bare).toMatch(/<strong>100,00\s€<\/strong>/);
  expect(bare).not.toContain('<dt>Termin</dt>');
});

test('a withdrawal is offered, then shown with its time', () => {
  const page = (
    booking: Record<string, unknown>,
    extras: Parameters<typeof renderPortalPage>[3] = {},
  ) =>
    renderPortalPage(
      token,
      { ...content, booking } as unknown as PortalContent,
      until,
      extras,
    );
  const confirmed = {
    state: 'confirmed',
    kind: 'offer',
    number: 'SYN-1',
    name: 'Erika Beispiel',
    confirmedAt: '2031-01-12T10:00:00Z',
  };
  const confirmation = {
    name: 'Erika Beispiel',
    confirmedAt: '2031-01-12T10:00:00Z',
  };
  expect(page(confirmed)).not.toContain('Vertrag widerrufen');
  expect(page({ ...confirmed, withdrawal: 'open' })).toContain(
    'value="Erika Beispiel"',
  );
  // Confirmed a moment ago, before the core has fetched it.
  expect(page({ ...open, withdrawalForm: true }, { confirmation })).toContain(
    'Vertrag widerrufen',
  );
  expect(page(open, { confirmation })).not.toContain('Vertrag widerrufen');
  const declaredAt = '2031-01-13T09:15:00Z';
  for (const html of [
    page({ ...confirmed, withdrawal: { declaredAt } }),
    page({ ...confirmed, withdrawal: 'open' }, { withdrawal: { declaredAt } }),
  ]) {
    expect(html).toContain('Widerruf ist am 13. Januar 2031 um 10:15 Uhr');
    expect(html).not.toContain('Vertrag widerrufen');
  }
});

test('the layout section follows the answer to the newest draft', () => {
  const draft = {
    id: '00000000-0000-4000-8000-000000000003',
    version: 2,
    width: 400,
    height: 600,
    note: '',
    preview: 'd'.repeat(64),
    state: 'open' as const,
    by: null,
    at: null,
    text: '',
  };
  const page = (
    value: Record<string, unknown>,
    extras: Parameters<typeof renderPortalPage>[3] = {},
  ) =>
    renderPortalPage(
      token,
      { ...content, layoutDraft: { ...draft, ...value } } as PortalContent,
      until,
      extras,
    );
  expect(page({})).toContain('Bitte prüfen Sie Namen');
  // Entered by hand: approved, without saying by whom.
  expect(page({ state: 'approved' })).toContain(
    'Freigegeben. Genau so wird gedruckt.',
  );
  expect(page({ state: 'changes', text: 'Fiktiv\nkleiner' })).toContain(
    'Fiktiv<br>kleiner',
  );
  const answer = {
    draftId: draft.id,
    decision: 'approved' as const,
    name: 'Erika Beispiel',
    text: '',
    at: '2031-01-13T09:15:00Z',
  };
  expect(page({}, { layout: answer })).toContain(
    'Freigegeben von Erika Beispiel',
  );
  // An answer to an older draft says nothing about this one.
  expect(page({}, { layout: { ...answer, draftId: 'other' } })).toContain(
    'Änderung wünschen',
  );
});

test('the mails name what was agreed, in the customer’s form of address', () => {
  const proof = {
    document: { kind: 'invoice' as const, number: 'SYN-1' },
    terms: { label: 'AGB', url: 'https://example.invalid/agb' },
    earlyStart: {
      requested: true,
      text: 'Sofort',
      agreement: { ...pdfOnly, body: 'Zeile eins\n\nZeile zwei' },
    },
    summary: {
      items: ['Fiktive Box'],
      grossMinor: 10000,
      taxed: true,
      date: '2031-06-14',
      place: 'Fiktivhalle',
    },
    withdrawalUrl: 'https://example.invalid/widerruf',
    signerName: 'Erika Beispiel',
    confirmedAt: '2031-01-12T10:00:00Z',
  };
  const informal = confirmationMail(proof, 'hash', true);
  expect(informal.subject).toMatch(/^Deine Buchung/);
  for (const text of [
    'Hallo Erika Beispiel,',
    'Termin: Samstag, 14. Juni 2031',
    'Ort: Fiktivhalle',
    'Leistung: Fiktive Box',
    'Zeile zwei',
    'Datei: Fiktiv.pdf',
    'Widerrufsbelehrung: https://example.invalid/widerruf',
  ])
    expect(informal.text).toContain(text);
  const refused = confirmationMail(
    {
      ...proof,
      summary: null,
      earlyStart: { ...proof.earlyStart, requested: false },
    },
    'hash',
  );
  expect(refused.text).not.toContain('Sofort');
  expect(refused.text).not.toContain('Zeile eins');
  const declaration = {
    name: 'Erika Beispiel',
    email: 'erika@example.invalid',
    number: 'SYN-1',
    declaredAt: '2031-01-13T09:15:00Z',
  };
  expect(withdrawalMail(declaration, '').text).toContain(
    'Wir melden uns dazu.',
  );
  expect(withdrawalMail(declaration, 'Fiktivbox').text).toContain(
    'Fiktivbox meldet sich dazu.',
  );
  expect(layoutMail(1, 'https://example.invalid', true).subject).toMatch(
    /^Dein /,
  );
});

// PORTAL-12: guests see who the photo booth came from, if the operator wants.
test('the guest gallery names the business only with a website', () => {
  const photos = {
    key: '',
    files: [
      {
        id: '00000000-0000-4000-8000-000000000009',
        name: 'fiktiv.jpg',
        mediaType: 'image/jpeg' as const,
        sizeBytes: 1,
        width: 1,
        height: 1,
      },
    ],
  };
  const gallery = { ...content, gallery: true as const, photos };
  expect(renderGalleryPage(token, gallery)).not.toContain('Fotobox von');
  const links = { review: '', website: 'https://example.invalid' };
  expect(renderGalleryPage(token, { ...gallery, links })).toContain(
    '>Fiktive Fotobox</a>',
  );
  expect(
    renderGalleryPage(token, { ...gallery, business: '', links }),
  ).toContain('>example.invalid</a>');
  expect(renderGalleryPage(token, gallery)).not.toContain('sichtbarkeit');
  // The customer's page: review and guest link, with and without its host.
  const own = {
    ...content,
    photos: {
      ...photos,
      files: photos.files.map((file) => ({
        ...file,
        name: '"fiktiv" & <co>.jpg',
      })),
    },
    galleryToken: token,
    links: { review: 'https://example.invalid/r', website: '' },
  };
  const formal = renderPortalPage(token, own, until, { galleryOnline: true });
  expect(formal).toContain('über Ihre Bewertung');
  expect(formal).toContain(
    'data-name="&quot;fiktiv&quot; &amp; &lt;co&gt;.jpg"',
  );
  expect(formal).not.toContain('QR-Code zeigen');
  const informal = renderPortalPage(token, { ...own, informal: true }, until, {
    galleryOnline: true,
    origin: 'https://example.invalid',
  });
  expect(informal).toContain('über deine Bewertung');
  expect(informal).toContain('QR-Code zeigen');
  expect(informal).toContain('Du bekommst hier einen neuen Link');
});

// PORTAL-13: open tasks first, settled things below, forms out of the way.
const invoice = (payment?: PortalContent['documents'][number]['payment']) => ({
  id: '00000000-0000-4000-8000-000000000005',
  kind: 'invoice' as const,
  number: 'RE-SYN-5',
  issuedAt: '2031-05-02T10:00:00Z',
  grossMinor: 59500,
  pdfHash: 'e'.repeat(64),
  ...(payment ? { payment } : {}),
});
test('what is to do stands on top and moves down once it is settled', () => {
  const order = (html: string, ...texts: string[]) => {
    const places = texts.map((text) => html.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  };
  const todo = renderPortalPage(
    token,
    {
      ...content,
      printLayout: true,
      bank: 'Fiktivbank\nIBAN DE00 0000',
      documents: [
        invoice({ openMinor: 29500, paid: false, dueDate: '2031-05-16' }),
      ],
    },
    until,
  );
  order(
    todo,
    'Das steht an',
    'Rechnung bezahlen',
    'Material für das Drucklayout senden',
    '<h2 id="documents-heading">',
    '<h2 id="event-heading">',
  );
  expect(todo).toMatch(/Offen: 295,00\s€, fällig am 16\.05\.2031/);
  expect(todo).toContain('Fiktivbank\nIBAN DE00 0000');
  expect(todo).toContain('Verwendungszweck: RE-SYN-5');
  // The material is wanted, other files can wait behind their heading.
  expect(todo.match(/<details class="card" open>/g)).toHaveLength(1);
  const settled = renderPortalPage(
    token,
    {
      ...content,
      documents: [invoice({ openMinor: 0, paid: true, dueDate: null })],
    },
    until,
  );
  order(settled, '<h2 id="event-heading">', '<h2 id="documents-heading">');
  expect(settled).toContain('Bezahlt');
  for (const text of ['Das steht an', 'Bankverbindung', 'card" open'])
    expect(settled).not.toContain(text);
  // A single task needs no list, and a failed sending keeps its form open.
  const failed = renderPortalPage(
    token,
    { ...content, documents: [invoice()] },
    until,
    { error: 'zu-gross' },
  );
  expect(failed).not.toContain('Das steht an');
  expect(failed).toContain('<details class="card" open>');
});
