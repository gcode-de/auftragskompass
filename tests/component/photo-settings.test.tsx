import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { PhotoSettingsPanel } from '../../apps/admin/src/PhotoSettingsPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const retention = {
  retentionDays: 30,
  warningTemplateFormal: null,
  warningTemplateInformal: null,
  finalTemplateFormal: null,
  finalTemplateInformal: null,
};
const templates = [
  { id: 't-sie', name: 'Fotos Sie', state: 'active' },
  { id: 't-du', name: 'Fotos Du', state: 'active' },
  { id: 't-alt', name: 'Alte Vorlage', state: 'archived' },
];

test('one active template each for Sie and Du is chosen and saved', async () => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/v1/mail-templates') return Response.json(templates);
    if (init?.method === 'PUT')
      return Response.json(JSON.parse(String(init.body)));
    return Response.json({
      mailTemplateFormal: null,
      mailTemplateInformal: null,
      ...retention,
    });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<PhotoSettingsPanel csrfToken="csrf-1" />);
  const sie = (await screen.findByLabelText(
    'Vorlage für Sie',
  )) as HTMLSelectElement;
  expect(Array.from(sie.options, (option) => option.text)).toEqual([
    'Keine Mail senden',
    'Fotos Sie',
    'Fotos Du',
  ]);
  fireEvent.change(sie, { target: { value: 't-sie' } });
  fireEvent.change(screen.getByLabelText('Vorlage für Du'), {
    target: { value: 't-du' },
  });
  fireEvent.change(
    screen.getByLabelText('Fotos im Portal (Tage ab Freigabe)'),
    {
      target: { value: '45' },
    },
  );
  fireEvent.change(screen.getByLabelText('Lösch-Warnung für Sie'), {
    target: { value: 't-sie' },
  });
  fireEvent.change(screen.getByLabelText('Letzte Warnung für Du'), {
    target: { value: 't-du' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Vorlagen speichern' }));
  expect(
    await screen.findByText('Vorlagen für die Foto-Mail gespeichert.'),
  ).toBeTruthy();
  expect(fetcher).toHaveBeenLastCalledWith('/api/v1/settings/photos', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-csrf-token': 'csrf-1' },
    body: JSON.stringify({
      mailTemplateFormal: 't-sie',
      mailTemplateInformal: 't-du',
      ...retention,
      retentionDays: 45,
      warningTemplateFormal: 't-sie',
      finalTemplateInformal: 't-du',
    }),
  });
  fireEvent.change(sie, { target: { value: '' } });
  expect(sie.value).toBe('');
});

test('loading and saving failures are announced', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('x', { status: 500 })),
  );
  render(<PhotoSettingsPanel csrfToken="csrf-1" />);
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Die Foto-Mail-Einstellungen konnten nicht geladen werden.',
  );
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response('x', { status: 404 });
      return url === '/api/v1/mail-templates'
        ? Response.json(templates)
        : Response.json({
            mailTemplateFormal: null,
            mailTemplateInformal: null,
            ...retention,
          });
    }),
  );
  render(<PhotoSettingsPanel csrfToken="csrf-1" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Vorlagen speichern' }),
  );
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'Die Vorlagen konnten nicht gespeichert werden.',
    ),
  );
});
