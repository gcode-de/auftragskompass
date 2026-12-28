import { mailboxStatusText } from '../../apps/admin/src/MailboxSetupDialog.js';
import {
  mailAge,
  mailGroups,
  mailListDate,
  replySubject,
} from '../../apps/admin/src/MailWorkspace.js';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MailWorkspace } from '../../apps/admin/src/MailWorkspace.js';
import { WebsiteInbox } from '../../apps/admin/src/WebsiteInbox.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('the composer focuses writing and scheduling can be opened and removed accessibly', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Neue Mail' }));

  const composer = screen.getByRole('form');
  expect(composer.className).toContain('mail-composer');
  expect(screen.queryByRole('navigation', { name: 'Mailordner' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Empfänger'), {
    target: { value: 'fest@example.invalid' },
  });
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Sommerfest' },
  });
  expect(screen.queryByLabelText('Versandzeit')).toBeNull();

  const plan = screen.getByRole('button', { name: 'Versand planen' });
  fireEvent.click(plan);
  const time = screen.getByLabelText('Versandzeit');
  await waitFor(() => expect(document.activeElement).toBe(time));
  expect(screen.getByRole('button', { name: 'Senden planen' })).toHaveProperty(
    'disabled',
    true,
  );
  fireEvent.change(time, {
    target: { value: '2032-04-06T09:15' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Planung entfernen' }));
  expect(screen.queryByLabelText('Versandzeit')).toBeNull();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Versand planen' }),
    ),
  );
  expect(screen.getByLabelText('Empfänger')).toHaveProperty(
    'value',
    'fest@example.invalid',
  );
  expect(screen.getByLabelText('Betreff')).toHaveProperty(
    'value',
    'Fiktives Sommerfest',
  );
});

test('the mobile folder selector shows counts and protects an unsaved draft', async () => {
  const messageRequests: string[] = [];
  const fetcher = vi.fn(async (url: string) => {
    if (url === '/api/v1/mail/folder-counts')
      return Response.json({ open: 2, other: 3, planned: 1 });
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (url.includes('/api/v1/mail/messages?')) {
      messageRequests.push(url);
      return Response.json([]);
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirm);
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);

  const selector = await screen.findByRole('combobox', {
    name: 'Mailordner auswählen',
  });
  expect(selector.className).toContain('mail-folder-select');
  expect((selector as HTMLSelectElement).value).toBe('Posteingang');
  expect(screen.getByRole('option', { name: 'Unerledigt (2)' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'Sonstige (3)' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'Geplant (1)' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'Ohne Eventbezug' })).toBeTruthy();

  fireEvent.change(selector, { target: { value: 'Gesendet' } });
  await waitFor(() =>
    expect(messageRequests.some((url) => url.includes('folder=sent'))).toBe(
      true,
    ),
  );
  fireEvent.change(selector, { target: { value: 'Posteingang' } });
  await screen.findByRole('heading', { name: 'Posteingang' });
  fireEvent.click(screen.getByRole('button', { name: 'Neue Mail' }));
  fireEvent.change(screen.getByLabelText('Empfänger'), {
    target: { value: 'fictional@example.invalid' },
  });

  fireEvent.change(selector, { target: { value: 'Gesendet' } });
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Empfänger')).toHaveProperty(
    'value',
    'fictional@example.invalid',
  );
  expect((selector as HTMLSelectElement).value).toBe('Posteingang');

  fireEvent.change(selector, { target: { value: 'Gesendet' } });
  await screen.findByRole('heading', { name: 'Gesendet' });
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText('Empfänger')).toBeNull();
});

test('the mailbox opens in the inbox and switches to server-filtered folders', async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (url.endsWith('/mail/messages/synthetic-sent'))
      return Response.json({
        bodyText: '<script>Fictional text only</script>',
      });
    return Response.json(
      url.includes('folder=sent')
        ? [
            {
              id: 'synthetic-sent',
              subject: 'Synthetic sent mail',
              direction: 'out',
              createdAt: '2030-01-01T12:00:00Z',
              sentAt: null,
              to: 'fictional@example.invalid',
              sendState: 'sent',
            },
          ]
        : [],
    );
  });
  vi.stubGlobal('fetch', fetcher);
  const { container } = render(
    <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
  );
  const folders = screen.getByRole('navigation', { name: 'Mailordner' });
  expect(folders.textContent).toContain(
    'PosteingangUnerledigtOhne EventbezugAnfragenSonstigeGesendetEntwürfeGeplantFehlgeschlagenPapierkorb',
  );
  // MAIL-SORT-01: the inbox asks for customer mail, "Sonstige" for the rest.
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(([url]) =>
        url.includes('folder=inbox&customer=true'),
      ),
    ).toBe(true),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sonstige' }));
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(([url]) =>
        url.includes('folder=inbox&other=true'),
      ),
    ).toBe(true),
  );
  await screen.findByText('Keine Mails in diesem Ordner.');
  fireEvent.click(screen.getByRole('button', { name: 'Gesendet' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Synthetic sent mail/ }),
  );
  await screen.findByText('<script>Fictional text only</script>');
  expect(container.querySelector('script')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Papierkorb' }));
  await screen.findByText('Keine Mails in diesem Ordner.');
  expect(screen.queryByText('Synthetic sent mail')).toBeNull();
});

test('new, planned and failed mails support explicit save, reschedule and revision-aware resend', async () => {
  const row = {
    id: 'synthetic-row',
    createdAt: '2030-01-01T12:00:00Z',
    sentAt: null,
    subject: 'Synthetic mail',
    direction: 'out',
    to: 'synthetic@example.invalid',
    sendState: 'none',
    scheduledFor: null as string | null,
    sendErrorCode: null as string | null,
  };
  let folder = '';
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (url.endsWith('/compose')) {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        saveAsDraft: true,
        subject: 'Synthetic edit',
      });
      folder = 'draft';
      return Response.json({ messageId: row.id }, { status: 202 });
    }
    if (url.endsWith('/reschedule')) {
      row.scheduledFor = JSON.parse(String(init?.body)).sendAt;
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/unschedule')) {
      row.scheduledFor = null;
      row.sendState = 'none';
      folder = 'draft';
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/trash')) {
      folder = JSON.parse(String(init?.body)).restore ? 'draft' : 'trash';
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/send')) {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        revision: 'synthetic-new',
      });
      row.sendState = 'scheduled';
      row.scheduledFor = '2090-01-01T11:00:00Z';
      folder = 'planned';
      return Response.json({}, { status: 201 });
    }
    if (url.endsWith('/synthetic-row')) {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        expect(body).toMatchObject({
          revision: 'synthetic-old',
          subject: 'Synthetic revision',
        });
        row.subject = body.subject;
        return Response.json({ revision: 'synthetic-new' });
      }
      return Response.json({
        revision: 'synthetic-old',
        bodyText: 'Mail body',
        bodyHtml: '<p>Mail body</p>',
      });
    }
    return Response.json(
      url.includes('stateGroup=' + folder) ||
        (folder === 'trash' && url.includes('folder=trash'))
        ? [row]
        : [],
    );
  });
  vi.stubGlobal('fetch', fetcher);
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  const button = (name: string | RegExp) =>
    screen.getByRole('button', { name });
  async function open(name = /Synthetic mail/) {
    fireEvent.click(await screen.findByRole('button', { name }));
    await screen.findByText('Mail body');
  }
  fireEvent.click(button('Neue Mail'));
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Synthetic edit' },
  });
  fireEvent.click(button('Als Entwurf speichern'));
  await screen.findByText('Entwurf gespeichert.');
  await open();
  fireEvent.click(button('In den Papierkorb'));
  await screen.findByText('Mail in den Papierkorb verschoben.');
  fireEvent.click(button('Papierkorb'));
  await open();
  fireEvent.click(button('Wiederherstellen'));
  await screen.findByText('Mail wiederhergestellt.');
  // UNDO-01: both directions of the bin lead back from their message.
  fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  await screen.findByText('Mail wieder im Papierkorb.');
  expect(folder).toBe('trash');
  expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  await open();
  fireEvent.click(button('Wiederherstellen'));
  await screen.findByText('Mail wiederhergestellt.');
  fireEvent.click(button('Entwürfe'));
  await open();
  fireEvent.click(button('In den Papierkorb'));
  await screen.findByText('Mail in den Papierkorb verschoben.');
  fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  await screen.findByText('Mail wiederhergestellt.');
  expect(folder).toBe('draft');

  folder = 'failed';
  row.sendState = 'failed';
  row.sendErrorCode = 'provider_recipient_rejected';
  fireEvent.click(button('Fehlgeschlagen'));
  await open();
  expect(screen.getByText(/Empfängeradresse abgelehnt/)).toBeTruthy();
  fireEvent.click(button('Adresse korrigieren'));
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Synthetic revision' },
  });
  fireEvent.click(button('Senden'));
  await screen.findByText('Versand eingeplant.');
  await open(/Synthetic revision/);
  fireEvent.click(button('Planung ändern'));
  fireEvent.change(screen.getByLabelText('Neue Versandzeit'), {
    target: { value: '2090-01-02T13:00' },
  });
  fireEvent.click(button('Zeit speichern'));
  await screen.findByText('Versandzeit geändert.');
  await open(/Synthetic revision/);
  fireEvent.click(button('Planung aufheben'));
  await screen.findByText(
    'Planung aufgehoben. Die Mail liegt in den Entwürfen.',
  );
  expect(screen.getByRole('heading', { name: 'Entwürfe' })).toBeTruthy();
});

test('a mailbox page preserves older results, incoming metadata and unsaved edits', async () => {
  const messages = Array.from({ length: 100 }, (_, index) => ({
    id: 'synthetic-later-' + index,
    subject: 'Synthetic newer message ' + index,
    direction: 'in',
    from: 'incoming@example.invalid',
    to: 'team@example.invalid',
    eventId: 'synthetic-event',
    createdAt: '2040-01-01T10:00:00Z',
    sentAt: null,
    sendState: 'none',
  }));
  const older = {
    ...messages[0]!,
    id: 'synthetic-older',
    subject: '',
    eventId: null,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (url.includes('/messages?'))
        return Response.json(url.includes('offset=100') ? [older] : messages);
      return Response.json({ bodyText: '', cc: 'copy@example.invalid' });
    }),
  );
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirm);
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ältere Mails' }));
  const entry = await screen.findByRole('button', { name: /ohne Betreff/ });
  fireEvent.click(entry);
  await screen.findByText('(ohne Text)');
  expect(screen.getByText('Von', { exact: true })).toBeTruthy();
  expect(screen.getByText('copy@example.invalid')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
  fireEvent.click(screen.getByRole('button', { name: 'Neuere Mails' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Synthetic newer message 0/ }),
  );
  expect(await screen.findByRole('link', { name: 'Zum Event' })).toHaveProperty(
    'hash',
    '#event-synthetic-event',
  );

  const folderSelector = screen.getByRole('combobox', {
    name: 'Mailordner auswählen',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Neue Mail' }));
  expect(screen.getByLabelText('Empfänger')).toHaveProperty('value', '');
  fireEvent.change(screen.getByLabelText('Empfänger'), {
    target: { value: 'draft@example.invalid' },
  });
  fireEvent.change(folderSelector, { target: { value: 'Gesendet' } });
  expect(screen.getByLabelText('Empfänger')).toHaveProperty(
    'value',
    'draft@example.invalid',
  );
  fireEvent.change(folderSelector, { target: { value: 'Gesendet' } });
  expect(screen.queryByLabelText('Empfänger')).toBeNull();
  expect(confirm).toHaveBeenCalledTimes(2);
});

test.each([
  ['invalid_send_at', 'Bitte eine Uhrzeit in der Zukunft wählen.'],
  [
    'not_sendable',
    'Der Versandstatus hat sich geändert. Bitte die Mail erneut öffnen.',
  ],
  ['invalid_recipients', 'Bitte eine gültige Empfängeradresse eingeben.'],
  ['invalid_subject', 'Bitte einen Betreff eingeben.'],
  [
    'invalid_account',
    'Unter Einstellungen → E-Mail bitte ein aktives Versandkonto einrichten.',
  ],
  [
    'missing_placeholder',
    'Bitte fehlende Platzhalterwerte in Betreff und Nachricht ergänzen.',
  ],
  [
    'network',
    'Der Versand ist unklar. Bitte zuerst im Postausgang prüfen. Es wird kein weiterer Versand ausgelöst.',
  ],
])('the composer preserves edits on %s', async (error, message) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/compose'))
        return error === 'network'
          ? new Response(null, { status: 503 })
          : Response.json({ error }, { status: 400 });
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Neue Mail' }));
  fireEvent.change(screen.getByLabelText('Empfänger'), {
    target: { value: 'synthetic@example.invalid' },
  });
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Synthetic subject' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
  await screen.findByText(message);
  expect(screen.getByLabelText('Betreff')).toHaveProperty(
    'value',
    'Synthetic subject',
  );
});

// MAIL-SET-01: below the folders only a failed fetch shows, with the way
// to the mail settings; healthy and send-only mailboxes stay out of sight.
test('below the folders only a failed mailbox shows, linked to its setting', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (url === '/api/v1/mail/accounts')
        return Response.json([
          {
            id: 'a',
            name: 'a',
            fromAddress: 'a@example.invalid',
            imapHost: 'imap.example.invalid',
          },
          {
            id: 'b',
            name: 'b',
            fromAddress: 'b@example.invalid',
            imapHost: 'imap.example.invalid',
          },
          {
            id: 'c',
            name: 'c',
            fromAddress: 'c@example.invalid',
            imapHost: '',
          },
        ]);
      if (url === '/api/v1/mail/mailbox-status')
        return Response.json([
          {
            accountId: 'a',
            syncedAt: null,
            errorCode: 'provider_auth_failed',
          },
          {
            accountId: 'b',
            syncedAt: '2030-06-15T10:00:00Z',
            errorCode: null,
          },
        ]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  const hint = await screen.findByRole('alert');
  expect(within(hint).getByText('a@example.invalid')).toBeTruthy();
  expect(
    within(hint).getByText(/Anmeldung abgelehnt. Benutzername und Passwort/),
  ).toBeTruthy();
  expect(
    within(hint)
      .getByRole('link', { name: 'Postfach in den Einstellungen prüfen' })
      .getAttribute('href'),
  ).toBe('#settings-mail');
  expect(screen.queryByText('b@example.invalid')).toBeNull();
  expect(screen.queryByText('c@example.invalid')).toBeNull();
  expect(
    screen.queryByRole('button', { name: /Posteingang einrichten/ }),
  ).toBeNull();
});

test('the status line names the fetch time and an unknown failure honestly', () => {
  expect(
    mailboxStatusText({
      accountId: 'a',
      syncedAt: '2030-06-15T10:00:00Z',
      errorCode: null,
    }),
  ).toMatch(/^Zuletzt abgerufen: 15\.06\.30/);
  expect(
    mailboxStatusText({
      accountId: 'a',
      syncedAt: null,
      errorCode: 'internal',
    }),
  ).toBe('Abruf fehlgeschlagen. Der nächste Versuch folgt automatisch.');
});

// IMAP-03a: "Ohne Eventbezug", the suggestion and Bookitup's "Event zuweisen".
function inboundFetcher(calls: { url: string; init?: RequestInit }[]) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (url.startsWith('/api/v1/mail/event-choices?'))
      return Response.json({
        total: 2,
        events: [
          {
            id: 'fictional-event-2',
            name: 'Fiktive Sommerfeier',
            status: 'booked',
            eventDate: '2030-09-01',
            locationName: 'Fiktiver Saal Nord',
            contactName: 'Fiktive Kundin',
          },
          {
            id: 'fictional-event-3',
            name: 'Fiktive Sommerfeier',
            status: 'booked',
            eventDate: '2030-09-02',
            locationName: 'Fiktiver Saal Süd',
            contactName: 'Fiktive Kundin',
          },
        ],
      });
    if (url.endsWith('/assign')) return new Response(null, { status: 204 });
    if (url === '/api/v1/mail/messages/fictional-in')
      return Response.json({ bodyText: 'Fiktive Rückfrage', cc: '' });
    if (url.includes('unassigned=true'))
      return Response.json([
        {
          id: 'fictional-in',
          subject: 'Fiktive Rückfrage',
          direction: 'in',
          sendState: 'none',
          from: 'kunde@example.invalid',
          to: 'info@example.invalid',
          createdAt: '2030-06-15T10:00:00Z',
          sentAt: null,
          eventId: null,
          contactId: 'fictional-contact',
          suggestedEventId: 'fictional-event-2',
          suggestedEventName: 'Fiktive Hochzeit',
        },
      ]);
    return Response.json([]);
  });
}

test('an unassigned mail shows distinguishable suggestions before a deliberate assignment', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', inboundFetcher(calls));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ohne Eventbezug' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktive Rückfrage/ }),
  );
  const choice = await screen.findByRole('button', {
    name: /Saal Süd.*Zuweisen/,
  });
  expect(
    screen.getByRole('button', { name: 'Anderes Event suchen' }),
  ).toBeTruthy();
  expect(choice.textContent).toContain('02.09.2030');
  expect(choice.textContent).toContain('Fiktive Kundin');
  expect(screen.getByRole('button', { name: /Saal Nord/ })).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/assign'))).toBe(false);
  fireEvent.click(choice);
  expect(await screen.findByText('Mail dem Event zugewiesen.')).toBeTruthy();
  const assign = calls.find((call) => call.url.endsWith('/assign'))!;
  expect(assign.url).toBe('/api/v1/mail/messages/fictional-in/assign');
  expect(JSON.parse(String(assign.init!.body))).toEqual({
    eventId: 'fictional-event-3',
  });
  expect(screen.getByRole('button', { name: 'Antworten' })).toBeTruthy();
  expect(
    screen.getByRole('heading', { name: 'Fiktive Rückfrage' }),
  ).toBeTruthy();
  const loads = calls.filter((call) =>
    call.url.includes('unassigned=true'),
  ).length;
  fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.url.includes('unassigned=true')).length,
    ).toBeGreaterThan(loads),
  );
});

test('"Event zuweisen" searches from the known sender and assigns the chosen event', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', inboundFetcher(calls));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ohne Eventbezug' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktive Rückfrage/ }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Anderes Event suchen' }));
  await screen.findByRole('heading', { name: 'Event zuweisen' });
  const search = screen.getByLabelText('Event suchen') as HTMLInputElement;
  expect(search.value).toBe('kunde@example.invalid');
  const choice = await within(screen.getByRole('dialog')).findByRole('button', {
    name: /Saal Süd/,
  });
  expect(choice.textContent).toContain('02.09.2030 · Gebucht');
  expect(
    calls.some(
      (call) =>
        call.url === '/api/v1/mail/event-choices?q=kunde%40example.invalid',
    ),
  ).toBe(true);
  // Without an assignment there is nothing to take off.
  expect(screen.queryByRole('button', { name: 'Zuordnung lösen' })).toBeNull();
  fireEvent.click(choice);
  expect(await screen.findByText('Mail dem Event zugewiesen.')).toBeTruthy();
  const assign = calls.find((call) => call.url.endsWith('/assign'))!;
  expect(JSON.parse(String(assign.init!.body))).toEqual({
    eventId: 'fictional-event-3',
  });
  expect(screen.queryByRole('heading', { name: 'Event zuweisen' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Antworten' })).toBeTruthy();
  expect(
    screen.getByRole('heading', { name: 'Fiktive Rückfrage' }),
  ).toBeTruthy();
});

// IMAP-03b: "Event daraus erstellen" and "Kontakt anlegen" at an unplaced mail.
function unplacedFetcher(
  calls: { url: string; init?: RequestInit }[],
  contactId: string | null,
) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (url === '/api/v1/contacts' && init?.method === 'POST')
      return Response.json(
        { id: 'fictional-new-contact', version: 1, name: 'Erika Fiktiv' },
        { status: 201 },
      );
    if (url.endsWith('/create-event'))
      return Response.json({ eventId: 'fictional-new-event' }, { status: 201 });
    if (url.endsWith('/contact')) return new Response(null, { status: 204 });
    if (url === '/api/v1/mail/messages/fictional-unplaced')
      return Response.json({ bodyText: 'Fiktive Anfrage', cc: '' });
    if (url.includes('unassigned=true'))
      return Response.json([
        {
          id: 'fictional-unplaced',
          subject: 'Fiktive Anfrage',
          direction: 'in',
          sendState: 'none',
          from: 'neu@example.invalid',
          to: 'info@example.invalid',
          createdAt: '2030-06-15T10:00:00Z',
          sentAt: null,
          eventId: null,
          contactId,
          suggestedEventId: null,
          suggestedEventName: null,
        },
      ]);
    return Response.json([]);
  });
}
async function openUnplaced() {
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ohne Eventbezug' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktive Anfrage/ }),
  );
}

test('a known sender gets the event at once and the page opens it', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', unplacedFetcher(calls, 'fictional-contact'));
  window.location.hash = '#postfach';
  await openUnplaced();
  expect(screen.queryByRole('button', { name: 'Kontakt anlegen' })).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Event daraus erstellen' }),
  );
  await vi.waitFor(() =>
    expect(window.location.hash).toBe('#event-fictional-new-event'),
  );
  expect(calls.find((call) => call.url.endsWith('/create-event'))!.url).toBe(
    '/api/v1/mail/messages/fictional-unplaced/create-event',
  );
  window.location.hash = '';
});

test('an unknown sender is created as a contact first, prefilled with the address', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', unplacedFetcher(calls, null));
  window.location.hash = '#postfach';
  await openUnplaced();
  fireEvent.click(
    screen.getByRole('button', { name: 'Event daraus erstellen' }),
  );
  await screen.findByRole('heading', { name: 'Kontakt anlegen' });
  expect(
    (screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement).value,
  ).toBe('neu@example.invalid');
  fireEvent.change(screen.getByLabelText('Vorname'), {
    target: { value: 'Erika' },
  });
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Fiktiv' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Kontakt speichern' }));
  await vi.waitFor(() =>
    expect(window.location.hash).toBe('#event-fictional-new-event'),
  );
  const link = calls.find((call) => call.url.endsWith('/contact'))!;
  expect(JSON.parse(String(link.init!.body))).toEqual({
    contactId: 'fictional-new-contact',
  });
  const order = calls
    .map((call) => call.url)
    .filter((url) => /\/(contact|create-event)$|\/contacts$/.test(url));
  expect(order).toEqual([
    '/api/v1/contacts',
    '/api/v1/mail/messages/fictional-unplaced/contact',
    '/api/v1/mail/messages/fictional-unplaced/create-event',
  ]);
  window.location.hash = '';
});

test('"Kontakt anlegen" alone links the contact and keeps the mailbox open', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', unplacedFetcher(calls, null));
  await openUnplaced();
  fireEvent.click(screen.getByRole('button', { name: 'Kontakt anlegen' }));
  await screen.findByRole('heading', { name: 'Kontakt anlegen' });
  fireEvent.change(screen.getByLabelText('Vorname'), {
    target: { value: 'Erika' },
  });
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Fiktiv' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Kontakt speichern' }));
  expect(
    await screen.findByText('Kontakt angelegt und der Mail zugeordnet.'),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/create-event'))).toBe(false);
});

// IMAP-04: "Erledigt" in the reader and the "Unerledigt" folder.
test('"Erledigt" marks an incoming mail and tells the bell', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (url.endsWith('/done')) return new Response(null, { status: 204 });
    if (url === '/api/v1/mail/messages/fictional-open')
      return Response.json({ bodyText: 'Fiktiv', cc: '' });
    if (url.includes('open=true'))
      return Response.json([
        {
          id: 'fictional-open',
          subject: 'Fiktiv offen',
          direction: 'in',
          sendState: 'none',
          editState: 'open',
          from: 'kunde@example.invalid',
          to: 'info@example.invalid',
          createdAt: '2030-06-15T10:00:00Z',
          sentAt: null,
          eventId: 'fictional-event',
          contactId: 'fictional-contact',
        },
      ]);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  const changed = vi.fn();
  window.addEventListener('ak-mail-changed', changed);
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Unerledigt' }));
  fireEvent.click(await screen.findByRole('button', { name: /Fiktiv offen/ }));
  // Placed at an event: no create or contact action, only "Erledigt".
  expect(
    screen.queryByRole('button', { name: 'Event daraus erstellen' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Erledigt' }));
  expect(await screen.findByText('Als erledigt markiert.')).toBeTruthy();
  const done = calls.find((call) => call.url.endsWith('/done'))!;
  expect(done.url).toBe('/api/v1/mail/messages/fictional-open/done');
  expect(JSON.parse(String(done.init!.body))).toEqual({ done: true });
  expect(changed).toHaveBeenCalled();
  window.removeEventListener('ak-mail-changed', changed);
});

test('a done mail can be reopened', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, ...(init ? { init } : {}) });
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (url.endsWith('/done')) return new Response(null, { status: 204 });
      if (url === '/api/v1/mail/messages/fictional-done')
        return Response.json({ bodyText: 'Fiktiv', cc: '' });
      if (url.includes('folder=inbox'))
        return Response.json([
          {
            id: 'fictional-done',
            subject: 'Fiktiv erledigt',
            direction: 'in',
            sendState: 'none',
            editState: 'done',
            from: 'kunde@example.invalid',
            to: 'info@example.invalid',
            createdAt: '2030-06-15T10:00:00Z',
            sentAt: null,
            eventId: 'fictional-event',
            contactId: 'fictional-contact',
            // MAIL-SYNC-01: archived in the mail program.
            removedFromInbox: true,
          },
        ]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiv erledigt/ }),
  );
  expect(
    screen.getByText(
      'Im Mailprogramm aus dem Posteingang genommen – daher erledigt.',
    ),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Als unerledigt markieren' }),
  );
  expect(
    await screen.findByText('Wieder als unerledigt markiert.'),
  ).toBeTruthy();
  expect(
    JSON.parse(
      String(calls.find((call) => call.url.endsWith('/done'))!.init!.body),
    ),
  ).toEqual({ done: false });
});

// IMAP-05: kept attachments are downloads, held ones say why.
test('the reader lists attachments with their size and why some were held', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (url === '/api/v1/mail/messages/fictional-attach')
        return Response.json({
          bodyText: 'Anbei.',
          cc: '',
          inboundAttachments: [
            {
              id: 'a1',
              filename: 'Vertrag.pdf',
              sizeBytes: 2_621_440,
              state: 'available',
            },
            {
              id: 'a2',
              filename: 'Ablauf.docx',
              sizeBytes: 900,
              state: 'blocked_type',
            },
            {
              id: 'a3',
              filename: 'Film.pdf',
              sizeBytes: 20_000,
              state: 'blocked_size',
            },
            {
              id: 'a4',
              filename: 'Foto.jpg',
              sizeBytes: 300,
              state: 'unavailable',
            },
          ],
        });
      if (url.includes('folder=inbox'))
        return Response.json([
          {
            id: 'fictional-attach',
            subject: 'Fiktiv mit Anhang',
            direction: 'in',
            sendState: 'none',
            editState: 'open',
            from: 'kunde@example.invalid',
            to: 'info@example.invalid',
            createdAt: '2030-06-15T10:00:00Z',
            sentAt: null,
            eventId: 'fictional-event',
            contactId: 'fictional-contact',
          },
        ]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiv mit Anhang/ }),
  );
  const list = await screen.findByRole('region', { name: 'Anhänge' });
  const link = screen.getByRole('link', { name: 'Vertrag.pdf' });
  expect(link.getAttribute('href')).toBe(
    '/api/v1/mail/messages/fictional-attach/attachments/a1',
  );
  expect(link.hasAttribute('download')).toBe(true);
  expect(screen.queryByRole('link', { name: 'Ablauf.docx' })).toBeNull();
  expect(list.textContent).toContain('2,5 MB');
  expect(list.textContent).toContain(
    '900 B · nicht übernommen, nur PDF, PNG und JPEG',
  );
  expect(list.textContent).toContain(
    '20 KB · nicht übernommen, größer als 10 MB',
  );
  expect(list.textContent).toContain('300 B · nicht gespeichert');
});

// MAIL-UI-01: the short list date of a mail client.
test('the list date is the time today, "gestern", the day, then with year', () => {
  const now = new Date(2030, 5, 15, 18, 0);
  expect(mailListDate(new Date(2030, 5, 15, 9, 5).toISOString(), now)).toBe(
    '09:05',
  );
  expect(mailListDate(new Date(2030, 5, 14, 23, 0).toISOString(), now)).toBe(
    'gestern',
  );
  expect(mailListDate(new Date(2030, 2, 3, 12, 0).toISOString(), now)).toBe(
    '03.03.',
  );
  expect(mailListDate(new Date(2029, 11, 31, 12, 0).toISOString(), now)).toBe(
    '31.12.29',
  );
});

// MAIL-UI-01: a row names the contact, marks an open mail and an attachment
// in words for screen readers, and shows its event with the date.
test('a list row shows contact, open state, attachment and event', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (url.startsWith('/api/v1/mail/messages?'))
        return Response.json([
          {
            id: 'fictional-in',
            subject: 'Fiktive Frage',
            direction: 'in',
            editState: 'open',
            sendState: 'none',
            from: 'kunde@example.invalid',
            to: 'info@example.invalid',
            sentAt: null,
            createdAt: '2030-06-15T08:00:00Z',
            scheduledFor: null,
            sendErrorCode: null,
            eventId: 'fictional-event',
            contactName: 'Fiktive Kundin',
            eventName: 'Fiktive Hochzeit',
            eventDate: '2030-07-12',
            hasAttachments: true,
          },
          {
            id: 'fictional-done',
            subject: 'Fiktiver Dank',
            direction: 'in',
            editState: 'done',
            sendState: 'none',
            from: 'fremd@example.invalid',
            to: 'info@example.invalid',
            sentAt: null,
            createdAt: '2030-06-14T08:00:00Z',
            scheduledFor: null,
            sendErrorCode: null,
            eventId: null,
            contactName: null,
            eventName: null,
            eventDate: null,
            hasAttachments: false,
          },
        ]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  const open = await screen.findByRole('button', { name: /Fiktive Frage/ });
  expect(open.textContent).toContain('Unerledigt: ');
  expect(open.textContent).toContain('Fiktive Kundin');
  expect(open.textContent).toContain('(mit Anhang)');
  expect(open.textContent).toContain('Fiktive Hochzeit · 12.07.2030');
  expect(open.textContent).not.toContain('kunde@example.invalid');
  const done = screen.getByRole('button', { name: /Fiktiver Dank/ });
  expect(done.textContent).toContain('fremd@example.invalid');
  expect(done.textContent).not.toContain('Unerledigt');
  expect(done.textContent).not.toContain('Anhang');
});

// MAIL-UI-02: "Alle erledigt" marks each open incoming mail of the page done
// and stops honestly at the first failure; the reader's actions sit on top.
function toolbarRows() {
  const base = {
    direction: 'in',
    sendState: 'none',
    to: 'info@example.invalid',
    sentAt: null,
    createdAt: '2030-06-15T08:00:00Z',
    scheduledFor: null,
    sendErrorCode: null,
    contactId: 'fictional-contact',
    hasAttachments: false,
  };
  return [
    {
      ...base,
      id: 'open-1',
      subject: 'Fiktiv offen 1',
      from: 'a@example.invalid',
      editState: 'open',
      eventId: 'fictional-event',
      eventName: 'Fiktive Hochzeit',
      eventDate: '2030-07-12',
    },
    {
      ...base,
      id: 'open-2',
      subject: 'Fiktiv offen 2',
      from: 'b@example.invalid',
      editState: 'open',
      eventId: null,
    },
    {
      ...base,
      id: 'done-1',
      subject: 'Fiktiv erledigt',
      from: 'c@example.invalid',
      editState: 'done',
      eventId: null,
    },
  ];
}
function toolbarFetcher(
  calls: string[],
  failOn?: string,
): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    if (url.startsWith('/api/v1/website-inquiries'))
      return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
    if (init?.method === 'POST') {
      calls.push(url + ' ' + String(init.body));
      if (failOn && url.includes(failOn))
        return Response.json({ error: 'internal' }, { status: 500 });
      return new Response(null, { status: 204 });
    }
    if (url.startsWith('/api/v1/mail/messages?')) {
      calls.push('list');
      return Response.json(toolbarRows());
    }
    if (url.startsWith('/api/v1/mail/messages/'))
      return Response.json({ revision: '1', bodyText: 'Fiktiv', cc: '' });
    return Response.json([]);
  };
}

test('"Alle erledigt" marks the open incoming mails done and reloads', async () => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(toolbarFetcher(calls)));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Alle erledigt' }));
  expect(
    await screen.findByText('2 Mails als erledigt markiert.'),
  ).toBeTruthy();
  expect(calls.filter((call) => call.includes('/done'))).toEqual([
    '/api/v1/mail/messages/open-1/done {"done":true}',
    '/api/v1/mail/messages/open-2/done {"done":true}',
  ]);
  expect(calls.filter((call) => call === 'list')).toHaveLength(2);
});

test('"Alle erledigt" stops at a failure, says so and still reloads', async () => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(toolbarFetcher(calls, 'open-2')));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Alle erledigt' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText(/als erledigt markiert/)).toBeNull();
  expect(calls.filter((call) => call === 'list')).toHaveLength(2);
});

test('the reader keeps event context above the message and actions below', async () => {
  vi.stubGlobal('fetch', vi.fn(toolbarFetcher([])));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiv offen 1/ }),
  );
  const heading = await screen.findByRole('heading', {
    name: 'Fiktiv offen 1',
  });
  const done = screen.getByRole('button', { name: 'Erledigt' });
  const link = screen.getByRole('link', {
    name: 'Event: Fiktive Hochzeit · 12.07.2030',
  });
  const body = await screen.findByText('Fiktiv', {
    selector: '.event-mail-body',
  });
  expect(link.getAttribute('href')).toBe('#event-fictional-event');
  expect(
    heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    link.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    body.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Event daraus erstellen' }),
  ).toBeNull();
});

// MAIL-REPLY-01: "Antworten" opens a new mail to the sender with "AW: " and
// the quoted text; it is sent as a reply, and cancelling returns to the mail.
test('the reply subject gets "AW: " once', () => {
  expect(replySubject('Frage')).toBe('AW: Frage');
  expect(replySubject(' Re: Frage ')).toBe('Re: Frage');
  expect(replySubject('AW:Frage')).toBe('AW:Frage');
  expect(replySubject('Antw: Frage')).toBe('Antw: Frage');
});

test('"Antworten" drafts a reply to the sender and sends it as a reply', async () => {
  const posts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/v1/documents?'))
        return Response.json([
          {
            id: 'fictional-doc',
            number: 'RE-FIKTIV',
            eventId: 'fictional-event',
            state: 'final',
          },
          {
            id: 'other-doc',
            number: 'RE-FREMD',
            eventId: 'other-event',
            state: 'final',
          },
        ]);
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (init?.method && init.method !== 'GET') {
        posts.push({ url, body: JSON.parse(String(init.body)) });
        return Response.json({}, { status: 201 });
      }
      if (url.startsWith('/api/v1/mail/messages?'))
        return Response.json(toolbarRows());
      if (url.startsWith('/api/v1/mail/messages/'))
        return Response.json({
          revision: '1',
          bodyText: 'Fiktive Frage <mit> Zeichen',
          cc: '',
        });
      return Response.json([]);
    }),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiv offen 1/ }),
  );
  await screen.findByText('Fiktive Frage <mit> Zeichen');
  fireEvent.click(screen.getByRole('button', { name: 'Antworten' }));
  expect(
    await screen.findByRole('heading', { name: 'Antworten' }),
  ).toBeTruthy();
  expect(screen.getByLabelText('Empfänger')).toHaveProperty(
    'value',
    'a@example.invalid',
  );
  expect(screen.getByLabelText('Betreff')).toHaveProperty(
    'value',
    'AW: Fiktiv offen 1',
  );
  // Cancelling returns to the mail, not to the list.
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(
    await screen.findByRole('heading', { name: 'Fiktiv offen 1' }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Antworten' }));
  await screen.findByRole('heading', { name: 'Antworten' });
  fireEvent.click(screen.getByRole('button', { name: 'Anhang hinzufügen' }));
  expect(
    await screen.findByRole('button', { name: 'RE-FIKTIV direkt anhängen' }),
  ).toBeTruthy();
  expect(screen.queryByText('RE-FREMD')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'RE-FIKTIV direkt anhängen' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
  await screen.findByText('Versand eingeplant.');
  const compose = posts.find((post) => post.url.endsWith('/compose'))!;
  expect(compose.body).toMatchObject({
    to: 'a@example.invalid',
    subject: 'AW: Fiktiv offen 1',
    replyToMessageId: 'open-1',
    documentIds: ['fictional-doc'],
  });
  expect(String(compose.body.bodyHtml)).toContain(
    '<blockquote><p>Fiktive Frage &lt;mit&gt; Zeichen</p></blockquote>',
  );
  expect(String(compose.body.bodyHtml)).toContain('schrieb a@example.invalid:');
  // The incoming mail itself was never overwritten.
  expect(posts.some((post) => post.url.endsWith('/open-1'))).toBe(false);
});

// IMAP-06: with an inbox the refresh asks the worker for a pass, waits for a
// newer fetch and then reloads; without one it only reloads the list.
test('"Jetzt abrufen" signals the worker, waits for the fetch and reloads', async () => {
  const calls: string[] = [];
  let synced = '2030-06-15T08:00:00Z';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push((init?.method ?? 'GET') + ' ' + url);
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      if (url === '/api/v1/mail/accounts')
        return Response.json([
          {
            id: 'a',
            name: 'a',
            fromAddress: 'a@example.invalid',
            imapHost: 'imap.example.invalid',
          },
        ]);
      if (url === '/api/v1/mail/mailbox-status')
        return Response.json([
          { accountId: 'a', syncedAt: synced, errorCode: null, failedAt: null },
        ]);
      if (url === '/api/v1/mail/fetch-now') {
        synced = '2030-06-15T08:05:00Z';
        return new Response(null, { status: 202 });
      }
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  const button = await screen.findByRole('button', { name: 'Jetzt abrufen' });
  await screen.findByText(/^Zuletzt abgerufen: /);
  const lists = () =>
    calls.filter((call) => call.startsWith('GET /api/v1/mail/messages?'))
      .length;
  const listsBefore = lists();
  fireEvent.click(button);
  expect(await screen.findByText('Mails werden abgerufen …')).toBeTruthy();
  expect(button.getAttribute('aria-busy')).toBe('true');
  await waitFor(() => expect(lists()).toBe(listsBefore + 1), {
    timeout: 4000,
  });
  expect(calls).toContain('POST /api/v1/mail/fetch-now');
  expect(button.getAttribute('aria-busy')).toBeNull();
});

test('without an inbox the refresh only reloads the list', async () => {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push((init?.method ?? 'GET') + ' ' + url);
      if (url.startsWith('/api/v1/website-inquiries'))
        return Response.json({ items: [], total: 0, offset: 0, limit: 25 });
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  await screen.findByText('Keine Mails in diesem Ordner.');
  fireEvent.click(screen.getByRole('button', { name: 'Mails aktualisieren' }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.startsWith('GET /api/v1/mail/messages?')),
    ).toHaveLength(2),
  );
  expect(calls.some((call) => call.includes('fetch-now'))).toBe(false);
  expect(screen.queryByText(/Zuletzt abgerufen/)).toBeNull();
});

// MAIL-UI-03: website inquiries are one closed line with their count above the
// mails; a failed read says so briefly; the refresh reads them again.
// MAIL-UI-04: the website inquiries are their own folder "Anfragen".
test('website inquiries have their own folder and reload with the list', async () => {
  let reads = 0,
    fail = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/website-inquiries')) {
        reads += 1;
        if (fail) return new Response(null, { status: 500 });
        return Response.json({
          items: [
            {
              id: 'fictional-inquiry',
              eventId: 'fictional-event',
              original: {
                receivedAt: '2030-06-15T08:00:00Z',
                fields: [
                  { label: 'Vorname', value: 'Fiktiva' },
                  { label: 'Nachname', value: 'Muster' },
                ],
              },
            },
          ],
          total: 1,
          offset: 0,
          limit: 25,
        });
      }
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  // Not in the inbox any more.
  await screen.findByText('Keine Mails in diesem Ordner.');
  expect(reads).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Anfragen' }));
  expect(await screen.findByText('Fiktiva Muster')).toBeTruthy();
  expect(screen.queryByText('Keine Mails in diesem Ordner.')).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Zum Event' }).getAttribute('href'),
  ).toBe('#event-fictional-event');
  expect(screen.queryByRole('button', { name: /Website-Eingänge/ })).toBeNull();
  fail = true;
  fireEvent.click(screen.getByRole('button', { name: 'Mails aktualisieren' }));
  expect(
    await screen.findByText('Website-Anfragen konnten nicht geladen werden.'),
  ).toBeTruthy();
  expect(reads).toBe(2);
});

test('mailbox inquiry previews show names, received time and a sibling event link', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        items: [
          {
            id: 'fictional-preview',
            eventId: 'fictional-event',
            original: {
              receivedAt: '2030-06-15T08:00:00Z',
              fields: [
                { label: 'Vorname', value: 'Fiktiva' },
                { label: 'Nachname', value: 'Muster' },
                { label: 'Telefon', value: 'Nicht Teil der Vorschau' },
              ],
            },
          },
          {
            id: 'fictional-empty-preview',
            eventId: null,
            original: {
              receivedAt: '2030-06-16T08:00:00Z',
              fields: [
                { label: 'Vorname', value: '' },
                { label: 'Nachname', value: '   ' },
              ],
            },
          },
        ],
        total: 2,
        offset: 0,
        limit: 25,
      }),
    ),
  );
  render(
    <WebsiteInbox
      csrfToken="csrf"
      mailbox
      timeZone="Europe/Berlin"
      onImported={vi.fn().mockResolvedValue(undefined)}
    />,
  );

  await waitFor(() =>
    expect(document.querySelectorAll('.website-inquiry summary')).toHaveLength(
      2,
    ),
  );
  const [summary, emptySummary] = Array.from(
    document.querySelectorAll('.website-inquiry summary'),
  );
  expect(summary).toBeTruthy();
  expect(emptySummary).toBeTruthy();
  const detailSummary = summary!;
  expect(detailSummary.querySelector('strong')?.textContent).toBe(
    'Fiktiva Muster',
  );
  expect(detailSummary.textContent).not.toContain('Nicht Teil der Vorschau');
  const received = detailSummary.querySelector('time')!;
  expect(received.getAttribute('dateTime')).toBe('2030-06-15T08:00:00Z');
  expect(received.textContent).toBe(
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Berlin',
    }).format(new Date('2030-06-15T08:00:00Z')),
  );

  const details = detailSummary.closest('details')!;
  const link = screen.getByRole('link', { name: 'Zum Event' });
  const listItem = details.closest('li')!;
  expect(link.closest('details')).toBeNull();
  expect(link.closest('li')).toBe(listItem);
  expect(
    details.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(emptySummary!.querySelector('strong')?.textContent).toBe(
    'Website-Anfrage',
  );
  expect(emptySummary!.querySelector('time')?.getAttribute('dateTime')).toBe(
    '2030-06-16T08:00:00Z',
  );
  expect(
    within(emptySummary!.closest('li')!).queryByRole('link', {
      name: 'Zum Event',
    }),
  ).toBeNull();
});

// MAIL-UI-03: more than one page of website inquiries can be paged through;
// each end of the range disables its own direction.
test('website inquiries page through older and newer entries', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const offsets: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/website-inquiries')) {
        const offset = Number(
          new URL(url, 'http://x').searchParams.get('offset'),
        );
        offsets.push(String(offset));
        return Response.json({
          items: [
            {
              id: 'fictional-inquiry-' + offset,
              eventId: null,
              original: {
                receivedAt: '2030-06-15T08:00:00Z',
                fields: [{ label: 'Name', value: 'Fiktiv ' + offset }],
              },
            },
          ],
          total: 30,
          offset,
          limit: 25,
        });
      }
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Anfragen' }));
  await screen.findAllByText('Fiktiv 0');
  const inquiryReader = () =>
    within(screen.getByRole('complementary', { name: 'Originalanfrage' }));
  fireEvent.click(document.querySelector('.website-inquiry summary')!);
  await inquiryReader().findByText('Fiktiv 0');
  const newer = screen.getByRole('button', { name: 'Neuere Anfragen' }),
    older = screen.getByRole('button', { name: 'Ältere Anfragen' });
  expect(newer).toHaveProperty('disabled', true);
  expect(older).toHaveProperty('disabled', false);
  fireEvent.click(older);
  await screen.findAllByText('Fiktiv 25');
  expect(
    screen.getByRole('button', { name: 'Ältere Anfragen' }),
  ).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('button', { name: 'Neuere Anfragen' }));
  await screen.findAllByText('Fiktiv 0');
  expect(inquiryReader().queryByText('Fiktiv 0')).toBeNull();
  expect(document.querySelector('.website-inquiry')).toHaveProperty(
    'open',
    false,
  );
  expect(offsets).toEqual(['0', '25', '0']);
});

// MAIL-UI-04: the open numbers beside the folders, and J/K/E by keyboard.
test('folders show their open numbers and the keyboard walks and finishes mails', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const mail = (id: string, subject: string) => ({
    id,
    subject,
    direction: 'in',
    sendState: 'none',
    editState: 'open',
    from: 'kunde@example.invalid',
    to: 'info@example.invalid',
    createdAt: '2030-06-15T10:00:00Z',
    sentAt: null,
    eventId: null,
    contactId: 'fictional-contact',
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, ...(init ? { init } : {}) });
      if (url === '/api/v1/mail/folder-counts')
        return Response.json({
          open: 2,
          unassigned: 0,
          other: 14,
          planned: 0,
          failed: 1,
        });
      if (url.endsWith('/done')) return new Response(null, { status: 204 });
      if (url.startsWith('/api/v1/mail/messages/'))
        return Response.json({ bodyText: 'Fiktiv', cc: '' });
      if (url.includes('folder=inbox&customer=true'))
        return Response.json([
          mail('fictional-a', 'Erste Frage'),
          mail('fictional-b', 'Zweite Frage'),
        ]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  expect(
    await screen.findByRole('button', { name: 'Unerledigt 2' }),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sonstige 14' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Fehlgeschlagen 1' })).toBeTruthy();
  // Zero shows no number.
  expect(screen.getByRole('button', { name: 'Ohne Eventbezug' })).toBeTruthy();
  expect(await screen.findByText('Wähle links eine Mail aus.')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'j' });
  expect(
    await screen.findByRole('heading', { name: 'Erste Frage' }),
  ).toBeTruthy();
  fireEvent.keyDown(window, { key: 'j' });
  expect(
    await screen.findByRole('heading', { name: 'Zweite Frage' }),
  ).toBeTruthy();
  fireEvent.keyDown(window, { key: 'k' });
  await screen.findByRole('heading', { name: 'Erste Frage' });
  const previous = screen.getByRole('button', { name: 'Vorherige Mail' });
  const next = screen.getByRole('button', { name: 'Nächste Mail' });
  expect(previous).toHaveProperty('disabled', true);
  fireEvent.click(next);
  await screen.findByRole('heading', { name: 'Zweite Frage' });
  expect(screen.getByText('2 von 2')).toBeTruthy();
  expect(next).toHaveProperty('disabled', true);
  fireEvent.click(previous);
  await screen.findByRole('heading', { name: 'Erste Frage' });
  expect(screen.getByText('1 von 2')).toBeTruthy();
  // A key typed into a field is text, not a command.
  const search = document.createElement('input');
  document.body.append(search);
  fireEvent.keyDown(search, { key: 'e' });
  expect(calls.some((call) => call.url.endsWith('/done'))).toBe(false);
  search.remove();
  fireEvent.keyDown(window, { key: 'e' });
  expect(await screen.findByText('Als erledigt markiert.')).toBeTruthy();
  const done = calls.find((call) => call.url.endsWith('/done'))!;
  expect(done.url).toBe('/api/v1/mail/messages/fictional-a/done');
  expect(JSON.parse(String(done.init!.body))).toEqual({ done: true });
  // With a modifier the browser keeps its own shortcut.
  fireEvent.keyDown(window, { key: 'j', metaKey: true });
  expect(screen.queryByRole('heading', { name: 'Zweite Frage' })).toBeNull();
});

// MAIL-THREAD-01: one event or one conversation is one group.
test('mails group by event first, then by conversation, newest leading', () => {
  const mail = (id: string, eventId: string | null, threadKey: string | null) =>
    ({
      id,
      subject: id,
      direction: 'in',
      sendState: 'none',
      from: '',
      to: '',
      sentAt: null,
      createdAt: '2030-06-15T10:00:00Z',
      scheduledFor: null,
      sendErrorCode: null,
      eventId,
      threadKey,
    }) as const;
  expect(
    mailGroups([
      mail('a', 'e1', 't1'),
      mail('b', null, 't2'),
      mail('c', 'e1', 't9'),
      mail('d', null, 't2'),
      mail('e', null, null),
      mail('f', null, null),
    ]).map((group) => [group.key, group.rows.map((row) => row.id)]),
  ).toEqual([
    ['event:e1', ['a', 'c']],
    ['thread:t2', ['b', 'd']],
    ['thread:e', ['e']],
    ['thread:f', ['f']],
  ]);
});

test('a group shows its newest mail, opens on demand and the keyboard walks what shows', async () => {
  const mail = (
    id: string,
    subject: string,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    subject,
    direction: 'in',
    sendState: 'none',
    editState: 'done',
    from: 'kunde@example.invalid',
    to: 'info@example.invalid',
    createdAt: '2030-06-15T10:00:00Z',
    sentAt: null,
    eventId: null,
    threadKey: id,
    contactId: 'fictional-contact',
    ...extra,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/mail/folder-counts')
        return Response.json({
          open: 1,
          unassigned: 0,
          other: 0,
          planned: 0,
          failed: 0,
        });
      if (url.startsWith('/api/v1/mail/messages/'))
        return Response.json({ bodyText: 'Fiktiv', cc: '' });
      if (url.includes('folder=inbox&customer=true'))
        return Response.json([
          mail('m1', 'AW: Hochzeit', { eventId: 'e1', eventName: 'Hochzeit' }),
          mail('m2', 'Andere Frage'),
          mail('m3', 'Hochzeit', {
            eventId: 'e1',
            eventName: 'Hochzeit',
            editState: 'open',
          }),
        ]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  const toggle = await screen.findByRole('button', {
    name: '2 Mails · 1 unerledigt',
  });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  // The head is marked open while an older mail of its group is.
  const head = document.querySelector('[data-mail-id="m1"]')!;
  expect(within(head as HTMLElement).getByText('Unerledigt:')).toBeTruthy();
  expect(document.querySelector('[data-mail-id="m3"]')).toBeNull();
  fireEvent.keyDown(window, { key: 'j' });
  await screen.findByRole('heading', { name: 'AW: Hochzeit' });
  fireEvent.keyDown(window, { key: 'j' });
  await screen.findByRole('heading', { name: 'Andere Frage' });

  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(document.querySelector('[data-mail-id="m3"]')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'k' });
  await screen.findByRole('heading', { name: 'Hochzeit' });
  fireEvent.click(toggle);
  expect(document.querySelector('[data-mail-id="m3"]')).toBeNull();
});

test('reopened drafts retain attachments and can remove them after a failed send', async () => {
  const writes: Record<string, unknown>[] = [];
  const row = {
    ...toolbarRows()[1]!,
    id: 'draft-1',
    direction: 'out',
    subject: 'Fiktiver Entwurf',
    to: 'fictional@example.invalid',
    eventId: null,
  };
  let revision = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        writes.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({
          revision: String(++revision),
          outgoingAttachments: [],
        });
      }
      if (url.endsWith('/send'))
        return Response.json(
          { error: 'attachment_unavailable' },
          { status: 409 },
        );
      if (url.includes('/messages/draft-1'))
        return Response.json({
          revision: '0',
          bodyText: 'Fiktiver Text',
          cc: 'copy@example.invalid',
          bcc: 'blind@example.invalid',
          outgoingAttachments: [
            { kind: 'file', id: 'file-1', filename: 'Fiktiv.pdf' },
          ],
        });
      if (url.includes('/mail/messages?')) return Response.json([row]);
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Entwürfe' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiver Entwurf/ }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Entwurf bearbeiten' }),
  );
  expect(screen.getAllByText('Fiktiv.pdf')[0]).toBeTruthy();
  const summary = screen.getByRole('region', { name: 'Versandübersicht' });
  expect(
    within(summary).getByText(
      'Cc: copy@example.invalid, Bcc: blind@example.invalid',
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Ein Anhang',
  );
  expect(writes[0]).toMatchObject({ fileIds: ['file-1'] });
  fireEvent.click(screen.getByRole('button', { name: 'Fiktiv.pdf entfernen' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Als Entwurf speichern' }),
  );
  await waitFor(() =>
    expect(writes[1]).toMatchObject({ fileIds: [], documentIds: [] }),
  );
});

test('new mail handles unavailable libraries and adds and removes a chosen file', async () => {
  let failing = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/library-files') {
        if (failing) return Response.json({}, { status: 503 });
        return Response.json([
          {
            id: 'file-2',
            displayName: 'Fiktive Liste.pdf',
            state: 'available',
          },
          { id: 'file-3', displayName: 'Archiv.pdf', state: 'archived' },
          { id: 'file-4', state: 'available' },
        ]);
      }
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Neue Mail' }));
  fireEvent.click(screen.getByRole('button', { name: 'Anhang hinzufügen' }));
  expect(
    (await screen.findByText('Einige Dateien konnten nicht geladen werden.'))
      .textContent,
  ).toBeTruthy();
  fireEvent.click(
    within(
      screen
        .getByRole('group', { name: 'Dateien' })
        .closest('.mail-picker') as HTMLElement,
    ).getByRole('button', { name: 'Abbrechen' }),
  );
  failing = false;
  fireEvent.click(screen.getByRole('button', { name: 'Anhang hinzufügen' }));
  expect(await screen.findByText('Fiktive Liste.pdf')).toBeTruthy();
  expect(screen.queryByText('Archiv.pdf')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: /Fiktive Liste.pdf/ }));
  fireEvent.click(screen.getByRole('button', { name: '1 Anhang hinzufügen' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Fiktive Liste.pdf entfernen' }),
  );
  expect(screen.queryByText('Fiktive Liste.pdf')).toBeNull();
});

test('removing an assignment keeps the reader and other rows during refresh', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fallback = inboundFetcher(calls);
  let removed = false;
  let loads = 0;
  const assigned = {
    id: 'fictional-assigned',
    subject: 'Fiktive Zuordnung',
    direction: 'in',
    sendState: 'none',
    from: 'kunde@example.invalid',
    to: 'info@example.invalid',
    createdAt: '2030-06-15T10:00:00Z',
    eventId: 'fictional-event-2',
    eventName: 'Fiktive Sommerfeier',
    eventDate: '2030-09-01',
    contactId: 'fictional-contact',
  };
  const other = {
    ...assigned,
    id: 'fictional-other',
    subject: 'Weitere fiktive Mail',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/mail/messages?folder=inbox&customer=true') {
        loads++;
        return Response.json(removed ? [other] : [assigned, other]);
      }
      if (url === '/api/v1/mail/messages/fictional-assigned')
        return Response.json({ bodyText: 'Fiktiver Text', cc: '' });
      if (url === '/api/v1/mail/messages/fictional-assigned/assign') {
        removed = true;
        return fallback(url, init);
      }
      return fallback(url, init);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktive Zuordnung/ }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Anderes Event zuweisen' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Zuordnung lösen' }),
  );
  expect(await screen.findByText('Zuordnung gelöst.')).toBeTruthy();
  expect(calls.find((call) => call.url.endsWith('/assign'))?.init?.body).toBe(
    JSON.stringify({ eventId: null }),
  );
  const beforeRefresh = loads;
  fireEvent(window, new Event('focus'));
  await waitFor(() => expect(loads).toBeGreaterThan(beforeRefresh));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: /Weitere fiktive Mail/ }),
    ).toBeTruthy(),
  );
  expect(
    screen.getByRole('heading', { name: 'Fiktive Zuordnung' }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: /Fiktive Zuordnung/ }),
    ).toBeNull(),
  );
});

test('delivery links restore failed mail without sending and open the sent folder for review', async () => {
  const item = {
    id: '66666666-6666-4666-8666-666666666666',
    direction: 'out',
    sendState: 'failed',
    sendErrorCode: 'attachment_unavailable',
    to: 'fest@example.invalid',
    subject: 'Fiktives Fest',
    bodyHtml: '<p>Fiktiver Inhalt</p>',
    bodyText: 'Fiktiver Inhalt',
    revision: 'synthetic',
    cc: 'kopie@example.invalid',
    bcc: '',
    outgoingAttachments: [
      {
        kind: 'file',
        id: '44444444-4444-4444-8444-444444444444',
        filename: 'Fiktiv.pdf',
      },
    ],
    createdAt: '2030-01-01T10:00:00Z',
    sentAt: null,
    scheduledFor: null,
  };
  const fetcher = vi.fn(async (url: string) => {
    if (url.endsWith('/' + item.id)) return Response.json(item);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  window.location.hash = '#postfach?message=' + item.id;
  const view = render(
    <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
  );
  expect(await screen.findByLabelText('Empfänger')).toHaveProperty(
    'value',
    item.to,
  );
  expect(screen.getByLabelText('Betreff')).toHaveProperty(
    'value',
    item.subject,
  );
  expect(screen.getAllByText('Fiktiv.pdf').length).toBeGreaterThan(0);
  expect(screen.getByText(/Cc: kopie@example.invalid/)).toBeTruthy();
  expect(fetcher.mock.calls.every((call: unknown[]) => !call[1])).toBe(true);
  view.unmount();
  window.location.hash = '#postfach?folder=sent';
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(([url]) => url.includes('folder=sent')),
    ).toBe(true),
  );
  window.location.hash = '';
});

test.each(['changed', 'error'])(
  'delivery link handles %s without opening an editor',
  async (mode) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/synthetic'))
          return mode === 'error'
            ? new Response('', { status: 404 })
            : Response.json({ sendState: 'uncertain' });
        return Response.json([]);
      }),
    );
    window.location.hash = '#postfach?message=synthetic';
    const view = render(
      <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
    );
    expect(
      await screen.findByText(
        mode === 'error'
          ? 'Die Mail konnte nicht geladen werden. Bitte das Postfach prüfen.'
          : 'Der Versandstatus hat sich geändert. Bitte die Mail erneut öffnen.',
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Empfänger')).toBeNull();
    view.unmount();
    window.location.hash = '';
  },
);

test('delivery links handle missing IDs, plain text and cancelled navigation', async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (url.endsWith('/plain'))
      return Response.json({
        id: 'plain',
        sendState: 'failed',
        sendErrorCode: 'provider_timeout',
        to: 'fest@example.invalid',
        subject: 'Fiktiv',
        bodyText: 'Text < sicher',
        bodyHtml: null,
        revision: 'synthetic',
        cc: '',
        bcc: '',
      });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  window.location.hash = '#postfach?unknown=1';
  const view = render(
    <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
  );
  window.location.hash = '#postfach?message=plain';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(await screen.findByLabelText('Empfänger')).toHaveProperty(
    'value',
    'fest@example.invalid',
  );
  expect(screen.getByText(/Mailserver war nicht erreichbar/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Geändert' },
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  window.location.hash = '#postfach?folder=sent';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(screen.getByLabelText('Betreff')).toHaveProperty('value', 'Geändert');
  window.location.hash = '#postfach?message=other';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(fetcher.mock.calls.some(([url]) => url.endsWith('/other'))).toBe(
    false,
  );
  confirm.mockRestore();
  view.unmount();
  window.location.hash = '';
});

test.each([
  ['failed', 'attachment_unavailable', 'Anhang ersetzen'],
  ['failed', 'provider_timeout', 'Überarbeiten und erneut senden'],
  ['uncertain', 'provider_uncertain', 'In Gesendet prüfen'],
])(
  'mailbox offers a contextual action for %s / %s',
  async (sendState, sendErrorCode, action) => {
    const item = {
      id: '66666666-6666-4666-8666-666666666666',
      direction: 'out',
      sendState,
      sendErrorCode,
      to: 'fest@example.invalid',
      from: 'team@example.invalid',
      subject: 'Fiktives Fest',
      bodyHtml: '<p>Text</p>',
      bodyText: 'Text',
      revision: 'synthetic',
      cc: '',
      bcc: '',
      outgoingAttachments: [],
      createdAt: '2030-01-01T10:00:00Z',
      sentAt: null,
      scheduledFor: null,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/' + item.id)) return Response.json(item);
        if (url.includes('stateGroup=failed')) return Response.json([item]);
        return Response.json([]);
      }),
    );
    render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fehlgeschlagen' }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Fiktives Fest/ }),
    );
    const button = await screen.findByRole('button', { name: action });
    fireEvent.click(button);
    if (sendState === 'uncertain') {
      expect(screen.getByRole('heading', { name: 'Gesendet' })).toBeTruthy();
    } else {
      expect(await screen.findByLabelText('Empfänger')).toHaveProperty(
        'value',
        item.to,
      );
      if (sendErrorCode === 'attachment_unavailable') {
        expect(
          screen.getByRole('button', { name: 'Anhang hinzufügen' }),
        ).toBeTruthy();
        await waitFor(() =>
          expect(document.activeElement).toBe(
            screen.getByLabelText('Anhänge suchen'),
          ),
        );
      }
    }
  },
);

// DESIGN-58 (Nr. 23, zweite Einheit): an assigned incoming message offers
// "Als Aufgabe" into the event record; a task source link opens the message
// back in the mailbox, and a gone source says so.
test('an assigned incoming mail offers "Als Aufgabe" and an unassigned one does not', async () => {
  vi.stubGlobal('fetch', vi.fn(toolbarFetcher([])));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiv offen 1/ }),
  );
  const link = await screen.findByRole('link', {
    name: 'Als Aufgabe: Fiktiv offen 1',
  });
  expect(link.getAttribute('href')).toBe(
    '?ta_taskmail=open-1#event-fictional-event',
  );
  fireEvent.click(screen.getByRole('button', { name: /Fiktiv offen 2/ }));
  await waitFor(() =>
    expect(screen.queryByRole('link', { name: /^Als Aufgabe:/ })).toBeNull(),
  );
});

test('a task source link opens the message in the inbox', async () => {
  const item = {
    id: 'msg-1',
    subject: 'Fiktive Rückfrage',
    direction: 'in',
    sendState: 'none',
    from: 'a@example.invalid',
    to: 'info@example.invalid',
    createdAt: '2030-06-15T08:00:00Z',
    sentAt: null,
    scheduledFor: null,
    sendErrorCode: null,
    eventId: 'fictional-event',
    editState: 'open',
    revision: '1',
    bodyText: 'Fiktiv',
    bodyHtml: null,
    cc: '',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/mail/messages/msg-1'
        ? Response.json(item)
        : Response.json([]),
    ),
  );
  window.location.hash = '#postfach?tasksource=msg-1';
  const view = render(
    <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
  );
  expect(
    await screen.findByRole('heading', { name: 'Fiktive Rückfrage' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Als Aufgabe: Fiktive Rückfrage' }),
  ).toBeTruthy();
  view.unmount();
  window.location.hash = '';
});

test('a gone task source says so instead of pretending', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/mail/messages/ghost'
        ? new Response('', { status: 404 })
        : Response.json([]),
    ),
  );
  window.location.hash = '#postfach?tasksource=ghost';
  const view = render(
    <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
  );
  expect(
    await screen.findByText('Die Quelle ist nicht mehr verfügbar.'),
  ).toBeTruthy();
  view.unmount();
  window.location.hash = '';
});

test('a task source without a subject still names the message action', async () => {
  const item = {
    id: 'msg-blank',
    subject: '',
    direction: 'in',
    sendState: 'none',
    from: 'a@example.invalid',
    to: 'info@example.invalid',
    createdAt: '2030-06-15T08:00:00Z',
    sentAt: null,
    scheduledFor: null,
    sendErrorCode: null,
    eventId: 'fictional-event',
    editState: 'open',
    revision: '1',
    bodyText: 'Fiktiv',
    bodyHtml: null,
    cc: '',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/mail/messages/msg-blank'
        ? Response.json(item)
        : Response.json([]),
    ),
  );
  window.location.hash = '#postfach?tasksource=msg-blank';
  const view = render(
    <MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />,
  );
  expect(
    await screen.findByRole('link', { name: 'Als Aufgabe: (ohne Betreff)' }),
  ).toBeTruthy();
  view.unmount();
  window.location.hash = '';
});

// DESIGN-111: the list is read by age, searched on the server and ticked off
// in the row, with one step back.
test('the age of a mail names today, yesterday, the week and older', () => {
  const now = new Date(2030, 5, 15, 9);
  const at = (day: number, hour = 12) =>
    mailAge(new Date(2030, 5, day, hour).toISOString(), now);
  expect(at(15, 0)).toBe('Heute');
  expect(at(14, 23)).toBe('Gestern');
  expect(at(9)).toBe('Letzte 7 Tage');
  expect(at(8)).toBe('Älter');
});

test('the search asks the server in the open folder and can be reset', async () => {
  const lists: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/mail/messages?')) {
        lists.push(url);
        return Response.json(url.includes('&q=') ? [] : toolbarRows());
      }
      return Response.json([]);
    }),
  );
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  await screen.findByRole('button', { name: /Fiktiv offen 1/ });
  fireEvent.change(screen.getByRole('searchbox', { name: /durchsuchen/ }), {
    target: { value: ' Fest & Co ' },
  });
  expect(
    await screen.findByText('Keine Mail zu „Fest & Co“ in Posteingang.'),
  ).toBeTruthy();
  expect(lists.at(-1)).toBe(
    '/api/v1/mail/messages?folder=inbox&customer=true&q=Fest%20%26%20Co',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Suche zurücksetzen' }));
  expect(
    await screen.findByRole('button', { name: /Fiktiv offen 1/ }),
  ).toBeTruthy();
  expect(lists.at(-1)).not.toContain('q=');
});

test('the tick in the row finishes a mail, keeps the reader and can be undone', async () => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(toolbarFetcher(calls)));
  render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiv offen 1/ }),
  );
  await screen.findByText('Fiktiv', { selector: '.event-mail-body' });
  const tick = document
    .querySelector('[data-mail-id="open-2"]')!
    .parentElement!.querySelector<HTMLButtonElement>('.mail-tick')!;
  expect(tick.getAttribute('aria-label')).toBe('Mail abhaken');
  fireEvent.click(tick);
  expect(await screen.findByText('Als erledigt markiert.')).toBeTruthy();
  expect(calls).toContain('/api/v1/mail/messages/open-2/done {"done":true}');
  expect(screen.getByRole('heading', { name: 'Fiktiv offen 1' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  expect(
    await screen.findByText('Wieder als unerledigt markiert.'),
  ).toBeTruthy();
  expect(calls).toContain('/api/v1/mail/messages/open-2/done {"done":false}');
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull(),
  );
});

// UNDO-01: the assignment goes back to what it was, also after leaving the mail.
test.each(['open', 'left'])(
  'an assignment can be taken back while the mail is %s',
  async (place) => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal('fetch', inboundFetcher(calls));
    render(<MailWorkspace csrfToken="csrf" onInquiryImported={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ohne Eventbezug' }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Fiktive Rückfrage/ }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: /Saal Süd.*Zuweisen/ }),
    );
    await screen.findByText('Mail dem Event zugewiesen.');
    if (place === 'left')
      fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    const undo = await screen.findByRole('button', { name: 'Rückgängig' });
    await waitFor(() => expect(undo).toHaveProperty('disabled', false));
    fireEvent.click(undo);
    await screen.findByText('Zuordnung gelöst.');
    expect(
      calls
        .filter((call) => call.url.endsWith('/assign'))
        .map((call) => JSON.parse(String(call.init!.body))),
    ).toEqual([{ eventId: 'fictional-event-3' }, { eventId: null }]);
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  },
);
