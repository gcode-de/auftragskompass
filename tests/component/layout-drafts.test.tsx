import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  EventLayoutDrafts,
  type LayoutDraft,
} from '../../apps/admin/src/EventLayoutDrafts.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const draft = (value: Partial<LayoutDraft> = {}): LayoutDraft => ({
  id: 'draft-1',
  version: 1,
  fileName: 'fiktiv.png',
  width: 400,
  height: 600,
  note: '',
  createdAt: '2031-05-01T08:00:00Z',
  decision: null,
  decisionText: '',
  decidedBy: null,
  decidedAt: null,
  inPortal: false,
  deviceCheckedAt: null,
  ...value,
});
const show = () =>
  render(
    <EventLayoutDrafts
      eventId="event-1"
      csrfToken="csrf-1"
      timeZone="Europe/Berlin"
    />,
  );
function server(
  list: LayoutDraft[],
  answer: (body: Record<string, unknown>) => Response = () =>
    Response.json(list),
) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!init) return Response.json(list);
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      sent.push({ url, body });
      return answer(body);
    }),
  );
  return sent;
}

test('a draft goes to the customer with a note and a mail', async () => {
  let refused = true;
  const sent = server([], () =>
    refused
      ? Response.json({ error: 'file_unreadable' }, { status: 400 })
      : Response.json([draft()]),
  );
  show();
  const pick = await screen.findByLabelText(/Entwurf hochladen/);
  expect(screen.queryByRole('button')).toBeNull();
  fireEvent.change(pick, {
    target: { files: [new File(['x'], 'fiktiv.png', { type: 'image/png' })] },
  });
  fireEvent.change(screen.getByLabelText(/Hinweis für den Kunden/), {
    target: { value: 'Fiktiver Hinweis' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Zur Freigabe schicken' }),
  );
  await screen.findByText(/lässt sich nicht lesen/);
  refused = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Zur Freigabe schicken' }),
  );
  await screen.findByText(/Die Mail an den Kunden steht im Postausgang/);
  expect(sent[1]!.body).toMatchObject({
    fileName: 'fiktiv.png',
    note: 'Fiktiver Hinweis',
    notify: true,
  });
  expect(screen.getByText('Wartet auf die Freigabe des Kunden')).toBeTruthy();
});

test('the answers stay with their version and lead to the next step', async () => {
  const approved = draft({
    id: 'draft-2',
    version: 2,
    decision: 'approved',
    decidedBy: 'Fictional Customer',
    decidedAt: '2031-05-03T08:00:00Z',
    inPortal: true,
  });
  const sent = server(
    [
      approved,
      draft({
        decision: 'changes',
        decisionText: 'Fiktiv: Name kleiner',
        decidedBy: 'Kunde',
        decidedAt: '2031-05-02T08:00:00Z',
        inPortal: true,
      }),
    ],
    () =>
      Response.json([{ ...approved, deviceCheckedAt: '2031-05-04T08:00:00Z' }]),
  );
  show();
  expect(
    await screen.findByText(
      'Freigegeben von Fictional Customer am 03.05.2031, 10:00 im Kundenportal',
    ),
  ).toBeTruthy();
  expect(screen.getByText('Fiktiv: Name kleiner')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ist auf dem Gerät' }));
  await screen.findByText('Auf dem Gerät seit 04.05.2031, 10:00');
  expect(sent[0]).toEqual({
    url: '/api/v1/events/event-1/print-layout-drafts/draft-2',
    body: { action: 'check' },
  });
});

test('an open draft can be approved by hand or withdrawn; failures say so', async () => {
  const sent = server([draft()], () => new Response('x', { status: 500 }));
  show();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Freigabe von Hand eintragen' }),
  );
  await screen.findByText('Nicht gespeichert. Bitte erneut versuchen.');
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Zurückziehen',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Zurückziehen' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent.map((entry) => entry.body.action)).toEqual([
    'approve',
    'withdraw',
  ]);
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('x', { status: 500 })),
  );
  show();
  expect(await screen.findByText('Entwürfe nicht geladen.')).toBeTruthy();
});
