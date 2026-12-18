import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { CalendarFeedsPanel } from '../../apps/admin/src/CalendarFeedsPanel.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const resource = { id: 'fictional-resource', name: 'Fictional box' },
  input = {
    resourceId: null as string | null,
    description: false,
    eventType: false,
    internalLink: false,
  },
  row = { ...input, id: 'fictional-feed', expiresAt: '2031-01-01T00:00:00Z' },
  url = 'https://admin.example.invalid/feeds/v1/fictional-one-time-token.ics',
  eventType = { id: 'fictional-type', name: 'Fictional wedding type' };
test('creates optional scoped feeds, shows link once, rotates and revokes with CSRF', async () => {
  let rows: (typeof row)[] = [];
  const calls: RequestInit[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      if (options) {
        calls.push(options);
        if (options.method === 'POST')
          rows = [{ ...row, ...JSON.parse(options.body as string) }];
        if (options.method === 'DELETE') rows = [];
        return options.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ ...rows[0], url });
      }
      return Response.json(
        path.endsWith('/resources')
          ? [resource]
          : path.endsWith('/event_type')
            ? [eventType]
            : rows,
      );
    }),
  );
  render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  const create = screen.getByRole('button', { name: 'Abo erstellen' });
  await waitFor(() =>
    expect((create as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.change(screen.getByLabelText('Kalenderumfang'), {
    target: { value: resource.id },
  });
  // FEED-02: cancelled and unavailable start unchecked; the on-site content
  // and one event type are chosen here.
  expect(screen.getByLabelText('Annulliert')).toHaveProperty('checked', false);
  expect(screen.getByLabelText('Gebucht')).toHaveProperty('checked', true);
  for (const label of [
    'Eventbeschreibung aufnehmen',
    'Eventart und Paket aufnehmen',
    'Internen Eventlink aufnehmen',
    'Ansprechpartner mit Telefon und E-Mail aufnehmen',
    'Notizen aufnehmen (die zehn neuesten)',
    'Fictional wedding type',
  ])
    fireEvent.click(await screen.findByLabelText(label));
  fireEvent.click(create);
  expect(
    (
      (await screen.findByLabelText(
        'Neuer Kalenderlink (nur jetzt sichtbar)',
      )) as HTMLInputElement
    ).value,
  ).toBe(url);
  const created = {
    resourceId: resource.id,
    description: true,
    eventType: true,
    internalLink: true,
    contact: true,
    notes: true,
    statuses: ['inquiry', 'option', 'booked'],
    eventTypeIds: [eventType.id],
  };
  expect(JSON.parse(calls[0]!.body as string)).toEqual(created);
  // The list names what the feed carries.
  expect(
    await screen.findByText(
      /Anfrage, Option, Gebucht · Fictional wedding type · mit Kontakt, Notizen/,
    ),
  ).toBeTruthy();
  expect(calls[0]!.headers).toEqual({
    'content-type': 'application/json',
    'x-csrf-token': 'fictional-csrf',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Link erneuern' }));
  const rotate = await screen.findByRole('dialog', {
    name: 'Kalenderlink erneuern?',
  });
  fireEvent.click(within(rotate).getByRole('button', { name: 'Erneuern' }));
  await screen.findByText(/Den neuen Link jetzt/);
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[1]!.method).toBe('PUT');
  expect(JSON.parse(calls[1]!.body as string)).toEqual(created);
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Abo widerrufen',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Abo widerrufen' }));
  const revoke = await screen.findByRole('dialog', {
    name: 'Kalender-Abo widerrufen?',
  });
  fireEvent.click(within(revoke).getByRole('button', { name: 'Widerrufen' }));
  await screen.findByText(/Bereits heruntergeladene/);
  expect(
    screen.queryByLabelText('Neuer Kalenderlink (nur jetzt sichtbar)'),
  ).toBeNull();
  expect(calls[2]!.headers).toEqual({ 'x-csrf-token': 'fictional-csrf' });
  expect(screen.getByText('Keine aktiven Kalender-Abos.')).toBeTruthy();
});
test('load failures and uncertain mutations clear links and allow explicit reload', async () => {
  let failLoad = true,
    failMutation = false,
    offline = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      if (offline) throw Error('offline');
      if (options)
        return failMutation
          ? new Response(null, { status: 401 })
          : Response.json({ ...row, url });
      if (failLoad) return new Response(null, { status: 503 });
      return Response.json(
        path.endsWith('/resources')
          ? [resource]
          : [{ ...row, resourceId: 'fictional-missing-resource' }],
      );
    }),
  );
  render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  await screen.findByText('Kalender-Abos konnten nicht geladen werden.');
  failLoad = false;
  fireEvent.click(screen.getByRole('button', { name: 'Abos neu laden' }));
  await screen.findByText(/^Ressource ·.*läuft nicht ab/);
  fireEvent.click(screen.getByRole('button', { name: 'Abo erstellen' }));
  await screen.findByLabelText('Neuer Kalenderlink (nur jetzt sichtbar)');
  failMutation = true;
  fireEvent.click(screen.getByRole('button', { name: 'Abo erstellen' }));
  await screen.findByText(/Änderung nicht bestätigt/);
  expect(
    screen.queryByLabelText('Neuer Kalenderlink (nur jetzt sichtbar)'),
  ).toBeNull();
  offline = true;
  fireEvent.click(screen.getByRole('button', { name: 'Abos neu laden' }));
  await screen.findByText('Kalender-Abos konnten nicht geladen werden.');
  offline = false;
  failLoad = false;
  failMutation = false;
  fireEvent.click(screen.getByRole('button', { name: 'Abos neu laden' }));
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Link erneuern',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  offline = true;
  fireEvent.click(screen.getByRole('button', { name: 'Link erneuern' }));
  const offlineRotate = await screen.findByRole('dialog', {
    name: 'Kalenderlink erneuern?',
  });
  fireEvent.click(
    within(offlineRotate).getByRole('button', { name: 'Erneuern' }),
  );
  await screen.findByText(/Änderung nicht bestätigt/);
});
test('confirms rotation and revocation, then copies the new link (DESIGN-69)', async () => {
  const calls: RequestInit[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      if (options) {
        calls.push(options);
        return options.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ ...row, url });
      }
      return Response.json(
        path.endsWith('/resources') ? [resource] : [{ ...row }],
      );
    }),
  );
  render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Link erneuern',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  // Rotation names the effect before anything changes.
  fireEvent.click(screen.getByRole('button', { name: 'Link erneuern' }));
  const rotate = await screen.findByRole('dialog', {
    name: 'Kalenderlink erneuern?',
  });
  expect(rotate.textContent).toContain('ungültig');
  expect(rotate.textContent).toContain('Kalenderclient ersetzen');
  // Cancelling keeps the feed and sends nothing.
  fireEvent.click(within(rotate).getByRole('button', { name: 'Abbrechen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls).toHaveLength(0);
  // Confirming rotates, marks the old link invalid and shows the new one.
  fireEvent.click(screen.getByRole('button', { name: 'Link erneuern' }));
  const second = await screen.findByRole('dialog', {
    name: 'Kalenderlink erneuern?',
  });
  fireEvent.click(within(second).getByRole('button', { name: 'Erneuern' }));
  await screen.findByText(/vorherige Link ist damit ungültig/);
  expect(calls[0]!.method).toBe('PUT');
  // The new link copies with one action.
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Link kopieren' }));
  await screen.findByText('Der Link ist in der Zwischenablage.');
  expect(writeText).toHaveBeenCalledWith(url);
  Reflect.deleteProperty(navigator, 'clipboard');
  // Revocation confirms its lasting effect first.
  fireEvent.click(screen.getByRole('button', { name: 'Abo widerrufen' }));
  const revoke = await screen.findByRole('dialog', {
    name: 'Kalender-Abo widerrufen?',
  });
  expect(revoke.textContent).toContain('Bereits heruntergeladene');
  fireEvent.click(within(revoke).getByRole('button', { name: 'Widerrufen' }));
  await screen.findByText(/Bereits heruntergeladene/);
  expect(calls.at(-1)!.method).toBe('DELETE');
});

test('unmount ignores late successful or failed loading', async () => {
  const resolvers: ((r: Response) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolvers.push(r);
        }),
    ),
  );
  const first = render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  first.unmount();
  for (const resolve of resolvers) resolve(Response.json([]));
  await Promise.resolve();
  let reject!: (e: Error) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((_r, j) => {
          reject = j;
        }),
    ),
  );
  const second = render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  second.unmount();
  reject(Error('offline'));
  await Promise.resolve();
});

test('a feed needs at least one booking status', async () => {
  const calls: RequestInit[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, options?: RequestInit) => {
      if (options) calls.push(options);
      return Response.json([]);
    }),
  );
  render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  const create = screen.getByRole('button', { name: 'Abo erstellen' });
  await waitFor(() =>
    expect((create as HTMLButtonElement).disabled).toBe(false),
  );
  for (const label of ['Anfrage', 'Option', 'Gebucht'])
    fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(create);
  expect(
    await screen.findByText('Bitte mindestens einen Buchungsstatus wählen.'),
  ).toBeTruthy();
  expect(calls).toHaveLength(0);
});

test('the new calendar link marks itself for copying when it receives focus (DESIGN-74)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      if (options?.method === 'POST')
        return Response.json({
          ...row,
          ...JSON.parse(options.body as string),
          url,
        });
      return Response.json(
        path.endsWith('/resources')
          ? [resource]
          : path.endsWith('/event_type')
            ? [eventType]
            : [row],
      );
    }),
  );
  render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  const create = screen.getByRole('button', { name: 'Abo erstellen' });
  await waitFor(() =>
    expect((create as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.click(create);
  const link = (await screen.findByLabelText(
    'Neuer Kalenderlink (nur jetzt sichtbar)',
  )) as HTMLInputElement;
  expect(link.value).toBe(url);
  // A caret at the start is the state where copying without selection would
  // grab nothing; focusing must mark the whole link from there (DESIGN-74).
  link.setSelectionRange(0, 0);
  fireEvent.focus(link);
  expect(link.selectionStart).toBe(0);
  expect(link.selectionEnd).toBe(url.length);
});
