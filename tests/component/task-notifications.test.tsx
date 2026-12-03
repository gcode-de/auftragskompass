import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { TaskNotificationSettings } from '../../apps/admin/src/TaskNotifications.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const defaults = {
  enabled: false,
  channels: ['email'],
  recipients: '',
  time: '09:00',
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  onlyWhenDue: true,
  version: 0,
};

function stub(responses: Response[]) {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options?.method === 'PUT'
      ? responses.shift()!
      : new Response(JSON.stringify(defaults)),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

const save = () =>
  fireEvent.click(
    screen.getByRole('button', { name: 'Zusammenfassung speichern' }),
  );

test('shows the defaults and saves channel, time, weekdays and the switch', async () => {
  const fetcher = stub([
    new Response(
      JSON.stringify({
        ...defaults,
        enabled: true,
        channels: ['email', 'telegram'],
        recipients: 'fictional@example.invalid',
        time: '07:30',
        weekdays: [1, 2, 3, 4, 5, 6],
        onlyWhenDue: false,
        version: 1,
      }),
    ),
  ]);
  render(<TaskNotificationSettings csrfToken="csrf" />);
  const enabled = await screen.findByRole('checkbox', {
    name: 'Zusammenfassung senden',
  });
  expect(enabled).toHaveProperty('checked', false);
  expect(screen.getByLabelText('Uhrzeit')).toHaveProperty('value', '09:00');
  expect(screen.getByRole('checkbox', { name: 'Sonntag' })).toHaveProperty(
    'checked',
    true,
  );
  fireEvent.click(enabled);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Telegram' }));
  fireEvent.change(screen.getByLabelText('Zieladresse(n)'), {
    target: { value: ' fictional@example.invalid ' },
  });
  fireEvent.change(screen.getByLabelText('Uhrzeit'), {
    target: { value: '07:30' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sonntag' }));
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Nur senden, wenn etwas fällig ist' }),
  );
  save();
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  const [url, options] = fetcher.mock.calls.at(-1)!;
  expect(url).toBe('/api/v1/settings/task-notifications');
  expect(options?.headers).toMatchObject({ 'x-csrf-token': 'csrf' });
  expect(JSON.parse(options!.body as string)).toEqual({
    enabled: true,
    channels: ['email', 'telegram'],
    recipients: 'fictional@example.invalid',
    time: '07:30',
    weekdays: [1, 2, 3, 4, 5, 6],
    onlyWhenDue: false,
    version: 0,
  });
  // Without e-mail there is no address field.
  fireEvent.click(screen.getByRole('checkbox', { name: 'E-Mail' }));
  expect(screen.queryByLabelText('Zieladresse(n)')).toBeNull();
});

test('explains what is missing before it saves', async () => {
  const fetcher = stub([]);
  render(<TaskNotificationSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('checkbox', { name: 'Zusammenfassung senden' }),
  );
  save();
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Bitte eine Zieladresse für die E-Mail angeben.',
  );
  fireEvent.click(screen.getByRole('checkbox', { name: 'E-Mail' }));
  save();
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'Bitte mindestens einen Kanal wählen.',
    ),
  );
  for (const day of [
    'Montag',
    'Dienstag',
    'Mittwoch',
    'Donnerstag',
    'Freitag',
    'Samstag',
    'Sonntag',
  ])
    fireEvent.click(screen.getByRole('checkbox', { name: day }));
  save();
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'Bitte mindestens einen Wochentag wählen.',
    ),
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('names a conflict, a refused address and a failed save', async () => {
  stub([
    new Response(null, { status: 409 }),
    new Response(JSON.stringify({ error: 'invalid_recipients' }), {
      status: 400,
    }),
    new Response(null, { status: 500 }),
  ]);
  render(<TaskNotificationSettings csrfToken="csrf" />);
  await screen.findByRole('checkbox', { name: 'Zusammenfassung senden' });
  for (const text of [
    'Inzwischen geändert. Bitte die Seite neu laden.',
    'Bitte die Zieladressen prüfen.',
    'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
  ]) {
    save();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(text),
    );
  }
});

test('says when the settings cannot be loaded', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 403 })),
  );
  render(<TaskNotificationSettings csrfToken="csrf" />);
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Benachrichtigung konnte nicht geladen werden.',
  );
  expect(screen.queryByRole('button')).toBeNull();
});
