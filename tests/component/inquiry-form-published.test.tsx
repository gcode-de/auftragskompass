import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

const opened = vi.hoisted(() => vi.fn());
vi.mock('../../apps/widget/src/published-settings.js', async (original) => ({
  ...(await original<
    typeof import('../../apps/widget/src/published-settings.js')
  >()),
  openThankYouPage: opened,
}));

import { InquiryForm } from '../../apps/widget/src/InquiryForm.js';
import { loadPublishedSettings } from '../../apps/widget/src/published-settings.js';
import { mountInquiryForm } from '../../apps/widget/src/mount.js';
import { trackInquirySent } from '../../apps/widget/src/data-layer.js';
import {
  defaultInquiryFormSettings,
  inquiryFormStyle,
} from '../../packages/core/src/inquiry-form-settings.js';

// FORM-02: the widget follows the published texts, look and thank-you page.
const origin = 'https://fictional-gateway.example.invalid';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  opened.mockReset();
  delete window.dataLayer;
  document.body.replaceChildren();
});
const published = () => {
  const settings = structuredClone(defaultInquiryFormSettings);
  settings.submitLabel = 'Jetzt anfragen';
  settings.thankYouText = 'Danke! Wir melden uns bald.';
  settings.style.button = {
    align: 'stretch',
    radius: 12,
    background: '#7b2ff7',
    textColor: '#ffffff',
    hoverColor: '',
  };
  settings.style.fontFamily = 'Lato, sans-serif';
  return settings;
};
function fill() {
  for (const [label, value] of [
    ['Vorname *', 'Fictional'],
    ['Nachname *', 'Visitor'],
    ['E-Mail *', 'visitor@example.invalid'],
    ['Veranstaltungsdatum *', '2030-10-27'],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test('published texts and styles replace the built-in ones', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'received' }, { status: 202 })),
  );
  render(<InquiryForm gatewayOrigin={origin} settings={published()} />);
  const button = screen.getByRole('button', { name: 'Jetzt anfragen' });
  const section = button.closest('section')!;
  expect(section.style.getPropertyValue('--ak-action')).toBe('#7b2ff7');
  expect(section.style.getPropertyValue('--ak-button-width')).toBe('100%');
  expect(section.style.getPropertyValue('font-family')).toBe(
    'Lato, sans-serif',
  );
  expect(
    screen
      .getByLabelText('Vorname *')
      .closest('div')!
      .querySelector('.ak-required')!.textContent,
  ).toBe('*');
  fill();
  fireEvent.submit(button.closest('form')!);
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  expect(opened).not.toHaveBeenCalled();
});

test('a thank-you page opens after the tag manager callback, or after two seconds without one', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'received' }, { status: 202 })),
  );
  const settings = published();
  settings.thankYouUrl = 'https://fictional-site.example.invalid/danke/';
  // A tag manager that runs the callback once its tags fired.
  window.dataLayer = [];
  const push = window.dataLayer.push.bind(window.dataLayer);
  window.dataLayer.push = (...entries: unknown[]) => {
    const count = push(...entries);
    for (const entry of entries)
      (entry as { eventCallback?: () => void }).eventCallback?.();
    return count;
  };
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  fill();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Jetzt anfragen' }).closest('form')!,
  );
  await waitFor(() =>
    expect(opened).toHaveBeenCalledWith(
      'https://fictional-site.example.invalid/danke/',
    ),
  );
  expect(opened).toHaveBeenCalledTimes(1);
  // Without a tag manager the page still opens, exactly once.
  vi.useFakeTimers();
  const then = vi.fn();
  delete window.dataLayer;
  trackInquirySent(then);
  expect(window.dataLayer).toHaveLength(1);
  expect(then).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2000);
  (window.dataLayer![0] as { eventCallback: () => void }).eventCallback();
  expect(then).toHaveBeenCalledTimes(1);
});

test('the gateway settings load only over HTTPS and in the expected shape', async () => {
  expect(await loadPublishedSettings('http://fictional.example.invalid')).toBe(
    undefined,
  );
  expect(await loadPublishedSettings('not a url')).toBe(undefined);
  for (const answer of [
    () => new Response('{}', { status: 503 }),
    () => Response.json({ fields: [] }),
    () => Response.json({ settings: { submitLabel: 'x' } }),
    () => {
      throw new TypeError('fictional network failure');
    },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer()),
    );
    expect(await loadPublishedSettings(origin)).toBe(undefined);
  }
  const fetcher = vi.fn(async () =>
    Response.json({ revision: 2, settings: published() }),
  );
  vi.stubGlobal('fetch', fetcher);
  expect(await loadPublishedSettings(origin + '/')).toEqual(published());
  expect(fetcher).toHaveBeenCalledWith(
    origin + '/public/v1/forms/fotobox-bw-main',
    expect.objectContaining({ credentials: 'omit' }),
  );
});

test('the mounted widget renders with the published settings', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ revision: 1, settings: published() })),
  );
  const host = document.createElement('div');
  document.body.append(host);
  const widget = mountInquiryForm(host, { gatewayOrigin: origin });
  const shadow = host.shadowRoot!;
  await act(async () =>
    shadow.querySelector('link')!.dispatchEvent(new Event('load')),
  );
  await waitFor(() =>
    expect(shadow.querySelector('button')?.textContent).toBe('Jetzt anfragen'),
  );
  await act(async () => widget.unmount());
});

test('the style map covers empty colours and every alignment', () => {
  const style = structuredClone(defaultInquiryFormSettings.style);
  style.form.background = '';
  style.button.background = '';
  style.button.hoverColor = '';
  style.field.border = 'none';
  style.field.labelWeight = 'bold';
  expect(inquiryFormStyle(style)).toMatchObject({
    '--ak-surface': 'transparent',
    '--ak-action-hover': 'transparent',
    '--ak-border-width': '0',
    '--ak-label-weight': '700',
    '--ak-button-margin': '0 auto 0 0',
  });
  expect(inquiryFormStyle(style)['font-family']).toBeUndefined();
  for (const [align, margin] of [
    ['center', '0 auto'],
    ['right', '0 0 0 auto'],
  ] as const) {
    style.button.align = align;
    expect(inquiryFormStyle(style)['--ak-button-margin']).toBe(margin);
  }
});
