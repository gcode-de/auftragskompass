import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EventAttention } from '../../apps/admin/src/EventAttention.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const id = '11111111-1111-4111-8111-111111111111';
const data = {
  event: {
    id,
    status: 'booked',
    eventDate: '2031-07-12',
    primaryContactId: 'c1',
    resources: { conflict: false, assigned: 0 },
  },
  openTasks: [],
} as unknown as Parameters<typeof EventAttention>[0]['data'];
const claim = (extra: object = {}) => ({
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'invoice',
  eventId: id,
  number: 'RE-2031-0007',
  state: 'final',
  issuedAt: '2031-07-05T10:00:00.000Z',
  issuedDate: '2031-07-05',
  eventName: 'Fictional wedding',
  grossMinor: 49000,
  pdfAvailable: true,
  dueDate: '2031-07-19',
  paymentState: 'none',
  openMinor: 49000,
  overdue: false,
  ...extra,
});
function show(rows: unknown, props: object = {}) {
  const fetcher = vi.fn<(url: string) => Promise<Response>>(async () =>
    Response.json(rows),
  );
  vi.stubGlobal('fetch', fetcher);
  const openPoint = vi.fn(),
    openFiles = vi.fn();
  const view = render(
    <EventAttention
      data={data}
      wide
      active
      revision={0}
      openPoint={openPoint}
      openFiles={openFiles}
      {...props}
    />,
  );
  return { fetcher, openPoint, openFiles, view };
}

test('the wide frame names the next step and the open invoice as links', async () => {
  const { fetcher, openPoint } = show([claim()]);
  const invoice = await screen.findByRole('link', { name: 'RE-2031-0007' });
  expect(invoice.getAttribute('href')).toBe(
    '/api/v1/documents/22222222-2222-4222-8222-222222222222/pdf',
  );
  expect(screen.getByText('490,00 €')).toBeTruthy();
  expect(screen.getByText(/fällig 19\.07\.2031/)).toBeTruthy();
  expect(String(fetcher.mock.calls[0]![0])).toBe(
    '/api/v1/documents?include=metadata&payment=open&eventId=' + id,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen prüfen' }));
  expect(openPoint).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'resource' }),
  );
});

test('the narrow frame says it in one short line', async () => {
  show([claim({ overdue: true })], { wide: false });
  expect(
    await screen.findByRole('link', { name: '490,00 € offen' }),
  ).toBeTruthy();
  expect(screen.queryByText('Offener Betrag')).toBeNull();
  expect(screen.getByText(/überfällig/)).toBeTruthy();
});

test('several invoices are summed and lead to the files', async () => {
  const { openFiles } = show([
    claim(),
    claim({ id: '33333333-3333-4333-8333-333333333333', openMinor: 1000 }),
  ]);
  fireEvent.click(await screen.findByRole('button', { name: '2 Rechnungen' }));
  expect(screen.getByText('500,00 €')).toBeTruthy();
  expect(openFiles).toHaveBeenCalledOnce();
});

test('an odd answer or a foreign invoice names no amount', async () => {
  const { fetcher, view } = show({ error: 'odd' });
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  expect(screen.queryByText('Offener Betrag')).toBeNull();
  view.unmount();
  show([claim({ eventId: '44444444-4444-4444-8444-444444444444' })]);
  await Promise.resolve();
  expect(screen.queryByText('Offener Betrag')).toBeNull();
});
