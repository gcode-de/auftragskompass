import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import {
  CancellationReport,
  reportCsv,
  reportLabel,
} from '../../apps/admin/src/CancellationReport.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rows = [
  {
    status: 'cancelled',
    reasonId: 'synthetic-busy',
    reasonName: 'Termin belegt',
    reasonArchived: false,
    count: 2,
  },
  {
    status: 'cancelled',
    reasonId: 'synthetic-price',
    reasonName: 'Preis',
    reasonArchived: true,
    count: 1,
  },
  {
    status: 'cancelled',
    reasonId: null,
    reasonName: null,
    reasonArchived: false,
    count: 1,
  },
  {
    status: 'unavailable',
    reasonId: null,
    reasonName: null,
    reasonArchived: false,
    count: 4,
  },
] as const;

function stub(report: (url: string) => Response | Promise<Response>) {
  const fetcher = vi.fn(async (url: string) =>
    url.includes('/master-data/event_type')
      ? Response.json([
          { id: 'synthetic-type', name: 'Fictional wedding', state: 'active' },
          { id: 'synthetic-old', name: 'Fictional old', state: 'archived' },
        ])
      : url.includes('/master-data/package')
        ? Response.json([
            { id: 'synthetic-package', name: 'Fictional box', state: 'active' },
          ])
        : report(url),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

test('shows lost events by reason with shares, unavailable apart and a total', async () => {
  const fetcher = stub(() => Response.json(rows));
  render(<CancellationReport today="2031-06-15" />);
  const table = await screen.findByRole('table');
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/reports/cancellations?from=2031-01-01&to=2031-12-31',
  );
  const lines = within(table)
    .getAllByRole('row')
    .map((row) => row.textContent);
  expect(lines).toEqual([
    'GrundAnzahlAnteil',
    'Annulliert',
    'Termin belegt225\u00a0%',
    'Preis (archiviert)112,5\u00a0%',
    'Ohne Grund112,5\u00a0%',
    'Nicht verfügbar450\u00a0%',
    'Gesamt8100\u00a0%',
  ]);
  // Archived types are not offered as a new filter.
  expect(
    within(screen.getByLabelText('Eventart'))
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Alle', 'Fictional wedding']);
});

test('filters by period, event type and package and guards the period', async () => {
  const fetcher = stub(() => Response.json([]));
  render(<CancellationReport today="2031-06-15" />);
  expect(
    await screen.findByText('Im Zeitraum gibt es keine Absagen.'),
  ).toBeTruthy();
  await screen.findByRole('option', { name: 'Fictional box' });
  fireEvent.change(screen.getByLabelText('Eventart'), {
    target: { value: 'synthetic-type' },
  });
  fireEvent.change(screen.getByLabelText('Paket'), {
    target: { value: 'synthetic-package' },
  });
  fireEvent.change(screen.getByLabelText('Von'), {
    target: { value: '2031-03-01' },
  });
  await waitFor(() =>
    expect(fetcher).toHaveBeenLastCalledWith(
      '/api/v1/reports/cancellations?from=2031-03-01&to=2031-12-31&eventTypeId=synthetic-type&packageId=synthetic-package',
    ),
  );
  const calls = fetcher.mock.calls.length;
  fireEvent.change(screen.getByLabelText('Bis'), {
    target: { value: '2031-02-01' },
  });
  expect(
    await screen.findByText('Bitte einen gültigen Zeitraum wählen.'),
  ).toBeTruthy();
  expect(fetcher.mock.calls.length).toBe(calls);
  expect(screen.queryByRole('table')).toBeNull();
});

test('names a failed load and ignores a late answer for an old period', async () => {
  let release: (reply: Response) => void = () => undefined;
  stub((url) =>
    url.includes('from=2031-01-01')
      ? new Promise<Response>((resolve) => (release = resolve))
      : new Response(null, { status: 500 }),
  );
  render(<CancellationReport today="2031-06-15" />);
  await screen.findByText('Auswertung wird geladen …');
  fireEvent.change(screen.getByLabelText('Von'), {
    target: { value: '2031-02-01' },
  });
  expect(
    await screen.findByText('Die Auswertung konnte nicht geladen werden.'),
  ).toBeTruthy();
  release(Response.json(rows));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByRole('table')).toBeNull();
});

test('downloads the shown rows as a spreadsheet-safe CSV', async () => {
  stub(() => Response.json(rows));
  const created = vi.fn(() => 'blob:synthetic');
  const revoked = vi.fn();
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked }),
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);
  render(<CancellationReport today="2031-06-15" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Als CSV herunterladen' }),
  );
  expect(click).toHaveBeenCalledOnce();
  expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
    'absagen-2031-01-01-bis-2031-12-31.csv',
  );
  expect(revoked).toHaveBeenCalledWith('blob:synthetic');
  expect(reportCsv([...rows])).toBe(
    '﻿"Status";"Grund";"Anzahl";"Anteil"\r\n' +
      '"Annulliert";"Termin belegt";"2";"25\u00a0%"\r\n' +
      '"Annulliert";"Preis (archiviert)";"1";"12,5\u00a0%"\r\n' +
      '"Annulliert";"Ohne Grund";"1";"12,5\u00a0%"\r\n' +
      '"Nicht verfügbar";"Nicht verfügbar";"4";"50\u00a0%"\r\n',
  );
  expect(
    reportCsv([{ ...rows[0], reasonName: '=HYPERLINK("x")', count: 1 }]),
  ).toContain('"\'=HYPERLINK(""x"")"');
  expect(reportLabel({ ...rows[3] })).toBe('Nicht verfügbar');
});
