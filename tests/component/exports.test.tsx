import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExportPanel } from '../../apps/admin/src/ExportPanel.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
test('offers explicit full exports without collecting session tokens or filter parameters', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  );
  window.history.replaceState(
    null,
    '',
    '/?q=Fictional&status=booked#settings-export',
  );
  render(<ExportPanel />);
  for (const [label, file] of [
    ['Kontakte als CSV herunterladen', 'contacts'],
    ['Alle Events als CSV herunterladen', 'events'],
    ['Produktkatalog als CSV herunterladen', 'products'],
  ] as const)
    expect(screen.getByRole('link', { name: label }).getAttribute('href')).toBe(
      '/api/v1/' + file + '/export.csv',
    );
  expect(screen.getByText(/keine vollständige Datensicherung/)).toBeTruthy();
  expect(screen.getByText(/unabhängig von gesetzten Filtern/)).toBeTruthy();
  // Unknown counts never invent a number.
  expect(screen.queryByText(/Der Export enthält/)).toBeNull();
});

test('names the export count per file when the inventory answers (DESIGN-68)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/contacts')
        return Response.json([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
      if (url === '/api/v1/events')
        return Response.json({ events: [{ id: 'a' }, { id: 'b' }] });
      return Response.json([]);
    }),
  );
  render(<ExportPanel />);
  expect(
    await screen.findByText('Der Export enthält 3 Kontakte.'),
  ).toBeTruthy();
  expect(screen.getByText('Der Export enthält 2 Events.')).toBeTruthy();
  expect(screen.getByText('Der Export enthält 0 Produkte.')).toBeTruthy();
});

test('a missing inventory answer hides only its count (DESIGN-68)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/contacts')
        return new Response('{}', { status: 503 });
      if (url === '/api/v1/events')
        return Response.json({ events: [{ id: 'a' }] });
      return Response.json([]);
    }),
  );
  render(<ExportPanel />);
  expect(await screen.findByText('Der Export enthält 1 Event.')).toBeTruthy();
  expect(screen.getByText('Der Export enthält 0 Produkte.')).toBeTruthy();
  expect(screen.queryByText(/Der Export enthält \d+ Kontakte/)).toBeNull();
});
