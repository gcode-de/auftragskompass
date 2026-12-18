import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { EventOrderFolder } from '../../apps/admin/src/EventOrderFolder.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const path = '2031/FB 2031-06-14 Fictional Company';
const answer = (body: unknown) => vi.fn(async () => Response.json(body));

// DESIGN-62 (Nr. 27): exactly one fitting state row for the current state.
test('the ready folder shows the path and offers copying it', async () => {
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const fetcher = answer({ path, state: 'ready' });
  vi.stubGlobal('fetch', fetcher);
  render(<EventOrderFolder eventId="event-1" csrfToken="csrf" />);
  const card = await screen.findByRole('region', { name: 'Auftragsordner' });
  expect(card.querySelector('code')!.textContent).toBe('Aufträge/' + path);
  expect(fetcher).toHaveBeenCalledWith('/api/v1/events/event-1/order-folder');
  // The copy button offers the full relative path, not just the tail.
  // A copy action names its quiet tier like the calendar copy (DESIGN-76).
  expect(
    (screen.getByRole('button', { name: 'Pfad kopieren' }) as HTMLButtonElement)
      .className,
  ).toContain('secondary-action');
  fireEvent.click(screen.getByRole('button', { name: 'Pfad kopieren' }));
  expect(await screen.findByText('Pfad kopiert.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith('Aufträge/' + path);
});

test('a refused copy marks the path for a manual copy instead', async () => {
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
  });
  vi.stubGlobal('fetch', answer({ path, state: 'ready' }));
  render(<EventOrderFolder eventId="event-1" csrfToken="csrf" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pfad kopieren' }));
  expect(
    await screen.findByText('Pfad markiert. Mit Strg+C bzw. ⌘C kopieren.'),
  ).toBeTruthy();
});

test('a pending folder says it is being prepared', async () => {
  vi.stubGlobal('fetch', answer({ path: null, state: 'pending' }));
  render(<EventOrderFolder eventId="event-1" csrfToken="csrf" />);
  expect(
    await screen.findByRole('region', { name: 'Auftragsordner' }),
  ).toBeTruthy();
  expect(screen.getByText(/Wird vorbereitet/)).toBeTruthy();
  // No copy option and no failure claim while the state is confirmed.
  expect(screen.queryByRole('button', { name: 'Pfad kopieren' })).toBeNull();
  expect(screen.queryByText(/Status unbekannt/)).toBeNull();
});

test('a load failure says the status is unknown and offers a re-check', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('x', { status: 500 })),
  );
  const view = render(<EventOrderFolder eventId="event-1" csrfToken="csrf" />);
  expect(await screen.findByText(/Status unbekannt/)).toBeTruthy();
  // A re-check stays a quiet tier like every other retry (DESIGN-76/H036).
  expect(
    (screen.getByRole('button', { name: 'Erneut prüfen' }) as HTMLButtonElement)
      .className,
  ).toContain('tertiary-action');
  // The re-check loads again and shows the folder once it answers.
  vi.stubGlobal('fetch', answer({ path, state: 'ready' }));
  fireEvent.click(screen.getByRole('button', { name: 'Erneut prüfen' }));
  expect(await screen.findByText('Aufträge/' + path)).toBeTruthy();
  expect(view.container.innerHTML).not.toContain('Status unbekannt');
});

test('an offline load stays honestly unknown', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  render(<EventOrderFolder eventId="event-1" csrfToken="csrf" />);
  expect(await screen.findByText(/Status unbekannt/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Erneut prüfen' })).toBeTruthy();
});

test('an event that never gets a folder stays quiet', async () => {
  const fetcher = answer({ path: null, state: 'none' });
  vi.stubGlobal('fetch', fetcher);
  const { container } = render(
    <EventOrderFolder eventId="event-1" csrfToken="csrf" />,
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalled());
  expect(container.innerHTML).toBe('');
});
