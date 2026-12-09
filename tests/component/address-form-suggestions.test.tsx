import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AddressFormSuggestions } from '../../apps/admin/src/AddressFormSuggestions.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rows = [
  {
    contactId: '11111111-1111-4111-8111-111111111111',
    name: 'Alex Beispiel',
    version: 3,
    current: 'formal',
    suggested: 'informal',
    mails: 2,
  },
  {
    contactId: '22222222-2222-4222-8222-222222222222',
    name: 'Eva Muster',
    version: 1,
    current: 'informal',
    suggested: 'formal',
    mails: 1,
  },
];

test('suggestions are searched on request and taken over one by one', async () => {
  const posts: { url: string; body: unknown; csrf: string }[] = [];
  const answers = [
    () => Response.json({ id: rows[0]!.contactId }),
    () => new Response('{}', { status: 409 }),
    () => {
      throw new Error('offline');
    },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (!options) return Response.json({ checked: 5, suggestions: rows });
      posts.push({
        url,
        body: JSON.parse(String(options.body)),
        csrf: (options.headers as Record<string, string>)['x-csrf-token']!,
      });
      return answers.shift()!();
    }),
  );
  render(<AddressFormSuggestions csrfToken="csrf" />);
  // Nothing is read before the operator asks.
  expect(screen.queryByText(/geprüft/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Vorschläge suchen' }));
  await screen.findByText('5 Kontakte mit gesendeten Mails geprüft.');
  expect(screen.getByText('Alex Beispiel').getAttribute('href')).toBe(
    '#contact-' + rows[0]!.contactId,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Alex Beispiel: Du übernehmen' }),
  );
  await screen.findByText('Alex Beispiel: jetzt Du.');
  expect(posts[0]).toEqual({
    url: '/api/v1/contacts/' + rows[0]!.contactId + '/address-form',
    body: { addressForm: 'informal', version: 3 },
    csrf: 'csrf',
  });
  expect(screen.queryByText('Alex Beispiel')).toBeNull();
  const eva = screen.getByRole('button', {
    name: 'Eva Muster: Sie übernehmen',
  });
  fireEvent.click(eva);
  const conflict = await screen.findByText(
    'Eva Muster wurde inzwischen geändert. Bitte neu suchen.',
  );
  expect(conflict.getAttribute('role')).toBe('alert');
  fireEvent.click(eva);
  await screen.findByText('Übernehmen fehlgeschlagen.');
  expect(screen.getByText('Eva Muster')).toBeTruthy();
});

test('no deviation and a failed search say so', async () => {
  let fail = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      fail
        ? new Response('{}', { status: 500 })
        : Response.json({ checked: 1, suggestions: [] }),
    ),
  );
  render(<AddressFormSuggestions csrfToken="csrf" />);
  const search = screen.getByRole('button', { name: 'Vorschläge suchen' });
  fireEvent.click(search);
  await screen.findByText(
    '1 Kontakt mit gesendeten Mails geprüft, keine Abweichung gefunden.',
  );
  fail = true;
  fireEvent.click(search);
  const failed = await screen.findByText(
    'Vorschläge konnten nicht geladen werden.',
  );
  expect(failed.getAttribute('role')).toBe('alert');
});
