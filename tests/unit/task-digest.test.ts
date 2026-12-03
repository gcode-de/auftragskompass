import { expect, test } from 'vitest';
import { renderTaskDigest } from '../../packages/core/src/task-notifications.js';

const task = (
  title: string,
  dueDate: string,
  extra: { dueTime?: string; eventName?: string; eventDate?: string } = {},
) => ({
  title,
  dueDate,
  dueTime: extra.dueTime ?? null,
  eventName: extra.eventName ?? null,
  eventDate: extra.eventDate ?? null,
});

test('groups overdue, today and reminders with a link to the task list', () => {
  const digest = renderTaskDigest(
    {
      today: '2031-03-10',
      weekday: 1,
      tasks: [
        task('Angebot nachfassen', '2031-03-07', {
          eventName: 'Fictional <party>',
          eventDate: '2031-06-20',
        }),
        task('Rückruf', '2031-03-10', { dueTime: '09:30' }),
      ],
      reminders: [
        {
          kind: 'offer',
          documentNumber: 'A-1',
          eventName: 'Fictional fair',
          eventDate: null,
        },
      ],
    },
    'https://admin.example.invalid/',
  );
  expect(digest.count).toBe(3);
  expect(digest.subject).toBe('Aufgaben am 10.03.2031: 3 fällig');
  expect(digest.text).toBe(
    [
      'Aufgaben für Montag, 10.03.2031',
      '',
      'Überfällig (1)',
      '- 07.03. Angebot nachfassen · Fictional <party> (20.06.2031)',
      '',
      'Heute (1)',
      '- 09:30 Rückruf',
      '',
      'Erinnerungen (1)',
      '- Angebot ohne Reaktion A-1 · Fictional fair',
      '',
      'Alle Aufgaben: https://admin.example.invalid/#tasks',
    ].join('\n'),
  );
  expect(digest.html).toContain('Fictional &lt;party&gt;');
  expect(digest.html).toContain(
    '<a href="https://admin.example.invalid/#tasks">Alle Aufgaben</a>',
  );
});

test('says so when nothing is due and omits the link without an origin', () => {
  const digest = renderTaskDigest(
    {
      today: '2031-03-16',
      weekday: 7,
      tasks: [],
      reminders: [
        {
          kind: 'inquiry',
          documentNumber: null,
          eventName: 'Fictional inquiry',
          eventDate: '2031-08-01',
        },
      ],
    },
    '',
  );
  expect(digest.text).toContain('Aufgaben für Sonntag, 16.03.2031');
  expect(digest.text).toContain(
    '- Anfrage unbeantwortet · Fictional inquiry (01.08.2031)',
  );
  expect(digest.text).not.toContain('Alle Aufgaben');
  const empty = renderTaskDigest(
    { today: '2031-03-16', weekday: 7, tasks: [], reminders: [] },
    '',
  );
  expect(empty.count).toBe(0);
  expect(empty.subject).toBe('Aufgaben am 16.03.2031: nichts fällig');
  expect(empty.text).toBe(
    'Aufgaben für Sonntag, 16.03.2031\n\nHeute ist nichts fällig.',
  );
});

test('stays within the Telegram limit and counts what it leaves out', () => {
  const tasks = Array.from({ length: 80 }, (_, index) =>
    task(`Fictional task ${index} ${'x'.repeat(80)}`, '2031-03-10'),
  );
  const digest = renderTaskDigest(
    { today: '2031-03-10', weekday: 1, tasks, reminders: [] },
    'https://admin.example.invalid',
  );
  expect(digest.text.length).toBeLessThanOrEqual(4096);
  const shown = digest.text.split('\n').filter((line) => line.startsWith('- '));
  expect(digest.text).toContain(`… und ${80 - shown.length} weitere`);
  expect(
    digest.text.endsWith('Alle Aufgaben: https://admin.example.invalid/#tasks'),
  ).toBe(true);
  expect(digest.count).toBe(80);
});
