import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  EventPrintLayout,
  printLayoutReason,
  type PrintLayoutState,
} from '../../apps/admin/src/EventPrintLayout.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const source = {
  documentId: '00000000-0000-4000-8000-000000000401',
  kind: 'order_confirmation' as const,
  number: 'AB-SYN-1',
  products: ['Fictional Print Plus'],
};

test('the reason names the deciding document or the hand override', () => {
  const auto = (included: boolean, products: string[] = []) =>
    printLayoutReason({
      mode: 'auto',
      included,
      source: { ...source, products },
    });
  expect(auto(true, ['Fictional Print Plus'])).toBe(
    'Ja, laut Auftragsbestätigung AB-SYN-1: Fictional Print Plus.',
  );
  expect(auto(false)).toBe('Nein, laut Auftragsbestätigung AB-SYN-1.');
  expect(
    printLayoutReason({ mode: 'auto', included: false, source: null }),
  ).toContain('Noch offen');
  expect(printLayoutReason({ mode: 'yes', included: true, source: null })).toBe(
    'Ja, von Hand festgelegt.',
  );
  expect(printLayoutReason({ mode: 'no', included: false, source })).toBe(
    'Nein, von Hand festgelegt.',
  );
});

test('the switch saves a hand decision and reports a failure', async () => {
  let state: PrintLayoutState = { mode: 'auto', included: true, source };
  let fail = false;
  const calls: { method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET';
      const body = options?.body ? JSON.parse(String(options.body)) : undefined;
      calls.push({ method, body });
      if (method === 'PUT') {
        if (fail) return Response.json({ error: 'x' }, { status: 500 });
        state = { ...state, mode: body.mode, included: body.mode === 'yes' };
      }
      return Response.json(state);
    }),
  );
  render(
    <EventPrintLayout
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
  expect(
    await screen.findByText(
      'Ja, laut Auftragsbestätigung AB-SYN-1: Fictional Print Plus.',
    ),
  ).toBeTruthy();
  const select = screen.getByLabelText('Festlegung') as HTMLSelectElement;
  expect(select.value).toBe('auto');
  fireEvent.change(select, { target: { value: 'no' } });
  expect(await screen.findByText('Nein, von Hand festgelegt.')).toBeTruthy();
  expect(calls.at(-1)).toEqual({ method: 'PUT', body: { mode: 'no' } });
  fail = true;
  fireEvent.change(select, { target: { value: 'yes' } });
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      'Nicht gespeichert. Bitte erneut versuchen.',
    ),
  );
  expect(screen.getByText('Nein, von Hand festgelegt.')).toBeTruthy();
});

test('an unreadable answer leaves only a short notice', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('nope', { status: 500 })),
  );
  render(
    <EventPrintLayout
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      'Drucklayout nicht geladen.',
    ),
  );
});

// DESIGN-60 (Nr. 25): the release trail beside the PRINT-01 decision.
type ReleaseFile = {
  uploadId: string;
  fileName: string | null;
  note: string | null;
  receivedAt: string;
  version: number;
  approvedAt: string | null;
  approvedBy: string | null;
  deviceCheckedAt: string | null;
  deviceCheckedBy: string | null;
};
const file = (over: Partial<ReleaseFile> = {}): ReleaseFile => ({
  uploadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  fileName: 'layout-v2.pdf',
  note: null,
  receivedAt: '2031-07-03T10:00:00Z',
  version: 2,
  approvedAt: null,
  approvedBy: null,
  deviceCheckedAt: null,
  deviceCheckedBy: null,
  ...over,
});
function releasesFetcher(
  files: ReleaseFile[],
  puts: { url: string; body: unknown }[] = [],
) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/print-layout-files') && !init?.method)
      return Response.json(files);
    if (u.includes('/print-layout-files/') && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { checked?: boolean };
      puts.push({ url: u, body });
      const id = u.split('/print-layout-files/')[1]!.split('/')[0]!;
      const current = files.find((row) => row.uploadId === id)!;
      const saved = u.endsWith('/approval')
        ? {
            ...current,
            approvedAt: '2031-07-05T12:00:00Z',
            approvedBy: 'releases@example.invalid',
          }
        : body.checked
          ? {
              ...current,
              deviceCheckedAt: '2031-07-06T09:30:00Z',
              deviceCheckedBy: 'releases@example.invalid',
            }
          : { ...current, deviceCheckedAt: null, deviceCheckedBy: null };
      return Response.json(saved);
    }
    return Response.json({ mode: 'auto', included: true, source });
  });
}

test('the active file shows version, pending release and device state', async () => {
  vi.stubGlobal(
    'fetch',
    releasesFetcher([
      file(),
      file({
        uploadId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        fileName: 'layout-v1.pdf',
        version: 1,
        receivedAt: '2031-07-01T10:00:00Z',
        approvedAt: '2031-07-02T12:00:00Z',
        approvedBy: 'releases@example.invalid',
        deviceCheckedAt: '2031-07-02T14:00:00Z',
        deviceCheckedBy: 'releases@example.invalid',
      }),
    ]),
  );
  render(
    <EventPrintLayout
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
  // The newest file is the active one and carries no release of its own.
  expect(await screen.findByText(/layout-v2\.pdf/)).toBeTruthy();
  const active = document.querySelector('.print-layout-active-entry')!;
  expect(active.textContent).toContain('Version 2');
  expect(active.textContent).toContain('Freigabe ausstehend');
  expect(active.textContent).toContain('Nicht auf Gerät geprüft');
  // The history keeps the released and installed older version.
  const history = document.querySelector('.print-layout-history-entry')!;
  expect(history.textContent).toContain('Version 1');
  expect(history.textContent).toContain(
    'Freigegeben von releases@example.invalid am 02.07.2031, 14:00',
  );
  expect(history.textContent).toContain(
    'Auf Gerät geprüft am 02.07.2031, 16:00',
  );
  expect(screen.getByText('Verlauf (1)')).toBeTruthy();
});

test('a deliberate release records the actor under its own version', async () => {
  const puts: { url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', releasesFetcher([file()], puts));
  render(
    <EventPrintLayout
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Freigeben' }));
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]!.url).toBe(
    '/api/v1/events/event-1/print-layout-files/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/approval',
  );
  expect(puts[0]!.body).toEqual({});
  expect(
    await screen.findByText(
      'Freigegeben von releases@example.invalid am 05.07.2031, 14:00',
    ),
  ).toBeTruthy();
  // The release button is gone once the version carries its release.
  expect(screen.queryByRole('button', { name: 'Freigeben' })).toBeNull();
});

test('the device check toggles independently of the release', async () => {
  const puts: { url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', releasesFetcher([file()], puts));
  render(
    <EventPrintLayout
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Auf Gerät prüfen' }),
  );
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]!.url).toContain('/device-check');
  expect(puts[0]!.body).toEqual({ checked: true });
  expect(
    await screen.findByText('Auf Gerät geprüft am 06.07.2031, 11:30'),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Gerätestand zurücknehmen' }),
  );
  await waitFor(() => expect(puts).toHaveLength(2));
  expect(puts[1]!.body).toEqual({ checked: false });
  expect(await screen.findByText('Nicht auf Gerät geprüft')).toBeTruthy();
});

test('a failed update says so and keeps the row', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (
        String(url).includes('/print-layout-files/') &&
        init?.method === 'PUT'
      )
        return Response.json({ error: 'x' }, { status: 500 });
      return releasesFetcher([file()])(url, init);
    }),
  );
  render(
    <EventPrintLayout
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Freigeben' }));
  expect(
    await screen.findByText(
      'Aktualisierung fehlgeschlagen. Bitte erneut versuchen.',
    ),
  ).toBeTruthy();
  expect(screen.getByText('Freigabe ausstehend')).toBeTruthy();
});
