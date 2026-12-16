import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { EventLibraryFiles } from '../../apps/admin/src/EventLibraryFiles.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('drops multiple files into the event and keeps individual failures', async () => {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        const body = JSON.parse(String(options.body)) as Record<
          string,
          unknown
        >;
        posts.push(body);
        return Response.json(
          {
            id: '44444444-4444-4444-8444-444444444444',
            displayName: body.displayName,
            mediaType: 'application/pdf',
            sizeBytes: 1,
            state: 'available',
            scanState: 'not_scanned',
            eventId: body.eventId,
          },
          { status: 201 },
        );
      }
      return Response.json([]);
    }),
  );
  render(
    <EventLibraryFiles
      eventId="11111111-1111-4111-8111-111111111111"
      csrfToken="synthetic"
      active
    />,
  );
  fireEvent.drop(screen.getByTestId('event-file-drop'), {
    dataTransfer: {
      files: [
        new File(['x'], 'Fiktiv.pdf', { type: 'application/pdf' }),
        new File(['x'], 'Fiktiv.exe', { type: 'application/octet-stream' }),
      ],
    },
  });
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]?.eventId).toBe('11111111-1111-4111-8111-111111111111');
  expect(await screen.findByText(/Fiktiv.exe.*Dateityp/)).toBeTruthy();
  expect(await screen.findByText(/Fiktiv.pdf.*Hochgeladen/)).toBeTruthy();
});

test('retries only the failed upload with the same request ID', async () => {
  const posts: Record<string, unknown>[] = [];
  let failed = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method !== 'POST') return Response.json([]);
      const body = JSON.parse(String(options.body)) as Record<string, unknown>;
      posts.push(body);
      if (body.displayName === 'Zwei.pdf' && !failed) {
        failed = true;
        throw Error('connection');
      }
      return Response.json(
        {
          id:
            body.displayName === 'Eins.pdf'
              ? '44444444-4444-4444-8444-444444444444'
              : '55555555-5555-4555-8555-555555555555',
          displayName: body.displayName,
          mediaType: 'application/pdf',
          sizeBytes: 1,
          state: 'available',
          scanState: 'not_scanned',
          eventId: body.eventId,
        },
        { status: 201 },
      );
    }),
  );
  render(
    <EventLibraryFiles
      eventId="11111111-1111-4111-8111-111111111111"
      csrfToken="synthetic"
      active
    />,
  );
  fireEvent.change(screen.getByLabelText('Dateien wählen'), {
    target: {
      files: [
        new File(['x'], 'Eins.pdf', { type: 'application/pdf' }),
        new File(['y'], 'Zwei.pdf', { type: 'application/pdf' }),
      ],
    },
  });
  const retry = await screen.findByRole('button', {
    name: 'Erneut versuchen: Zwei.pdf',
  });
  await waitFor(() => expect(retry.hasAttribute('disabled')).toBe(false));
  fireEvent.click(retry);
  await screen.findByText(/Zwei.pdf.*Hochgeladen/);
  expect(posts.map((post) => post.displayName)).toEqual([
    'Eins.pdf',
    'Zwei.pdf',
    'Zwei.pdf',
  ]);
  expect(posts[1]?.requestId).toBe(posts[2]?.requestId);
});

test('rejects empty and oversized files without sending', async () => {
  const fetcher = vi.fn(async () => Response.json([]));
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventLibraryFiles
      eventId="11111111-1111-4111-8111-111111111111"
      csrfToken="synthetic"
      active
    />,
  );
  fireEvent.change(screen.getByLabelText('Dateien wählen'), {
    target: {
      files: [
        new File([], 'Leer.pdf', { type: 'application/pdf' }),
        new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'Gross.pdf', {
          type: 'application/pdf',
        }),
      ],
    },
  });
  expect(await screen.findByText(/Leer.pdf.*leer/)).toBeTruthy();
  expect(await screen.findByText(/Gross.pdf.*10 MiB/)).toBeTruthy();
  expect(
    fetcher.mock.calls.every((call) => (call as unknown[]).length === 1),
  ).toBe(true);
});

test('shows server rejection without retry and dismisses failed entries', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method === 'POST'
        ? new Response(null, { status: 415 })
        : Response.json([]),
    ),
  );
  render(
    <EventLibraryFiles
      eventId="11111111-1111-4111-8111-111111111111"
      csrfToken="synthetic"
      active
    />,
  );
  fireEvent.drop(screen.getByTestId('event-file-drop'), {
    dataTransfer: {
      files: [new File(['x'], 'Falsch.pdf', { type: 'application/pdf' })],
    },
  });
  expect(await screen.findByText(/Falsch.pdf.*Dateiinhalt/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Erneut versuchen/ })).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Entfernen: Falsch.pdf' }),
  );
  expect(screen.queryByText(/Falsch.pdf.*Dateiinhalt/)).toBeNull();
});

test('clears successful status on a new batch and resets on event change', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method !== 'POST') return Response.json([]);
      const body = JSON.parse(String(options.body)) as {
        displayName: string;
        eventId: string;
      };
      return Response.json(
        {
          id: '44444444-4444-4444-8444-444444444444',
          displayName: body.displayName,
          eventId: body.eventId,
          state: 'available',
          scanState: 'not_scanned',
        },
        { status: 201 },
      );
    }),
  );
  const view = render(
    <EventLibraryFiles
      eventId="11111111-1111-4111-8111-111111111111"
      csrfToken="synthetic"
      active
    />,
  );
  fireEvent.change(screen.getByLabelText('Dateien wählen'), {
    target: { files: [new File(['x'], 'Erste.pdf')] },
  });
  await screen.findByText(/Erste.pdf.*Hochgeladen/);
  await waitFor(() =>
    expect(
      screen.getByLabelText('Dateien wählen').hasAttribute('disabled'),
    ).toBe(false),
  );
  fireEvent.change(screen.getByLabelText('Dateien wählen'), {
    target: { files: [new File(['x'], 'Zweite.pdf')] },
  });
  await screen.findByText(/Zweite.pdf.*Hochgeladen/);
  expect(screen.queryByText(/Erste.pdf.*Hochgeladen/)).toBeNull();
  view.rerender(
    <EventLibraryFiles
      eventId="22222222-2222-4222-8222-222222222222"
      csrfToken="synthetic"
      active
    />,
  );
  await waitFor(() =>
    expect(screen.queryByText(/Zweite.pdf.*Hochgeladen/)).toBeNull(),
  );
});
