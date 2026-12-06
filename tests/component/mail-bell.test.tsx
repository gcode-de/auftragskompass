import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MailBell } from '../../apps/admin/src/MailBell.js';

// IMAP-04: the toolbar bell; every mail and address is fictional.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const item = (
  id: string,
  eventId: string | null,
  subject = 'Fiktiv ' + id,
) => ({
  id,
  subject,
  from: 'kunde@example.invalid',
  createdAt: '2030-06-15T10:00:00Z',
  eventId,
});

test('the bell counts open mails and links each to its event or the mailbox', async () => {
  let answer: unknown = {
    count: 12,
    items: [item('a', 'fictional-event'), item('b', null, '')],
  };
  const fetcher = vi.fn(async () => Response.json(answer));
  vi.stubGlobal('fetch', fetcher);
  render(<MailBell />);
  const toggle = await screen.findByRole('button', {
    name: '12 unerledigte Mails',
  });
  expect(toggle.textContent).toBe('12');
  const links = screen.getAllByRole('link', { hidden: true });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '#event-fictional-event',
    '#postfach',
    '#postfach',
  ]);
  expect(links[1]!.textContent).toContain('(ohne Betreff)');
  // A change in the mailbox refreshes it; one open mail is named singular.
  answer = { count: 1, items: [item('a', null)] };
  await act(async () => {
    window.dispatchEvent(new Event('ak-mail-changed'));
  });
  expect(
    await screen.findByRole('button', { name: '1 unerledigte Mail' }),
  ).toBeTruthy();
  answer = { count: 150, items: [] };
  await act(async () => {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  expect(
    (await screen.findByRole('button', { name: '150 unerledigte Mails' }))
      .textContent,
  ).toBe('99+');
});

test('no open mail, a refused or broken answer shows a quiet bell', async () => {
  let answer: Response = Response.json({ count: 0, items: [] });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => answer.clone()),
  );
  render(<MailBell />);
  const toggle = await screen.findByRole('button', {
    name: 'Keine unerledigten Mails',
  });
  expect(toggle.textContent).toBe('');
  answer = new Response(null, { status: 401 });
  await act(async () => {
    window.dispatchEvent(new Event('ak-mail-changed'));
  });
  expect(screen.getByRole('button').getAttribute('aria-label')).toBe(
    'Keine unerledigten Mails',
  );
  answer = Response.json({ count: 'x' });
  await act(async () => {
    window.dispatchEvent(new Event('ak-mail-changed'));
  });
  expect(screen.getByRole('button').textContent).toBe('');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  await act(async () => {
    window.dispatchEvent(new Event('ak-mail-changed'));
  });
  expect(screen.getByRole('button').textContent).toBe('');
});
