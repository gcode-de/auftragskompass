import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EventGuestGallery } from '../../apps/admin/src/EventGuestGallery.js';
import { EventPhotoRelease } from '../../apps/admin/src/EventPhotoRelease.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const link = (token: string, published = true) => ({
  gallery: {
    url: `https://fotos.example.invalid/galerie/${token}`,
    createdAt: '2031-06-20T10:00:00.000Z',
    published,
  },
});

test('the gallery link is copied, renewed after a confirmation and blocked', async () => {
  const answers: Record<string, unknown[]> = {
    GET: [link('erster')],
    POST: [link('zweiter', false)],
    DELETE: [{ gallery: null }],
  };
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(answers[init?.method ?? 'GET']!.shift()),
  );
  vi.stubGlobal('fetch', fetcher);
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<EventGuestGallery eventId="event-1" csrfToken="csrf-1" />);
  const field = (await screen.findByLabelText(
    'Galerie-Link für Gäste',
  )) as HTMLInputElement;
  expect(field.value).toBe('https://fotos.example.invalid/galerie/erster');
  expect(
    screen.getByText('Online · zeigt nur die Fotos, keine Dokumente'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Link kopieren' }));
  expect(await screen.findByText('Link kopiert.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(
    'https://fotos.example.invalid/galerie/erster',
  );
  // Declining the confirmation changes nothing.
  fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }));
  expect(fetcher).toHaveBeenCalledTimes(1);
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }));
  expect(await screen.findByText('Neuer Galerie-Link erstellt.')).toBeTruthy();
  expect(field.value).toBe('https://fotos.example.invalid/galerie/zweiter');
  expect(screen.getByText(/Wird übertragen/)).toBeTruthy();
  expect(fetcher).toHaveBeenLastCalledWith('/api/v1/events/event-1/gallery', {
    method: 'POST',
    headers: { 'x-csrf-token': 'csrf-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sperren' }));
  expect(await screen.findByText('Galerie-Link gesperrt.')).toBeTruthy();
  expect(
    screen.getByText(
      'Kein Galerie-Link: Die Fotos sind nur im Kundenportal sichtbar.',
    ),
  ).toBeTruthy();
});

test('without a link one is created, and a failure is reported', async () => {
  const answers = [
    Response.json({ gallery: null }),
    new Response('x', { status: 500 }),
    Response.json(link('neu')),
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => answers.shift()!),
  );
  const confirm = vi.spyOn(window, 'confirm');
  render(<EventGuestGallery eventId="event-1" csrfToken="csrf-1" />);
  const create = await screen.findByRole('button', {
    name: 'Galerie-Link erzeugen',
  });
  fireEvent.click(create);
  expect(
    await screen.findByText('Das hat nicht geklappt. Bitte erneut versuchen.'),
  ).toBeTruthy();
  fireEvent.click(create);
  expect(await screen.findByText('Galerie-Link erstellt.')).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
});

test('a copy the browser refuses selects the link instead', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(link('erster'))),
  );
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
  });
  render(<EventGuestGallery eventId="event-1" csrfToken="csrf-1" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Link kopieren' }));
  expect(
    await screen.findByText('Link markiert. Mit Strg+C bzw. ⌘C kopieren.'),
  ).toBeTruthy();
});

test('the photo card shows the gallery link only while photos are live', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url.endsWith('/gallery')
          ? link('erster')
          : {
              delivery: {
                state: 'released',
                problem: null,
                files: 2,
                bytes: 1024 ** 2,
                releasedAt: '2031-06-20T10:00:00.000Z',
                mail: 'queued',
              },
            },
      ),
    ),
  );
  render(<EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />);
  expect(await screen.findByLabelText('Galerie-Link für Gäste')).toBeTruthy();
});

// DESIGN-61 (Nr. 26): the audience comes first and names the content.
test('the guest row states its audience and its content', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(link('erster'))),
  );
  render(<EventGuestGallery eventId="event-1" csrfToken="csrf-1" />);
  expect(await screen.findByText('Für Gäste')).toBeTruthy();
  expect(screen.getByText(/nur die Fotos aus dem Auftragsordner/)).toBeTruthy();
  // The state row keeps naming what guests do not see.
  expect(
    screen.getByText('Online · zeigt nur die Fotos, keine Dokumente'),
  ).toBeTruthy();
});

// DESIGN-61 (Nr. 26): the preview comes before sharing, and copying stays
// out until the access is valid.
test('an unpublished gallery link offers the preview but no copy', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(link('erster', false))),
  );
  render(<EventGuestGallery eventId="event-1" csrfToken="csrf-1" />);
  expect(await screen.findByText(/Wird übertragen/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Vorschau' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Link kopieren' })).toBeNull();
});
