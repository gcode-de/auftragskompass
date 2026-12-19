import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WebsiteInquiry } from '../../apps/admin/src/WebsiteInquiry.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const original = {
  formId: 'fictional-form',
  formVersion: 1,
  receivedAt: '2030-10-26T10:00:00.000Z',
  fields: [],
  privacyNotice: 'Fiktiver Hinweis',
  privacyUrl: 'https://example.invalid/privacy',
  review: {
    eventDate: '2030-10-27',
    location: 'Fiktiver Saal',
    package: 'Fiktives Paket',
    firstName: 'Fiktiv',
    lastName: 'Beispiel',
    email: 'fictional@example.invalid',
    phone: '',
  },
};
test('review applies only deliberate choices and preserves original', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(original)));
  const apply = vi.fn().mockReturnValue(true);
  render(
    <WebsiteInquiry
      eventId="fictional"
      reviewContext={{
        current: { date: '2030-10-28', venue: '', package: '', contact: null },
        packages: [
          { id: 'p', name: 'Fiktives Paket', state: 'active' },
          { id: 'old', name: 'Alt', state: 'inactive' },
        ],
        canChange: true,
        dateLocked: false,
        apply,
      }}
    />,
  );
  const details = screen.getByText('Website-Anfrage').closest('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  await screen.findByText('Anfrage mit Event vergleichen');
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Datum übernehmen' }));
  expect(apply).toHaveBeenLastCalledWith({ date: '2030-10-27' });
  fireEvent.click(screen.getByRole('button', { name: 'Ort übernehmen' }));
  expect(apply).toHaveBeenLastCalledWith({ venue: 'Fiktiver Saal' });
  const select = screen.getByRole('combobox', {
    name: 'Vorhandenes Paket auswählen',
  });
  expect(screen.queryByRole('option', { name: 'Alt' })).toBeNull();
  fireEvent.change(select, { target: { value: 'p' } });
  fireEvent.click(
    screen.getByRole('button', { name: 'Ausgewähltes Paket zuordnen' }),
  );
  expect(apply).toHaveBeenLastCalledWith({ packageId: 'p' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Nachfrage vorbereiten' }),
  );
  expect(screen.getByText('Fiktiver Hinweis')).toBeTruthy();
});
test('locked dates and dirty records cannot be applied', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(original)));
  render(
    <WebsiteInquiry
      eventId="fictional"
      reviewContext={{
        current: { date: '2030-10-28', venue: '', package: '', contact: null },
        packages: [],
        canChange: false,
        dateLocked: true,
        apply: () => false,
      }}
    />,
  );
  const details = screen.getByText('Website-Anfrage').closest('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  await screen.findByText('Bei hinterlegten Zeiten das Datum im Event prüfen.');
  expect(
    (
      screen.getByRole('button', {
        name: 'Ort übernehmen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
