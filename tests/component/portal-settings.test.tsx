import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { PortalSettingsPanel } from '../../apps/admin/src/PortalSettingsPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const drafts = {
  introText: 'Fictional intro',
  termsLabel: 'Fictional terms',
  termsUrl: '',
  consentText: 'Fictional consent with Wertersatz',
  withdrawalUrl: '',
  contactEmail: '',
  contactPhone: '',
  version: 0,
};

test('the legal drafts are marked, validated and saved with their version', async () => {
  let status = 200;
  const sent: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (!options) return Response.json(drafts);
      sent.push(JSON.parse(String(options.body)));
      if (status !== 200) return Response.json({ error: 'x' }, { status });
      return Response.json({
        ...drafts,
        ...(sent.at(-1) as object),
        version: 1,
      });
    }),
  );
  render(<PortalSettingsPanel csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      'Entwurf – bitte rechtlich prüfen lassen, bevor Kunden damit buchen.',
    ),
  ).toBeTruthy();
  const terms = screen.getByLabelText('Link zu den AGB') as HTMLInputElement;
  fireEvent.change(terms, {
    target: { value: 'http://plain.example.invalid' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Texte speichern' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Links bitte vollständig mit https:// angeben oder leer lassen.',
  );
  expect(sent).toHaveLength(0);
  fireEvent.change(terms, {
    target: { value: 'https://fictional.example.invalid/agb' },
  });
  fireEvent.change(screen.getByLabelText('Häkchen AGB'), {
    target: { value: '  ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Texte speichern' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Bitte beide Erklärungen ausfüllen.',
  );
  fireEvent.change(screen.getByLabelText('Häkchen AGB'), {
    target: { value: 'Fictional terms accepted' },
  });
  // PORTAL-07: a number or address customers could not use is refused.
  for (const [label, wrong, right, message] of [
    ['Telefon', 'abends', '+49 000 1234', /nur Ziffern/],
    ['E-Mail', 'fictional@invalid', 'hallo@example.invalid', /gültige E-Mail/],
  ] as const) {
    fireEvent.change(screen.getByLabelText(label), {
      target: { value: wrong },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Texte speichern' }));
    expect(screen.getByRole('alert').textContent).toMatch(message);
    fireEvent.change(screen.getByLabelText(label), {
      target: { value: right },
    });
  }
  expect(sent).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Texte speichern' }));
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      'Gespeichert. Neue Bestätigungen verwenden diese Texte.',
    ),
  );
  expect(sent[0]).toEqual({
    ...drafts,
    termsLabel: 'Fictional terms accepted',
    termsUrl: 'https://fictional.example.invalid/agb',
    contactPhone: '+49 000 1234',
    contactEmail: 'hallo@example.invalid',
  });
  status = 409;
  fireEvent.click(screen.getByRole('button', { name: 'Texte speichern' }));
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'Inzwischen geändert. Bitte die Seite neu laden.',
    ),
  );
  expect((sent[1] as { version: number }).version).toBe(1);
  status = 500;
  fireEvent.click(screen.getByRole('button', { name: 'Texte speichern' }));
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
    ),
  );
});

test('a failed load says so', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('x', { status: 500 })),
  );
  render(<PortalSettingsPanel csrfToken="csrf-1" />);
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'Texte der Online-Buchung konnten nicht geladen werden.',
    ),
  );
});
