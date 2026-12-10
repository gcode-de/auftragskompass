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
  expect(screen.getByRole('link', { name: 'Öffnen' }).getAttribute('rel')).toBe(
    'noopener noreferrer',
  );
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
