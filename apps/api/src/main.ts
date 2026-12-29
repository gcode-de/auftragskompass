import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import {
  createHealthServer,
  loadRuntimeConfig,
  migrate,
  loadAuthConfig,
  googleProvider,
  registerAuth,
  bootstrapAccess,
  bootstrapPassword,
  registerAccessRoutes,
  registerAuditRoutes,
  registerMasterDataRoutes,
  registerEventStateRoutes,
  registerEventFieldRoutes,
  registerPortalRoutes,
  registerPrintLayoutRoutes,
  registerLayoutDraftRoutes,
  registerOrderFolderRoutes,
  registerPhotoDeliveryRoutes,
  registerPhotoRetentionRoutes,
  registerPortalUploadRoutes,
  registerPortalNoticeRoutes,
  registerCancellationReportRoutes,
  registerReminderRoutes,
  registerTaskRoutes,
  registerLogisticsRoutes,
  registerPrintLayoutReleaseRoutes,
  registerFeatureSettingsRoutes,
  registerAvailabilityRoutes,
  registerAvailabilityWidgetRoutes,
  availabilityWidgetEmbedFromEnv,
  registerTaskNotificationRoutes,
  registerSalutationRoutes,
  registerAddressFormRoutes,
  genderizeLookup,
  registerWorkflowRoutes,
  registerResourceRoutes,
  registerReservationSimulationRoutes,
  registerProductRoutes,
  registerContactRoutes,
  registerAddressSuggestionRoute,
  registerLocationRoutes,
  registerEventRoutes,
  registerEventNoteRoutes,
  registerImportRoutes,
  registerCalendarFeedRoutes,
  registerInquiryPreviewRoute,
  registerWebsiteInquiryRoutes,
  inquiryEmbedFromEnv,
  registerWebsiteInboxRoutes,
  registerDocumentTemplateRoutes,
  registerDocumentDeadlineRoutes,
  registerDocumentNumberRoutes,
  registerCompanyRoutes,
  registerDocumentLayoutRoutes,
  registerDocumentRoutes,
  registerDocumentPaymentRoutes,
  registerLibraryFileRoutes,
  localStorageAdapter,
  chromiumPdfRenderer,
  registerTelegramSettingsRoutes,
  telegramKeyFromSecret,
  registerMailRoutes,
  registerMailTemplateRoutes,
  registerMailSignatureRoutes,
  registerInquiryEmailSettingsRoutes,
  registerMailForwardSettingsRoutes,
} from '@auftragskompass/core';
try {
  const config = loadRuntimeConfig(process.env, (path) =>
    readFileSync(path, 'utf8'),
  );
  const pool = new Pool({
    host: config.host,
    port: config.dbPort,
    user: config.user,
    password: config.password,
    database: config.database,
    connectionTimeoutMillis: 800,
    statement_timeout: 800,
    max: 5,
  });
  pool.on('error', () => {});
  await migrate(pool).catch(async (error: unknown) => {
    await pool.end();
    throw error;
  });
  const app = createHealthServer(config, {
    database: async () => {
      await pool.query('SELECT 1');
      return true;
    },
    worker: async () =>
      (
        await fetch('http://worker:3001/health/ready', {
          signal: AbortSignal.timeout(800),
        })
      ).ok,
  });
  const auth = loadAuthConfig(process.env, (path) =>
    readFileSync(path, 'utf8'),
  );
  if (auth)
    await bootstrapAccess(
      pool,
      auth.tenantId,
      process.env.AK_BOOTSTRAP_EMAIL,
      process.env.AK_TENANT_NAME ?? 'AuftragsKompass',
      config.timezone,
    );
  if (auth?.mode === 'password')
    await bootstrapPassword(
      pool,
      auth.tenantId,
      process.env.AK_BOOTSTRAP_EMAIL,
      process.env.AK_BOOTSTRAP_USERNAME,
      () => {
        if (!process.env.AK_BOOTSTRAP_PASSWORD_FILE)
          throw new Error('Missing password file');
        return readFileSync(
          process.env.AK_BOOTSTRAP_PASSWORD_FILE,
          'utf8',
        ).replace(/\r?\n$/, '');
      },
    );
  await registerAuth(
    app,
    pool,
    auth,
    auth && auth.mode !== 'password' ? await googleProvider(auth) : undefined,
  );
  if (auth) {
    const documentStore = localStorageAdapter({ root: config.documentStorage }),
      documentRender = chromiumPdfRenderer({
        executablePath: config.chromiumPath,
      });
    registerInquiryPreviewRoute(app);
    registerWebsiteInquiryRoutes(
      app,
      pool,
      auth.tenantId,
      inquiryEmbedFromEnv(process.env),
    );
    registerWebsiteInboxRoutes(app, pool, auth.tenantId);
    let telegramKey: Buffer | null = null;
    try {
      if (process.env.AK_TELEGRAM_ENCRYPTION_KEY_FILE)
        telegramKey = telegramKeyFromSecret(
          readFileSync(process.env.AK_TELEGRAM_ENCRYPTION_KEY_FILE, 'utf8'),
        );
    } catch {
      telegramKey = null;
      if (process.env.AK_TELEGRAM_ENCRYPTION_KEY_FILE)
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'telegram_encryption_key_unavailable',
          }),
        );
    }
    registerTelegramSettingsRoutes(app, pool, auth.tenantId, telegramKey);
    // MAIL-NOTIFY-01: target addresses for the additional e-mail notification
    // of new website inquiries. It only stores addresses and a switch.
    registerInquiryEmailSettingsRoutes(app, pool, auth.tenantId);
    // MAIL-FWD-01: the accounting address an outgoing mail can additionally
    // be sent to. It only stores an address; the switches live per mail.
    registerMailForwardSettingsRoutes(app, pool, auth.tenantId);
    registerAccessRoutes(app, pool, auth.tenantId, auth.mode ?? 'google');
    registerAuditRoutes(app, pool, auth.tenantId);
    // DESIGN-89: per-tenant feature switches for the optional modules.
    registerFeatureSettingsRoutes(app, pool, auth.tenantId);
    // C029.1: settings for the public availability calendar.
    registerAvailabilityRoutes(app, pool, auth.tenantId);
    // C032.1: the widget's branding, labels, embed domains and key. C033.1:
    // the Code area's addresses come from the deployment environment.
    registerAvailabilityWidgetRoutes(app, pool, auth.tenantId, {
      embed: availabilityWidgetEmbedFromEnv(process.env),
    });
    registerMasterDataRoutes(app, pool, auth.tenantId);
    registerEventStateRoutes(app, pool, auth.tenantId);
    registerEventFieldRoutes(app, pool, auth.tenantId);
    registerPrintLayoutRoutes(app, pool, auth.tenantId);
    // PORTAL-11: drafts the customer approves in the portal.
    registerLayoutDraftRoutes(app, pool, auth.tenantId, {
      store: documentStore,
      gatewayOrigin: inquiryEmbedFromEnv(process.env).gatewayOrigin ?? '',
    });
    registerOrderFolderRoutes(app, pool, auth.tenantId);
    registerPhotoDeliveryRoutes(app, pool, auth.tenantId);
    registerPhotoRetentionRoutes(app, pool, auth.tenantId);
    // PORTAL-01: customer links live on the public gateway's origin.
    registerPortalRoutes(app, pool, auth.tenantId, {
      gatewayOrigin: inquiryEmbedFromEnv(process.env).gatewayOrigin ?? '',
    });
    // PORTAL-02: what customers sent, as downloads only.
    registerPortalUploadRoutes(app, pool, auth.tenantId, documentStore);
    // PORTAL-08: what customers did in the portal, for the start page.
    registerPortalNoticeRoutes(app, pool, auth.tenantId);
    registerCancellationReportRoutes(app, pool, auth.tenantId);
    registerReminderRoutes(app, pool, auth.tenantId);
    registerTaskRoutes(app, pool, auth.tenantId);
    // DESIGN-59 (Nr. 24): the agreed pickup, delivery and return of an event.
    registerLogisticsRoutes(app, pool, auth.tenantId);
    // DESIGN-60 (Nr. 25): the release trail of the event's print layout files.
    registerPrintLayoutReleaseRoutes(app, pool, auth.tenantId);
    registerTaskNotificationRoutes(app, pool, auth.tenantId);
    registerAddressFormRoutes(app, pool, auth.tenantId);
    // SAL-02: the genderize.io key is optional (free tier without it).
    registerSalutationRoutes(
      app,
      pool,
      auth.tenantId,
      genderizeLookup(process.env.AK_GENDERIZE_API_KEY?.trim() ?? ''),
    );
    registerWorkflowRoutes(app, pool, auth.tenantId);
    registerResourceRoutes(app, pool, auth.tenantId);
    registerReservationSimulationRoutes(app, pool, auth.tenantId);
    registerProductRoutes(app, pool, auth.tenantId);
    registerDocumentTemplateRoutes(app, pool, auth.tenantId);
    registerDocumentDeadlineRoutes(app, pool, auth.tenantId);
    registerDocumentNumberRoutes(app, pool, auth.tenantId);
    registerCompanyRoutes(app, pool, auth.tenantId);
    registerDocumentLayoutRoutes(
      app,
      pool,
      auth.tenantId,
      documentStore,
      documentRender,
    );
    registerDocumentRoutes(app, pool, auth.tenantId, {
      origin: auth.origin,
      store: documentStore,
      render: documentRender,
    });
    // BKP019.d: incoming payments are recorded per finalized invoice, right next
    // to the document routes and with the same auth and CSRF hook.
    registerDocumentPaymentRoutes(app, pool, auth.tenantId);
    // BKP020.1: the file library shares the storage mount but has its own
    // tenant-bound rows and API.
    registerLibraryFileRoutes(app, pool, auth.tenantId, documentStore);
    // MAIL-021-A: mail lists, one message and the durable send order. No IMAP
    // reader exists, so no request contacts a provider.
    // MAIL-DOC-01: the document store is handed in so a chosen finalized PDF can
    // be checked and referenced; the bytes stay in that store.
    // MAIL-ACCOUNT-01: the telegram key file seals account secrets too.
    registerMailRoutes(app, pool, auth.tenantId, {
      store: documentStore,
      key: telegramKey,
      // MAIL-EDITOR-01: the admin origin resolves {{documentLink}}.
      origin: auth.origin,
      // PORTAL-09: the public gateway resolves {{portalLink}}.
      gatewayOrigin: inquiryEmbedFromEnv(process.env).gatewayOrigin ?? '',
    });
    // MAIL-TPL-01a: reusable mail templates for the settings.
    registerMailTemplateRoutes(app, pool, auth.tenantId);
    // MAIL-SIG-01a: signatures with an optional logo in the document store.
    registerMailSignatureRoutes(app, pool, auth.tenantId, documentStore);
    registerContactRoutes(app, pool, auth.tenantId);
    registerLocationRoutes(app, pool, auth.tenantId);
    registerAddressSuggestionRoute(
      app,
      process.env.AK_GEOAPIFY_API_KEY?.trim(),
      async () => {
        const { rows } = await pool.query<{ town: string }>(
          `SELECT trim(sender_postal_code || ' ' || sender_city) AS town
             FROM document_layouts WHERE tenant_id = $1`,
          [auth.tenantId],
        );
        return rows[0]?.town ?? null;
      },
    );
    registerEventRoutes(app, pool, auth.tenantId);
    registerEventNoteRoutes(app, pool, auth.tenantId);
    registerImportRoutes(app, pool, auth.tenantId);
    registerCalendarFeedRoutes(app, pool, auth.tenantId, auth.origin);
  }
  app.addHook('onClose', async () => {
    await pool.end();
  });
  await app.listen({ host: config.listenHost, port: config.port });
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => void app.close());
} catch {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed' }));
  process.exit(1);
}
