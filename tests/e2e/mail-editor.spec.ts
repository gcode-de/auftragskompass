import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { testDatabase } from './test-database.js';
import { Pool } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import { registerAccessRoutes } from '../../packages/core/src/access-routes.js';
import { registerMasterDataRoutes } from '../../packages/core/src/master-data.js';
import { registerResourceRoutes } from '../../packages/core/src/resources.js';
import { registerProductRoutes } from '../../packages/core/src/products.js';
import {
  registerContactRoutes,
  contactRepository,
} from '../../packages/core/src/contacts.js';
import { registerLocationRoutes } from '../../packages/core/src/locations.js';
import { registerEventNoteRoutes } from '../../packages/core/src/event-notes.js';
import {
  registerEventRoutes,
  eventRepository,
} from '../../packages/core/src/events.js';
import {
  documentTemplateRepository,
  registerDocumentTemplateRoutes,
} from '../../packages/core/src/document-templates.js';
import { registerDocumentNumberRoutes } from '../../packages/core/src/document-numbers.js';
import {
  documentLayoutRepository,
  registerDocumentLayoutRoutes,
} from '../../packages/core/src/document-layouts.js';
import { registerDocumentRoutes } from '../../packages/core/src/documents.js';
import { registerCalendarFeedRoutes } from '../../packages/core/src/calendar-feeds.js';
import {
  registerMailRoutes,
  mailRepository,
  runMailOutboxPass,
} from '../../packages/core/src/mail.js';
import {
  registerMailTemplateRoutes,
  mailTemplateRepository,
} from '../../packages/core/src/mail-templates.js';
import { registerLibraryFileRoutes } from '../../packages/core/src/library-files.js';
import { registerMailSignatureRoutes } from '../../packages/core/src/mail-signatures.js';
import { nginxHeaders } from '../helpers/nginx-headers.js';

// MAIL-EDITOR-01: the formatted document mail in real Chromium against the
// real routes - compose with formatting and placeholders, preview the actual
// resolved content, send the durable order, axe clean, both themes, 1280/320.
// Everything is synthetic; nothing is sent to a provider.
const login = 'fictional.maileditor@example.invalid';
const password = 'Fictional mail editor password 123!';

async function checkWritingSpace(dialog: import('@playwright/test').Locator) {
  await dialog.evaluate((element) => (element.scrollTop = 0));
  const area = (await dialog.boundingBox())!;
  const body = (await dialog.locator('.mail-body-editor').boundingBox())!;
  const tools = (await dialog.getByLabel('Aus Vorlage').boundingBox())!;
  expect(body.y + 150).toBeLessThanOrEqual(area.y + area.height);
  expect(body.height).toBeGreaterThanOrEqual(150);
  // DESIGN-103: the template fills the text, so it comes first.
  expect(tools.y + tools.height).toBeLessThanOrEqual(body.y);
}

test('the document mail is composed, previewed and ordered in Chromium', async ({
  browser,
}) => {
  test.setTimeout(180000);
  const dir = await mkdtemp(join(tmpdir(), 'ak-mail-editor-e2e-'));
  const container = await testDatabase();
  const pool = new Pool({ connectionString: container.getConnectionUri() });
  // A stopping test container can still deliver one last error on an idle
  // connection ("terminating connection due to administrator command").
  // That is teardown noise, never a test result - awaited queries still
  // reject exactly where the tests look at them.
  pool.on('error', () => undefined);

  const app = Fastify();
  const nginx = await readFile('infrastructure/nginx.conf', 'utf8');
  const adminHeaders = nginxHeaders(nginx);
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      join(dir, 'key'),
      '-out',
      join(dir, 'cert'),
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
    ],
    { stdio: 'ignore' },
  );
  const server = createServer(
    {
      key: await readFile(join(dir, 'key')),
      cert: await readFile(join(dir, 'cert')),
    },
    (req, res) => {
      void (async () => {
        if (req.url!.startsWith('/auth/') || req.url!.startsWith('/api/')) {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const body = Buffer.concat(chunks);
          const result = await app.inject({
            method: req.method as 'GET' | 'POST' | 'PUT' | 'DELETE',
            url: req.url!,
            headers: { ...req.headers, 'x-forwarded-proto': 'https' },
            ...(body.length ? { payload: body } : {}),
          });
          res.writeHead(result.statusCode, {
            ...result.headers,
            ...adminHeaders(req.url!),
          });
          res.end(result.rawPayload);
          return;
        }
        const result = await fetch(
          'http://127.0.0.1:' + (process.env.AK_E2E_PORT ?? '14873') + req.url!,
        );
        res.writeHead(result.status, {
          'content-type': result.headers.get('content-type')!,
          ...adminHeaders(req.url!),
        });
        res.end(Buffer.from(await result.arrayBuffer()));
      })().catch(() => {
        res.writeHead(500);
        res.end();
      });
    },
  );
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const storedArtifacts = new Map<string, Buffer>();
  const storage = {
    async put(key: string, bytes: Buffer) {
      storedArtifacts.set(key, Buffer.from(bytes));
    },
    async read(key: string) {
      const bytes = storedArtifacts.get(key);
      if (!bytes) throw new Error('synthetic E2E artifact is missing');
      return Buffer.from(bytes);
    },
    async remove(key: string) {
      storedArtifacts.delete(key);
    },
  };

  try {
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const tenantId = randomUUID();
    await migrate(pool);
    await bootstrapAccess(
      pool,
      tenantId,
      login,
      'Synthetic mail editor E2E',
      'Europe/Berlin',
    );
    await bootstrapPassword(
      pool,
      tenantId,
      login,
      'fictional.maileditor',
      () => password,
    );
    const actorId = (
      await pool.query<{ user_id: string }>(
        'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1::uuid',
        [tenantId],
      )
    ).rows[0]!.user_id;
    const config = { origin, tenantId, mode: 'password' as const };
    await registerAuth(app, pool, config);
    registerAccessRoutes(app, pool, tenantId, 'password');
    registerMasterDataRoutes(app, pool, tenantId);
    registerResourceRoutes(app, pool, tenantId);
    registerProductRoutes(app, pool, tenantId);
    registerContactRoutes(app, pool, tenantId);
    registerLocationRoutes(app, pool, tenantId);
    registerEventRoutes(app, pool, tenantId);
    registerEventNoteRoutes(app, pool, tenantId);
    registerDocumentTemplateRoutes(app, pool, tenantId);
    registerDocumentNumberRoutes(app, pool, tenantId);
    registerDocumentLayoutRoutes(app, pool, tenantId, storage, async () =>
      Buffer.from('%PDF-1.4 synthetic layout render\n', 'latin1'),
    );
    registerDocumentRoutes(app, pool, tenantId, {
      origin,
      store: storage,
      render: async () =>
        Buffer.from('%PDF-1.4 synthetic document render\n', 'latin1'),
    });
    registerCalendarFeedRoutes(app, pool, tenantId, origin);
    const mailKey = Buffer.alloc(32, 7);
    registerMailRoutes(app, pool, tenantId, {
      store: storage,
      origin,
      key: mailKey,
    });
    registerMailSignatureRoutes(app, pool, tenantId, storage);
    // The durable order needs a sending account; its secret is sealed with
    // the same synthetic key and never leaves the process.
    await mailRepository(pool, tenantId, mailKey).saveAccount(actorId, {
      name: 'Fictional Versandkonto',
      fromName: 'Fotobox Muster',
      fromAddress: 'versand@example.invalid',
      smtpHost: 'smtp.example.invalid',
      smtpPort: 587,
      smtpSecurity: 'starttls',
      username: 'synthetic.sender@example.invalid',
      secret: 'fictional-secret-password',
      enabled: true,
    });

    registerMailTemplateRoutes(app, pool, tenantId);
    // ATTACH-01b: dropped or chosen files upload through the real library
    // endpoint, backed by the in-memory store of this harness.
    registerLibraryFileRoutes(app, pool, tenantId, storage);
    // MAIL-TPL-01c: one active template with a subject placeholder; its body
    // stays empty so the composed draft below is unambiguous.
    await mailTemplateRepository(pool, tenantId).save(actorId, {
      name: 'Fictional Erinnerung',
      subject: 'Erinnerung für {{contact}}',
      bodyHtml: '',
    });

    // Synthetic business data: one contact with a structured first name and
    // one event with a free-text venue - the exact fields the placeholders
    // resolve from.
    const contact = await contactRepository(pool, tenantId).save(actorId, {
      kind: 'private',
      name: 'Fictional Mail Recipient',
      firstName: 'Erika',
      contactPerson: '',
      street: 'Fictional Way 1',
      postalCode: '00000',
      city: 'Example City',
      country: 'DE',
      email: 'recipient@example.invalid',
      phone: '',
      mobile: '',
      state: 'active',
    });
    const event = await eventRepository(pool, tenantId).save(actorId, {
      name: 'Fictional Mail Event',
      status: 'option',
      eventTypeId: null,
      packageId: null,
      locationId: null,
      venue: 'Fictional Event Hall',
      venueOverride: true,
      primaryContactId: contact.id,
      additionalContactIds: [],
      source: 'Synthetic MAIL-EDITOR-01 E2E fixture',
      eventDate: '2031-05-01',
      startsAt: null,
      endsAt: null,
      description: '',
      notesHtml: '',
    });
    const templates = documentTemplateRepository(pool, tenantId);
    const template = await templates.save(actorId, {
      kind: 'offer',
      name: 'Fictional E2E mail template',
      subject: 'Fictional subject',
      introText: '',
      outroText: '',
      validityDays: 14,
      state: 'active',
      positions: [
        {
          description: 'Fictional photo booth service',
          quantity: 1,
          unit: 'Tag',
          unitPriceMinor: 10000,
          taxBasisPoints: 1900,
          discountBasisPoints: 0,
        },
      ],
    });
    await documentLayoutRepository(pool, tenantId, storage).save(actorId, {
      senderName: 'Fictional Fotobox',
      senderStreet: '',
      senderPostalCode: '',
      senderCity: '',
      primaryColor: '#234f3b',
      textColor: '#202020',
      fontFamily: 'system',
      showPageNumbers: true,
      showPositionNumbers: true,
    });
    // A finalized offer with its frozen PDF artefact - the document the mail
    // carries unchanged. Seeded directly: no PDF is rendered for a fixture.
    const pdfBytes = Buffer.from(
      '%PDF-1.4\n% fictional synthetic document for the mail editor fixture\n%%EOF\n',
      'latin1',
    );
    const pdfHash = createHash('sha256').update(pdfBytes).digest('hex');
    await storage.put(pdfHash + '.pdf', pdfBytes);
    const number = 'AN-2031-0042';
    await pool.query(
      `INSERT INTO documents
         (tenant_id,id,kind,template_id,event_id,contact_id,number,state,
          issued_at,finalized_at,snapshot_hash,pdf_hash,
          net_minor,tax_minor,gross_minor,version)
       VALUES ($1::uuid,$2::uuid,'offer',$3::uuid,$4::uuid,$5::uuid,$6,'final',
               now(),now(),$7,$8,10000,1900,11900,1)`,
      [
        tenantId,
        randomUUID(),
        template.id,
        event.id,
        contact.id,
        number,
        'a'.repeat(64),
        pdfHash,
      ],
    );

    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin);
    await page
      .getByLabel('E-Mail oder Benutzername')
      .fill('fictional.maileditor');
    await page.getByLabel('Passwort', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByText(login, { exact: true })).toBeAttached();
    await page
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: 'Events', exact: true })
      .click();
    await page.getByRole('link', { name: /Fictional Mail Event/ }).click();
    // The documents of the event live in its "Dateien" area.
    await page.getByRole('button', { name: 'Dateien', exact: true }).click();

    // UI-PARITY-03: the delivery view gathers every way to hand the PDF out.
    // The embedded preview is the one route nginx lets the admin frame; a
    // refused frame shows up as a console error.
    const frameErrors: string[] = [];
    page.on('console', (message) => {
      if (/Refused to (display|frame)/.test(message.text()))
        frameErrors.push(message.text());
    });
    const framed = page.waitForResponse((response) =>
      /\/api\/v1\/documents\/[^/]+\/pdf$/.test(response.url()),
    );
    await page
      .getByRole('button', { name: `Angebot ${number} bereitstellen` })
      .click();
    const deliver = page.getByRole('dialog', {
      name: 'Dokument bereitstellen',
    });
    await expect(deliver).toBeVisible();
    const frame = await framed;
    expect(frame.headers()['x-frame-options']).toBe('SAMEORIGIN');
    expect(frame.headers()['content-security-policy']).toContain(
      "frame-ancestors 'self'",
    );
    await expect(
      deliver.getByTitle(`Vorschau Angebot ${number}`),
    ).toHaveAttribute('src', new URL(frame.url()).pathname);
    await expect(deliver.locator('iframe')).toHaveAccessibleName(
      `Vorschau Angebot ${number}`,
    );
    expect(frameErrors).toEqual([]);
    const previewSrc = (await deliver
      .getByRole('link', { name: 'In neuem Tab öffnen' })
      .getAttribute('href'))!;
    // The new tab asks the same origin the app uses; so does this check.
    expect(
      await page.evaluate(
        async (src) => (await fetch(src)).headers.get('content-type'),
        previewSrc,
      ),
    ).toContain('application/pdf');
    // The frame holds the browser's PDF viewer, not our markup, so axe skips
    // it; its accessible name is asserted above instead.
    expect(
      (
        await new AxeBuilder({ page })
          .include('.document-deliver-dialog')
          .exclude('.document-deliver-preview')
          .analyze()
      ).violations,
    ).toEqual([]);
    await deliver.screenshot({
      path: 'tests/test-results/document-deliver-1280-light.png',
    });
    await page.setViewportSize({ width: 320, height: 720 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await deliver.screenshot({
      path: 'tests/test-results/document-deliver-320-light.png',
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await deliver.getByRole('button', { name: 'E-Mail an Kunden' }).click();
    await expect(deliver).toBeHidden();
    await page
      .getByRole('dialog', { name: 'Dokument per E-Mail senden' })
      .getByRole('button', { name: 'Abbrechen' })
      .click();

    const sendAction = page.getByRole('button', {
      name: `Angebot ${number} bereitstellen`,
    });
    await expect(sendAction).toBeFocused();
    await sendAction.click();
    const bounds = (await deliver.boundingBox())!;
    await page.mouse.click(bounds.x - 8, bounds.y + bounds.height / 2);
    await expect(deliver).toBeHidden();
    await expect(sendAction).toBeFocused();
    await sendAction.click();
    await deliver.getByRole('button', { name: 'E-Mail an Kunden' }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Dokument per E-Mail senden',
    });
    await expect(dialog).toBeVisible();

    // The recipient is prefilled from the stored contact and correctable.
    await expect(dialog.getByLabel(/Empfänger/)).toHaveValue(
      'recipient@example.invalid',
    );

    // MAIL-TPL-01c: applying the active template adopts its subject into the
    // still fully editable draft.
    await dialog
      .getByLabel('Aus Vorlage')
      .selectOption({ label: 'Fictional Erinnerung' });
    await dialog.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(dialog.getByLabel('Betreff')).toHaveValue(
      'Erinnerung für {{contact}}',
    );

    // Compose: real typing, a formatted selection and two placeholders from
    // the # menu - the contact first name and a value that will stay visible
    // because none is stored. One click inserts and closes the menu.
    const editor = dialog.getByRole('textbox', {
      name: 'Begleittext (optional)',
    });
    const insertPlaceholder = async (label: string) => {
      await dialog
        .getByRole('button', { name: 'Platzhalter einfügen' })
        .click();
      const menu = page.getByRole('menu', {
        name: 'Platzhalter für den Begleittext',
      });
      await menu
        .getByRole('menuitem', { name: new RegExp(`^${label} `) })
        .click();
      await expect(menu).toHaveCount(0);
    };
    await editor.click();
    await editor.pressSequentially('Hallo ');
    await insertPlaceholder('Kontakt-Vorname');
    // Explicitly continue at the line end: after a trailing space the
    // restored selection may otherwise sit before it and the next insert
    // lands at the wrong place.
    await editor.press('End');
    await editor.pressSequentially(' ');
    await insertPlaceholder('Paket');
    // Enter starts a new paragraph (its own spacing); Shift+Enter stays in
    // the same paragraph with a plain line break.
    await editor.press('Enter');
    await editor.pressSequentially('Zweiter Absatz');
    await editor.press('Shift+Enter');
    await editor.pressSequentially('Fortsetzung');
    await editor.press('ControlOrMeta+a');
    await dialog.getByRole('button', { name: 'Fett' }).click();
    await expect(dialog.getByRole('button', { name: 'Fett' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // The preview is the actual server result: resolved value, visible
    // missing token, real subject.
    await dialog.getByRole('button', { name: 'Vorschau anzeigen' }).click();
    await expect(
      dialog.getByText('Betreff: Erinnerung für Fictional Mail Recipient'),
    ).toBeVisible();
    const summary = dialog.getByRole('region', { name: 'Versandübersicht' });
    await expect(summary).toBeVisible();
    await expect(
      summary.getByRole('button', { name: '{{package}} bearbeiten' }),
    ).toBeVisible();
    await summary
      .getByRole('button', { name: '{{package}} bearbeiten' })
      .click();
    await expect(dialog.locator('.mail-body-editor')).toBeFocused();
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
      '{{package}}',
    );
    const previewBody = dialog.locator('.mail-preview-body');
    await expect(previewBody).toContainText('Hallo Erika {{package}}');
    await expect(previewBody).toContainText('Zweiter Absatz');
    await expect(previewBody).toContainText('Fortsetzung');
    await expect(previewBody.locator('strong').first()).toHaveText(
      'Hallo Erika {{package}}',
    );
    await expect(
      dialog.getByText(/Ohne Wert bleiben sichtbar: \{\{package\}\}/),
    ).toBeVisible();

    const violations = await new AxeBuilder({ page })
      .include('.mail-send-dialog')
      .analyze();
    expect(violations.violations).toEqual([]);
    await dialog.screenshot({
      path: 'tests/test-results/mail-editor-dialog-1280-light.png',
    });
    const originalSubject = await dialog.getByLabel('Betreff').inputValue();
    await dialog.getByLabel('Betreff').fill('Geänderter Betreff');
    await expect(summary.getByText('Vorschau veraltet')).toBeVisible();
    await dialog.getByLabel('Betreff').fill(originalSubject);
    await dialog.getByRole('button', { name: 'Vorschau anzeigen' }).click();
    await expect(summary.getByText('Vorschau veraltet')).toHaveCount(0);
    const overflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
    expect(await overflow()).toBe(true);

    // ATTACH-01b: a file dropped onto the text area is uploaded through the
    // library endpoint and named in the attachment list - in a real browser,
    // past ProseMirror's own drop handling.
    await editor.evaluate((el) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File(['%PDF-1.4 fictional drop'], 'Dropped Datei.pdf', {
          type: 'application/pdf',
        }),
      );
      el.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
    });
    await expect(dialog.getByText('Ungeprüft', { exact: true })).toBeVisible();
    await expect(
      dialog.getByText('Dropped Datei.pdf', { exact: true }),
    ).toBeVisible();

    const generalFiles = await page.request.get(
      origin + '/api/v1/library-files',
    );
    expect(generalFiles.ok()).toBe(true);
    expect(await generalFiles.json()).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ displayName: 'Dropped Datei.pdf' }),
      ]),
    );
    const eventFiles = await page.request.get(
      origin + `/api/v1/events/${event.id}/library-files`,
    );
    expect(eventFiles.ok()).toBe(true);
    expect(await eventFiles.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          displayName: 'Dropped Datei.pdf',
          eventId: event.id,
        }),
      ]),
    );

    // QW5: a send time turns the action into planning; clearing it sends now.
    await dialog.getByText('Weitere Optionen', { exact: true }).click();
    const sendAt = dialog.getByLabel('Senden am (optional)');
    await sendAt.fill('2031-01-15T09:30');
    await expect(
      dialog.getByRole('button', { name: 'Senden planen' }),
    ).toBeVisible();
    await sendAt.scrollIntoViewIfNeeded();
    await dialog
      .getByRole('button', { name: 'Senden planen' })
      .scrollIntoViewIfNeeded();
    await dialog.screenshot({
      path: 'tests/test-results/mail-send-later-1280-light.png',
    });
    // DESIGN-103: an address stays on one line where there is room for it.
    const recipient = dialog.locator('.mail-send-summary dd').first();
    expect((await recipient.boundingBox())!.height).toBeLessThan(32);
    await sendAt.fill('');
    // Send: one durable order, resolved and sanitized on the server.
    await dialog.getByRole('button', { name: 'Senden' }).click();
    await expect(
      page.getByText(
        'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
      ),
    ).toBeVisible();
    const message = (
      await pool.query<{
        subject: string;
        body_text: string;
        body_html: string;
      }>(
        'SELECT subject, body_text, body_html FROM mail_messages WHERE tenant_id=$1',
        [tenantId],
      )
    ).rows[0]!;
    // The template subject arrived resolved from structured data.
    expect(message.subject).toBe('Erinnerung für Fictional Mail Recipient');
    // With the editor base rules in the stylesheet (white-space: break-spaces)
    // typed spaces stay plain spaces; a non-breaking one would show as `~`.
    // Enter produced the second paragraph, Shift+Enter the plain line break.
    expect(message.body_html.replace(/\u00a0/g, '~')).toBe(
      '<p><strong>Hallo Erika {{package}}</strong></p>' +
        '<p><strong>Zweiter Absatz<br />Fortsetzung</strong></p>',
    );
    expect(message.body_text).toBe(
      'Hallo Erika {{package}}\n\nZweiter Absatz\nFortsetzung',
    );
    const job = (
      await pool.query<{ state: string }>(
        'SELECT state FROM mail_outbox WHERE tenant_id=$1',
        [tenantId],
      )
    ).rows[0]!;
    expect(job.state).toBe('pending');

    // MAIL-STATUS-01: the event names the real state of the order, and a
    // failure the worker records later shows its cause and a way out.
    // UI-PARITY-02: the outgoing mail lives in the record's E-Mails area.
    const recordAreas = page.getByRole('navigation', {
      name: 'Bereiche des Events',
    });
    await recordAreas.getByRole('button', { name: 'E-Mails' }).click();
    const mails = page.getByRole('region', { name: 'Ausgehende Mails' });
    const mailRow = mails.getByRole('listitem').filter({
      hasText: 'Erinnerung für Fictional Mail Recipient',
    });
    await expect(mailRow.getByText('In der Warteschlange')).toBeVisible();
    await pool.query(
      "UPDATE mail_outbox SET state='failed', last_error_code='attachment_unavailable' WHERE tenant_id=$1",
      [tenantId],
    );
    await pool.query(
      "UPDATE mail_messages SET send_state='failed' WHERE tenant_id=$1",
      [tenantId],
    );
    // DESIGN-99: the open list follows a mail under way by itself.
    await expect(mailRow.getByText('Nicht gesendet')).toBeVisible();
    await expect(
      mailRow.getByText('Ein Anhang war beim Versand nicht lesbar', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      mailRow.getByRole('link', { name: 'Anhang ersetzen' }),
    ).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).include('.event-mails').analyze())
        .violations,
    ).toEqual([]);
    await mails.screenshot({
      path: 'tests/test-results/event-mails-failed-1280-light.png',
    });
    // The page-wide notice reads again when the operator returns to the app.
    await page.evaluate(() => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    await expect(
      page.getByRole('region', { name: '1 Mail wurde nicht zugestellt' }),
    ).toBeVisible();
    await page
      .getByRole('region', { name: '1 Mail wurde nicht zugestellt' })
      .screenshot({
        path: 'tests/test-results/undelivered-mails-1280-light.png',
      });
    await page.getByRole('region', { name: 'E-Mails' }).screenshot({
      path: 'tests/test-results/event-mails-area-1280-light.png',
    });
    await recordAreas.getByRole('button', { name: 'Dateien' }).click();

    // Visual acceptance: both themes and both sizes, dialog always usable.
    const themeToggle = (dark: boolean) =>
      page
        .getByRole('button', {
          name: dark ? 'Dunkelmodus aktivieren' : 'Hellmodus aktivieren',
        })
        .click();
    const openDialog = async () => {
      await sendAction.click();
      await deliver.getByRole('button', { name: 'E-Mail an Kunden' }).click();
      const cycleDialog = page.getByRole('dialog', {
        name: 'Dokument per E-Mail senden',
      });
      await expect(cycleDialog).toBeVisible();
      expect(await overflow()).toBe(true);
      return cycleDialog;
    };
    await themeToggle(true);
    {
      const cycleDialog = await openDialog();
      await cycleDialog.screenshot({
        path: 'tests/test-results/mail-editor-dialog-1280-dark.png',
      });
      await expect(
        cycleDialog.getByRole('button', { name: 'Weitere Formatierungen' }),
      ).toBeHidden();
      await expect(
        cycleDialog.getByRole('button', { name: 'Durchgestrichen' }),
      ).toBeVisible();
      await cycleDialog.getByRole('button', { name: 'Abbrechen' }).click();
    }
    await page.setViewportSize({ width: 320, height: 720 });
    {
      const cycleDialog = await openDialog();
      await cycleDialog.screenshot({
        path: 'tests/test-results/mail-editor-dialog-320-dark.png',
      });
      const more = cycleDialog.getByRole('button', {
        name: 'Weitere Formatierungen',
      });
      const picker = cycleDialog.getByRole('button', {
        name: 'Platzhalter einfügen',
      });
      await more.click();
      await picker.press('Enter');
      await expect(cycleDialog.getByRole('menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(picker).toBeFocused();
      await expect(more).toHaveAttribute('aria-expanded', 'true');
      await more.click();
      await expect(picker).toBeHidden();
      await cycleDialog.getByRole('button', { name: 'Abbrechen' }).click();
    }
    await themeToggle(false);
    {
      const cycleDialog = await openDialog();
      await checkWritingSpace(cycleDialog);
      await cycleDialog.screenshot({
        path: 'tests/test-results/mail-editor-dialog-320-light.png',
      });
      await cycleDialog.getByRole('button', { name: 'Abbrechen' }).click();
    }

    // MAIL-SIG-01b: a standard signature is preselected and travels along.
    await pool.query(
      `INSERT INTO mail_signatures (tenant_id,id,name,body_html,is_default)
       VALUES ($1,$2,'Fiktive Signatur','<p>Fiktive Grüße</p>',true)`,
      [tenantId, randomUUID()],
    );
    // MAIL-EVENT-02: the free event mail carries a library file at 320 px.
    await page.getByRole('button', { name: 'Neue Mail schreiben' }).click();
    const compose = page.getByRole('dialog', { name: 'Neue Mail schreiben' });
    await expect(compose).toBeVisible();
    await expect(
      compose.getByLabel('Signatur').locator('option:checked'),
    ).toHaveText('Fiktive Signatur (Standard)');
    await compose.getByLabel('Betreff').fill('Fiktive freie Mail');
    // MAIL-ATTACH-02: one menu offers the computer, documents and library.
    const attach = compose.getByRole('button', { name: 'Anhang hinzufügen' });
    await attach.click();
    const attachMenu = compose.getByRole('group', {
      name: 'Anhang hinzufügen',
    });
    await expect(attachMenu).toBeVisible();
    // Escape closes the menu only; the mail stays open.
    await page.keyboard.press('Escape');
    await expect(attachMenu).toBeHidden();
    await expect(compose).toBeVisible();
    await attach.click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      attachMenu.getByRole('checkbox', { name: /Dropped Datei.pdf/ }),
    ).toBeVisible();
    await page.screenshot({ path: 'tests/test-results/mail-picker-390.png' });
    await page.setViewportSize({ width: 320, height: 720 });
    const pickerEventFiles = attachMenu.getByRole('group', {
      name: 'Dieses Event',
    });
    const panel = (await attachMenu.boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(320);
    await pickerEventFiles
      .getByRole('checkbox', { name: /Angebot AN-2031-0042/ })
      .check();
    await attachMenu.getByRole('searchbox').fill('Dropped Datei');
    await pickerEventFiles
      .getByRole('checkbox', { name: /Dropped Datei.pdf/ })
      .check();
    await attachMenu
      .getByRole('button', { name: '2 Anhänge hinzufügen' })
      .click();
    await expect(attachMenu).toBeHidden();
    await expect(attach).toBeFocused();
    // Two rejected local files remain independently visible at phone width.
    await compose.getByLabel('Datei zum Anhängen wählen').setInputFiles([
      {
        name: 'Fiktiv eins.exe',
        mimeType: 'application/x-msdownload',
        buffer: Buffer.from('x'),
      },
      {
        name: 'Fiktiv zwei.exe',
        mimeType: 'application/x-msdownload',
        buffer: Buffer.from('y'),
      },
    ]);
    await expect(
      compose.getByText(
        'Fiktiv eins.exe: Der Dateityp wird nicht unterstützt.',
      ),
    ).toBeVisible();
    await expect(
      compose.getByText(
        'Fiktiv zwei.exe: Der Dateityp wird nicht unterstützt.',
      ),
    ).toBeVisible();
    await expect(
      compose.getByRole('button', { name: 'Senden' }),
    ).toBeDisabled();
    await compose
      .getByRole('button', { name: 'Entfernen', exact: true })
      .first()
      .click();
    await compose
      .getByRole('button', { name: 'Entfernen', exact: true })
      .first()
      .click();
    await expect(compose.getByRole('button', { name: 'Senden' })).toBeEnabled();
    page.once('dialog', (dialog) => void dialog.accept());
    await compose
      .getByRole('button', { name: 'Angebot AN-2031-0042 entfernen' })
      .click();
    await expect(
      compose.getByTitle('Dropped Datei.pdf', { exact: true }),
    ).toBeVisible();
    expect(await overflow()).toBe(true);
    expect(
      (await new AxeBuilder({ page }).include('.mail-compose-dialog').analyze())
        .violations,
    ).toEqual([]);
    await checkWritingSpace(compose);
    await compose.screenshot({
      path: 'tests/test-results/mail-compose-dialog-320-light.png',
    });
    const toolbar = compose.getByRole('group', { name: 'Text formatieren' });
    await toolbar.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await compose.screenshot({
      path: test.info().outputPath('mobile-format.png'),
    });
    expect((await toolbar.boundingBox())!.height).toBeLessThanOrEqual(48);
    const more = toolbar.getByRole('button', {
      name: 'Weitere Formatierungen',
    });
    const strike = toolbar.getByRole('button', { name: 'Durchgestrichen' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(strike).toBeHidden();
    await more.press('Enter');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(strike).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(strike).toBeHidden();
    await expect(compose).toBeVisible();
    await compose.getByRole('button', { name: 'Senden' }).click();
    await expect(compose).toBeHidden();
    expect(
      (
        await pool.query(
          `SELECT f.filename FROM mail_file_attachments f
             JOIN mail_messages m ON m.id=f.message_id
            WHERE m.tenant_id=$1 AND m.subject='Fiktive freie Mail'`,
          [tenantId],
        )
      ).rows,
    ).toEqual([{ filename: 'Dropped_Datei.pdf' }]);
    expect(
      (
        await pool.query<{ body_html: string }>(
          "SELECT body_html FROM mail_messages WHERE tenant_id=$1 AND subject='Fiktive freie Mail'",
          [tenantId],
        )
      ).rows[0]!.body_html,
    ).toBe('<p>Fiktive Grüße</p>');

    const offerSection = page.getByRole('region', {
      name: 'Angebote',
      exact: true,
    });
    await expect(
      offerSection.getByText('Noch nicht versendet', { exact: true }),
    ).toBeVisible();
    const finalDialog = await openDialog();
    await finalDialog
      .getByLabel('Betreff')
      .fill('Fiktiver bestätigter Versand');
    await finalDialog
      .getByRole('button', { name: 'Senden', exact: true })
      .click();
    await expect(finalDialog).toBeHidden();
    await expect(
      offerSection.getByText('Noch nicht versendet', { exact: true }),
    ).toBeVisible();
    // Use the real worker with a synthetic SMTP acceptance. No provider is contacted.
    const sender = {
      createSender: () => ({ send: async () => 'sent' as const }),
      key: mailKey,
      store: storage,
    };
    for (let pass = 0; pass < 3; pass += 1)
      if (!(await runMailOutboxPass(pool, undefined, sender))) break;
    await expect(
      offerSection.getByText('Versendet', { exact: true }),
    ).toBeVisible({ timeout: 12000 });
    await expect(
      offerSection.getByRole('button', { name: /Angebot .* annehmen/ }),
    ).toBeVisible();
  } finally {
    await context.close();
    await app.close();
    await pool?.end().catch(() => undefined);
    await container?.stop().catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
});
