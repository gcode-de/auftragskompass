import { webcrypto } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { amountInput } from '../../apps/admin/src/DocumentQuickActions.js';
import { writePendingPayment } from '../../apps/admin/src/payment-pending.js';
import { DocumentHits } from '../../apps/admin/src/DocumentHits.js';
import { FilesPanel } from '../../apps/admin/src/FilesPanel.js';
import {
  filesFilterQuery,
  updateUrlSearch,
} from '../../apps/admin/src/url-state.js';
import { localDay } from '../../apps/admin/src/Tasks.js';
import { clickLink } from '../helpers/click-link.js';
import {
  dateRanges,
  exactMinorUnits,
  fileKinds,
  fileStates,
  monthGroups,
} from '../../apps/admin/src/FilesPanel.js';

// UI-BKP-05: Dokumentart is a row choice and Status a segmented switch, so a
// filter is chosen by its button and read back from the pressed one.
const filterOptions = {
  Dokumentart: fileKinds,
  Status: fileStates,
} as const;
function filterButtons(group: keyof typeof filterOptions) {
  return within(screen.getByRole('group', { name: group })).getAllByRole(
    'button',
  );
}
function choose(group: keyof typeof filterOptions, value: string) {
  const index = filterOptions[group].findIndex(([code]) => code === value);
  fireEvent.click(filterButtons(group)[index]!);
}
function chosen(group: keyof typeof filterOptions) {
  const index = filterButtons(group).findIndex(
    (button) => button.getAttribute('aria-pressed') === 'true',
  );
  return filterOptions[group][index]![0];
}
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const draft = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'offer',
  templateId: '22222222-2222-4222-8222-222222222222',
  eventId: '33333333-3333-4333-8333-333333333333',
  contactId: null,
  number: null,
  state: 'draft',
  issuedAt: '2031-05-01T20:30:00.000Z',
  finalizedAt: null,
  netMinor: 0,
  taxMinor: 0,
  grossMinor: 0,
  version: 1,
  eventName: 'Fictional Wedding',
  issuedDate: '2031-05-01',
  pdfAvailable: false,
  // BKP019.e: the index carries the derived payment facts. An offer is no claim,
  // so all four are honestly `null` instead of a derived zero or "offen".
  dueDate: null,
  paymentState: null,
  openMinor: null,
  overdue: null,
};
const finalRow = {
  ...draft,
  id: '44444444-4444-4444-8444-444444444444',
  kind: 'invoice',
  number: 'RE-2031-0001',
  state: 'final',
  finalizedAt: '2031-05-02T10:00:00.000Z',
  issuedAt: '2031-05-02T10:00:00.000Z',
  issuedDate: '2031-05-02',
  netMinor: 123456,
  taxMinor: 0,
  grossMinor: 123456,
  pdfAvailable: true,
  // A finalized invoice is a claim: open, due on 16 May, not late yet.
  dueDate: '2031-05-16',
  paymentState: 'none',
  openMinor: 123456,
  overdue: false,
};
const orphan = {
  ...draft,
  id: '55555555-5555-4555-8555-555555555555',
  eventId: null,
  eventName: null,
};
const malformedEvent = {
  ...draft,
  id: '66666666-6666-4666-8666-666666666666',
  eventId: 'not-an-id',
  eventName: 'Fictional But Unreachable',
};

function pageFetcher(pages: Record<string, unknown[]>) {
  return vi.fn(async (url: string) => {
    const body = pages[url] ?? pages['*'] ?? [];
    return Response.json(body);
  });
}
const listUrl = (query = '') =>
  '/api/v1/documents?include=metadata&limit=26&offset=0' + query;

// UI-01: below the measured 1280 px breakpoint the panel offers one compact
// access and a modal sheet. jsdom has neither a viewport preference nor a
// dialog implementation, so the frame is stubbed here exactly like the event
// filter tests do.
function mobileLayout() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}
function shimDialog() {
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement,
  ) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
  });
}
function sheet() {
  return document.querySelector<HTMLDialogElement>(
    'dialog.files-filter-drawer',
  )!;
}

// QW4: the receivables sum is its own request beside every list load; the
// list assertions below look at the list requests only.
const receivablesUrl = '/api/v1/documents/receivables';
function urlsOf(fetcher: { mock: { calls: unknown[][] } }) {
  return fetcher.mock.calls
    .map((call) => String(call[0]))
    .filter((url) => url !== receivablesUrl);
}

test('the panel asks the server for the whole filtered result, never a client-filtered page', async () => {
  window.history.replaceState(null, '', '/?q=keep');
  const fetcher = pageFetcher({
    '*': [draft, finalRow, orphan, malformedEvent],
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByRole('region', { name: 'Dateien' });
  await waitFor(() => expect(fetcher).toHaveBeenCalled());
  // The page title belongs to the parent shell, so the panel adds none: no
  // second level-one heading and no duplicate visible "Dateien" label.
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  expect(urlsOf(fetcher)).toEqual([listUrl()]);

  choose('Dokumentart', 'invoice');
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&kind=invoice')),
  );
  choose('Status', 'final');
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&kind=invoice&state=final')),
  );
  fireEvent.change(screen.getByLabelText('Von'), {
    target: { value: '2031-05-01' },
  });
  fireEvent.change(screen.getByLabelText('Bis'), {
    target: { value: '2031-05-31' },
  });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      listUrl('&kind=invoice&state=final&from=2031-05-01&to=2031-05-31'),
    ),
  );
  // The unrelated global search parameter stays untouched.
  expect(new URLSearchParams(window.location.search).get('q')).toBe('keep');
  expect(filesFilterQuery('?q=keep')).toBe('');
  window.history.replaceState(
    null,
    '',
    '/?q=keep&df_kind=invoice&df_state=draft&df_from=2031-05-01&other=1',
  );
  expect(filesFilterQuery(window.location.search)).toBe(
    '?kind=invoice&state=draft&from=2031-05-01',
  );
});

test('filter changes reset pagination atomically and the extra row only means hasMore', async () => {
  let requests = 0;
  const fetcher = vi.fn(async (url: string) => {
    if (url === receivablesUrl) return new Response(null, { status: 503 });
    requests++;
    // First page reports a 26th row: there is more. The second page is short.
    return Response.json(
      requests === 1
        ? [...Array(26)].map((_, i) => ({ ...draft, id: `row-${i}` }))
        : [{ ...draft, id: 'tail' }],
    );
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByRole('button', { name: 'Nächste Seite' });
  // No invented total anywhere.
  expect(screen.queryByText(/von \d+ Dokumenten/i)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Nächste Seite' }));
  await waitFor(() =>
    expect(urlsOf(fetcher as never).at(-1)).toBe(
      '/api/v1/documents?include=metadata&limit=26&offset=25',
    ),
  );
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Nächste Seite',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true),
  );
  choose('Status', 'draft');
  await waitFor(() =>
    expect(urlsOf(fetcher as never).at(-1)).toBe(
      '/api/v1/documents?include=metadata&limit=26&offset=0&state=draft',
    ),
  );
});

test('document search is persisted under df_q, resets the page and leaves global q alone', async () => {
  window.history.replaceState(
    null,
    '',
    '/?q=global&df_q=invoice&df_page=2&other=keep',
  );
  const fetcher = pageFetcher({ '*': [finalRow] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const input = await screen.findByRole('searchbox', {
    name: 'Dokumente durchsuchen',
  });
  expect((input as HTMLInputElement).value).toBe('invoice');
  await waitFor(() =>
    expect(urlsOf(fetcher)[0]).toBe(
      listUrl('&q=invoice').replace('offset=0', 'offset=50'),
    ),
  );
  fireEvent.change(input, { target: { value: '  RE-2031  ' } });
  expect((input as HTMLInputElement).value).toBe('  RE-2031  ');
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&q=RE-2031')),
  );
  expect(new URLSearchParams(window.location.search).get('df_q')).toBe(
    '  RE-2031  ',
  );
  expect(new URLSearchParams(window.location.search).get('df_page')).toBeNull();
  expect(new URLSearchParams(window.location.search).get('q')).toBe('global');
  expect(new URLSearchParams(window.location.search).get('other')).toBe('keep');
  fireEvent.change(input, { target: { value: 'Max ' } });
  expect((input as HTMLInputElement).value).toBe('Max ');
  await waitFor(() => expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&q=Max')));
  fireEvent.change(input, { target: { value: 'Max Muster' } });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&q=Max+Muster')),
  );
  expect(new URLSearchParams(window.location.search).get('df_q')).toBe(
    'Max Muster',
  );
});

// DESIGN-109: the search stands beside the filter access and applies at once.
test('the narrow search applies while typing and survives the sheet', async () => {
  mobileLayout();
  shimDialog();
  window.history.replaceState(null, '', '/?df_q=old&df_page=1');
  const fetcher = pageFetcher({ '*': [finalRow] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByRole('rowheader', { name: 'Rechnung RE-2031-0001' });
  const input = screen.getByRole('searchbox', {
    name: 'Dokumente durchsuchen',
  }) as HTMLInputElement;
  expect(input.value).toBe('old');
  fireEvent.change(input, { target: { value: 'customer' } });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&q=customer')),
  );
  expect(new URLSearchParams(window.location.search).get('df_page')).toBeNull();
  // The sheet carries no second search, and its reset keeps the typed one.
  fireEvent.click(screen.getByRole('button', { name: /Filter,/ }));
  expect(within(sheet()).queryByRole('searchbox')).toBeNull();
  choose('Status', 'draft');
  fireEvent.click(
    within(sheet()).getByRole('button', { name: 'Filter zurücksetzen' }),
  );
  fireEvent.click(
    within(sheet()).getByRole('button', { name: 'Ergebnisse anzeigen' }),
  );
  expect(window.location.search).toBe('?df_q=customer');
});

test('documents stand under their month and ranges set both days at once', async () => {
  expect(
    monthGroups([
      { issuedDate: '2031-05-02' },
      { issuedDate: '2031-05-01' },
      { issuedDate: '2031-04-30' },
    ]).map((group) => [group.month, group.rows.length]),
  ).toEqual([
    ['2031-05', 2],
    ['2031-04', 1],
  ]);
  expect(dateRanges('2031-01-31')).toEqual([
    ['Dieser Monat', '2031-01-01', '2031-01-31'],
    ['Letzter Monat', '2030-12-01', '2030-12-31'],
    ['Dieses Jahr', '2031-01-01', '2031-12-31'],
  ]);
  expect(dateRanges('2032-03-05')[1]).toEqual([
    'Letzter Monat',
    '2032-02-01',
    '2032-02-29',
  ]);
  const fetcher = pageFetcher({ '*': [finalRow] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  expect(
    await screen.findByRole('rowheader', { name: 'Mai 2031' }),
  ).toBeTruthy();
  const [, from, to] = dateRanges(localDay(new Date()))[0]!;
  const range = screen.getByRole('button', { name: 'Dieser Monat' });
  fireEvent.click(range);
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl(`&from=${from}&to=${to}`)),
  );
  expect(range.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(range);
  await waitFor(() => expect(urlsOf(fetcher).at(-1)).toBe(listUrl()));
});

test('rows show honest metadata, a real PDF link only when eligible and a native event link', async () => {
  const fetcher = pageFetcher({
    '*': [draft, finalRow, orphan, malformedEvent],
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const rows = await screen.findAllByRole('row');
  // Header, the month and four records.
  expect(rows).toHaveLength(6);
  const draftRow = screen
    .getAllByText('Angebot · Entwurf')
    .map((node) => node.closest('tr')!)
    .find((tr) =>
      within(tr).queryByRole('link', { name: 'Fictional Wedding' }),
    )!;
  expect(within(draftRow).getByText('01.05.2031')).toBeTruthy();
  expect(within(draftRow).getByText('0,00 €')).toBeTruthy();
  // A draft offers no PDF and links to its real event instead.
  // The row actions sit in a closed native popover, which jsdom hides from
  // the accessibility tree; the opening itself is covered in the browser.
  expect(
    within(draftRow).queryByRole('link', { name: /PDF/, hidden: true }),
  ).toBeNull();
  const eventLink = within(draftRow).getByRole('link', {
    name: 'Fictional Wedding',
  });
  // The target clears the Event filter namespace so the details really open.
  expect(eventLink.getAttribute('href')).toBe(
    '/#event-33333333-3333-4333-8333-333333333333',
  );
  const finalRowElement = screen
    .getByRole('rowheader', { name: 'Rechnung RE-2031-0001' })
    .closest('tr')!;
  const pdf = within(finalRowElement).getByRole('link', {
    name: 'Rechnung RE-2031-0001 als PDF öffnen',
    hidden: true,
  });
  expect(pdf.getAttribute('href')).toBe(
    '/api/v1/documents/44444444-4444-4444-8444-444444444444/pdf',
  );
  expect(pdf.getAttribute('rel')).toBe('noreferrer');
  expect(pdf.getAttribute('target')).toBe('_blank');
  expect(within(finalRowElement).getByText('1.234,56 €')).toBeTruthy();
  // A malformed event id never becomes a link.
  expect(
    screen.queryByRole('link', { name: 'Fictional But Unreachable' }),
  ).toBeNull();
  // An unlinked document names the absence instead of inventing an event.
  expect(screen.getAllByText('Kein Event')).toHaveLength(2);
  // Nothing downloaded the PDF while listing.
  expect(urlsOf(fetcher).every((url) => !url.endsWith('/pdf'))).toBe(true);
});

// DOCS-01: the customer, the accepted offer and the event type, like Bookitup.
test('rows name the customer, an accepted offer and the event type', async () => {
  vi.stubGlobal(
    'fetch',
    pageFetcher({
      '*': [
        {
          ...draft,
          state: 'final',
          number: 'AN-2031-0001',
          offerStatus: 'accepted',
          contactName: 'Fictional Customer',
          eventTypeName: 'Fictional Type',
        },
        finalRow,
      ],
    }),
  );
  render(<FilesPanel />);
  const offer = (
    await screen.findByRole('rowheader', { name: 'Angebot AN-2031-0001' })
  ).closest('tr')!;
  expect(within(offer).getByText('Fictional Customer')).toBeTruthy();
  expect(within(offer).getByText('Angenommen')).toBeTruthy();
  expect(
    within(offer).getByRole('link', {
      name: 'Fictional Type · Fictional Wedding',
    }),
  ).toBeTruthy();
  // An older answer without the new facts shows the bare name only.
  const invoice = screen
    .getByRole('rowheader', { name: 'Rechnung RE-2031-0001' })
    .closest('tr')!;
  expect(within(invoice).queryByText('Angenommen')).toBeNull();
  expect(
    within(invoice).getByRole('link', { name: 'Fictional Wedding' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('columnheader', { name: 'Kunde und Event' }),
  ).toBeTruthy();
});

test('a failed request keeps the last good rows and reports the applied filter state', async () => {
  let fail = false;
  const fetcher = vi.fn(async () =>
    fail ? new Response(null, { status: 503 }) : Response.json([draft]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByText('Angebot · Entwurf');
  fail = true;
  choose('Status', 'final');
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('letzte Stand');
  // The old row stays visible, but the controls show the requested filter.
  expect(screen.getAllByText('Angebot · Entwurf').length).toBeGreaterThan(0);
  expect(chosen('Status')).toBe('final');
  fail = false;
  fetcher.mockImplementation(async () => Response.json([]));
  fireEvent.click(screen.getByRole('button', { name: 'Dateien erneut laden' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(await screen.findByText(/Keine Dokumente/)).toBeTruthy();
});

test('the documents area describes a failed request and retry as documents', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 503 })),
  );
  render(<FilesPanel documentsOnly />);
  const area = screen.getByRole('region', { name: 'Dokumente' });
  expect(within(area).getByText(/Neue Angebote.*Event.*Dateien/)).toBeTruthy();
  expect(
    within(area)
      .getByRole('link', { name: 'Zur Eventübersicht' })
      .getAttribute('href'),
  ).toBe('#events');
  expect(
    within(area).getByRole('complementary', { name: 'Dokumentfilter' }),
  ).toBeTruthy();
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Dokumente konnten nicht geladen werden.',
  );
  expect(
    screen.getByRole('button', { name: 'Dokumente erneut laden' }),
  ).toBeTruthy();
});

test('an empty result is distinguished from an error and the reset only clears its own filters', async () => {
  window.history.replaceState(
    null,
    '',
    '/?q=keep&df_kind=invoice&df_state=final&df_from=2031-05-01&df_page=3',
  );
  const fetcher = pageFetcher({ '*': [] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  expect(await screen.findByText(/Keine Dokumente/)).toBeTruthy();
  // df_page=3 is the fourth page: 3 × 25 = 75, never a guessed total.
  expect(urlsOf(fetcher)[0]).toBe(
    '/api/v1/documents?include=metadata&limit=26&offset=75&kind=invoice&state=final&from=2031-05-01',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      '/api/v1/documents?include=metadata&limit=26&offset=0',
    ),
  );
  expect(window.location.search).toBe('?q=keep');
});

test('a slow older response never overwrites a newer one', async () => {
  const resolvers: ((rows: unknown[]) => void)[] = [];
  const fetcher = vi.fn((url: string) =>
    url === receivablesUrl
      ? Promise.resolve(new Response(null, { status: 503 }))
      : new Promise<Response>((resolve) => {
          resolvers.push((rows) => resolve(Response.json(rows)));
        }),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await waitFor(() => expect(resolvers).toHaveLength(1));
  choose('Status', 'final');
  await waitFor(() => expect(resolvers).toHaveLength(2));
  await act(async () => resolvers[1]!([finalRow]));
  await screen.findByRole('rowheader', { name: 'Rechnung RE-2031-0001' });
  await act(async () => resolvers[0]!([draft]));
  expect(
    screen.getByRole('rowheader', { name: 'Rechnung RE-2031-0001' }),
  ).toBeTruthy();
  expect(screen.queryByText('Angebot · Entwurf')).toBeNull();
});

test('returning to the tab refreshes once and hidden panels do not request repeatedly', async () => {
  const fetcher = pageFetcher({ '*': [draft] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByText('Angebot · Entwurf');
  const before = urlsOf(fetcher).length;
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await waitFor(() => expect(urlsOf(fetcher).length).toBe(before + 1));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  // The same transition does not trigger a second request.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(urlsOf(fetcher).length).toBe(before + 1);
});

test('filter and pager actions are quiet, named and reachable by keyboard', async () => {
  const fetcher = pageFetcher({
    '*': [...Array(26)].map((_, index) => ({ ...draft, id: `row-${index}` })),
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const next = await screen.findByRole('button', { name: 'Nächste Seite' });
  // Without a filter there is nothing to reset.
  expect(
    screen.queryByRole('button', { name: 'Filter zurücksetzen' }),
  ).toBeNull();
  expect(next.getAttribute('title')).toBe('Nächste Seite');
  next.focus();
  expect(document.activeElement).toBe(next);
  fireEvent.keyDown(next, { key: 'Enter' });
  expect(document.activeElement).toBe(next);
  // A button is activated by Enter natively; jsdom needs the click it implies.
  next.focus();
  fireEvent.click(next);
  await waitFor(() => expect(urlsOf(fetcher).at(-1)).toContain('offset=25'));
  // First page is not offered while already on it.
  expect(screen.getByRole('button', { name: 'Vorherige Seite' })).toBeTruthy();
});

test('minor units are formatted exactly, including the largest safe value', () => {
  expect(exactMinorUnits(0)).toBe('0,00');
  expect(exactMinorUnits(1)).toBe('0,01');
  expect(exactMinorUnits(999)).toBe('9,99');
  expect(exactMinorUnits(123456)).toBe('1.234,56');
  expect(exactMinorUnits(19900)).toBe('199,00');
  // Dividing by 100 first would print ,90 here: the formatter must not.
  expect(exactMinorUnits(9007199254740991)).toBe('90.071.992.547.409,91');
  for (const invalid of [-1, 1.5, Number.NaN, Number.MAX_VALUE])
    expect(exactMinorUnits(invalid)).toBeNull();
});

test('a namespaced URL write never deletes global search or event filters', () => {
  window.history.replaceState(
    null,
    '',
    '/?q=keep&from=2031-05-01&status=option&df_kind=invoice&df_page=2',
  );
  // An attempted off-namespace write is ignored instead of applied.
  updateUrlSearch({ q: 'new', df_page: '', df_kind: '' }, undefined, [
    'df_kind',
    'df_state',
    'df_from',
    'df_to',
    'df_page',
  ]);
  expect(window.location.search).toBe('?q=keep&from=2031-05-01&status=option');
  // Without the guard the established behaviour stays: the value is written.
  updateUrlSearch({ q: 'changed' });
  expect(new URLSearchParams(window.location.search).get('q')).toBe('changed');
});

test('an invalid row shape is an honest failure instead of a broken table', async () => {
  for (const broken of [
    [{ ...draft, kind: 'constructor' }],
    [{ ...draft, state: 'toString' }],
    [{ ...draft, issuedDate: undefined }],
    [{ ...draft, grossMinor: 1.5 }],
    [{ ...draft, grossMinor: -5 }],
    [{ ...draft, pdfAvailable: 'yes' }],
    { notAnArray: true },
  ]) {
    const fetcher = vi.fn(async () => Response.json(broken));
    vi.stubGlobal('fetch', fetcher);
    render(<FilesPanel />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    cleanup();
  }
});

test('a withdrawn document without a number is never labelled as a draft', async () => {
  const fetcher = pageFetcher({
    '*': [{ ...draft, state: 'withdrawn', number: null }],
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const row = (await screen.findByText('Angebot · Zurückgezogen')).closest(
    'tr',
  )!;
  expect(within(row).getByText('Zurückgezogen')).toBeTruthy();
  expect(within(row).queryByText(/Entwurf/)).toBeNull();
  expect(within(row).getByText('Keine PDF')).toBeTruthy();
});

test('an invalid event id never becomes a link anywhere in the table', async () => {
  const fetcher = pageFetcher({
    '*': [
      { ...draft, eventId: 'null' },
      { ...draft, id: 'second', eventId: 'undefined' },
      {
        ...draft,
        id: 'third',
        eventId: '55555555-5555-0555-8555-555555555555',
      },
    ],
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findAllByText('Kein Event');
  const html = document.body.innerHTML;
  expect(html).not.toContain('#event-null');
  expect(html).not.toContain('#event-undefined');
  // A v0-style uuid is not a v1-v8 id and must not be turned into a route.
  expect(html).not.toContain('55555555-5555-0555-8555-555555555555');
});

test('returning focus during a running request does not start a second load', async () => {
  let resolveFirst: ((rows: unknown[]) => void) | undefined;
  const fetcher = vi.fn((url: string) =>
    url === receivablesUrl
      ? Promise.resolve(new Response(null, { status: 503 }))
      : new Promise<Response>((resolve) => {
          resolveFirst = (rows) => resolve(Response.json(rows));
        }),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await waitFor(() => expect(urlsOf(fetcher)).toHaveLength(1));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  // The busy guard swallows the return while the first GET is still open.
  expect(urlsOf(fetcher)).toHaveLength(1);
  await act(async () => resolveFirst!([draft]));
  await screen.findByText('Angebot · Entwurf');
  // Every list request is a plain GET on the metadata route.
  for (const url of urlsOf(fetcher))
    expect(url).toMatch(/^\/api\/v1\/documents\?include=metadata&/);
});

test('the pager disables the previous action on the first page', async () => {
  const fetcher = pageFetcher({
    '*': [...Array(26)].map((_, index) => ({ ...draft, id: `row-${index}` })),
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const previous = await screen.findByRole('button', {
    name: 'Vorherige Seite',
  });
  expect((previous as HTMLButtonElement).disabled).toBe(true);
  expect(
    (screen.getByRole('button', { name: 'Nächste Seite' }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
});

test('one page of documents shows no pager', async () => {
  vi.stubGlobal('fetch', pageFetcher({ '*': [draft] }));
  render(<FilesPanel />);
  await screen.findByText('Angebot · Entwurf');
  expect(screen.queryByRole('button', { name: 'Nächste Seite' })).toBeNull();
});

test('an event link clears only the Event filter namespace and keeps file state', async () => {
  window.history.replaceState(
    null,
    '',
    '/?q=keep&from=2031-05-01&to=2031-05-31&status=option&eventTypeId=abc&undated=1&df_kind=invoice&other=1#files',
  );
  const fetcher = pageFetcher({ '*': [draft] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const link = await screen.findByRole('link', {
    name: 'Fictional Wedding',
  });
  const target = new URL(link.getAttribute('href')!, window.location.origin);
  // Event filters are gone, so the details can actually open on that row.
  for (const key of ['q', 'from', 'to', 'status', 'eventTypeId', 'undated'])
    expect(target.searchParams.get(key), key).toBeNull();
  // Dateien filters and unrelated state survive the trip.
  expect(target.searchParams.get('df_kind')).toBe('invoice');
  expect(target.searchParams.get('other')).toBe('1');
  expect(target.hash).toBe('#event-33333333-3333-4333-8333-333333333333');
  // A plain left click is a real navigation, so the element stays a native
  // link and nothing here intercepts it.
  expect(clickLink(link)).toBe(false);
  expect(window.location.hash).toBe('#files');
});

// BKP019.e: the file index filters by payment state and due day. The server does
// the filtering - the panel only writes the four `df_*` deep-link keys and reads
// one page of the already narrowed result.
const partialInvoice = {
  ...finalRow,
  id: '99999999-9999-4999-8999-999999999999',
  number: 'RE-2031-0002',
  paymentState: 'partial',
  openMinor: 100000,
  overdue: true,
};
const paidInvoice = {
  ...finalRow,
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  number: 'RE-2031-0003',
  paymentState: 'paid',
  openMinor: 0,
};

test('the payment and due filters travel to the server and never filter in the panel', async () => {
  const fetcher = pageFetcher({
    '*': [draft, finalRow, partialInvoice, paidInvoice],
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByText('Angebot · Entwurf');
  fireEvent.change(screen.getByLabelText('Zahlungsstand'), {
    target: { value: 'partial' },
  });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&payment=partial')),
  );
  fireEvent.change(screen.getByLabelText('Überfällig'), {
    target: { value: 'true' },
  });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      listUrl('&overdue=true&payment=partial'),
    ),
  );
  fireEvent.change(screen.getByLabelText('Fällig von'), {
    target: { value: '2031-05-01' },
  });
  fireEvent.change(screen.getByLabelText('Fällig bis'), {
    target: { value: '2031-05-31' },
  });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      listUrl(
        '&due_from=2031-05-01&due_to=2031-05-31&overdue=true&payment=partial',
      ),
    ),
  );
  // Every page is still exactly one metadata request with the 26th row.
  expect(
    new URL(
      fetcher.mock.calls.at(-1)![0] as string,
      'http://localhost',
    ).searchParams.get('limit'),
  ).toBe('26');
  // The issued-day window stays its own axis: `Von`/`Bis` never write a due day.
  fireEvent.change(screen.getByLabelText('Von'), {
    target: { value: '2031-05-01' },
  });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      listUrl(
        '&from=2031-05-01&due_from=2031-05-01&due_to=2031-05-31&overdue=true&payment=partial',
      ),
    ),
  );
  expect(urlsOf(fetcher).at(-1)).not.toContain('valid_until');
});

test('a payment filter change returns to the first page and keeps unrelated state', async () => {
  window.history.replaceState(null, '', '/?q=keep&df_payment=paid&df_page=2');
  const fetcher = pageFetcher({ '*': [finalRow] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByRole('rowheader', { name: 'Rechnung RE-2031-0001' });
  expect(urlsOf(fetcher)[0]).toBe(
    '/api/v1/documents?include=metadata&limit=26&offset=50&payment=paid',
  );
  fireEvent.change(screen.getByLabelText('Zahlungsstand'), {
    target: { value: 'none' },
  });
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      '/api/v1/documents?include=metadata&limit=26&offset=0&payment=none',
    ),
  );
  expect(new URLSearchParams(window.location.search).get('q')).toBe('keep');
  expect(new URLSearchParams(window.location.search).get('df_page')).toBeNull();
});

test('an invalid or unknown deep-link value is dropped instead of sent', async () => {
  window.history.replaceState(
    null,
    '',
    '/?df_payment=bogus&df_overdue=1&df_due_from=2031-13-01&df_due_to=2031-05-31',
  );
  const fetcher = pageFetcher({ '*': [] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  expect(await screen.findByText(/Keine Dokumente/)).toBeTruthy();
  expect(urlsOf(fetcher)[0]).toBe(listUrl('&due_to=2031-05-31'));
  // The form shows the honest, empty value for the refused keys.
  expect(
    (screen.getByLabelText('Zahlungsstand') as HTMLSelectElement).value,
  ).toBe('');
  expect((screen.getByLabelText('Fällig von') as HTMLInputElement).value).toBe(
    '',
  );
});

test('the reset clears the payment filters and leaves global search alone', async () => {
  window.history.replaceState(
    null,
    '',
    '/?q=keep&df_payment=partial&df_overdue=true&df_due_from=2031-05-01&df_due_to=2031-05-31&df_page=1',
  );
  const fetcher = pageFetcher({ '*': [partialInvoice] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByRole('rowheader', { name: 'Rechnung RE-2031-0002' });
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      '/api/v1/documents?include=metadata&limit=26&offset=0',
    ),
  );
  expect(window.location.search).toBe('?q=keep');
});

test('a row shows its due day, the payment state and a late badge only when late', async () => {
  const fetcher = pageFetcher({
    '*': [draft, finalRow, partialInvoice, paidInvoice],
  });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const rows = await screen.findAllByRole('row');
  // Header, the month and four records.
  expect(rows).toHaveLength(6);
  const rowOf = (number: string) =>
    screen.getByRole('rowheader', { name: number }).closest('tr')!;
  const open = rowOf('Rechnung RE-2031-0001');
  expect(within(open).getByText('16.05.2031')).toBeTruthy();
  expect(within(open).getByText('Offen')).toBeTruthy();
  // Not late: the due day has its own badge, and a false value prints none.
  expect(within(open).queryByText('Überfällig')).toBeNull();
  const partial = rowOf('Rechnung RE-2031-0002');
  expect(within(partial).getByText('Teilweise bezahlt')).toBeTruthy();
  expect(within(partial).getByText('Überfällig')).toBeTruthy();
  expect(
    within(partial).getByText('Überfällig').getAttribute('data-tone'),
  ).toBe('late');
  // What is left stands below the total once a part arrived.
  expect(within(partial).getByText(/€ offen$/)).toBeTruthy();
  // The day only says since when; "Fällig" does not repeat the state.
  expect(within(partial).queryByText(/Fällig/)).toBeNull();
  const paid = rowOf('Rechnung RE-2031-0003');
  expect(within(paid).getByText('Bezahlt')).toBeTruthy();
  expect(within(paid).queryByText('Überfällig')).toBeNull();
  // An offer is no claim: no payment state, no due day and never an invented one.
  const offer = screen.getByText('Angebot · Entwurf').closest('tr')!;
  expect(within(offer).queryByText(/Offen|Bezahlt|Überfällig/)).toBeNull();
  expect(offer.querySelector('.files-due')).toBeNull();
  // Exactly one late badge in the whole table.
  expect(
    screen.getAllByText('Überfällig', { selector: '.files-state' }),
  ).toHaveLength(1);
});

// UI-BKP-05: Bookitup's deadline badge and the event pill with its dot.
test('the deadline badge colours the running, settled and lapsed deadline', async () => {
  const offer = (id: string, number: string, extra: object) => ({
    ...draft,
    id,
    number,
    state: 'final',
    validUntil: '2031-05-20',
    offerStatus: null,
    offerExpired: false,
    eventStatus: 'booked',
    ...extra,
  });
  vi.stubGlobal(
    'fetch',
    pageFetcher({
      '*': [
        offer('71111111-1111-4111-8111-111111111111', 'AN-1', {}),
        offer('72222222-2222-4222-8222-222222222222', 'AN-2', {
          offerStatus: 'accepted',
        }),
        offer('73333333-3333-4333-8333-333333333333', 'AN-3', {
          offerExpired: true,
        }),
        finalRow,
        partialInvoice,
        paidInvoice,
      ],
    }),
  );
  render(<FilesPanel />);
  await screen.findByRole('rowheader', { name: 'Angebot AN-1' });
  const badgeOf = (name: string) =>
    screen
      .getByRole('rowheader', { name: name })
      .closest('tr')!
      .querySelector('.files-due')!;
  expect(badgeOf('Angebot AN-1').textContent).toBe('Gültig bis 20.05.2031');
  expect(badgeOf('Angebot AN-1').getAttribute('data-tone')).toBe('open');
  expect(badgeOf('Angebot AN-2').getAttribute('data-tone')).toBe('ok');
  expect(badgeOf('Angebot AN-3').getAttribute('data-tone')).toBe('late');
  expect(badgeOf('Rechnung RE-2031-0001').textContent).toBe(
    'Fällig 16.05.2031',
  );
  expect(badgeOf('Rechnung RE-2031-0001').getAttribute('data-tone')).toBe(
    'open',
  );
  expect(badgeOf('Rechnung RE-2031-0002').getAttribute('data-tone')).toBe(
    'late',
  );
  expect(badgeOf('Rechnung RE-2031-0003').getAttribute('data-tone')).toBe('ok');
  // The pill carries the event status for its dot; an older row has none.
  const pill = within(
    screen.getByRole('rowheader', { name: 'Angebot AN-1' }).closest('tr')!,
  ).getByRole('link', { name: 'Fictional Wedding' });
  expect(pill.className).toBe('files-event-pill');
  expect(pill.getAttribute('data-status')).toBe('booked');
  expect(
    within(
      screen
        .getByRole('rowheader', { name: 'Rechnung RE-2031-0001' })
        .closest('tr')!,
    )
      .getByRole('link', { name: 'Fictional Wedding' })
      .hasAttribute('data-status'),
  ).toBe(false);
  // The row menu is a popover anchored to its own toggle.
  const toggle = screen.getByRole('button', {
    name: 'Weitere Aktionen: Angebot AN-1',
  });
  const menu = document.getElementById(toggle.getAttribute('popovertarget')!)!;
  expect(menu.getAttribute('popover')).toBe('auto');
  expect(
    within(menu).getByRole('link', { name: 'Im Event öffnen', hidden: true }),
  ).toBeTruthy();
});

test('a metadata row without the payment facts is refused instead of guessed', async () => {
  for (const broken of [
    [{ ...finalRow, dueDate: undefined }],
    [{ ...finalRow, paymentState: 'unknown' }],
    [{ ...finalRow, overdue: 'yes' }],
    [{ ...finalRow, openMinor: -1 }],
    // UI-BKP-05: the display-only facts are optional, never malformed.
    [{ ...finalRow, validUntil: 'soon' }],
    [{ ...finalRow, eventStatus: 7 }],
    [{ ...finalRow, offerExpired: 'no' }],
  ]) {
    const fetcher = vi.fn(async () => Response.json(broken));
    vi.stubGlobal('fetch', fetcher);
    render(<FilesPanel />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    cleanup();
  }
});

// UI-01: the observed document overview is a quiet context column beside the
// list. The eight controls survive, but the payment and due axes are one folded
// subgroup instead of a second wall above the table.
test('the desktop frame keeps the filter groups in a quiet context column left of the table', async () => {
  const fetcher = pageFetcher({ '*': [draft, finalRow] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  await screen.findByText('Angebot · Entwurf');
  const context = document.querySelector<HTMLElement>('.files-context')!;
  expect(context.getAttribute('aria-label')).toBe('Dateifilter');
  const results =
    context.parentElement!.querySelector<HTMLElement>('.files-results')!;
  // One form in the column, nothing between the reader and the table.
  expect(context.querySelectorAll('form')).toHaveLength(1);
  expect(results.querySelector('form')).toBeNull();
  expect(results.querySelector('select, input')).toBeNull();
  expect(
    context.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  // Desktop never renders the sheet: the column is the only filter surface.
  expect(document.querySelector('dialog.files-filter-drawer')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Filter' })).toBeNull();
  // Dokumentart, Datumsbereich and Status stay the three leading groups.
  const legends = Array.from(
    context.querySelectorAll('fieldset > legend'),
    (node) => node.textContent,
  );
  expect(legends).toEqual(['Dokumentart', 'Datumsbereich', 'Status']);
  // The wall is gone: four controls are offered before the quiet group, and the
  // four payment axes live inside the folded subgroup.
  // UI-BKP-05: kinds and states are buttons now, so the fields are the search
  // and the date range only.
  expect(
    context.querySelectorAll('fieldset select, fieldset input'),
  ).toHaveLength(3);
  const quiet = context.querySelector<HTMLDetailsElement>(
    'details.files-filter-quiet',
  )!;
  expect(quiet.open).toBe(false);
  expect(quiet.querySelector('summary')!.textContent).toBe('Zahlung und Frist');
  expect(
    Array.from(quiet.querySelectorAll('label'), (label) =>
      label.firstChild!.textContent!.trim(),
    ),
  ).toEqual(['Fällig von', 'Fällig bis', 'Überfällig', 'Zahlungsstand']);
});

test('an applied payment filter unfolds the quiet group instead of hiding it', async () => {
  window.history.replaceState(null, '', '/?df_payment=partial');
  vi.stubGlobal('fetch', pageFetcher({ '*': [partialInvoice] }));
  render(<FilesPanel />);
  await screen.findByRole('rowheader', { name: 'Rechnung RE-2031-0002' });
  const quiet = document.querySelector<HTMLDetailsElement>(
    'details.files-filter-quiet',
  )!;
  // A deep link is in use, so the group shows the applied axis.
  expect(quiet.open).toBe(true);
  expect(
    (screen.getByLabelText('Zahlungsstand') as HTMLSelectElement).value,
  ).toBe('partial');
});

test('the narrow access names no count without a filter', async () => {
  mobileLayout();
  vi.stubGlobal('fetch', pageFetcher({ '*': [draft] }));
  render(<FilesPanel />);
  const trigger = await screen.findByRole('button', { name: 'Filter' });
  expect(trigger.textContent).toBe('Filter');
  expect(screen.queryByTestId('file-filter-count')).toBeNull();
});

test('the narrow frame offers one compact access and one draft sheet', async () => {
  mobileLayout();
  shimDialog();
  window.history.replaceState(null, '', '/?df_kind=invoice&df_state=final');
  const fetcher = pageFetcher({ '*': [draft, finalRow] });
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const trigger = await screen.findByRole('button', { name: /^Filter/ });
  // The number is part of the written name and of the request, not a draft.
  expect(trigger.getAttribute('aria-label')).toBe('Filter, 2 aktive Kriterien');
  expect(screen.getByTestId('file-filter-count').textContent).toBe('2');
  expect(document.querySelector('.files-context')).toBeNull();
  expect(sheet().open).toBe(false);
  expect(screen.queryByRole('group', { name: 'Dokumentart' })).toBeNull();
  // The list is readable before any filter interaction.
  expect(await screen.findByText('Angebot · Entwurf')).toBeTruthy();
  expect(urlsOf(fetcher)[0]).toBe(listUrl('&kind=invoice&state=final'));
  const pushes = vi.spyOn(window.history, 'pushState');
  fireEvent.click(trigger);
  expect(pushes).not.toHaveBeenCalled();
  expect(sheet().open).toBe(true);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  // The draft starts from the applied URL, never from an invented default.
  expect(chosen('Dokumentart')).toBe('invoice');
  expect(chosen('Status')).toBe('final');
  choose('Status', 'draft');
  fireEvent.change(screen.getByLabelText('Zahlungsstand'), {
    target: { value: 'paid' },
  });
  fireEvent.change(screen.getByLabelText('Fällig bis'), {
    target: { value: '2031-05-31' },
  });
  // Editing the sheet writes nothing: the URL is still the applied filter.
  expect(pushes).not.toHaveBeenCalled();
  expect(window.location.search).toBe('?df_kind=invoice&df_state=final');
  fireEvent.click(screen.getByRole('button', { name: 'Ergebnisse anzeigen' }));
  // One completion, one history entry, then the sheet closes.
  expect(pushes).toHaveBeenCalledTimes(1);
  const applied = new URLSearchParams(window.location.search);
  expect(applied.get('df_kind')).toBe('invoice');
  expect(applied.get('df_state')).toBe('draft');
  expect(applied.get('df_payment')).toBe('paid');
  expect(applied.get('df_due_to')).toBe('2031-05-31');
  expect(applied.get('df_page')).toBeNull();
  expect(sheet().open).toBe(false);
  expect(document.activeElement).toBe(trigger);
  expect(screen.getByTestId('file-filter-count').textContent).toBe('4');
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(
      listUrl('&kind=invoice&state=draft&due_to=2031-05-31&payment=paid'),
    ),
  );
});

test('cancel, escape and the in-sheet reset discard the draft and return focus', async () => {
  mobileLayout();
  shimDialog();
  window.history.replaceState(null, '', '/?df_state=final');
  vi.stubGlobal('fetch', pageFetcher({ '*': [finalRow] }));
  render(<FilesPanel />);
  const trigger = await screen.findByRole('button', { name: /^Filter/ });
  trigger.focus();
  const pushes = vi.spyOn(window.history, 'pushState');
  fireEvent.click(trigger);
  choose('Status', 'draft');
  // Escape is the browser's cancel event; the panel turns it into one close.
  fireEvent(sheet(), new Event('cancel'));
  expect(pushes).not.toHaveBeenCalled();
  expect(sheet().open).toBe(false);
  expect(sheet().querySelector('form')).toBeNull();
  expect(window.location.search).toBe('?df_state=final');
  expect(document.activeElement).toBe(trigger);
  // The explicit cancel button follows the same path and keeps the focus.
  fireEvent.click(trigger);
  choose('Status', 'draft');
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(pushes).not.toHaveBeenCalled();
  expect(window.location.search).toBe('?df_state=final');
  expect(document.activeElement).toBe(trigger);
  // Reopening proves the draft died with the sheet.
  fireEvent.click(trigger);
  expect(chosen('Status')).toBe('final');
  // The sheet's reset clears its own draft only; nothing is written yet.
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
  expect(pushes).not.toHaveBeenCalled();
  expect(chosen('Status')).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Ergebnisse anzeigen' }));
  expect(pushes).toHaveBeenCalledTimes(1);
  expect(window.location.search).toBe('');
});

test('the table reads in the observed column order', async () => {
  vi.stubGlobal('fetch', pageFetcher({ '*': [draft, finalRow] }));
  render(<FilesPanel />);
  await screen.findAllByRole('row');
  expect(
    screen.getAllByRole('columnheader').map((cell) => cell.textContent),
  ).toEqual([
    'Datum',
    'Dokument',
    'Kunde und Event',
    'Status und Frist',
    'Betrag',
    'Aktionen',
  ]);
  // The day leads the row like in the event overview.
  const row = screen
    .getByRole('rowheader', { name: 'Rechnung RE-2031-0001' })
    .closest('tr')!;
  const cells = within(row).getAllByRole('cell');
  expect(cells[0]!.textContent).toBe('02.05.203102Fr');
  expect(cells[2]!.textContent).toBe('OffenFällig 16.05.2031');
});

// QW4: the receivables line sums what is still owed and leads into the open
// and the late claims through the existing filters.
test('the receivables line sums open claims and leads into them', async () => {
  const fetcher = vi.fn(async (url: string) =>
    url === receivablesUrl
      ? Response.json({
          count: 2,
          openMinor: 123456,
          overdueCount: 1,
          overdueMinor: 50000,
        })
      : Response.json([draft]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<FilesPanel />);
  const claims = await screen.findByRole('group', { name: 'Offene Posten' });
  const open = within(claims).getByRole('button', {
    name: 'Offen 1.234,56 € 2 Rechnungen',
  });
  const late = within(claims).getByRole('button', {
    name: 'Überfällig 500,00 € 1 Rechnung',
  });
  fireEvent.click(late);
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&overdue=true&payment=open')),
  );
  expect(
    (screen.getByLabelText('Zahlungsstand') as HTMLSelectElement).value,
  ).toBe('open');
  expect(late.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(open);
  await waitFor(() =>
    expect(urlsOf(fetcher).at(-1)).toBe(listUrl('&payment=open')),
  );
  // The pressed sum is its own way back to every document.
  fireEvent.click(open);
  await waitFor(() => expect(urlsOf(fetcher).at(-1)).toBe(listUrl()));
});

test('no open claim says so and a broken receivables answer hides the line', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === receivablesUrl
        ? Response.json({
            count: 0,
            openMinor: 0,
            overdueCount: 0,
            overdueMinor: 0,
          })
        : Response.json([draft]),
    ),
  );
  render(<FilesPanel />);
  expect(await screen.findByText('Keine offenen Posten.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Offen / })).toBeNull();
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === receivablesUrl
        ? Response.json({ count: -1 })
        : Response.json([draft]),
    ),
  );
  render(<FilesPanel />);
  await screen.findByText('Angebot · Entwurf');
  expect(screen.queryByRole('group', { name: 'Offene Posten' })).toBeNull();
});

// UI-BKP-10: like Bookitup a document opens from the overview in its event.
test('a document name links into its event with the document named', async () => {
  window.history.replaceState(null, '', '/?df_kind=offer&status=option&doc=x');
  vi.stubGlobal('fetch', pageFetcher({ '*': [draft, orphan] }));
  render(<FilesPanel />);
  const link = await screen.findByRole('link', { name: 'Angebot · Entwurf' });
  const target = new URL(link.getAttribute('href')!, 'https://example.invalid');
  expect(target.hash).toBe('#event-33333333-3333-4333-8333-333333333333');
  expect(target.searchParams.get('doc')).toBe(draft.id);
  // Event filters are dropped, the document filters stay.
  expect(target.searchParams.get('status')).toBeNull();
  expect(target.searchParams.get('df_kind')).toBe('offer');
  // The plain event link never carries a stale document along.
  const pill = screen.getByRole('link', { name: 'Fictional Wedding' });
  expect(
    new URL(
      pill.getAttribute('href')!,
      'https://example.invalid',
    ).searchParams.get('doc'),
  ).toBeNull();
  // A document without an event names itself as text only.
  const rowsWithoutLink = screen
    .getAllByRole('rowheader')
    .filter((cell) => !cell.querySelector('a'));
  // Its month is the only other one.
  expect(rowsWithoutLink.map((cell) => cell.textContent)).toEqual([
    'Mai 2031',
    'Angebot · Entwurf',
  ]);
});

test('the document index displays dispatch as additional information', async () => {
  vi.stubGlobal(
    'fetch',
    pageFetcher({
      '*': [{ ...finalRow, mailSentAt: '2031-05-02T11:00:00.000Z' }],
    }),
  );
  render(<FilesPanel />);
  const row = await screen.findByRole('row', { name: /RE-2031-0001/ });
  expect(within(row).getByText('Versendet')).toBeTruthy();
  expect(within(row).getByText('Offen')).toBeTruthy();
  expect(within(row).queryByText('Finalisiert')).toBeNull();
});

// DOC-QUICK-01: the row menu settles a document without opening its event.
const offer = {
  ...draft,
  id: '77777777-7777-4777-8777-777777777777',
  number: 'AN-2031-0001',
  state: 'final',
  pdfAvailable: true,
  offerStatus: null as string | null,
  hasFollowUp: false,
  version: 3,
};
const menuOf = (name: string) =>
  within(
    document.getElementById(
      screen
        .getByRole('button', { name: 'Weitere Aktionen: ' + name })
        .getAttribute('popovertarget')!,
    )!,
  );
const labels = (name: string) =>
  [...menuOf(name).getAllByRole('link', { hidden: true })]
    .concat(menuOf(name).queryAllByRole('button', { hidden: true }))
    .map((entry) => entry.textContent);
type Post = { url: string; body: Record<string, unknown> };
function quickFetcher(
  rows: () => unknown[],
  posts: Post[],
  answer: (post: Post) => Response | Promise<Response>,
) {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST')
        return Response.json(url.includes('receivables') ? null : rows());
      const post = { url, body: JSON.parse(String(init.body)) as Post['body'] };
      posts.push(post);
      return answer(post);
    }),
  );
}
const press = (name: string, action: string) =>
  fireEvent.click(
    menuOf(name).getByRole('button', { name: action, hidden: true }),
  );

test('the menu names only the steps a document still needs', async () => {
  const rows = [
    offer,
    { ...offer, id: draft.id, number: 'AN-2', offerStatus: 'sent' },
    { ...offer, id: orphan.id, number: 'AN-3', offerStatus: 'accepted' },
    {
      ...offer,
      id: malformedEvent.id,
      number: 'AN-4',
      offerStatus: 'accepted',
      hasFollowUp: true,
    },
    finalRow,
    {
      ...finalRow,
      id: offer.eventId,
      number: 'RE-2',
      paymentState: 'paid',
      openMinor: 0,
    },
  ];
  quickFetcher(
    () => rows,
    [],
    () => Response.json({}),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('AN-2031-0001');
  expect(labels('Angebot AN-2031-0001').sort()).toEqual([
    'Als angenommen markieren',
    'Als versendet markieren',
    'Im Event öffnen',
    'PDF öffnen',
    'Per Mail bereitstellen',
  ]);
  expect(labels('Angebot AN-2')).not.toContain('Als versendet markieren');
  expect(labels('Angebot AN-3')).toEqual(
    expect.arrayContaining([
      'Auftragsbestätigung erstellen',
      'Rechnung erstellen',
    ]),
  );
  expect(labels('Angebot AN-4')).not.toContain('Rechnung erstellen');
  expect(labels('Rechnung RE-2031-0001')).toContain('Als bezahlt markieren');
  expect(labels('Rechnung RE-2')).not.toContain('Als bezahlt markieren');
  expect(
    menuOf('Angebot AN-3')
      .getByRole('link', { name: 'Rechnung erstellen', hidden: true })
      .getAttribute('href'),
  ).toMatch(/workAction=invoice#event-33333333/);
});

test('one press stores the whole open amount of today', async () => {
  const posts: Post[] = [];
  let paid = false;
  quickFetcher(
    () => [
      paid ? { ...finalRow, paymentState: 'paid', openMinor: 0 } : finalRow,
    ],
    posts,
    ({ body }) => {
      paid = true;
      return Response.json({ id: body.requestId }, { status: 201 });
    },
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  press('Rechnung RE-2031-0001', 'Als bezahlt markieren');
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Zahlung erfassen' }),
  );
  expect(dialog.getByLabelText('Betrag in €')).toHaveProperty(
    'value',
    '1234,56',
  );
  expect(dialog.getByLabelText('Eingegangen am')).toHaveProperty(
    'value',
    localDay(new Date()),
  );
  const save = await dialog.findByRole('button', {
    name: 'Als bezahlt speichern',
  });
  await waitFor(() => expect(document.activeElement).toBe(save));
  fireEvent.click(save);
  expect(
    await screen.findByText(
      'Als bezahlt markiert: Rechnung RE-2031-0001 · 1.234,56 €',
    ),
  ).toBeTruthy();
  expect(posts).toHaveLength(1);
  expect(posts[0]!.url).toBe('/api/v1/documents/' + finalRow.id + '/payments');
  expect(posts[0]!.body).toMatchObject({
    amountMinor: 123456,
    receivedOn: localDay(new Date()),
    method: 'bank_transfer',
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(sessionStorage).toHaveLength(0);
  expect(
    await screen.findByText('Bezahlt', { selector: '.files-state' }),
  ).toBeTruthy();
});

test('a part, too much and nonsense are told before anything is sent', async () => {
  const posts: Post[] = [];
  quickFetcher(
    () => [finalRow],
    posts,
    ({ body }) => Response.json({ id: body.requestId }, { status: 201 }),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  press('Rechnung RE-2031-0001', 'Als bezahlt markieren');
  const amount = await screen.findByLabelText('Betrag in €');
  await screen.findByText('Damit ist die Rechnung vollständig bezahlt.');
  const type = (value: string) =>
    fireEvent.change(amount, { target: { value } });
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Als bezahlt speichern' }),
    ).toHaveProperty('disabled', false),
  );
  type('2000');
  expect(screen.getByText(/mehr als die offenen 1\.234,56 €/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zahlung speichern' }));
  expect(screen.getByRole('alert').textContent).toContain('übersteigt');
  type('abc');
  fireEvent.click(screen.getByRole('button', { name: 'Zahlung speichern' }));
  expect(screen.getByRole('alert').textContent).toContain('größer als 0');
  expect(posts).toHaveLength(0);
  type('234,56');
  expect(screen.getByText('Danach bleiben 1.000,00 € offen.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zahlung speichern' }));
  expect(await screen.findByText(/^Teilzahlung erfasst/)).toBeTruthy();
  expect(posts[0]!.body.amountMinor).toBe(23456);
});

test('a lost answer is asked again with the same request, a refusal is told', async () => {
  const posts: Post[] = [];
  const answers = [
    () => Response.json({}, { status: 502 }),
    () => Response.json({ error: 'forbidden' }, { status: 403 }),
    () => Response.json({ error: 'overpaid' }, { status: 409 }),
  ];
  quickFetcher(
    () => [finalRow],
    posts,
    () => answers.shift()!(),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  press('Rechnung RE-2031-0001', 'Als bezahlt markieren');
  const save = await screen.findByRole('button', {
    name: 'Als bezahlt speichern',
  });
  await waitFor(() => expect(save).toHaveProperty('disabled', false));
  fireEvent.click(save);
  const again = () => screen.findByRole('button', { name: 'Erneut prüfen' });
  await again();
  expect(sessionStorage).toHaveLength(1);
  expect(
    screen.getByLabelText('Betrag in €').closest('fieldset'),
  ).toHaveProperty('disabled', true);
  // Closed and opened again, the same payment is still waiting.
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  press('Rechnung RE-2031-0001', 'Als bezahlt markieren');
  await screen.findByText(/schon gesendet, aber nicht bestätigt/);
  fireEvent.click(await again());
  await waitFor(() => expect(posts).toHaveLength(2));
  await waitFor(async () =>
    expect(await again()).toHaveProperty('disabled', false),
  );
  fireEvent.click(await again());
  await screen.findByText(/übersteigt den offenen Restbetrag/);
  expect(new Set(posts.map((post) => post.body.requestId)).size).toBe(1);
  expect(sessionStorage).toHaveLength(0);
});

test('another open payment of the event blocks a new one', async () => {
  const posts: Post[] = [];
  quickFetcher(
    () => [finalRow],
    posts,
    () => Response.json({}),
  );
  await writePendingPayment('ak:pending-payment:' + finalRow.eventId, 'csrf', {
    documentId: offer.id,
    requestId: offer.id,
    date: '2031-05-02',
    amount: '1,00',
    method: 'cash',
    note: '',
  });
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  press('Rechnung RE-2031-0001', 'Als bezahlt markieren');
  expect(
    await screen.findByText(/andere Zahlung in diesem Event/),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Als bezahlt speichern' }),
  ).toHaveProperty('disabled', true);
  expect(posts).toHaveLength(0);
});

test('an offer never marked as sent is sent and accepted in one step', async () => {
  const posts: Post[] = [];
  quickFetcher(
    () => [offer],
    posts,
    ({ body }) => Response.json({ version: (body.version as number) + 1 }),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('AN-2031-0001');
  press('Angebot AN-2031-0001', 'Als angenommen markieren');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Als angenommen speichern' }),
  );
  await screen.findByText('Als angenommen markiert: Angebot AN-2031-0001');
  expect(posts.map((post) => post.body)).toEqual([
    { status: 'sent', version: 3 },
    { status: 'accepted', version: 4, channel: 'email' },
  ]);
});

test('an earlier yes names its day; a conflict and silence keep the dialog', async () => {
  const posts: Post[] = [];
  const answers: (() => Response)[] = [
    () => Response.json({ error: 'conflict' }, { status: 409 }),
    () => {
      throw new TypeError('offline');
    },
  ];
  quickFetcher(
    () => [{ ...offer, offerStatus: 'sent' }],
    posts,
    () => answers.shift()!(),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('AN-2031-0001');
  press('Angebot AN-2031-0001', 'Als angenommen markieren');
  fireEvent.change(await screen.findByLabelText('Zugesagt per'), {
    target: { value: 'phone' },
  });
  fireEvent.change(screen.getByLabelText('Zugesagt am'), {
    target: { value: '2024-05-01' },
  });
  const save = screen.getByRole('button', { name: 'Als angenommen speichern' });
  fireEvent.click(save);
  await screen.findByText(/Der Stand wurde geändert/);
  expect(posts[0]!.body).toEqual({
    status: 'accepted',
    version: 3,
    channel: 'phone',
    acceptedAt: '2024-05-01T12:00',
  });
  fireEvent.click(save);
  await screen.findByText(/Keine Antwort vom Server/);
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('marking as sent needs no dialog and tells a refusal', async () => {
  const posts: Post[] = [];
  const answers: (() => Response)[] = [
    () => Response.json({ version: 4 }),
    () => Response.json({ error: 'conflict' }, { status: 409 }),
    () => {
      throw new TypeError('offline');
    },
  ];
  quickFetcher(
    () => [offer],
    posts,
    () => answers.shift()!(),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('AN-2031-0001');
  const mark = () => press('Angebot AN-2031-0001', 'Als versendet markieren');
  mark();
  await screen.findByText('Als versendet markiert: Angebot AN-2031-0001');
  mark();
  await screen.findByText(/Der Stand wurde geändert/);
  mark();
  await screen.findByText(/Keine Antwort vom Server/);
  expect(posts[0]!.body).toEqual({ status: 'sent', version: 3 });
});

test('a withdrawn offer is taken back from the overview', async () => {
  const posts: Post[] = [];
  quickFetcher(
    () => [{ ...offer, offerStatus: 'withdrawn' }],
    posts,
    () => Response.json({ version: 4 }),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('AN-2031-0001');
  expect(labels('Angebot AN-2031-0001').sort()).toEqual([
    'Im Event öffnen',
    'PDF öffnen',
    'Wieder aktivieren',
  ]);
  press('Angebot AN-2031-0001', 'Wieder aktivieren');
  await screen.findByText('Wieder aktiviert: Angebot AN-2031-0001');
  expect(posts).toEqual([
    {
      url: '/api/v1/documents/' + offer.id + '/reactivate',
      body: { version: 3 },
    },
  ]);
});

test('the open amount is written the way it is typed', () => {
  expect(amountInput(123456)).toBe('1234,56');
  expect(amountInput(5)).toBe('0,05');
  expect(amountInput(9007199254740991)).toBe('90071992547409,91');
});

// PAY-CANCEL-01: a slip is taken back where it was made.
const stored = (id: string, extra: object = {}) => ({
  id,
  documentId: finalRow.id,
  receivedOn: '2031-05-03',
  amountMinor: 23456,
  method: 'bank_transfer',
  note: null,
  recordedAt: '2031-05-03T08:00:00.000Z',
  cancelledAt: null,
  cancelNote: null,
  ...extra,
});
function cancelFetcher(
  payments: () => Response,
  posts: Post[],
  answers: (() => Response)[],
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posts.push({
          url,
          body: JSON.parse(String(init.body)) as Post['body'],
        });
        return answers.shift()!();
      }
      if (url.endsWith('/payments')) return payments();
      return Response.json(
        url.includes('receivables')
          ? null
          : [{ ...finalRow, paymentState: 'partial', openMinor: 100000 }],
      );
    }),
  );
}

test('the newest of several payments is chosen and cancelled with a reason', async () => {
  const posts: Post[] = [];
  cancelFetcher(
    () =>
      Response.json([
        stored('new', { amountMinor: 500, recordedAt: '2031-05-04T08:00:00Z' }),
        stored('old'),
        stored('gone', { cancelledAt: '2031-05-04T09:00:00Z' }),
      ]),
    posts,
    [
      () => {
        throw new TypeError('offline');
      },
      () => Response.json({ error: 'invalid_note' }, { status: 400 }),
      () => Response.json({}, { status: 500 }),
      () => Response.json(stored('new')),
    ],
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  press('Rechnung RE-2031-0001', 'Zahlung stornieren');
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Zahlung stornieren' }),
  );
  const choices = await dialog.findAllByRole<HTMLInputElement>('radio');
  expect(choices.map((choice) => choice.checked)).toEqual([true, false]);
  fireEvent.click(choices[1]!);
  fireEvent.click(choices[0]!);
  fireEvent.change(dialog.getByLabelText('Grund (optional)'), {
    target: { value: ' Vertippt ' },
  });
  const cancel = dialog.getByRole('button', { name: 'Zahlung stornieren' });
  fireEvent.click(cancel);
  await dialog.findByText(/gefahrlos erneut/);
  fireEvent.click(cancel);
  await dialog.findByText(/Grund ist zu lang/);
  fireEvent.click(cancel);
  await dialog.findByText(/konnte nicht storniert werden/);
  fireEvent.click(cancel);
  await screen.findByText('Zahlung storniert: Rechnung RE-2031-0001 · 5,00 €');
  expect(posts.at(-1)).toEqual({
    url: '/api/v1/documents/' + finalRow.id + '/payments/new/cancel',
    body: { note: 'Vertippt' },
  });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('nothing to cancel and an unread list never offer the step', async () => {
  let answer = () => Response.json([]);
  cancelFetcher(() => answer(), [], []);
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  const button = () =>
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Zahlung stornieren',
    });
  press('Rechnung RE-2031-0001', 'Zahlung stornieren');
  await screen.findByText('Es gibt keine Zahlung mehr.');
  expect(button()).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  answer = () => Response.json({}, { status: 500 });
  press('Rechnung RE-2031-0001', 'Zahlung stornieren');
  await screen.findByText(/konnten nicht geladen werden/);
  expect(button()).toHaveProperty('disabled', true);
});

// DOC-CURRENT-01: the document page opens with what still waits.
test('the document page starts with the current ones and switches to all', async () => {
  const urls: string[] = [];
  let rows: object[] = [
    { ...offer, offerStatus: 'accepted' },
    {
      ...finalRow,
      kind: 'order_confirmation',
      number: 'AB-1',
      paymentState: null,
      openMinor: null,
      overdue: null,
    },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('receivables')) return Response.json(null);
      urls.push(url);
      return Response.json(rows);
    }),
  );
  render(<FilesPanel documentsOnly csrfToken="csrf" />);
  await screen.findByText('Bestätigung fehlt');
  expect(screen.getByText('Rechnung fehlt')).toBeTruthy();
  expect(urls.at(-1)).toBe(listUrl('&current=true'));
  const scope = (name: string) =>
    within(screen.getByRole('group', { name: 'Umfang' })).getByRole('button', {
      name,
    });
  expect(scope('Aktuell').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(scope('Alle'));
  await waitFor(() => expect(urls.at(-1)).toBe(listUrl()));
  expect(window.location.search).toBe('?df_scope=all');
  await waitFor(() => expect(screen.queryByText('Rechnung fehlt')).toBeNull());
  // An empty first view is good news and still leads to everything.
  rows = [];
  fireEvent.click(scope('Aktuell'));
  await screen.findByText(/^Alles erledigt/);
  // A search that finds nothing current offers the rest with one press.
  fireEvent.change(screen.getByLabelText('Dokumente durchsuchen'), {
    target: { value: 'RE-9' },
  });
  await screen.findByText('Kein aktuelles Dokument passt zu diesen Filtern.');
  fireEvent.click(
    screen.getByRole('button', { name: 'In allen Dokumenten suchen' }),
  );
  await waitFor(() => expect(urls.at(-1)).toBe(listUrl('&q=RE-9')));
  await screen.findByText('Keine Dokumente für diese Filter.');
});

// SEARCH-DOC-01: the global search answers with documents as well.
test('the global search lists documents and leads to their event', async () => {
  window.history.replaceState(null, '', '/?q=RE-2031#search');
  let reply = () =>
    Response.json([
      finalRow,
      { ...orphan, kind: 'invoice', number: 'RE-2031-9', state: 'final' },
      ...[1, 2, 3, 4].map((n) => ({
        ...finalRow,
        id: finalRow.id.slice(0, -1) + n,
        number: 'RE-2031-1' + n,
      })),
    ]);
  const fetcher = vi.fn<(url: string) => Promise<Response>>(async () =>
    reply(),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<DocumentHits />);
  const hit = await screen.findByRole('link', {
    name: /Rechnung RE-2031-0001/,
  });
  expect(fetcher.mock.calls[0]![0]).toBe(
    '/api/v1/documents?include=metadata&q=RE-2031&limit=6',
  );
  expect(hit.getAttribute('href')).toBe(
    `/?doc=${finalRow.id}#event-${finalRow.eventId}`,
  );
  expect(hit.textContent).toContain('1.234,56 €');
  // A document without an event opens in the list, narrowed to its number.
  expect(
    screen
      .getByRole('link', { name: /Rechnung RE-2031-9/ })
      .getAttribute('href'),
  ).toBe('/?df_q=RE-2031-9&df_scope=all#documents');
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  expect(
    screen
      .getByRole('link', { name: 'Alle Treffer unter Dokumente' })
      .getAttribute('href'),
  ).toBe('/?df_q=RE-2031&df_scope=all#documents');

  reply = () => Response.json({ error: 'internal' }, { status: 500 });
  act(() => {
    window.history.replaceState(null, '', '/?q=nichts#search');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await screen.findByRole('alert');
  reply = () => Response.json([]);
  fireEvent.click(screen.getByRole('button', { name: 'Erneut suchen' }));
  await screen.findByText('Keine Dokumente gefunden.');
});

// PAY-REMIND-01: an overdue invoice is asked for with one finished mail.
test('an overdue invoice is reminded with a finished mail', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const late = {
    ...finalRow,
    overdue: true,
    paymentState: 'partial',
    openMinor: 23456,
    contactId: orphan.id,
    contactName: 'Fiktive Kundin',
    mailSentAt: '2031-05-02T10:00:00.000Z',
  };
  const posts: Post[] = [];
  let answer = () => Response.json({ error: 'x' }, { status: 502 });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Post['body'];
        if (url.endsWith('/preview'))
          return Response.json({
            bodyText: String(body.bodyText)
              .replace('{{greeting}}', 'Hallo Alex')
              .replace('{{closing}}', 'Viele Grüße'),
          });
        posts.push({ url, body });
        return answer();
      }
      if (url.includes('/contacts/'))
        return Response.json({
          email: 'kundin@example.invalid',
          addressForm: 'informal',
        });
      if (url.includes('signatures'))
        return Response.json([
          {
            id: orphan.id,
            name: 'Standard',
            isDefault: true,
            bodyHtml: '<p>Viele Grüße<br>Fiktiv</p>',
          },
        ]);
      return Response.json(
        url.includes('receivables')
          ? null
          : [late, { ...finalRow, id: draft.id, number: 'RE-2' }],
      );
    }),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  // Not yet due: nobody is reminded early.
  expect(labels('Rechnung RE-2')).not.toContain('Zahlungserinnerung senden');
  press('Rechnung RE-2031-0001', 'Zahlungserinnerung senden');
  const dialog = await screen.findByRole('dialog', {
    name: 'Zahlungserinnerung',
  });
  const field = (name: string) =>
    within(dialog).getByLabelText<HTMLTextAreaElement>(name);
  await waitFor(() =>
    expect(field('Empfänger').value).toBe('kundin@example.invalid'),
  );
  expect(field('Betreff').value).toBe(
    'Zahlungserinnerung: Rechnung RE-2031-0001',
  );
  const text = field('Text').value;
  expect(text).toMatch(/^Hallo Alex,\n\n/);
  expect(text).toContain('noch ein Rest von 234,56 € offen');
  expect(text).toContain('Fällig war sie am 16.05.2031.');
  expect(text).toContain('Bitte überweise den Betrag bis zum');
  // The signature already closes the mail.
  expect(text).not.toContain('Viele Grüße');
  expect(
    within(dialog).getByText(/zuletzt gemailt am 02.05.2031/),
  ).toBeTruthy();
  fireEvent.change(field('Text'), { target: { value: 'A & B\nC\n\nD' } });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Erinnerung senden' }),
  );
  await within(dialog).findByText(/nicht doppelt/);
  answer = () => Response.json({ messageId: 'm' }, { status: 201 });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Erneut prüfen' }),
  );
  await screen.findByText(
    'Zahlungserinnerung wird versendet: Rechnung RE-2031-0001',
  );
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual(posts[0]);
  expect(posts[0]).toMatchObject({
    url: '/api/v1/mail/document-send',
    body: {
      documentId: late.id,
      to: 'kundin@example.invalid',
      bodyHtml: '<p>A &amp; B<br>C</p><p>D</p>',
      attachDocument: true,
      signatureId: orphan.id,
    },
  });
});
test('a reminder without a known contact asks for the address', async () => {
  vi.stubGlobal('crypto', webcrypto);
  let refused = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && !url.endsWith('/preview')) {
        refused = true;
        return Response.json({ error: 'invalid_account' }, { status: 409 });
      }
      if (url.startsWith('/api/v1/documents'))
        return Response.json(
          url.includes('receivables') ? null : [{ ...finalRow, overdue: true }],
        );
      return Response.json({}, { status: 500 });
    }),
  );
  render(<FilesPanel csrfToken="csrf" />);
  await screen.findByText('RE-2031-0001');
  press('Rechnung RE-2031-0001', 'Zahlungserinnerung senden');
  const dialog = await screen.findByRole('dialog', {
    name: 'Zahlungserinnerung',
  });
  const text = within(dialog).getByLabelText<HTMLTextAreaElement>('Text');
  await waitFor(() => expect(text.value).toMatch(/^Guten Tag,\n/));
  expect(text.value).toContain('Bitte überweisen Sie den Betrag');
  expect(text.value).toMatch(/Mit freundlichen Grüßen$/);
  const send = () =>
    fireEvent.submit(
      within(dialog)
        .getByRole('button', { name: 'Erinnerung senden' })
        .closest('form')!,
    );
  send();
  await within(dialog).findByText('Bitte eine Empfängeradresse eingeben.');
  expect(refused).toBe(false);
  fireEvent.change(within(dialog).getByLabelText('Empfänger'), {
    target: { value: 'neu@example.invalid' },
  });
  send();
  await within(dialog).findByText(/kein aktives E-Mail-Konto/);
});
