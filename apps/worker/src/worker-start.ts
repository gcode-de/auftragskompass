import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  createHealthServer,
  loadInquirySyncConfig,
  loadWebsiteOptionDrainActivation,
  startReservationExpiry,
  startWebsiteInquirySync,
  startWebsiteOptionDrain,
  websiteOptionDependencies,
  loadWebsiteOptionConfig,
  startTelegramNotifications,
  startMailOutbox,
  startMailboxSync,
  startTaskDigest,
  startOrderFolders,
  photoFileMaxBytes,
  smtpMailSender,
  localStorageAdapter,
  type InquirySyncConfig,
  type MailOutboxFailure,
  type MailboxSyncFailure,
  type RuntimeConfig,
  type StorageAdapter,
  type WebsiteOptionConfig,
  type WebsiteOptionDrainDependencies,
} from '@auftragskompass/core';

type Loop = {
  ready(): boolean;
  stop(): Promise<void>;
  wake?: () => void;
};

export type WorkerRuntimeDependencies = {
  createServer(
    config: RuntimeConfig,
    checks: {
      database: () => Promise<boolean>;
      worker: () => Promise<boolean>;
    },
  ): FastifyInstance;
  probe(pool: Pool): Promise<boolean>;
  telegramConfigured?(pool: Pool): Promise<boolean>;
  // MAIL-021-A/B: the loop sends through the SMTP adapter. The key opens the
  // sealed account secret; without it the job stays failed/encryption_unavailable
  // instead of pretending a provider is present.
  // MAIL-DOC-01: the same content-addressed store the PDF route uses supplies
  // the attachment bytes; without it a document job stays failed instead of
  // sending a mail without its document.
  startMail?(
    pool: Pool,
    report: (failure: MailOutboxFailure) => void,
    key: Uint8Array | null,
    store: StorageAdapter | null,
    noticeOrigin: string,
  ): Loop;
  // IMAP-02: reads every connected inbox once a minute, read-only.
  // IMAP-05: allowed attachments go to the same document store the API reads.
  startInbox?(
    pool: Pool,
    report: (failure: MailboxSyncFailure) => void,
    key: Uint8Array | null,
    store: StorageAdapter | null,
  ): Loop;
  // TASKS-05: the daily task summary; it only orders mail and Telegram jobs.
  startDigest?(pool: Pool, report: () => void, noticeOrigin: string): Loop;
  startOrderFolders?(
    pool: Pool,
    report: (reason: string) => void,
    root: string,
    store: StorageAdapter,
    photoStore?: StorageAdapter,
    portalOrigin?: string,
  ): Loop;
  // Returned loops stop in reverse: the drain first, then sync, expiry, pool.
  startExpiry(pool: Pool, report: () => void): Loop & { stop(): Promise<void> };
  // Null means the drain is deliberately unconfigured, not broken.
  loadOptionConfig(env: NodeJS.ProcessEnv): WebsiteOptionConfig | null;
  // False means a deliberate pause of the automatic timer only.
  optionDrainActive(env: NodeJS.ProcessEnv): boolean;
  startDrain(
    pool: Pool,
    dependencies: WebsiteOptionDrainDependencies,
    config: WebsiteOptionConfig,
    reportEntryFailure: (code: string) => void,
    reportError: () => void,
  ): Loop;
  loadSyncConfig(
    env: NodeJS.ProcessEnv,
    readSecret: (path: string) => string,
  ): InquirySyncConfig;
  startSync(
    pool: Pool,
    config: InquirySyncConfig,
    report: () => void,
    onPull?: () => void,
    store?: StorageAdapter,
  ): Loop & { stop(): Promise<void> };
};

export const workerRuntimeDependencies: WorkerRuntimeDependencies = {
  createServer: (config, checks) => createHealthServer(config, checks),
  async probe(pool) {
    await pool.query('SELECT 1');
    return true;
  },
  async telegramConfigured(pool) {
    const { rows } = await pool.query<{ enabled: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM telegram_settings WHERE enabled) AS enabled',
    );
    return Boolean(rows[0]?.enabled);
  },
  startExpiry: (pool, report) => startReservationExpiry(pool, report),
  // The same key file seals the mail secrets; no adapter means no send.
  startMail: (pool, report, key, store, noticeOrigin) =>
    startMailOutbox(pool, report, 5000, {
      createSender: smtpMailSender,
      key,
      store,
      noticeOrigin,
    }),
  startInbox: (pool, report, key, store) =>
    startMailboxSync(pool, report, 60000, { key, store }),
  startDigest: (pool, report, noticeOrigin) =>
    startTaskDigest(pool, report, { origin: noticeOrigin }),
  startOrderFolders: (pool, report, root, store, photoStore, portalOrigin) =>
    startOrderFolders(pool, report, {
      root,
      store,
      photoStore,
      portalOrigin,
    }),
  loadOptionConfig: (env) => loadWebsiteOptionConfig(env),
  optionDrainActive: (env) => loadWebsiteOptionDrainActivation(env),
  startDrain: (pool, dependencies, config, entry, error) =>
    startWebsiteOptionDrain(pool, dependencies, config, entry, error),
  loadSyncConfig: (env, readSecret) => loadInquirySyncConfig(env, readSecret),
  startSync: (pool, config, report, onPull, store) =>
    startWebsiteInquirySync(pool, config, report, onPull, store),
};

// Startup order is the shutdown order reversed: the option drain stops first so
// no inquiry transaction is still open when the pool closes.
export async function startWorkerRuntime(
  config: RuntimeConfig,
  pool: Pool,
  dependencies: WorkerRuntimeDependencies = workerRuntimeDependencies,
  env: NodeJS.ProcessEnv = process.env,
  readSecret: (path: string) => string = () => '',
  endPool: () => Promise<void> = async () => {},
  telegramKey: Uint8Array | null = null,
) {
  let sync: Loop | null = null;
  const app = dependencies.createServer(config, {
    database: () => dependencies.probe(pool),
    // Probes resolve the loops at call time. The drain and the sync are
    // optional: when absent they must not pull readiness down, because expiry
    // and the local inbox still work without them.
    worker: async () =>
      expiry.ready() &&
      (!mail || mail.ready()) &&
      (!drain || drain.ready()) &&
      (!sync || sync.ready()),
  });
  const expiry = dependencies.startExpiry(pool, () =>
    app.log.error('reservation_expiry_failed'),
  );
  // MAIL-021-A/B: a missing adapter, missing key or refused delivery is a job
  // state, not a hidden success. Only closed categories are logged.
  const mail = dependencies.startMail
    ? dependencies.startMail(
        pool,
        (failure) => {
          switch (failure.type) {
            case 'provider_missing':
              app.log.warn(
                { mailOutboxFailure: failure },
                'mail_outbox_provider_missing',
              );
              break;
            case 'encryption_unavailable':
              app.log.error(
                { mailOutboxFailure: failure },
                'mail_outbox_encryption_unavailable',
              );
              break;
            case 'failed':
              app.log.warn(
                { mailOutboxFailure: failure },
                'mail_outbox_delivery_failed',
              );
              break;
            case 'uncertain':
              // Terminal and loud: a second automatic attempt could duplicate.
              app.log.error(
                { mailOutboxFailure: failure },
                'mail_outbox_delivery_uncertain',
              );
              break;
            default:
              app.log.error(
                { mailOutboxFailure: failure },
                'mail_outbox_failed',
              );
          }
        },
        telegramKey,
        localStorageAdapter({ root: config.documentStorage }),
        env.AK_AUTH_ORIGIN ?? '',
      )
    : null;
  // IMAP-02: a provider problem is a mailbox state; only the code is logged.
  const inbox = dependencies.startInbox
    ? dependencies.startInbox(
        pool,
        (failure) =>
          app.log.warn({ mailboxFailure: failure.type }, 'mailbox_sync_failed'),
        telegramKey,
        localStorageAdapter({ root: config.documentStorage }),
      )
    : null;
  const digest = dependencies.startDigest
    ? dependencies.startDigest(
        pool,
        () => app.log.error('task_digest_failed'),
        env.AK_AUTH_ORIGIN ?? '',
      )
    : null;
  // NAS-01: order folders on the NAS. Optional, and never part of readiness:
  // a NAS outage must not take the administration down.
  const folders =
    dependencies.startOrderFolders && env.AK_ORDER_FOLDER_ROOT
      ? dependencies.startOrderFolders(
          pool,
          (reason) => app.log.warn(reason),
          env.AK_ORDER_FOLDER_ROOT,
          localStorageAdapter({ root: config.documentStorage }),
          // PORTAL-04a: the sealed photo copies the gateway reads.
          env.AK_PORTAL_PHOTO_STORAGE
            ? localStorageAdapter({
                root: env.AK_PORTAL_PHOTO_STORAGE,
                maxBytes: photoFileMaxBytes + 1024,
              })
            : undefined,
          // PORTAL-04b: customer links in the "Fotos verfügbar" mail.
          env.AK_GATEWAY_ORIGIN ?? '',
        )
      : null;
  const telegram = telegramKey
    ? startTelegramNotifications(
        pool,
        telegramKey,
        (failure) =>
          app.log.error(
            { telegramFailure: failure },
            'telegram_notification_failed',
          ),
        fetch,
        // INQUIRY-INFO-01: the admin address for the notification's links.
        env.AK_AUTH_ORIGIN ?? '',
      )
    : null;
  if (!telegramKey && dependencies.telegramConfigured)
    void dependencies
      .telegramConfigured(pool)
      .then((enabled) => {
        if (enabled) app.log.error('telegram_encryption_key_unavailable');
      })
      .catch(() => {});
  // Without the inquiry identities there is nothing to drain from: skip the
  // timer with one warning so entries stay visible in the inbox. A present but
  // malformed identity stays an error and keeps the drain unhealthy, because
  // that is a configuration bug nobody would notice otherwise.
  // BKP004.1 adds a second gate: configured identities alone convert no real
  // backlog, because an automatic image update must not decide that for the
  // operator. That pause is a warning too, and stays a fixed error when the
  // activation value is half or malformed.
  const invalidOptionConfig = () => {
    app.log.error('website_option_config_invalid');
    return { ready: () => false, stop: async () => {} };
  };
  const drain: Loop | null = (() => {
    let optionConfig: WebsiteOptionConfig | null;
    try {
      optionConfig = dependencies.loadOptionConfig(env);
    } catch {
      return invalidOptionConfig();
    }
    if (!optionConfig) {
      app.log.warn('website_option_drain_unconfigured');
      return null;
    }
    // Only the decision on the activation value is read after the identities,
    // so a fresh install without identities keeps its existing quiet opt-out.
    let active: boolean;
    try {
      active = dependencies.optionDrainActive(env);
    } catch {
      return invalidOptionConfig();
    }
    if (!active) {
      app.log.warn('website_option_drain_inactive');
      return null;
    }
    return dependencies.startDrain(
      pool,
      websiteOptionDependencies,
      optionConfig,
      (code) => app.log.error(code),
      () => app.log.error('website_option_drain_failed'),
    );
  })();
  const refreshSync = async () => {
    // Website transport stays inert until a gateway origin is configured (M2).
    if (sync || !env.AK_GATEWAY_ORIGIN) return false;
    // A broken sync configuration must not turn into startup_failed: the
    // worker keeps serving expiry and the inbox without transport.
    try {
      sync = dependencies.startSync(
        pool,
        dependencies.loadSyncConfig(env, readSecret),
        () => app.log.error('inquiry_sync_failed'),
        () => drain?.wake?.(),
        localStorageAdapter({ root: config.documentStorage }),
      );
    } catch {
      app.log.error('inquiry_sync_config_invalid');
      return false;
    }
    return true;
  };
  return {
    app,
    drain,
    refreshSync,
    async close() {
      if (drain) await drain.stop();
      if (digest) await digest.stop();
      if (folders) await folders.stop();
      if (telegram) await telegram.stop();
      if (inbox) await inbox.stop();
      if (mail) await mail.stop();
      if (sync) await sync.stop();
      await expiry.stop();
      await endPool();
    },
  };
}
