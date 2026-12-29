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
      '1 Foto (5 MB) im Kundenportal. Keine Info-Mail: Unter Einstellungen → Kundenportal ist keine Vorlage „Fotos verfügbar“ gewählt.',
    ),
  ).toBeTruthy();
});

test('the card names the deletion date, the warnings and a held schedule', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        delivery: delivery({
          files: 1,
          bytes: 5 * 1024 ** 2,
          mail: 'queued',
          retentionDays: 30,
          deletesAt: '2031-08-03T10:00:00.000Z',
          warnedAt: '2031-07-20T10:00:00.000Z',
          extendedAt: '2031-07-21T10:00:00.000Z',
          finalWarnedAt: null,
          deletedAt: null,
          retentionMail: 'queued',
        }),
      }),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  const status = await screen.findByRole('status');
  await waitFor(() =>
    expect(status.textContent).toContain(
      'Im Portal bis 03.08.2031. Vom Kunden am 21.07.2031 verlängert. Lösch-Warnung am 20.07.2031 gesendet.',
    ),
  );
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        delivery: delivery({
          mail: 'queued',
          retentionDays: 30,
          deletesAt: '2031-08-03T10:00:00.000Z',
          warnedAt: '2031-07-20T10:00:00.000Z',
          finalWarnedAt: '2031-07-27T10:00:00.000Z',
          extendedAt: null,
          deletedAt: null,
          retentionMail: 'no_account',
        }),
      }),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Letzte Warnung am 27.07.2031 gesendet. Die Warnung wartet und es wird nicht gelöscht: es ist kein Mail-Konto eingerichtet.',
    ),
  );
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        delivery: delivery({
          files: 0,
          bytes: 0,
          mail: 'queued',
          retentionDays: 30,
          deletesAt: null,
          deletedAt: '2031-08-03T10:00:00.000Z',
        }),
      }),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      'Am 03.08.2031 aus dem Kundenportal gelöscht; der NAS-Ordner bleibt.',
    ),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Fotos freigeben' })).toBeTruthy();
  expect(screen.queryByLabelText('Frist (Tage ab Freigabe)')).toBeNull();
});

test('the period of the event is saved from the card', async () => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) =>
    init?.method === 'PUT'
      ? url.endsWith('/retention') &&
        JSON.parse(String(init.body)).retentionDays === 60
        ? Response.json({
            delivery: delivery({
              mail: 'queued',
              retentionDays: 60,
              deletesAt: '2031-09-02T10:00:00.000Z',
            }),
          })
        : new Response('x', { status: 500 })
      : Response.json({
          delivery: delivery({
            mail: 'queued',
            retentionDays: 30,
            deletesAt: '2031-08-03T10:00:00.000Z',
          }),
        }),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  const days = (await screen.findByLabelText(
    'Frist (Tage ab Freigabe)',
  )) as HTMLInputElement;
  expect(days.value).toBe('30');
  const save = screen.getByRole('button', { name: 'Frist speichern' });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(days, { target: { value: '5' } });
  fireEvent.click(save);
  expect(
    await screen.findByText('Die Frist konnte nicht gespeichert werden.'),
  ).toBeTruthy();
  fireEvent.change(days, { target: { value: '60' } });
  fireEvent.click(save);
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Im Portal bis 02.09.2031.',
    ),
  );
  expect(days.value).toBe('60');
  expect(fetcher).toHaveBeenLastCalledWith(
    '/api/v1/events/event-1/photos/retention',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'csrf-1' },
      body: JSON.stringify({ retentionDays: 60 }),
    },
  );
});
