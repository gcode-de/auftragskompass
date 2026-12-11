import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { EventPhotoRelease } from '../../apps/admin/src/EventPhotoRelease.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const delivery = (overrides: Record<string, unknown>) => ({
  state: 'released',
  problem: null,
  files: 124,
  bytes: 3.2 * 1024 ** 3,
  releasedAt: '2031-06-20T10:00:00.000Z',
  ...overrides,
});

test('releasing starts reading the folder and shows the result once ready', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const answers = [
    Response.json({ delivery: null }),
    Response.json({
      delivery: delivery({
        state: 'scanning',
        files: 0,
        bytes: 0,
        releasedAt: null,
      }),
    }),
    Response.json({ delivery: delivery({ mail: 'queued' }) }),
  ];
  const fetcher = vi.fn(async () => answers.shift()!);
  vi.stubGlobal('fetch', fetcher);
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  expect(
    await screen.findByText(/Lege die fertigen Fotos in den Ordner „Fotos“/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Fotos freigeben' }));
  expect(await screen.findByText('Fotos werden eingelesen …')).toBeTruthy();
  expect(
    (
      screen.getByRole('button', {
        name: 'Fotos freigeben',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(fetcher).toHaveBeenNthCalledWith(2, '/api/v1/events/event-1/photos', {
    method: 'POST',
    headers: { 'x-csrf-token': 'csrf-1' },
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(
    await screen.findByText(
      '124 Fotos (3,2 GB) im Kundenportal. Die Info-Mail an den Kunden ist unterwegs.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Fotos neu einlesen' }),
  ).toBeTruthy();
});

test('problems are named and keep the photos already shown', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        delivery: delivery({
          state: 'failed',
          problem: 'too_large',
          files: 1,
          bytes: 5 * 1024 ** 2,
        }),
      }),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      'Mehr als 10 GB oder 3.000 Fotos. Bitte den Ordner verkleinern. 1 Foto (5 MB) im Kundenportal.',
    ),
  ).toBeTruthy();
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        delivery: delivery({
          state: 'failed',
          problem: 'no_photos',
          files: 0,
          bytes: 0,
          releasedAt: null,
        }),
      }),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      'Im Ordner „Fotos“ liegen keine JPG- oder PNG-Dateien.',
    ),
  ).toBeTruthy();
});

test('a refused or failed release is reported', async () => {
  const answers: (() => Response)[] = [
    () => Response.json({ delivery: null }),
    () => Response.json({ error: 'no_folder' }, { status: 409 }),
    () => {
      throw new Error('offline');
    },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => answers.shift()!()),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  const button = await screen.findByRole('button', { name: 'Fotos freigeben' });
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain('Lege'),
  );
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Die Freigabe ist fehlgeschlagen.',
  );
  fireEvent.click(button);
  await waitFor(() =>
    expect((button as HTMLButtonElement).disabled).toBe(false),
  );
  expect(screen.getByRole('alert').textContent).toBe(
    'Die Freigabe ist fehlgeschlagen.',
  );
});

test('a mail that was kept back names its reason', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        delivery: delivery({
          files: 1,
          bytes: 5 * 1024 ** 2,
          mail: 'no_template',
        }),
      }),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      '1 Foto (5 MB) im Kundenportal. Keine Info-Mail: Unter Einstellungen → Vorlagen ist keine Vorlage „Fotos verfügbar“ gewählt.',
    ),
  ).toBeTruthy();
});
