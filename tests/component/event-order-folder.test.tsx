import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { EventOrderFolder } from '../../apps/admin/src/EventOrderFolder.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('the NAS folder of a booked event is shown below "Aufträge"', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ path: '2031/FB 2031-06-14 Fictional Company' }),
    ),
  );
  render(<EventOrderFolder eventId="event-1" csrfToken="csrf" />);
  const card = await screen.findByRole('region', { name: 'Auftragsordner' });
  expect(card.querySelector('code')!.textContent).toBe(
    'Aufträge/2031/FB 2031-06-14 Fictional Company',
  );
  expect(vi.mocked(fetch)).toHaveBeenCalledWith(
    '/api/v1/events/event-1/order-folder',
  );
});

test('nothing is shown without a folder or when loading fails', async () => {
  const fetcher = vi.fn(async () => Response.json({ path: null }));
  vi.stubGlobal('fetch', fetcher);
  const { container } = render(
    <EventOrderFolder eventId="event-1" csrfToken="csrf" />,
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalled());
  expect(container.innerHTML).toBe('');
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('x', { status: 500 })),
  );
  const failed = render(
    <EventOrderFolder eventId="event-2" csrfToken="csrf" />,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(failed.container.innerHTML).toBe('');
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  const offline = render(
    <EventOrderFolder eventId="event-3" csrfToken="csrf" />,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(offline.container.innerHTML).toBe('');
});
