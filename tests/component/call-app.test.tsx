import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CallAppSettings } from '../../apps/admin/src/CallAppSettings.js';
import {
  callTarget,
  customLinkProblem,
  installCallApp,
  readCallApp,
  saveCallApp,
} from '../../apps/admin/src/call-app.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});
const android = () =>
  vi
    .spyOn(navigator, 'userAgent', 'get')
    .mockReturnValue('Mozilla/5.0 (Linux; Android 16) Chrome');

test('only an own app replaces the telephone link', () => {
  expect(callTarget('tel:+490001', { kind: 'device' }, true)).toBeNull();
  expect(callTarget('tel:+490001', { kind: 'satellite' }, false)).toBeNull();
  expect(callTarget('tel:+490001', { kind: 'satellite' }, true)).toBe(
    'intent:+490001#Intent;scheme=tel;action=android.intent.action.DIAL;package=de.sipgate.app.satellite;end',
  );
  expect(
    callTarget('tel:0001', { kind: 'custom', link: 'sip:{nummer}@fiktiv' }),
  ).toBe('sip:0001@fiktiv');
});

test('a link pattern needs an app and the number, and never runs code', () => {
  expect(customLinkProblem('sip:{nummer}')).toBe('');
  expect(customLinkProblem('{nummer}')).toContain('Namen der App');
  expect(customLinkProblem('sip:')).toContain('{nummer}');
  expect(customLinkProblem('JavaScript:alert({nummer})')).toContain(
    'nicht erlaubt',
  );
  localStorage.setItem(
    'ak-call-app',
    '{"kind":"custom","link":"javascript:{nummer}"}',
  );
  expect(readCallApp()).toEqual({ kind: 'device' });
  localStorage.setItem('ak-call-app', '{broken');
  expect(readCallApp()).toEqual({ kind: 'device' });
});

test('a press on any telephone link follows the choice of the device', () => {
  android();
  const open = vi.fn();
  const remove = installCallApp(open);
  render(
    <a href="tel:+490001">
      <span>Anrufen</span>
    </a>,
  );
  const number = screen.getByText('Anrufen');
  expect(fireEvent.click(number)).toBe(true);
  expect(open).not.toHaveBeenCalled();
  saveCallApp({ kind: 'satellite' });
  expect(fireEvent.click(number)).toBe(false);
  expect(open).toHaveBeenCalledWith(expect.stringMatching(/^intent:\+490001#/));
  remove();
});

test('the setting is kept per device and explains the iPhone', () => {
  render(<CallAppSettings />);
  const radio = (name: string) => screen.getByRole('radio', { name });
  expect(radio('Telefon-App des Geräts')).toHaveProperty('checked', true);
  fireEvent.click(radio('satellite von sipgate'));
  expect(screen.getByText('Für dieses Gerät gespeichert.')).toBeTruthy();
  expect(screen.getByText(/Standard-Apps → Anrufe/)).toBeTruthy();
  expect(readCallApp()).toEqual({ kind: 'satellite' });

  fireEvent.click(radio('Andere App'));
  expect(readCallApp()).toEqual({ kind: 'satellite' });
  fireEvent.click(screen.getByRole('button', { name: 'Link speichern' }));
  expect(screen.getByRole('alert').textContent).toContain('Namen der App');
  fireEvent.change(screen.getByLabelText('Link der App'), {
    target: { value: 'sip:{nummer}' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Link speichern' }));
  expect(readCallApp()).toEqual({ kind: 'custom', link: 'sip:{nummer}' });
  cleanup();

  render(<CallAppSettings />);
  expect(screen.getByLabelText('Link der App')).toHaveProperty(
    'value',
    'sip:{nummer}',
  );
  fireEvent.click(radio('Telefon-App des Geräts'));
  expect(localStorage.getItem('ak-call-app')).toBeNull();
});

test('on Android the choice needs no explanation, a blocked store says so', () => {
  android();
  render(<CallAppSettings />);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('blocked');
  });
  fireEvent.click(screen.getByRole('radio', { name: 'satellite von sipgate' }));
  expect(screen.queryByText(/Standard-Apps → Anrufe/)).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('kein Speichern');
});
