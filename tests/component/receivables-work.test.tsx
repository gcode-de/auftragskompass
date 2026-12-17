import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { FilesPanel } from '../../apps/admin/src/FilesPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const rows = Array.from({ length: 5 }, (_, i) => ({
  id: '00000000-0000-4000-8000-00000000000' + i,
  eventId: '11111111-1111-4111-8111-111111111111',
  kind: 'invoice',
  state: 'final',
  number: 'FIKTIV-' + i,
  issuedDate: '2031-05-01',
  issuedAt: '2031-05-01T10:00:00Z',
  eventName: 'Fiktives Fest',
  grossMinor: 10000,
  pdfAvailable: true,
  dueDate: '2031-05-10',
  paymentState: 'none',
  openMinor: 10000,
  overdue: true,
}));

test('works through the filtered invoices in order and returns to the same filters', async () => {
  window.history.replaceState(null, '', '/?df_payment=open&df_overdue=true');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url.includes('/mail/messages')
          ? []
          : url.includes('/receivables')
            ? {
                count: 5,
                openMinor: 50000,
                overdueCount: 5,
                overdueMinor: 50000,
              }
            : rows,
      ),
    ),
  );
  render(<FilesPanel documentsOnly csrfToken="fictional-session" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Forderungen bearbeiten' }),
  );
  const work = within(
    screen.getByRole('region', { name: 'Forderung bearbeiten' }),
  );
  expect(work.getByText('FIKTIV-0')).toBeTruthy();
  expect(work.getByText(/10.05.2031/)).toBeTruthy();
  for (let i = 1; i < 5; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Forderung' }));
    expect(work.getByText('FIKTIV-' + i)).toBeTruthy();
  }
  expect(
    (
      screen.getByRole('button', {
        name: 'Nächste Forderung',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Zur Dokumentliste' }));
  expect(window.location.search).toBe('?df_payment=open&df_overdue=true');
  await waitFor(() =>
    expect(
      screen.queryByRole('region', { name: 'Forderung bearbeiten' }),
    ).toBeNull(),
  );
});

test('shows planned and uncertain mail without offering another reminder', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json([
        {
          eventId: rows[0]!.eventId,
          direction: 'out',
          sendState: 'sent',
          subject: 'Fiktive Nachricht',
          createdAt: '2031-05-01T10:00:00Z',
          sentAt: '2031-05-01T11:00:00Z',
        },
        {
          eventId: rows[0]!.eventId,
          direction: 'out',
          sendState: 'scheduled',
          subject: 'Fiktiver Plan',
          createdAt: '2031-05-02T10:00:00Z',
          sentAt: null,
          scheduledFor: '2031-05-12T10:00:00Z',
        },
        {
          eventId: rows[0]!.eventId,
          direction: 'out',
          sendState: 'uncertain',
          subject: 'Fiktiv unklar',
          createdAt: '2031-05-03T10:00:00Z',
          sentAt: null,
        },
      ]),
    ),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  render(
    <ReceivablesWork
      initialRows={rows}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  expect(await screen.findByText(/Fiktive Nachricht/)).toBeTruthy();
  expect(screen.getByText(/Fiktiver Plan/)).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Mailzustellung unklar',
  );
  expect(
    screen.queryByRole('link', { name: /Dokument per Mail bereitstellen/ }),
  ).toBeNull();
  expect(
    screen.getByRole('link', { name: /Zahlung erfassen/ }).getAttribute('href'),
  ).toContain('workAction=payment');
});

test('refuses invalid events and failed mail reads without offering a reminder', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  const { rerender } = render(
    <ReceivablesWork
      initialRows={[{ ...rows[0]!, eventId: 'invalid' }]}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  expect(screen.getByText(/Kein gültiges Event/)).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  rerender(
    <ReceivablesWork
      initialRows={[rows[0]!]}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  expect(
    await screen.findByText(/Nachrichten konnten nicht geladen/),
  ).toBeTruthy();
  expect(
    screen.queryByRole('link', { name: /Dokument per Mail bereitstellen/ }),
  ).toBeNull();
});

test('removes actions when a refreshed invoice leaves the filtered page', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  render(
    <ReceivablesWork
      initialRows={rows}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  await screen.findByRole('link', { name: /Zahlung erfassen/ });
  fireEvent.focus(window);
  expect(await screen.findByText(/nicht mehr enthalten/)).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Zahlung erfassen/ })).toBeNull();
});

test('refreshes on return without changing the selected invoice or order', async () => {
  let refreshed = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/list')
        return Response.json(
          rows.map((r) => ({ ...r, openMinor: refreshed ? 5000 : 10000 })),
        );
      if (url.includes('/events/'))
        return Response.json({ event: { timeZone: 'Europe/Berlin' } });
      return Response.json([]);
    }),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  const props = {
    initialRows: rows,
    csrfToken: 'fictional',
    search: '?df_payment=open',
    listUrl: '/list',
    onClose: () => {},
  };
  const { rerender } = render(<ReceivablesWork {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Nächste Forderung' }));
  rerender(<ReceivablesWork {...props} active={false} />);
  refreshed = true;
  rerender(<ReceivablesWork {...props} active />);
  expect(await screen.findByText('50,00 €')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'FIKTIV-1' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Nächste Forderung' }));
  expect(screen.getByRole('heading', { name: 'FIKTIV-2' })).toBeTruthy();
});

test('shows uncertain payment checks and blocks conflicting actions', async () => {
  const payments = await import('../../apps/admin/src/payment-pending.js');
  const read = vi.spyOn(payments, 'readPendingPayment').mockResolvedValue({
    documentId: rows[0]!.id,
    requestId: 'fictional',
    date: '2031-05-01',
    amount: '10',
    method: 'cash',
    note: '',
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  render(
    <ReceivablesWork
      initialRows={rows}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  expect(await screen.findByText(/Zahlung ungeklärt/)).toBeTruthy();
  expect(screen.getByRole('link', { name: /Zahlung prüfen/ })).toBeTruthy();
  expect(
    screen.queryByRole('link', { name: /Korrektur vorbereiten/ }),
  ).toBeNull();
  read.mockResolvedValue({
    documentId: 'other',
    requestId: 'fictional',
    date: '2031-05-01',
    amount: '10',
    method: 'cash',
    note: '',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Nächste Forderung' }));
  expect(await screen.findByText(/Eine andere Zahlung/)).toBeTruthy();
  read.mockRejectedValue(Error('fictional'));
  fireEvent.click(screen.getByRole('button', { name: 'Nächste Forderung' }));
  expect(
    await screen.findByText(/Zahlungsprüfung nicht verfügbar/),
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Zahlung erfassen/ })).toBeNull();
  read.mockResolvedValue(null);
  fireEvent.click(screen.getByRole('button', { name: 'Stand erneut laden' }));
  expect(
    await screen.findByRole('link', { name: /Zahlung erfassen/ }),
  ).toBeTruthy();
  read.mockRestore();
});

test('rejects malformed mail, supports retry and reports refresh failures', async () => {
  let broken = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/list') return new Response(null, { status: 503 });
      if (url.includes('/events/'))
        return Response.json({ event: { timeZone: 'Invalid/Zone' } });
      return Response.json(
        broken
          ? [{ broken: true }]
          : [
              {
                eventId: rows[0]!.eventId,
                direction: 'in',
                sendState: 'none',
                subject: '',
                createdAt: '2031-05-01T10:00:00Z',
                sentAt: null,
              },
              {
                eventId: rows[0]!.eventId,
                direction: 'out',
                sendState: 'sending',
                subject: '',
                createdAt: '2031-05-02T10:00:00Z',
                sentAt: null,
              },
            ],
      );
    }),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  render(
    <ReceivablesWork
      initialRows={rows}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  expect(
    await screen.findByText(/Nachrichten konnten nicht geladen/),
  ).toBeTruthy();
  broken = false;
  fireEvent.click(screen.getByRole('button', { name: 'Stand erneut laden' }));
  expect(await screen.findByText(/Ohne Betreff · 01/)).toBeTruthy();
  expect(screen.getByText(/Versand läuft oder wartet/)).toBeTruthy();
  fireEvent.focus(window);
  expect(
    await screen.findByText(/Rechnungsstand konnte nicht aktualisiert/),
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Zahlung erfassen/ })).toBeNull();
});

test('opens the existing action in the same workspace and preserves document filters', async () => {
  window.history.replaceState(
    null,
    '',
    '/?df_payment=open&df_overdue=true#documents',
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  render(
    <ReceivablesWork
      initialRows={rows}
      csrfToken="fictional"
      search={window.location.search}
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  const payment = await screen.findByRole('link', { name: 'Zahlung erfassen' });
  expect(
    screen.getByRole('link', { name: 'Dokument per Mail bereitstellen' }),
  ).toBeTruthy();
  fireEvent.click(payment);
  expect(window.location.hash).toBe('#event-' + rows[0]!.eventId);
  expect(new URLSearchParams(window.location.search).get('df_payment')).toBe(
    'open',
  );
  expect(new URLSearchParams(window.location.search).get('workAction')).toBe(
    'payment',
  );
});

test('shows missing dates and invalid message timestamps without inventing a schedule', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/events/')) return Response.json(null);
      return Response.json([
        {
          eventId: rows[0]!.eventId,
          direction: 'out',
          sendState: 'scheduled',
          subject: '',
          createdAt: 'invalid',
          sentAt: null,
          scheduledFor: 'invalid',
        },
      ]);
    }),
  );
  const { ReceivablesWork } =
    await import('../../apps/admin/src/ReceivablesWork.js');
  render(
    <ReceivablesWork
      initialRows={[
        {
          ...rows[0]!,
          dueDate: null,
          overdue: false,
          number: null,
          eventName: null,
          pdfAvailable: false,
        },
      ]}
      csrfToken="fictional"
      search=""
      listUrl="/list"
      onClose={() => {}}
    />,
  );
  expect(
    screen.getByRole('heading', { name: 'Rechnung ohne Nummer' }),
  ).toBeTruthy();
  expect(screen.getByText('Keine Frist')).toBeTruthy();
  expect(await screen.findByText(/Versand läuft oder wartet/)).toBeTruthy();
  expect(
    screen.queryByRole('link', { name: /Dokument per Mail bereitstellen/ }),
  ).toBeNull();
});
