import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DocumentDeadlinesForm } from '../../apps/admin/src/DocumentDeadlinesForm.js';
import { CalendarFeedsPanel } from '../../apps/admin/src/CalendarFeedsPanel.js';
import { ResourceSettingsPanel } from '../../apps/admin/src/ResourceSettingsPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// DESIGN-87 / UX-Review Nr. 39: a section keeps at most one resting hint.
// A hint that only explains its own field's special values carries the
// `hint-focus` class and appears while its field has focus; hints about
// consequences (reservation, sending, deletion, privacy) stay visible. The
// resting count below counts every hint without that class.

test('the deadlines form gates both special-value hints behind their fields', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/document-deadlines'
        ? Response.json({
            offerValidityDays: 14,
            invoicePaymentTermDays: null,
            version: 0,
          })
        : Response.json({}),
    ),
  );
  render(<DocumentDeadlinesForm csrfToken="csrf" />);
  await screen.findByLabelText('Gültigkeit eines Angebots (in Tagen)');
  expect(
    document
      .getElementById('document-deadlines-validity-hint')
      ?.classList.contains('hint-focus'),
  ).toBe(true);
  expect(
    document
      .getElementById('document-deadlines-term-hint')
      ?.classList.contains('hint-focus'),
  ).toBe(true);
  // Both hints appear only on focus, so the fieldset keeps no resting hint.
  const resting = Array.from(
    document.querySelectorAll('fieldset .document-hint'),
  ).filter((hint) => !hint.classList.contains('hint-focus'));
  expect(resting.length).toBe(0);
});

test('the feed choices keep the privacy consequence and drop the always-included filler', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path.endsWith('/resources')
        ? Response.json([{ id: 'fictional-resource', name: 'Fictional box' }])
        : path.endsWith('/event_type')
          ? Response.json([
              { id: 'fictional-type', name: 'Fictional wedding type' },
            ])
          : Response.json([]),
    ),
  );
  render(<CalendarFeedsPanel csrfToken="fictional-csrf" />);
  await screen.findByText(/personenbezogene Daten/);
  expect(
    screen.queryByText(/Uhrzeit, Status und Ressourcen stehen immer/),
  ).toBeNull();
  // The privacy consequence is the only resting hint in the choices fieldset.
  const resting = Array.from(
    document.querySelectorAll('.feed-choices .document-hint'),
  ).filter((hint) => !hint.classList.contains('hint-focus'));
  expect(resting.length).toBe(1);
});

test('the resource settings drop the intro and keep the reservation consequence', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/v1/resource-categories' && method === 'GET')
        return Response.json([]);
      if (url === '/api/v1/settings/resources')
        return Response.json({ hideNavigation: false });
      return Response.json({});
    }),
  );
  render(<ResourceSettingsPanel csrfToken="csrf" />);
  await screen.findByText(/reservieren ihre Ressource/);
  expect(screen.queryByText(/Lege fest, wie du deine Ressourcen/)).toBeNull();
});
