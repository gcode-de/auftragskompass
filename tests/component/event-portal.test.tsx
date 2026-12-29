import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  EventPortal,
  type PortalView,
} from '../../apps/admin/src/EventPortal.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const url =
  'https://fictional-gateway.example.invalid/kundenportal/' + 'a'.repeat(43);
const invoice = {
  id: '00000000-0000-4000-8000-000000000301',
  kind: 'invoice' as const,
  number: 'RE-SYN-7',
  issuedAt: '2031-05-02T10:00:00.000Z',
  grossMinor: 59500,
  released: false,
};
const link = (published: boolean) => ({
  url,
  createdAt: '2031-05-01T10:00:00.000Z',
  expiresAt: '2031-09-12T22:00:00.000Z',
  published,
});

function server(initial: PortalView, fail?: number) {
  let view = initial;
  const calls: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (target: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET';
      const body = options?.body ? JSON.parse(String(options.body)) : undefined;
      calls.push({ method, url: target, body });
      if (method !== 'GET' && fail)
        return Response.json({ error: 'x' }, { status: fail });
      if (method === 'POST') view = { ...view, link: link(false) };
      if (method === 'DELETE') view = { ...view, link: null };
      if (method === 'PUT')
        view = {
          ...view,
          documents: view.documents.map((document) => ({
            ...document,
            released: body.released,
          })),
        };
      return Response.json(view);
    }),
  );
  return {
    calls,
    publish() {
      if (view.link)
        view = { ...view, link: { ...view.link, published: true } };
    },
  };
}

const show = (pollMs?: number) =>
  render(
    <EventPortal
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
      pollMs={pollMs}
    />,
  );

test('a link is created, shown with its state and copied', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const api = server({ link: null, documents: [invoice] });
  show(20);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Kundenlink erstellen' }),
  );
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Kundenlink erstellt.',
    ),
  );
  expect((screen.getByLabelText('Kundenlink') as HTMLInputElement).value).toBe(
    url,
  );
  expect(screen.getByText(/Wird übertragen … · gültig bis/)).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Vorschau' }).getAttribute('rel'),
  ).toBe('noopener noreferrer');
  expect(api.calls[1]).toMatchObject({
    method: 'POST',
    url: '/api/v1/events/event-1/portal',
  });
  // The page looks again until the worker has published the link.
  api.publish();
  expect(await screen.findByText(/Online · gültig bis/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Link kopieren' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
  expect(screen.getByRole('status').textContent).toContain('Link kopiert.');
});

test('documents are released one by one and a link can be renewed or blocked', async () => {
  const api = server({ link: link(true), documents: [invoice] });
  show();
  const box = await screen.findByRole('checkbox', {
    name: /Rechnung RE-SYN-7/,
  });
  expect(screen.getByText('595,00 €')).toBeTruthy();
  fireEvent.click(box);
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Rechnung RE-SYN-7 freigegeben.',
    ),
  );
  expect((box as HTMLInputElement).checked).toBe(true);
  expect(api.calls.at(-1)).toMatchObject({
    method: 'PUT',
    url: '/api/v1/events/event-1/portal/documents/' + invoice.id,
    body: { released: true },
  });
  fireEvent.click(screen.getByText('Link erneuern oder sperren'));
  fireEvent.click(screen.getByRole('button', { name: 'Link sperren' }));
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Kundenlink gesperrt.',
    ),
  );
  expect(screen.queryByLabelText('Kundenlink')).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Kundenlink erstellen' }),
  ).toBeTruthy();
});

test('failures are named honestly; without documents a hint stays', async () => {
  server({ link: null, documents: [] }, 503);
  show();
  expect(
    await screen.findByText(/Festgeschriebene Dokumente lassen sich hier/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Kundenlink erstellen' }));
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Adresse des öffentlichen Gateways fehlt',
    ),
  );
  cleanup();
  server({ link: link(true), documents: [invoice] }, 500);
  show();
  fireEvent.click(
    await screen.findByRole('checkbox', { name: /Rechnung RE-SYN-7/ }),
  );
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Freigabe nicht gespeichert.',
    ),
  );
  expect(
    (screen.getByRole('checkbox', { name: /Rechnung/ }) as HTMLInputElement)
      .checked,
  ).toBe(false);
});

test('an unreadable answer leaves only a short notice', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('nope', { status: 500 })),
  );
  show();
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Kundenportal nicht geladen.',
    ),
  );
});

test('customer files are listed as downloads; a note keeps its text', async () => {
  server({
    link: link(true),
    documents: [],
    uploads: [
      {
        id: '00000000-0000-4000-8000-000000000501',
        area: 'layout',
        fileName: 'logo <fictional>.png',
        note: 'Fictional gold lettering\nnames in script',
        sizeBytes: 5 * 1024 * 1024,
        receivedAt: '2031-05-03T08:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8000-000000000502',
        area: 'layout',
        fileName: null,
        note: 'Fictional wish only',
        sizeBytes: 0,
        receivedAt: '2031-05-02T08:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8000-000000000503',
        area: 'other',
        fileName: 'ablauf.txt',
        note: null,
        sizeBytes: 300,
        receivedAt: '2031-05-01T08:30:00.000Z',
      },
    ],
  });
  show();
  const list = await screen.findByRole('region', {
    name: 'Vom Kunden gesendet',
  });
  const file = screen.getByRole('link', { name: 'logo <fictional>.png' });
  expect(file.getAttribute('href')).toBe(
    '/api/v1/events/event-1/portal/uploads/00000000-0000-4000-8000-000000000501/file',
  );
  expect(file.hasAttribute('download')).toBe(true);
  expect(list.textContent).toContain('Drucklayout · 5 MB · 03.05.2031, 10:30');
  expect(list.textContent).toContain(
    'Fictional gold lettering\nnames in script',
  );
  expect(list.textContent).toContain('Nachricht zum Drucklayout');
  expect(list.textContent).toContain('1 KB · 01.05.2031, 10:30');
  expect(screen.getAllByRole('link', { name: /ablauf|logo/ })).toHaveLength(2);
});

const confirmation = (
  bookingState: 'booked' | 'already_booked' | 'needs_review',
  bookingProblem: string | null = null,
) => ({
  signerName: 'Fictional Customer',
  confirmedAt: '2031-05-04T08:30:00.000Z',
  kind: 'order_confirmation' as const,
  number: 'AB-SYN-3',
  proofHash: 'c'.repeat(64),
  bookingState,
  bookingProblem,
});

test('a document is offered for online booking and can be withdrawn', async () => {
  const offerDocument = {
    ...invoice,
    id: '00000000-0000-4000-8000-000000000302',
    kind: 'order_confirmation' as const,
    number: 'AB-SYN-3',
  };
  let view: PortalView = {
    link: link(true),
    documents: [invoice, offerDocument],
    booking: { request: null, confirmation: null },
  };
  const calls: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (target: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET';
      const body = options?.body ? JSON.parse(String(options.body)) : undefined;
      calls.push({ method, url: target, body });
      if (method === 'PUT')
        view = {
          ...view,
          booking: {
            request: {
              documentId: offerDocument.id,
              kind: 'order_confirmation',
              number: 'AB-SYN-3',
              requestedAt: '2031-05-03T08:30:00.000Z',
            },
            confirmation: null,
          },
        };
      if (method === 'DELETE')
        view = { ...view, booking: { request: null, confirmation: null } };
      return Response.json(view);
    }),
  );
  show();
  const select = (await screen.findByLabelText(
    'Zur Bestätigung anbieten',
  )) as HTMLSelectElement;
  expect(Array.from(select.options, (option) => option.textContent)).toEqual([
    'Dokument wählen',
    'Rechnung RE-SYN-7',
    'Auftragsbestätigung AB-SYN-3',
  ]);
  const offer = screen.getByRole('button', { name: 'Anbieten' });
  expect((offer as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(select, { target: { value: offerDocument.id } });
  fireEvent.click(offer);
  expect(
    await screen.findByText(
      'Wartet auf Bestätigung: Auftragsbestätigung AB-SYN-3',
    ),
  ).toBeTruthy();
  expect(calls.at(-1)).toEqual({
    method: 'PUT',
    url: '/api/v1/events/event-1/portal/booking',
    body: { documentId: offerDocument.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Zurückziehen' }));
  await screen.findByLabelText('Zur Bestätigung anbieten');
  expect(calls.at(-1)!.method).toBe('DELETE');
});

test('a confirmation names who, when, the outcome and the proof', async () => {
  server({
    link: link(true),
    documents: [],
    booking: {
      request: null,
      confirmation: confirmation('needs_review', 'resource_conflict'),
    },
  });
  show();
  const block = await screen.findByRole('region', { name: 'Online-Buchung' });
  expect(block.textContent).toContain(
    'Bestätigt von Fictional Customer am 04.05.2031, 10:30 (Auftragsbestätigung AB-SYN-3).',
  );
  expect(block.textContent).toContain(
    'Nicht automatisch gebucht: Eine Ressource ist zu dieser Zeit schon belegt. Bitte prüfen und von Hand buchen.',
  );
  expect(block.querySelector('code')!.getAttribute('title')).toBe(
    'c'.repeat(64),
  );
  cleanup();
  server({
    link: link(true),
    documents: [],
    booking: { request: null, confirmation: confirmation('booked') },
  });
  show();
  expect(
    await screen.findByText('Das Event wurde dabei auf Gebucht gesetzt.'),
  ).toBeTruthy();
  cleanup();
  server({
    link: link(true),
    documents: [],
    booking: {
      request: null,
      confirmation: confirmation('needs_review', 'something_new'),
    },
  });
  show();
  expect(
    (await screen.findByRole('region', { name: 'Online-Buchung' })).textContent,
  ).toContain('Die Buchung war nicht möglich.');
  cleanup();
  server({
    link: link(true),
    documents: [],
    booking: { request: null, confirmation: confirmation('already_booked') },
  });
  show();
  expect(
    await screen.findByText('Das Event war bereits gebucht.'),
  ).toBeTruthy();
});

// PORTAL-09/10: a voluntary consent that is missing, and a withdrawal.
test('a missing consent and a withdrawal are named', async () => {
  server({
    link: link(true),
    documents: [],
    booking: {
      request: null,
      confirmation: { ...confirmation('booked'), earlyStart: false },
      withdrawal: {
        name: 'Fictional Customer',
        email: 'fictional@example.invalid',
        declaredAt: '2031-05-06T08:30:00.000Z',
      },
    },
  });
  show();
  const block = await screen.findByRole('region', { name: 'Online-Buchung' });
  expect(block.textContent).toContain(
    'Dem sofortigen Beginn hat der Kunde nicht zugestimmt.',
  );
  expect(block.textContent).toContain(
    'Widerrufen von Fictional Customer (fictional@example.invalid) am 06.05.2031, 10:30.',
  );
});

// DESIGN-61 (Nr. 26): the audience comes first and names the content.
test('the portal row states its audience and its content', async () => {
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn(async () => {}) },
  });
  const api = server({ link: link(true), documents: [invoice] });
  show();
  expect(await screen.findByText('Für Auftraggeber')).toBeTruthy();
  expect(
    screen.getByText(/Eckdaten, freigegebene Dokumente und Online-Buchung/),
  ).toBeTruthy();
  expect(screen.getByText(/Online · gültig bis/)).toBeTruthy();
  expect(api.calls[0]).toMatchObject({ method: 'GET' });
});

// DESIGN-61 (Nr. 26): the preview comes before sharing, and copying stays
// out until the access is valid.
test('an unpublished link offers the preview but no copy', async () => {
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn(async () => {}) },
  });
  server({ link: link(false), documents: [invoice] });
  show();
  expect(
    await screen.findByText(/Wird übertragen … · gültig bis/),
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Vorschau' }).getAttribute('rel'),
  ).toBe('noopener noreferrer');
  expect(screen.queryByRole('button', { name: 'Link kopieren' })).toBeNull();
});
