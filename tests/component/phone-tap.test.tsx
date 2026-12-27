import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ContactDetails } from '../../apps/admin/src/ContactDetails.js';
import { Navigation } from '../../apps/admin/src/Navigation.js';
import { PhoneTapSettings } from '../../apps/admin/src/PhoneTapSettings.js';
import { readPhoneTap, savePhoneTap } from '../../apps/admin/src/phone-tap.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});
const page = (writeText: (text: string) => Promise<void>) => {
  vi.stubGlobal('fetch', async () => Response.json([]));
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  render(
    <>
      <Navigation />
      <a href="tel:+4930000000">
        <b>030 000000</b>
      </a>
    </>,
  );
  const press = (init = {}) => {
    const inner = screen.getByText('030 000000'),
      click = createEvent.click(inner, { button: 0, ...init });
    fireEvent(inner, click);
    return click.defaultPrevented;
  };
  return press;
};

// PHONE-TAP-01: the number goes where the operator wants to call from.
test('a press copies the number once the device is set to copy', async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>(async () => {}),
    press = page(writeText);
  // Without a choice the link still calls.
  expect(press()).toBe(false);
  expect(writeText).not.toHaveBeenCalled();
  savePhoneTap('copy');
  expect(press()).toBe(true);
  await screen.findByText('Telefonnummer kopiert: +4930000000');
  expect(writeText).toHaveBeenCalledWith('+4930000000');
  // A second press answers again, even after the note was closed.
  fireEvent.click(screen.getByRole('button', { name: 'Meldung schließen' }));
  press();
  await screen.findByText('Telefonnummer kopiert: +4930000000');
  // Other buttons and other links keep their own way.
  expect(press({ button: 1 })).toBe(false);
  savePhoneTap('call');
  expect(press()).toBe(false);
  expect(writeText).toHaveBeenCalledTimes(2);
});

test('a refusing clipboard shows the number instead of claiming a copy', async () => {
  const press = page(async () => {
    throw Error('denied');
  });
  savePhoneTap('copy');
  expect(press()).toBe(true);
  await screen.findByText('Kopieren nicht möglich. Die Nummer ist +4930000000');
});

test('the setting is kept on the device and renames the call buttons', async () => {
  render(
    <>
      <PhoneTapSettings />
      <ContactDetails
        contact={
          {
            id: 'fictional',
            name: 'Fiktive Kundin',
            contactPerson: '',
            email: '',
            phone: '030 000000',
            mobile: '',
            street: '',
            postalCode: '',
            city: '',
            country: 'DE',
            tags: [],
            source: 'manual',
            state: 'active',
            version: 1,
          } as unknown as Parameters<typeof ContactDetails>[0]['contact']
        }
        {...({} as Omit<Parameters<typeof ContactDetails>[0], 'contact'>)}
      />
    </>,
  );
  const call = screen.getByRole<HTMLInputElement>('radio', {
      name: /^Anrufen/,
    }),
    copy = screen.getByRole<HTMLInputElement>('radio', {
      name: /^Nummer kopieren/,
    });
  expect(call.checked).toBe(true);
  expect(
    screen.getByRole('link', { name: 'Anrufen: 030 000000' }),
  ).toBeTruthy();
  fireEvent.click(copy);
  expect(readPhoneTap()).toBe('copy');
  expect(copy.checked).toBe(true);
  await waitFor(() =>
    expect(
      screen.getByRole('link', { name: 'Nummer kopieren: 030 000000' })
        .textContent,
    ).toBe('Nummer kopieren'),
  );
  expect(screen.getByText('Für dieses Gerät gespeichert.')).toBeTruthy();
  // A browser that keeps nothing says so and goes on calling.
  fireEvent.click(call);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('blocked');
  });
  fireEvent.click(copy);
  expect(screen.getByText(/kein Speichern/)).toBeTruthy();
  expect(call.checked).toBe(true);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error('blocked');
  });
  expect(readPhoneTap()).toBe('call');
});
