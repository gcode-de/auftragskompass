import type { Pool } from 'pg';
import type { InquirySyncConfig } from './inquiry-config.js';
import { pullWebsiteInquiries } from './website-inquiry-pull.js';
import { acknowledgeWebsiteInquiries } from './website-inquiry-ack-send.js';
import { deliverInquiryForms } from './inquiry-form-delivery.js';
import { deliverPortals } from './portal-delivery.js';
import { collectPortalUploads } from './portal-uploads.js';
import { availabilitySnapshot } from './availability.js';
import { availabilityWidgetPublication } from './availability-widget.js';
import {
  deliverAvailabilityPush,
  enqueueAvailabilityPush,
} from './availability-outbox.js';
import type { StorageAdapter } from './storage.js';

// One durable cycle: fetch signed batches, then commit prepared receipts.
// Both steps are idempotent, so a restart resumes instead of duplicating.
export function startWebsiteInquirySync(
  pool: Pool,
  config: InquirySyncConfig,
  reportError: () => void,
  onPull?: () => void,
  store?: StorageAdapter,
) {
  const options = {
    origin: config.origin,
    requestKey: config.requestKey,
    responseKeys: config.responseKeys,
  };
  let healthy = false,
    pending: Promise<void> | null = null;
  const run = () => {
    if (pending) return;
    pending = pullWebsiteInquiries(
      pool,
      config.tenantId,
      config.actorId,
      options,
    )
      .then(() => {
        onPull?.();
        return acknowledgeWebsiteInquiries(
          pool,
          config.tenantId,
          config.actorId,
          options,
        );
      })
      // FORM-02: published contact form settings follow the same cycle.
      .then(() => deliverInquiryForms(pool, config.tenantId, options))
      // C030.1: the anonymized availability snapshot rides the same signed
      // cycle: one push per change, delivered with a verified receipt.
      .then(async () => {
        const snapshot = await availabilitySnapshot(pool, config.tenantId);
        await enqueueAvailabilityPush(
          pool,
          config.tenantId,
          snapshot,
          await availabilityWidgetPublication(pool, config.tenantId),
        );
        return deliverAvailabilityPush(pool, config.tenantId, options);
      })
      // PORTAL-02: customer uploads are fetched before the links are
      // published again, so the published quota includes them.
      .then(() =>
        store
          ? collectPortalUploads(
              pool,
              config.tenantId,
              config.actorId,
              options,
              store,
            )
          : 0,
      )
      // PORTAL-01: customer links ride the same signed transport.
      .then(() =>
        store ? deliverPortals(pool, config.tenantId, options, store) : 0,
      )
      .then(() => {
        healthy = true;
      })
      .catch(() => {
        healthy = false;
        reportError();
      })
      .finally(() => {
        pending = null;
      });
  };
  run();
  const timer = setInterval(run, config.intervalMs);
  timer.unref();
  return {
    ready: () => healthy,
    stop: async () => {
      clearInterval(timer);
      await pending;
    },
  };
}
