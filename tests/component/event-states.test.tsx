import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { EventStatesPanel } from '../../apps/admin/src/EventStatesPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function state(id: string, baseStatus: string, name: string, extra = {}) {
  return {
    id,
    baseStatus,
    name,
    emoji: '',
    position: 0,
    version: 1,
    eventCount: 0,
    ...extra,
  };
}

function server() {
  let rows = [
    state('s-inquiry', 'inquiry', 'Anfrage'),
    state('s-option', 'option', 'Option', { eventCount: 2 }),
    state('s-wait', 'option', 'Warte auf Vertrag', {
      emoji: '📝',
      position: 1,
    }),
    state('s-booked', 'booked', 'Gebucht'),
  ];
  const calls: { url: string; method: string; body?: unknown }[] = [];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET';
    if (method === 'GET') return Response.json(rows);
    const body = options?.body ? JSON.parse(String(options.body)) : undefined;
    calls.push({ url, method, body });
    if (method === 'POST') {
      const row = state('s-new', body.baseStatus, body.name, {
        emoji: body.emoji,
      });
      rows = [...rows, row];
      return Response.json(row, { status: 201 });
    }
    if (method === 'PUT') {
      if (body.name === 'Gebucht doppelt')
        return Response.json({ error: 'name_exists' }, { status: 409 });
      rows = rows.map((row) =>
        url.endsWith(row.id)
          ? { ...row, ...body, version: row.version + 1 }
          : row,
      );
      return Response.json(rows.find((row) => url.endsWith(row.id)));
    }
    rows = rows.filter((row) => !url.includes('/' + row.id + '?'));
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetcher);
  return calls;
}

test('statuses are grouped by base, renamed, added and the last of a base cannot be deleted', async () => {
  const calls = server();
  render(<EventStatesPanel csrfToken="csrf" />);
  await screen.findByRole('button', { name: 'Bearbeiten: Warte auf Vertrag' });
  expect(screen.getByText('· 2 Events')).toBeTruthy();
  const lastBooked = screen.getByRole('button', { name: 'Löschen: Gebucht' });
  expect((lastBooked as HTMLButtonElement).disabled).toBe(true);
  expect(lastBooked.getAttribute('title')).toMatch(/nur umbenennen/);

  fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten: Gebucht' }));
  expect(
    (screen.getByLabelText('Grundstatus') as HTMLSelectElement).disabled,
  ).toBe(true);
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Gebucht doppelt' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Diesen Namen gibt es schon.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Fix gebucht' },
  });
  fireEvent.change(screen.getByLabelText('Emoji (optional)'), {
    target: { value: '✅' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByRole('button', { name: 'Bearbeiten: Fix gebucht' });
  expect(calls.at(-1)).toEqual({
    url: '/api/v1/event-states/s-booked',
    method: 'PUT',
    body: { name: 'Fix gebucht', emoji: '✅', position: 0, version: 1 },
  });

  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Abgesagt wegen Wetter' },
  });
  fireEvent.change(screen.getByLabelText('Grundstatus'), {
    target: { value: 'cancelled' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByRole('button', {
    name: 'Bearbeiten: Abgesagt wegen Wetter',
  });
  expect(calls.at(-1)).toMatchObject({
    method: 'POST',
    body: { baseStatus: 'cancelled', name: 'Abgesagt wegen Wetter', emoji: '' },
  });
});

test('deleting a status moves its events to the chosen sibling', async () => {
  const calls = server();
  render(<EventStatesPanel csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Löschen: Option' }),
  );
  const group = screen.getByRole('group', { name: '„Option“ löschen' });
  expect(
    (
      within(group).getByLabelText(
        /Events mit diesem Status/,
      ) as HTMLSelectElement
    ).value,
  ).toBe('s-wait');
  fireEvent.click(within(group).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('group', { name: '„Option“ löschen' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Löschen: Option' }));
  fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }));
  expect(await screen.findByText('„Option“ gelöscht.')).toBeTruthy();
  expect(calls.at(-1)).toEqual({
    url: '/api/v1/event-states/s-option?version=1&replacementId=s-wait',
    method: 'DELETE',
    body: undefined,
  });
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Bearbeiten: Option' }),
    ).toBeNull(),
  );
});

test('a failed load is an alert and a lost connection keeps the input', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<EventStatesPanel csrfToken="csrf" />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Neu' } });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Verbindung fehlgeschlagen/)).toBeTruthy();
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Neu');
});
