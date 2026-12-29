// C032.1: the availability widget's branding and labels (Lastenheft 6.21,
// WK-02, WK-05, WK-12, WK-13). The settings live beside the projection rules
// (availability.ts) as their own validated document: the presentation
// variants (month calendar or compact date check), the labels and colours of
// the four display levels, the legend design, the base style and the domains
// the widget may run on. The embed key is a revocable, public identifier -
// never a secret - that the gateway can check once it serves the widget
// (C030.1). Colours may stay empty: the widget then keeps its theme colours.
// C033.1 adds the Code area's embed addresses (WK-01, NF-18): they come from
// the deployment environment and ride along with every settings answer.
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import AjvCompiler from '@fastify/ajv-compiler';
import { sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';

export const availabilityWidgetLevels = [
  'available',
  'one_left',
  'on_request',
  'booked',
] as const;
export type AvailabilityWidgetLevel = (typeof availabilityWidgetLevels)[number];

export type AvailabilityWidgetSettings = {
  /** Presentation variant (WK-13): month calendar or compact date check. */
  mode: 'month' | 'compact';
  /** WIDGET-02: `auto` follows the visitor's device; most websites are light. */
  theme: 'light' | 'dark' | 'auto';
  /** How the days show their level: framed tiles, full areas or a dot. */
  design: 'tiles' | 'solid' | 'dots';
  /** DESIGN-104: both arrows always show; only their look is a choice. */
  arrows: {
    shape: 'chevron' | 'arrow' | 'triangle';
    frame: 'none' | 'box' | 'circle';
  };
  /** Label and colour of each display level (WK-05); empty colour = theme. */
  levels: Record<AvailabilityWidgetLevel, { label: string; color: string }>;
  /** Legend design: whether it shows and where it sits. */
  legend: { visible: boolean; placement: 'above' | 'below' };
  /** Base look (WK-02): colours, font, spacing and rounding. */
  style: {
    background: string;
    ink: string;
    surface: string;
    border: string;
    /** Colour of the buttons that lead to the inquiry; empty = theme. */
    accent: string;
    /** Second colour of that button, as a slanted gradient. */
    accentTo: string;
    /** The configurator button. */
    secondary: string;
    buttonRadius: number;
    /** The line around the calendar. */
    frame: boolean;
    fontFamily: string;
    fontSize: number;
    radius: number;
    padding: number;
  };
  /** AVAIL-06: the page with the inquiry form; empty shows no link. */
  inquiryUrl: string;
  /** WIDGET-02: `#anchor` on the calendar's page or an https address of the
   *  configurator; empty shows no such button. */
  configuratorUrl: string;
  /** Domains the widget may run on (WK-12); lowercase hostnames only. */
  allowedDomains: string[];
};

/** Defaults: the month calendar with the built-in labels and theme colours. */
export const availabilityWidgetSettingsDrafts: AvailabilityWidgetSettings = {
  mode: 'month',
  theme: 'light',
  design: 'tiles',
  arrows: { shape: 'chevron', frame: 'none' },
  levels: {
    available: { label: 'Mehrere Fotoboxen verfügbar', color: '' },
    one_left: { label: 'Nur noch eine Fotobox verfügbar', color: '' },
    on_request: { label: 'Auf Anfrage', color: '' },
    booked: { label: 'Keine Fotobox verfügbar', color: '' },
  },
  legend: { visible: true, placement: 'below' },
  style: {
    background: '',
    ink: '',
    surface: '',
    border: '',
    accent: '',
    accentTo: '',
    secondary: '',
    buttonRadius: 10,
    frame: true,
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
  inquiryUrl: '',
  configuratorUrl: '#konfigurator',
  allowedDomains: [],
};

const color = { type: 'string', pattern: '^(#[0-9a-fA-F]{6})?$' } as const;
const label = {
  type: 'string',
  minLength: 1,
  maxLength: 60,
  // Plain text only: no HTML tags, no control characters (WK-02 rejection).
  pattern: '^[^<>\\n\\r]*$',
} as const;
const domain = {
  type: 'string',
  minLength: 1,
  maxLength: 253,
  pattern: '^[a-z0-9.-]+$',
} as const;
const levelSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['label', 'color'],
  properties: { label, color },
} as const;

// WIDGET-02: `theme`, `configuratorUrl` and the button look are optional, so a
// core or an open settings page from before them keeps working.
const settingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'mode',
    'design',
    'arrows',
    'levels',
    'legend',
    'style',
    'inquiryUrl',
    'allowedDomains',
  ],
  properties: {
    mode: { type: 'string', enum: ['month', 'compact'] },
    theme: { type: 'string', enum: ['light', 'dark', 'auto'] },
    design: { type: 'string', enum: ['tiles', 'solid', 'dots'] },
    arrows: {
      type: 'object',
      additionalProperties: false,
      required: ['shape', 'frame'],
      properties: {
        shape: { type: 'string', enum: ['chevron', 'arrow', 'triangle'] },
        frame: { type: 'string', enum: ['none', 'box', 'circle'] },
      },
    },
    levels: {
      type: 'object',
      additionalProperties: false,
      required: [...availabilityWidgetLevels],
      properties: {
        available: levelSchema,
        one_left: levelSchema,
        on_request: levelSchema,
        booked: levelSchema,
      },
    },
    legend: {
      type: 'object',
      additionalProperties: false,
      required: ['visible', 'placement'],
      properties: {
        visible: { type: 'boolean' },
        placement: { type: 'string', enum: ['above', 'below'] },
      },
    },
    style: {
      type: 'object',
      additionalProperties: false,
      required: [
        'background',
        'ink',
        'surface',
        'border',
        'fontFamily',
        'fontSize',
        'radius',
        'padding',
      ],
      properties: {
        background: color,
        ink: color,
        surface: color,
        border: color,
        accent: color,
        accentTo: color,
        secondary: color,
        buttonRadius: { type: 'integer', minimum: 0, maximum: 40 },
        frame: { type: 'boolean' },
        // A font stack without CSS syntax: no braces, semicolons or url().
        fontFamily: {
          type: 'string',
          maxLength: 200,
          pattern: '^[A-Za-z0-9 ,\'"-]*$',
        },
        fontSize: { type: 'integer', minimum: 12, maximum: 24 },
        radius: { type: 'integer', minimum: 0, maximum: 40 },
        padding: { type: 'integer', minimum: 0, maximum: 64 },
      },
    },
    // https only and without quotes, spaces or tags.
    inquiryUrl: {
      type: 'string',
      maxLength: 500,
      pattern: '^(https://[^\\s<>"\']+)?$',
    },
    configuratorUrl: {
      type: 'string',
      maxLength: 500,
      pattern: '^(#[A-Za-z][A-Za-z0-9_-]*|https://[^\\s<>"\']+)?$',
    },
    allowedDomains: {
      type: 'array',
      items: domain,
      maxItems: 20,
      uniqueItems: true,
    },
  },
} as const;

export type AvailabilityWidgetSettingsRow = AvailabilityWidgetSettings & {
  embedKey: string;
  embedKeyRevokedAt: string | null;
  version: number;
};

/** C033.1: the Code area's embed addresses from the deployment configuration
 *  (FORM-05a rules): the gateway stays a bare https origin, the widget script
 *  URL may carry a path or a cache-version query (NF-18). Unset or unsafe
 *  values stay null so the Code area shows visible placeholders. */
export type AvailabilityWidgetEmbed = {
  gatewayOrigin: string | null;
  scriptUrl: string | null;
};

export function availabilityWidgetEmbedFromEnv(
  env: NodeJS.ProcessEnv,
): AvailabilityWidgetEmbed {
  const https = (value: string | undefined, origin: boolean) => {
    try {
      const url = new URL(value ?? '');
      if (url.protocol !== 'https:' || url.username || url.password)
        return null;
      return origin
        ? url.pathname === '/' && !url.search && !url.hash
          ? url.origin
          : null
        : url.href;
    } catch {
      return null;
    }
  };
  return {
    gatewayOrigin: https(env.AK_GATEWAY_ORIGIN, true),
    scriptUrl: https(env.AK_AVAILABILITY_WIDGET_URL, false),
  };
}

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
async function query<T>(
  connection: Connection,
  statement: ReturnType<typeof sql>,
) {
  const result = (await (
    database(connection) as unknown as ReviewedSql
  ).execute(statement)) as { rows: T[] };
  return result.rows;
}

export class AvailabilityWidgetSettingsError extends Error {}

export async function availabilityWidgetSettings(
  connection: Connection,
  tenantId: string,
): Promise<AvailabilityWidgetSettingsRow> {
  const [row] = await query<{
    settings: AvailabilityWidgetSettings;
    embed_key: string;
    embed_key_revoked_at: Date | null;
    version: number;
  }>(
    connection,
    sql`SELECT settings, embed_key, embed_key_revoked_at, version
          FROM availability_widget_settings WHERE tenant_id = ${tenantId}`,
  );
  if (!row)
    return {
      ...availabilityWidgetSettingsDrafts,
      embedKey: '',
      embedKeyRevokedAt: null,
      version: 0,
    };
  return {
    // Documents saved before a field existed keep its default.
    ...availabilityWidgetSettingsDrafts,
    ...row.settings,
    style: { ...availabilityWidgetSettingsDrafts.style, ...row.settings.style },
    embedKey: row.embed_key,
    embedKeyRevokedAt: row.embed_key_revoked_at
      ? new Date(row.embed_key_revoked_at).toISOString()
      : null,
    version: row.version,
  };
}

/** AVAIL-02: what the gateway needs beside the snapshot: the look for every
 *  visitor, and the key and domains it checks itself. */
export type AvailabilityWidgetPublication = {
  /** The valid identifier; null while none exists or it is revoked. */
  embedKey: string | null;
  allowedDomains: string[];
  settings: Omit<AvailabilityWidgetSettings, 'allowedDomains'>;
};

export async function availabilityWidgetPublication(
  connection: Connection,
  tenantId: string,
): Promise<AvailabilityWidgetPublication> {
  const row = await availabilityWidgetSettings(connection, tenantId);
  const { allowedDomains, ...settings } = documentOf(row);
  return {
    embedKey: row.embedKeyRevokedAt ? null : row.embedKey || null,
    allowedDomains,
    settings,
  };
}

const { allowedDomains: domainsSchema, ...lookSchema } =
  settingsSchema.properties;
const validPublication = AjvCompiler()(
  {},
  {
    customOptions: {
      coerceTypes: false,
      removeAdditional: false,
      useDefaults: false,
      allowUnionTypes: true,
    },
  },
)({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['embedKey', 'allowedDomains', 'settings'],
    properties: {
      embedKey: { type: ['string', 'null'], pattern: '^akw_[a-z0-9]{16}$' },
      allowedDomains: domainsSchema,
      settings: {
        type: 'object',
        additionalProperties: false,
        required: Object.keys(lookSchema).filter(
          (key) => key !== 'theme' && key !== 'configuratorUrl',
        ),
        properties: lookSchema,
      },
    },
  },
});
/** The gateway checks the document again before it stores it. */
export function isAvailabilityWidgetPublication(
  value: unknown,
): value is AvailabilityWidgetPublication {
  return validPublication(value) === true;
}

/** The pure settings document, for storage: the key lifecycle fields stay in
 *  their own columns, never inside the jsonb. */
function documentOf(
  settings: AvailabilityWidgetSettings,
): AvailabilityWidgetSettings {
  return {
    mode: settings.mode,
    theme: settings.theme ?? availabilityWidgetSettingsDrafts.theme,
    design: settings.design,
    arrows: settings.arrows,
    levels: settings.levels,
    legend: settings.legend,
    style: settings.style,
    inquiryUrl: settings.inquiryUrl,
    configuratorUrl:
      settings.configuratorUrl ??
      availabilityWidgetSettingsDrafts.configuratorUrl,
    allowedDomains: settings.allowedDomains,
  };
}

const writeSchema = {
  ...settingsSchema,
  required: [...settingsSchema.required, 'version'],
  properties: {
    ...settingsSchema.properties,
    version: { type: 'integer', minimum: 0 },
  },
};
const embedSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['gatewayOrigin', 'scriptUrl'],
  properties: {
    gatewayOrigin: { type: ['string', 'null'] },
    scriptUrl: { type: ['string', 'null'] },
  },
} as const;
const responseSchema = {
  ...settingsSchema,
  required: [
    ...settingsSchema.required,
    'embedKey',
    'embedKeyRevokedAt',
    'version',
    'embed',
  ],
  properties: {
    ...settingsSchema.properties,
    embedKey: { type: 'string' },
    embedKeyRevokedAt: { type: ['string', 'null'] },
    version: { type: 'integer', minimum: 0 },
    embed: embedSchema,
  },
};

export function registerAvailabilityWidgetRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  options: { now?: () => Date; embed?: AvailabilityWidgetEmbed } = {},
) {
  const now = options.now ?? (() => new Date());
  // C033.1: the Code area's addresses ride along with every settings answer
  // so the panel can render the embed code without a second request.
  const embed = options.embed ?? { gatewayOrigin: null, scriptUrl: null };
  const withEmbed = (row: AvailabilityWidgetSettingsRow) => ({ ...row, embed });
  app.get('/api/v1/settings/availability-widget', async (request, reply) => {
    if (!request.authSession)
      return reply.code(401).send({ error: 'unauthorized' });
    try {
      return await database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, request.authSession!.userId);
        return withEmbed(await availabilityWidgetSettings(tx, tenantId));
      });
    } catch (error) {
      return failure(error, reply);
    }
  });
  app.put<{ Body: AvailabilityWidgetSettings & { version: number } }>(
    '/api/v1/settings/availability-widget',
    {
      schema: {
        body: writeSchema,
        response: { 200: responseSchema },
      },
    },
    async (request, reply) => {
      try {
        return await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          const current = await availabilityWidgetSettings(tx, tenantId);
          if (current.version !== request.body.version)
            throw new AvailabilityWidgetSettingsError('conflict');
          const document = documentOf(request.body);
          await query(
            tx,
            sql`INSERT INTO availability_widget_settings
                  (tenant_id, settings, version, updated_at)
                VALUES (${tenantId}, ${JSON.stringify(document)}::jsonb, 1, ${now()})
                ON CONFLICT (tenant_id) DO UPDATE
                  SET settings = EXCLUDED.settings,
                      version = availability_widget_settings.version + 1,
                      updated_at = EXCLUDED.updated_at`,
          );
          await appendAudit(
            tx,
            tenantId,
            'availability.widget_settings_updated',
            request.authSession!.userId,
            null,
          );
          return withEmbed(await availabilityWidgetSettings(tx, tenantId));
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Body: { action: 'rotate' | 'revoke'; version: number } }>(
    '/api/v1/settings/availability-widget/embed-key',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['action', 'version'],
          properties: {
            action: { type: 'string', enum: ['rotate', 'revoke'] },
            version: { type: 'integer', minimum: 0 },
          },
        },
        response: { 200: responseSchema },
      },
    },
    async (request, reply) => {
      try {
        return await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          const current = await availabilityWidgetSettings(tx, tenantId);
          if (current.version !== request.body.version)
            throw new AvailabilityWidgetSettingsError('conflict');
          if (request.body.action === 'rotate') {
            // A fresh public identifier; the revocation lifts with it.
            const key = 'akw_' + randomBytes(8).toString('hex');
            await query(
              tx,
              sql`INSERT INTO availability_widget_settings
                    (tenant_id, settings, embed_key, embed_key_revoked_at, version, updated_at)
                  VALUES (${tenantId}, ${JSON.stringify(documentOf(current))}::jsonb,
                          ${key}, NULL, 1, ${now()})
                  ON CONFLICT (tenant_id) DO UPDATE
                    SET embed_key = EXCLUDED.embed_key,
                        embed_key_revoked_at = NULL,
                        version = availability_widget_settings.version + 1,
                        updated_at = EXCLUDED.updated_at`,
            );
            await appendAudit(
              tx,
              tenantId,
              'availability.widget_key_rotated',
              request.authSession!.userId,
              null,
            );
          } else {
            await query(
              tx,
              sql`INSERT INTO availability_widget_settings
                    (tenant_id, settings, embed_key, embed_key_revoked_at, version, updated_at)
                  VALUES (${tenantId}, ${JSON.stringify(documentOf(current))}::jsonb,
                          '', ${now()}, 1, ${now()})
                  ON CONFLICT (tenant_id) DO UPDATE
                    SET embed_key_revoked_at = EXCLUDED.embed_key_revoked_at,
                        version = availability_widget_settings.version + 1,
                        updated_at = EXCLUDED.updated_at`,
            );
            await appendAudit(
              tx,
              tenantId,
              'availability.widget_key_revoked',
              request.authSession!.userId,
              null,
            );
          }
          return withEmbed(await availabilityWidgetSettings(tx, tenantId));
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}

function failure(error: unknown, reply: FastifyReply) {
  if (error instanceof AccessError)
    return reply.code(403).send({ error: 'forbidden' });
  if (error instanceof AvailabilityWidgetSettingsError)
    return reply.code(409).send({ error: 'conflict' });
  throw error;
}
