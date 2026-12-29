import Fastify, {
  LogController,
  type FastifyError,
  type FastifyInstance,
} from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  inquiryFormIdPattern,
  inquiryFormV1,
  inquirySubmissionSchema,
  type InquirySubmission,
} from './inquiry-form.js';
import {
  inquiryInbox,
  InquiryInboxError,
  type InquiryInboxConfig,
} from './inquiry-inbox.js';
import {
  processGatewayOperation,
  GatewayOperationError,
} from './gateway-operations.js';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayKey,
  type GatewayMessage,
} from './gateway-message.js';
import AjvCompiler from '@fastify/ajv-compiler';
import { database } from './database.js';
import { registerPortalGateway } from './portal-gateway.js';
import type { StorageAdapter } from './storage.js';
import { gatewayAvailability, gatewayForms } from './gateway-schema.js';
import { lte, sql } from 'drizzle-orm';
import type { AvailabilitySnapshot } from './availability.js';
import {
  isAvailabilityWidgetPublication,
  type AvailabilityWidgetPublication,
} from './availability-widget.js';
import {
  inquiryFormSettingsSchema,
  isInquiryFormSettings,
  type InquiryFormSettings,
} from './inquiry-form-settings.js';

type Options = {
  pool: Pool;
  storage: InquiryInboxConfig;
  syncKeys: readonly GatewayKey[];
  responseKeyId: string;
  allowedOrigins: readonly string[];
  now?: () => Date;
  /** PORTAL-04a: sealed photo copies written by the worker. */
  photoStore?: StorageAdapter | undefined;
};
const uuid = { type: 'string', format: 'uuid' };
const errors = {
  type: 'object',
  additionalProperties: false,
  required: ['error'],
  properties: {
    error: {
      type: 'string',
      enum: [
        'invalid_request',
        'forbidden',
        'rate_limited',
        'request_too_large',
        'unsupported_media_type',
        'inquiry_conflict',
        'inquiry_expired',
        'unavailable',
        'unauthorized',
        'replay',
        'operation_conflict',
        'not_found',
      ],
    },
  },
};
const status = (value: string) => ({
  type: 'object',
  additionalProperties: false,
  required: ['status'],
  properties: { status: { type: 'string', const: value } },
});
const packetSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['keyId', 'body', 'signature'],
  properties: {
    keyId: { type: 'string' },
    body: { type: 'string', maxLength: 65536 },
    signature: { type: 'string' },
  },
};
const compile = AjvCompiler()(
  {},
  {
    customOptions: {
      coerceTypes: false,
      removeAdditional: false,
      useDefaults: false,
    },
  },
);
const pull = compile({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['limit'],
    properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } },
  },
});
// FORM-02: a published revision of the form's texts and styles.
const publication = compile({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['formId', 'revision', 'settings'],
    properties: {
      formId: { type: 'string', pattern: inquiryFormIdPattern },
      revision: { type: 'integer', minimum: 1, maximum: 2147483647 },
      settings: inquiryFormSettingsSchema,
    },
  },
});
const ack = compile({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['inquiryIds'],
    properties: {
      inquiryIds: {
        type: 'array',
        maxItems: 100,
        uniqueItems: true,
        items: uuid,
      },
    },
  },
});
function safeOrigin(value: string) {
  try {
    const u = new URL(value);
    return (
      u.origin === value &&
      (u.protocol === 'https:' ||
        (u.protocol === 'http:' &&
          ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}
const responseErrors = { '4xx': errors, '5xx': errors };
const definitionSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'version',
    'title',
    'submitLabel',
    'privacyNotice',
    'privacyUrl',
    'fields',
  ],
  properties: {
    id: { type: 'string' },
    version: { type: 'integer' },
    title: { type: 'string' },
    submitLabel: { type: 'string' },
    privacyNotice: { type: 'string' },
    privacyUrl: { type: 'string' },
    revision: { type: 'integer' },
    settings: inquiryFormSettingsSchema,
    fields: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'label', 'type', 'required'],
        properties: {
          name: { type: 'string' },
          label: { type: 'string' },
          type: { type: 'string' },
          required: { type: 'boolean' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['value', 'label'],
              properties: {
                value: { type: 'string' },
                label: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
};

// C030.1: the exact snapshot shape the widget reads; a push carries only
// these fields, so anything else is refused before storage (WK-06: never
// more than the anonymized projection).
const availabilityLevels = ['available', 'one_left', 'on_request', 'booked'];
function isAvailabilitySnapshot(value: unknown): value is AvailabilitySnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const snapshot = value as Record<string, unknown>;
  if (Object.keys(snapshot).length !== 4) return false;
  if (
    typeof snapshot.generatedAt !== 'string' ||
    snapshot.generatedAt.length < 10 ||
    snapshot.generatedAt.length > 40
  )
    return false;
  if (
    typeof snapshot.timeZone !== 'string' ||
    !snapshot.timeZone ||
    snapshot.timeZone.length > 100
  )
    return false;
  if (
    !Number.isSafeInteger(snapshot.horizonDays) ||
    (snapshot.horizonDays as number) < 1 ||
    (snapshot.horizonDays as number) > 365
  )
    return false;
  if (!Array.isArray(snapshot.days) || snapshot.days.length > 365) return false;
  return snapshot.days.every((day) => {
    if (typeof day !== 'object' || day === null) return false;
    const entry = day as Record<string, unknown>;
    return (
      Object.keys(entry).length === 3 &&
      typeof entry.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
      Number.isSafeInteger(entry.freeUnits) &&
      (entry.freeUnits as number) >= 0 &&
      typeof entry.level === 'string' &&
      availabilityLevels.includes(entry.level)
    );
  });
}

/** AVAIL-05: an empty list allows every website; a missing Origin is no
 *  foreign website, because browsers always send it across origins. */
function embeddingAllowed(domains: string[], origin: string | undefined) {
  if (!domains.length || origin === undefined) return true;
  try {
    return domains.includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

export async function createInquiryGateway(options: Options) {
  const now = options.now ?? (() => new Date());
  if (
    !Array.isArray(options.allowedOrigins) ||
    !options.allowedOrigins.length ||
    options.allowedOrigins.length > 20 ||
    options.allowedOrigins.some(
      (origin) => typeof origin !== 'string' || !safeOrigin(origin),
    ) ||
    !Array.isArray(options.syncKeys) ||
    !options.syncKeys.length ||
    options.syncKeys.length > 32
  )
    throw new Error('Invalid inquiry gateway configuration');
  const origins = new Set(options.allowedOrigins),
    pool = options.pool;
  let storage: InquiryInboxConfig, inbox: ReturnType<typeof inquiryInbox>;
  try {
    inbox = inquiryInbox(pool, options.storage);
    storage = {
      ...options.storage,
      keys: options.storage.keys.map((k) => ({
        ...k,
        secret: Buffer.from(k.secret),
      })),
    };
  } catch {
    throw new Error('Invalid inquiry gateway configuration');
  }
  const tenantId = storage.tenantId;
  const probe = (
    kind: GatewayMessage['kind'],
    issuedAt: number,
  ): GatewayMessage => ({
    version: 1,
    tenantId,
    messageId: randomUUID(),
    operationId: randomUUID(),
    issuedAt,
    kind,
    payload: {},
  });
  let responseKey: GatewayKey, keys: GatewayKey[];
  try {
    for (const key of options.syncKeys) {
      if (key.tenantId !== tenantId) throw new Error();
      signGatewayMessage(
        probe(
          key.direction === 'gateway-to-core'
            ? 'inquiries.batch'
            : 'inquiries.pull',
          Math.max(0, key.notBefore),
        ),
        key,
      );
    }
    keys = options.syncKeys.map((k) => ({
      ...k,
      secret: Buffer.from(k.secret),
    }));
    if (new Set(keys.map((k) => k.direction + ':' + k.id)).size !== keys.length)
      throw new Error();
    const matches = keys.filter(
      (k) =>
        k.id === options.responseKeyId && k.direction === 'gateway-to-core',
    );
    if (matches.length !== 1) throw new Error();
    responseKey = matches[0]!;
  } catch {
    throw new Error('Invalid inquiry gateway configuration');
  }
  function checkKeys(at: Date) {
    const timestamp = Math.floor(at.getTime() / 1000);
    if (
      !keys.some(
        (k) =>
          k.direction === 'core-to-gateway' &&
          timestamp >= k.notBefore &&
          timestamp < k.expiresAt,
      )
    )
      throw new InquiryInboxError('unavailable');
    try {
      signGatewayMessage(probe('inquiries.batch', timestamp), responseKey);
    } catch {
      throw new InquiryInboxError('unavailable');
    }
  }
  try {
    checkKeys(now());
  } catch {
    throw new Error('Invalid inquiry gateway configuration');
  }
  const app = Fastify({
    logger: false,
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 132096,
    ajv: {
      customOptions: {
        coerceTypes: false,
        removeAdditional: false,
        useDefaults: false,
      },
    },
    trustProxy: false,
  });
  await app.register(rateLimit, { global: false });
  app.addHook('onRequest', async (request, reply) => {
    reply
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .header('vary', 'Origin');
    const origin = request.headers.origin;
    // PORTAL-02/03: the portal's own forms post multipart from this host; a
    // foreign origin is refused, a missing one is a plain form. PORTAL-04a:
    // module scripts of the gallery are fetched with this host's origin.
    // PORTAL-05b/06b: the photo extension and the guest link renewal are
    // such forms as well.
    if (
      request.routeOptions.url === '/kundenportal/:token/uploads' ||
      request.routeOptions.url === '/kundenportal/:token/booking' ||
      request.routeOptions.url === '/kundenportal/:token/widerruf' ||
      request.routeOptions.url === '/kundenportal/:token/drucklayout' ||
      request.routeOptions.url === '/kundenportal/:token/fotos/sichtbarkeit' ||
      request.routeOptions.url === '/kundenportal/:token/fotos/verlaengern' ||
      request.routeOptions.url === '/kundenportal/:token/galerie/erneuern' ||
      request.routeOptions.url === '/kundenportal/assets/:name'
    ) {
      let sameHost = origin === undefined;
      try {
        sameHost ||= new URL(String(origin)).host === request.headers.host;
      } catch {
        sameHost = false;
      }
      if (!sameHost) return reply.code(403).send({ error: 'forbidden' });
      return;
    }
    if (request.routeOptions.url?.startsWith('/sync/v1/')) {
      if (origin !== undefined)
        return reply.code(403).send({ error: 'forbidden' });
    } else if (request.routeOptions.url === '/public/v1/availability') {
      // AVAIL-05: the route itself checks the published key and domains and
      // only then allows the embedding origin to read the answer.
    } else if (origin !== undefined) {
      if (typeof origin !== 'string' || !origins.has(origin))
        return reply.code(403).send({ error: 'forbidden' });
      reply.header('access-control-allow-origin', origin);
    } else if (request.method === 'POST' || request.method === 'OPTIONS')
      return reply.code(403).send({ error: 'forbidden' });
    if (request.method === 'POST') {
      const type = request.headers['content-type'];
      if (
        typeof type !== 'string' ||
        type.split(';')[0]!.trim().toLowerCase() !== 'application/json'
      )
        return reply.code(415).send({ error: 'unsupported_media_type' });
    }
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: 'not_found' }),
  );
  app.setErrorHandler<FastifyError>((error, _request, reply) => {
    if (error instanceof InquiryInboxError) {
      const code = {
        invalid: 400,
        conflict: 409,
        expired: 410,
        capacity: 503,
        unavailable: 503,
      }[error.reason];
      return reply.code(code).send({
        error:
          error.reason === 'invalid'
            ? 'invalid_request'
            : error.reason === 'conflict'
              ? 'inquiry_conflict'
              : error.reason === 'expired'
                ? 'inquiry_expired'
                : 'unavailable',
      });
    }
    if (error instanceof GatewayOperationError) {
      const code =
        error.reason === 'unauthorized'
          ? 401
          : ['replay', 'conflict'].includes(error.reason)
            ? 409
            : 503;
      return reply.code(code).send({
        error:
          error.reason === 'unauthorized'
            ? 'unauthorized'
            : error.reason === 'replay'
              ? 'replay'
              : error.reason === 'conflict'
                ? 'operation_conflict'
                : 'unavailable',
      });
    }
    if (error.statusCode === 429)
      return reply.code(429).send({ error: 'rate_limited' });
    if (error.statusCode === 413)
      return reply.code(413).send({ error: 'request_too_large' });
    if (error.statusCode === 415)
      return reply.code(415).send({ error: 'unsupported_media_type' });
    if (error.statusCode === 400 || error.validation)
      return reply.code(400).send({ error: 'invalid_request' });
    return reply.code(503).send({ error: 'unavailable' });
  });
  const params = {
    type: 'object',
    additionalProperties: false,
    required: ['formId'],
    properties: {
      formId: { type: 'string', pattern: inquiryFormIdPattern },
    },
  };
  const base = '/public/v1/forms/:formId';
  // FORM-05a: the built-in form always exists; any other form exists once
  // a revision of it was published to this gateway.
  async function newest(formId: string) {
    const { rows } = await pool.query<{
      revision: number;
      settings: Record<string, unknown>;
    }>(
      `SELECT revision, settings FROM ak_gateway_forms
        WHERE tenant_id = $1 AND form_id = $2
        ORDER BY revision DESC LIMIT 1`,
      [tenantId, formId],
    );
    return rows[0];
  }
  app.get<{ Params: { formId: string } }>(
    base,
    {
      schema: {
        params,
        response: { 200: definitionSchema, ...responseErrors },
      },
    },
    async (request, reply) => {
      const { formId } = request.params;
      // FORM-02: the newest published texts and styles, if any.
      const published = await newest(formId);
      if (!published && formId !== inquiryFormV1.id)
        return reply.code(404).send({ error: 'not_found' });
      return { ...inquiryFormV1, id: formId, ...published };
    },
  );
  app.options(
    base + '/inquiries',
    { schema: { params, response: responseErrors } },
    async (request, reply) => {
      const method = request.headers['access-control-request-method'];
      const headers = request.headers['access-control-request-headers'];
      if (
        method !== 'POST' ||
        (typeof headers === 'string' &&
          headers
            .split(',')
            .some((h) => h.trim().toLowerCase() !== 'content-type'))
      )
        return reply.code(403).send({ error: 'forbidden' });
      return reply
        .header('access-control-allow-methods', 'POST')
        .header('access-control-allow-headers', 'content-type')
        .code(204)
        .send();
    },
  );
  type Input = {
    submissionId: string;
    submission: InquirySubmission;
    website?: string;
  };
  app.post<{ Params: { formId: string }; Body: Input }>(
    base + '/inquiries',
    {
      bodyLimit: 32768,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['submissionId', 'submission'],
          properties: {
            submissionId: uuid,
            submission: inquirySubmissionSchema,
            website: { type: 'string', maxLength: 200 },
          },
        },
        response: { 202: status('received'), ...responseErrors },
      },
    },
    async (request, reply) => {
      const { formId } = request.params;
      if (request.body.submission.formId !== formId)
        return reply.code(400).send({ error: 'invalid_request' });
      if (formId !== inquiryFormV1.id && !(await newest(formId)))
        return reply.code(404).send({ error: 'not_found' });
      const at = now();
      checkKeys(at);
      if (request.body.website?.trim())
        return reply.code(202).send({ status: 'received' });
      await inbox.receive(
        request.body.submissionId,
        request.body.submission,
        at,
      );
      return reply.code(202).send({ status: 'received' });
    },
  );
  app.post(
    '/sync/v1/forms/publish',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: { response: { 200: packetSchema, ...responseErrors } },
    },
    async (request, reply) => {
      const at = now();
      checkKeys(at);
      const context = {
        tenantId,
        direction: 'core-to-gateway' as const,
        kind: 'forms.publish' as const,
        keys,
        now: Math.floor(at.getTime() / 1000),
      };
      const message = verifyGatewayMessage(request.body, context);
      if (!message) throw new GatewayOperationError('unauthorized');
      if (
        !publication(message.payload) ||
        !isInquiryFormSettings(
          (message.payload as { settings: InquiryFormSettings }).settings,
        )
      )
        return reply.code(400).send({ error: 'invalid_request' });
      const { formId, revision, settings } = message.payload as {
        formId: string;
        revision: number;
        settings: unknown;
      };
      // Revisions are immutable; a retried one is stored only once.
      await processGatewayOperation(pool, request.body, context, async (tx) => {
        const stored = await database(tx)
          .insert(gatewayForms)
          .values({ tenantId, formId, revision, settings })
          .onConflictDoNothing()
          .returning({ revision: gatewayForms.revision });
        return stored.length;
      });
      return signGatewayMessage(
        {
          ...probe('forms.receipt', context.now),
          payload: { requestId: message.messageId, formId, revision },
        },
        responseKey,
      );
    },
  );
  // C030.1: the availability projection pushed by the core. Replays are
  // refused and a repeat stored once by the stable operation id; the newest
  // snapshot per tenant is kept only for the retention window (WK-17).
  app.post(
    '/sync/v1/availability/push',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: { response: { 200: packetSchema, ...responseErrors } },
    },
    async (request, reply) => {
      const at = now();
      checkKeys(at);
      const context = {
        tenantId,
        direction: 'core-to-gateway' as const,
        kind: 'availability.push' as const,
        keys,
        now: Math.floor(at.getTime() / 1000),
      };
      const message = verifyGatewayMessage(request.body, context);
      if (!message) throw new GatewayOperationError('unauthorized');
      // AVAIL-02: a push queued before the widget settings has two fields.
      const hasWidget = 'widget' in message.payload;
      if (
        Object.keys(message.payload).length !== (hasWidget ? 3 : 2) ||
        (hasWidget &&
          !isAvailabilityWidgetPublication(message.payload.widget)) ||
        !Number.isSafeInteger(message.payload.sequence) ||
        (message.payload.sequence as number) < 0 ||
        !isAvailabilitySnapshot(message.payload.snapshot)
      )
        return reply.code(400).send({ error: 'invalid_request' });
      const {
        sequence,
        snapshot,
        widget = null,
      } = message.payload as {
        sequence: number;
        snapshot: AvailabilitySnapshot;
        widget?: AvailabilityWidgetPublication;
      };
      const expiresAt = new Date(
        at.getTime() + options.storage.retentionHours * 3600 * 1000,
      );
      // Expired rows of every tenant go with the next push, so the gateway
      // keeps only what the widget still needs (WK-17, NF-20).
      await processGatewayOperation(pool, request.body, context, async (tx) => {
        const db = database(tx);
        await db
          .delete(gatewayAvailability)
          .where(lte(gatewayAvailability.expiresAt, at));
        const stored = await db
          .insert(gatewayAvailability)
          .values({
            tenantId,
            sequence,
            snapshot,
            widget,
            receivedAt: at,
            expiresAt,
          })
          .onConflictDoUpdate({
            target: gatewayAvailability.tenantId,
            set: { sequence, snapshot, widget, receivedAt: at, expiresAt },
            // C036.1: pushes may cross on the wire; an older sequence is
            // confirmed but never rolls the served snapshot back.
            setWhere: sql`${gatewayAvailability.sequence} < ${sequence}`,
          })
          .returning({ sequence: gatewayAvailability.sequence });
        return stored.length;
      });
      return signGatewayMessage(
        {
          ...probe('availability.receipt', context.now),
          payload: { requestId: message.messageId, sequence },
        },
        responseKey,
      );
    },
  );
  // C030.1: the read-only snapshot for the widget. Only data still inside
  // the retention window is served; WK-15 keeps this fully outgoing and
  // the projection anonymized (WK-06).
  // AVAIL-03: ageSeconds is how long the core has been silent, measured by this
  // clock alone, so a visitor's wrong clock cannot hide or invent an outage.
  // AVAIL-05: the key can be revoked and the domains keep other websites from
  // showing the calendar. Neither is a secret: the projection stays anonymized
  // because it is public (WK-06).
  app.get<{ Querystring: { key?: string } }>(
    '/public/v1/availability',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: { key: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (request, reply) => {
      const { rows } = await pool.query<{
        snapshot: AvailabilitySnapshot;
        widget: AvailabilityWidgetPublication | null;
        received_at: Date;
      }>(
        `SELECT snapshot, widget, received_at FROM ak_gateway_availability
        WHERE tenant_id = $1 AND expires_at > now()`,
        [tenantId],
      );
      const [row] = rows;
      if (!row) return reply.code(404).send({ error: 'not_found' });
      const { origin } = request.headers;
      if (
        !row.widget?.embedKey ||
        request.query.key !== row.widget.embedKey ||
        !embeddingAllowed(row.widget.allowedDomains, origin)
      )
        return reply.code(403).send({ error: 'forbidden' });
      if (origin !== undefined)
        reply.header('access-control-allow-origin', origin);
      return {
        ...row.snapshot,
        // WIDGET-02: the public learns „keine, eine, mehrere“, not the number.
        days: row.snapshot.days.map((day) => ({
          ...day,
          freeUnits: Math.min(2, day.freeUnits),
        })),
        ageSeconds: Math.max(
          0,
          Math.floor((now().getTime() - row.received_at.getTime()) / 1000),
        ),
        widget: row.widget.settings,
      };
    },
  );
  // PORTAL-01: customer links published by the core.
  registerPortalGateway(app, {
    pool,
    tenantId,
    keys,
    responseKey,
    now,
    checkKeys,
    probe,
    photoStore: options.photoStore,
  });
  for (const kind of ['inquiries.pull', 'inquiries.ack'] as const) {
    const url =
      kind === 'inquiries.pull'
        ? '/sync/v1/inquiries/pull'
        : '/sync/v1/inquiries/ack';
    app.post(
      url,
      {
        config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
        schema: {
          response: {
            200: packetSchema,
            ...responseErrors,
          },
        },
      },
      async (request, reply) => {
        const at = now();
        checkKeys(at);
        const context = {
          tenantId,
          direction: 'core-to-gateway' as const,
          kind,
          keys,
          now: Math.floor(at.getTime() / 1000),
        };
        const message = verifyGatewayMessage(request.body, context);
        if (!message) throw new GatewayOperationError('unauthorized');
        if (
          !(kind === 'inquiries.pull'
            ? pull(message.payload)
            : ack(message.payload))
        )
          return reply.code(400).send({ error: 'invalid_request' });
        const result = await processGatewayOperation(
          pool,
          request.body,
          context,
          async (tx, msg) =>
            kind === 'inquiries.pull'
              ? 0
              : inquiryInbox(tx, storage).acknowledge(
                  msg.payload.inquiryIds as string[],
                  at,
                ),
        );
        if (kind === 'inquiries.ack')
          return signGatewayMessage(
            {
              ...probe('inquiries.receipt', context.now),
              payload: {
                requestId: message.messageId,
                acknowledgedCount: result.count,
              },
            },
            responseKey,
          );
        const pending = await inbox.pending(
          message.payload.limit as number,
          at,
        );
        const inquiries: typeof pending = [];
        for (const item of pending) {
          const candidate = [...inquiries, item];
          if (Buffer.byteLength(JSON.stringify(candidate), 'utf8') > 50000)
            break;
          inquiries.push(item);
        }
        return signGatewayMessage(
          {
            ...probe('inquiries.batch', context.now),
            payload: { requestId: message.messageId, inquiries },
          },
          responseKey,
        );
      },
    );
  }
  app.get(
    '/health/live',
    { schema: { response: { 200: status('up') } } },
    async () => ({ status: 'up' }),
  );
  app.get(
    '/health/ready',
    {
      schema: {
        response: { 200: status('ready'), 503: status('unavailable') },
      },
    },
    async (_request, reply) => {
      try {
        checkKeys(now());
        await pool.query(
          'SELECT 1 FROM ak_gateway_inquiries,ak_gateway_messages,ak_gateway_operations LIMIT 1',
        );
        return { status: 'ready' };
      } catch {
        return reply.code(503).send({ status: 'unavailable' });
      }
    },
  );
  return app;
}

// Registered only after the administrative API's session guard. Never accepts input.
export function registerInquiryPreviewRoute(app: FastifyInstance) {
  app.get(
    '/api/v1/website-inquiries/form-definition',
    {
      schema: { response: { 200: definitionSchema } },
    },
    async (_request, reply) =>
      reply.header('cache-control', 'no-store').send(inquiryFormV1),
  );
}
