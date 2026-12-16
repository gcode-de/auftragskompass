import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { EventLibraryFiles } from '../../apps/admin/src/EventLibraryFiles.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

const eventId = '11111111-1111-4111-8111-111111111111';
const nextEventId = '22222222-2222-4222-8222-222222222222';
function success(id = eventId) {
  return Response.json(
    {
      id: '44444444-4444-4444-8444-444444444444',
      displayName: 'Fiktiv.pdf',
      state: 'available',
      scanState: 'not_scanned',
      eventId: id,
    },
    { status: 201 },
  );
}
function mount() {
  return render(
    <EventLibraryFiles eventId={eventId} csrfToken="synthetic" active />,
  );
}
function drop(name = 'Fiktiv.pdf') {
  fireEvent.drop(screen.getByTestId('event-file-drop'), {
    dataTransfer: {
      files: [new File(['x'], name, { type: 'application/pdf' })],
    },
  });
}

test('highlights drag over, keeps highlight over children and clears on exit or empty drop', async () => {
  const fetcher = vi.fn(async () => Response.json([]));
  vi.stubGlobal('fetch', fetcher);
  mount();
  const zone = screen.getByTestId('event-file-drop');
  fireEvent.dragOver(zone);
  expect(zone.classList.contains('is-dragging')).toBe(true);
  fireEvent(
    zone,
    new MouseEvent('dragleave', {
      bubbles: true,
      relatedTarget: zone.querySelector('span'),
    }),
  );
  expect(zone.classList.contains('is-dragging')).toBe(true);
  fireEvent(
    zone,
    new MouseEvent('dragleave', {
      bubbles: true,
      relatedTarget: document.body,
    }),
  );
  expect(zone.classList.contains('is-dragging')).toBe(false);
  fireEvent.dragOver(zone);
  fireEvent.drop(zone, { dataTransfer: { files: [] } });
  expect(zone.classList.contains('is-dragging')).toBe(false);
  expect(
    fetcher.mock.calls.every((call) => (call as unknown[]).length === 1),
  ).toBe(true);
});

test('ignores a second drop while uploading and ignores a late reply after event change', async () => {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const posts: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method !== 'POST') return Response.json([]);
      posts.push(String(options.body));
      return delayed;
    }),
  );
  const view = mount();
  drop();
  await waitFor(() => expect(posts).toHaveLength(1));
  fireEvent.dragOver(screen.getByTestId('event-file-drop'));
  expect(
    screen.getByTestId('event-file-drop').classList.contains('is-dragging'),
  ).toBe(false);
  drop('Zweite.pdf');
  view.rerender(
    <EventLibraryFiles eventId={nextEventId} csrfToken="synthetic" active />,
  );
  await act(async () => {
    finish(success());
    await delayed;
  });
  await waitFor(() =>
    expect(
      screen.getByLabelText('Dateien wählen').hasAttribute('disabled'),
    ).toBe(false),
  );
  expect(posts).toHaveLength(1);
  expect(screen.queryByText(/Fiktiv.pdf.*Hochgeladen/)).toBeNull();
  expect(screen.queryByText(/Zweite.pdf/)).toBeNull();
});

test.each([503, 429])(
  'retries HTTP %i with the same request ID',
  async (status) => {
    const requests: { requestId: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method !== 'POST') return Response.json([]);
        requests.push(
          JSON.parse(String(options.body)) as { requestId: string },
        );
        return requests.length === 1
          ? new Response(null, { status })
          : success();
      }),
    );
    mount();
    drop();
    const retry = await screen.findByRole('button', {
      name: 'Erneut versuchen: Fiktiv.pdf',
    });
    await waitFor(() => expect(retry.hasAttribute('disabled')).toBe(false));
    fireEvent.click(retry);
    await screen.findByText(/Fiktiv.pdf.*Hochgeladen/);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.requestId).toBe(requests[1]?.requestId);
  },
);

test.each([null, { id: 'invalid' }, 'wrong-event'])(
  'keeps malformed or foreign responses retryable: %s',
  async (value) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method !== 'POST') return Response.json([]);
        return value === 'wrong-event'
          ? success(nextEventId)
          : Response.json(value, { status: 201 });
      }),
    );
    mount();
    drop();
    expect(
      await screen.findByText(/Fiktiv.pdf.*Uploadstand unklar/),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Erneut versuchen: Fiktiv.pdf' }),
    ).toBeTruthy();
  },
);

test('does not send a file whose read finishes after the event changes', async () => {
  const read = FileReader.prototype.readAsDataURL;
  let resume!: () => void;
  vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (
    this: FileReader,
    blob: Blob,
  ) {
    resume = () => read.call(this, blob);
  });
  const posts: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === 'POST') posts.push(String(options.body));
      return Response.json([]);
    }),
  );
  const view = mount();
  drop();
  await waitFor(() => expect(resume).toBeDefined());
  view.rerender(
    <EventLibraryFiles eventId={nextEventId} csrfToken="synthetic" active />,
  );
  await act(async () => {
    resume();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await waitFor(() =>
    expect(
      screen.getByLabelText('Dateien wählen').hasAttribute('disabled'),
    ).toBe(false),
  );
  expect(posts).toHaveLength(0);
});

test('handles cancelled and empty selections', async () => {
  const fetcher = vi.fn(async () => Response.json([]));
  vi.stubGlobal('fetch', fetcher);
  mount();
  const picker = screen.getByLabelText('Dateien wählen');
  fireEvent.change(picker, { target: { files: null } });
  fireEvent.change(picker, { target: { files: [] } });
  expect(screen.queryByLabelText('Uploadstatus')).toBeNull();
  expect(
    fetcher.mock.calls.every((call) => (call as unknown[]).length === 1),
  ).toBe(true);
});

test.each(['success', 'reject', 'error'] as const)(
  'ignores a delayed %s response body after changing events',
  async (kind) => {
    let resolveBody!: (body: unknown) => void;
    let rejectBody!: (error: Error) => void;
    const body = new Promise<unknown>((resolve, reject) => {
      resolveBody = resolve;
      rejectBody = reject;
    });
    const reply = new Response(null, { status: kind === 'error' ? 400 : 201 });
    const json = vi.spyOn(reply, 'json').mockImplementation(() => body);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === 'POST' ? reply : Response.json([]),
      ),
    );
    const view = mount();
    drop();
    await waitFor(() => expect(json).toHaveBeenCalled());
    view.rerender(
      <EventLibraryFiles eventId={nextEventId} csrfToken="synthetic" active />,
    );
    await act(async () => {
      if (kind === 'reject') rejectBody(Error('synthetic'));
      else
        resolveBody({
          id: '44444444-4444-4444-8444-444444444444',
          displayName: 'Fiktiv.pdf',
          state: 'available',
          scanState: 'not_scanned',
          eventId,
        });
      await body.catch(() => undefined);
    });
    await waitFor(() =>
      expect(
        screen.getByLabelText('Dateien wählen').hasAttribute('disabled'),
      ).toBe(false),
    );
    expect(screen.queryByLabelText('Uploadstatus')).toBeNull();
    expect(screen.queryByText('Fiktiv.pdf')).toBeNull();
  },
);

test('leaves modified library links to the browser', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  mount();
  fireEvent.click(screen.getByText('Datei aus der Bibliothek zuordnen'));
  const link = screen.getByRole('link', { name: 'Dateibibliothek öffnen' });
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    let prevented: boolean | undefined;
    document.addEventListener(
      'click',
      (event) => {
        prevented = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    fireEvent.click(link, { [modifier]: true });
    expect(prevented).toBe(false);
  }
});
