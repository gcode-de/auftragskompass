import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import {
  accessRepository,
  bootstrapAccess,
} from '../../packages/core/src/access.js';
import { documentTemplateRepository } from '../../packages/core/src/document-templates.js';
import {
  documentRepository,
  registerDocumentRoutes,
  type DocumentDraftContent,
} from '../../packages/core/src/documents.js';
import { resourceRepository } from '../../packages/core/src/resources.js';
import { registerReservationSimulationRoutes } from '../../packages/core/src/resource-auto.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { digest, registerAuth } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

let container: StartedPostgreSqlContainer;
let pool: Pool;
const site = 'https://admin.example.invalid';

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

const texts = {
  subject: 'Angebot für {{contact}}',
  introText: 'Fiktive Feier {{event}} am {{date}}.',
  outroText: 'Gesamt {{total}}.',
  validityDays: 14,
};

type Scenario = {
  scope: string;
  actor: string;
  repo: ReturnType<typeof documentRepository>;
  templateId: string;
  contactId: string;
  eventId: string;
  box: string;
  printer: string;
  bundle: string;
  extra: string;
  plain: string;
};

// DESIGN-65 (Nr. 30): every test builds its own tenant with a fictional
// box/printer setup. The bundle asks for one box and one printer, the
// optional extra for one more box, the plain product links to nothing.
async function scenario(
  eventOverrides: { date?: string | null; status?: string } = {},
): Promise<Scenario> {
  const scope = randomUUID(),
    email = 'sim-' + scope + '@example.invalid';
  await bootstrapAccess(
    pool,
    scope,
    email,
    'Synthetic reservation simulation',
    'Europe/Berlin',
  );
  await accessRepository(pool, scope).issueSession(
    { subject: 'sim-' + scope, email },
    digest('sim-' + scope),
  );
  const actor = (await accessRepository(pool, scope).list())[0]!.userId!,
    contactId = randomUUID(),
    eventId = randomUUID();
  await pool.query(
    `INSERT INTO contacts (tenant_id,id,kind,name,contact_person,street,postal_code,city,country,
      email,phone,mobile,phone_key,mobile_key,state,version)
     VALUES ($1,$2,'private','Fictional Simulation Customer','Robin Example','Example Street 2',
      '12345','Fictional Town','DE','sim@example.invalid','','','','','active',1)`,
    [scope, contactId],
  );
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,event_type_id,package_id,location_id,source,
      event_date,starts_at,ends_at,time_zone,description,notes_html,version)
     VALUES ($1,$2,'Fictional Simulation Party',$3,NULL,NULL,NULL,'synthetic',$4,
      NULL,NULL,'Europe/Berlin','','',1)`,
    [
      scope,
      eventId,
      eventOverrides.status ?? 'option',
      eventOverrides.date === undefined ? '2030-11-14' : eventOverrides.date,
    ],
  );
  const resources = resourceRepository(pool, scope),
    resource = async (name: string, code: string, quantity: number) =>
      (
        await resources.save(actor, {
          name,
          code,
          category: 'Fictional equipment',
          description: '',
          quantity,
          beforeDays: 1,
          afterDays: 1,
          blocked: false,
          state: 'active',
          position: 10,
        })
      ).id,
    box = await resource('Fictional simulation box', 'SIM-BOX', 2),
    printer = await resource('Fictional simulation printer', 'SIM-PRN', 1);
  await pool.query(
    `UPDATE resources SET position = 20 WHERE tenant_id=$1 AND id=$2`,
    [scope, printer],
  );
  const product = async (name: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO products (tenant_id,id,name,description,unit,price_minor,price_basis,
        tax_basis_points,state,position,version)
       VALUES ($1,$2,$3,'','Stück',40000,'net',1900,'active',0,1)`,
      [scope, id, name],
    );
    return id;
  };
  const bundle = await product('Fictional simulation bundle'),
    extra = await product('Fictional simulation extra box'),
    plain = await product('Fictional simulation print only');
  await pool.query(
    `INSERT INTO resource_products (tenant_id,resource_id,product_id)
     VALUES ($1,$2,$4),($1,$3,$4),($1,$2,$5)`,
    [scope, box, printer, bundle, extra],
  );
  const templateId = (
    await documentTemplateRepository(pool, scope).save(actor, {
      kind: 'offer',
      name: 'Fictional simulation offer',
      ...texts,
      state: 'active',
      positions: [
        {
          productId: null,
          description: 'Fictional photo box',
          quantity: 1,
          unit: 'Stück',
          unitPriceMinor: 24900,
          taxBasisPoints: 1900,
          discountBasisPoints: 0,
        },
      ],
    })
  ).id;
  const repo = documentRepository(pool, scope, {
    origin: site,
    store: {
      async put() {
        throw new Error('synthetic store never writes');
      },
      async read() {
        throw new Error('synthetic store never reads');
      },
      async remove() {
        throw new Error('synthetic store never removes');
      },
    },
    now: () => new Date('2030-10-26T10:00:00Z'),
    render: async (html: string) =>
      Buffer.from('%PDF-1.4 synthetic ' + html.length),
  });
  return {
    scope,
    actor,
    repo,
    templateId,
    contactId,
    eventId,
    box,
    printer,
    bundle,
    extra,
    plain,
  };
}

const line = (productId: string, quantity: number, optional = false) => ({
  productId,
  description: 'Fictional position',
  quantity,
  unit: 'Stück',
  unitPriceMinor: 40000,
  taxBasisPoints: 1900,
  discountBasisPoints: 0,
  ...(optional ? { optional: true } : {}),
});

async function draftFor(
  s: Scenario,
  lines: ReturnType<typeof line>[],
  eventId = s.eventId,
) {
  const draft = await s.repo.createDraft(s.actor, {
    templateId: s.templateId,
    eventId,
    contactId: s.contactId,
  });
  return s.repo.updateDraftContent(s.actor, draft.id, {
    version: draft.version,
    ...texts,
    lines: lines as unknown as NonNullable<DocumentDraftContent['lines']>,
  });
}

async function app(pool: Pool, scope: string) {
  const config = {
    origin: site,
    tenantId: scope,
    clientId: 'synthetic',
    clientSecret: 'synthetic',
  };
  const server = createHealthServer(
    loadRuntimeConfig(
      {
        AK_DB_HOST: 'synthetic',
        AK_DB_NAME: 'synthetic',
        AK_DB_USER: 'synthetic',
        AK_DB_PASSWORD_FILE: 'synthetic',
        AK_LOG_LEVEL: 'silent',
      },
      () => 'synthetic-long-secret',
    ),
    { database: async () => true, worker: async () => true },
  );
  // The global session hook of registerAuth guards every /api route: without
  // it the simulation would be reachable unauthenticated, so every test runs
  // through the real gate.
  await registerAuth(
    server,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerDocumentRoutes(server, pool, scope, {
    origin: site,
    store: {
      async put() {
        throw new Error('synthetic store never writes');
      },
      async read() {
        throw new Error('synthetic store never reads');
      },
      async remove() {
        throw new Error('synthetic store never removes');
      },
    },
    now: () => new Date('2030-10-26T10:00:00Z'),
    render: async (html: string) =>
      Buffer.from('%PDF-1.4 synthetic ' + html.length),
  });
  registerReservationSimulationRoutes(server, pool, scope);
  return { server, config };
}

async function counts(pool: Pool, scope: string) {
  const reservations = await pool.query(
    `SELECT count(*)::int AS n FROM reservations WHERE tenant_id=$1`,
    [scope],
  );
  const tasks = await pool.query(
    `SELECT count(*)::int AS n FROM tasks WHERE tenant_id=$1`,
    [scope],
  );
  return { reservations: reservations.rows[0]!.n, tasks: tasks.rows[0]!.n };
}

test('the simulation reports demand, free units and a shortage without reserving', async () => {
  const s = await scenario(),
    doc = await draftFor(s, [
      line(s.bundle, 1),
      line(s.extra, 1, true),
      line(s.plain, 1),
    ]),
    { server } = await app(pool, s.scope);
  try {
    const response = await server.inject({
      method: 'GET',
      url: `/api/v1/documents/${doc.id}/reservation-simulation`,
      cookies: { '__Host-ak-session': 'sim-' + s.scope },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.reason).toBe('ok');
    // The base period is the whole local day 14.11.2030 in Europe/Berlin;
    // each row carries its own buffered period (one day before and after).
    expect(body.period).toEqual({
      startsAt: new Date('2030-11-13T23:00:00Z').toISOString(),
      endsAt: new Date('2030-11-14T23:00:00Z').toISOString(),
    });
    expect(body.rows).toEqual([
      expect.objectContaining({
        name: 'Fictional simulation box',
        needed: 1,
        free: 2,
        missing: 0,
        startsAt: new Date('2030-11-12T23:00:00Z').toISOString(),
        endsAt: new Date('2030-11-15T23:00:00Z').toISOString(),
      }),
      expect.objectContaining({
        name: 'Fictional simulation printer',
        needed: 1,
        free: 1,
        missing: 0,
      }),
    ]);
    // The optional extra stays out of the demand but is named; the plain
    // product links to no resource and is named as an open decision.
    expect(body.optional).toEqual([
      expect.objectContaining({
        name: 'Fictional simulation extra box',
        quantity: 1,
      }),
    ]);
    expect(body.unlinked).toEqual([
      expect.objectContaining({ name: 'Fictional simulation print only' }),
    ]);
    // Simulation only: nothing is reserved and no task appears.
    expect(await counts(pool, s.scope)).toEqual({ reservations: 0, tasks: 0 });
  } finally {
    await server.close();
  }
});

test('the simulation counts a disabled unit and a blocked resource as not free', async () => {
  const s = await scenario(),
    doc = await draftFor(s, [line(s.bundle, 2)]);
  // One of the two box units is switched off and the printer is blocked.
  await pool.query(
    `UPDATE resource_units SET enabled = false WHERE tenant_id=$1 AND resource_id=$2 AND ordinal=2`,
    [s.scope, s.box],
  );
  await pool.query(
    `UPDATE resources SET blocked = true WHERE tenant_id=$1 AND id=$2`,
    [s.scope, s.printer],
  );
  const { server } = await app(pool, s.scope);
  try {
    const response = await server.inject({
      method: 'GET',
      url: `/api/v1/documents/${doc.id}/reservation-simulation`,
      cookies: { '__Host-ak-session': 'sim-' + s.scope },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    // Quantity 2 with only one free unit: one unit is missing. The blocked
    // printer has no free unit at all.
    expect(body.rows).toEqual([
      expect.objectContaining({
        name: 'Fictional simulation box',
        needed: 2,
        free: 1,
        missing: 1,
      }),
      expect.objectContaining({
        name: 'Fictional simulation printer',
        needed: 2,
        free: 0,
        missing: 2,
      }),
    ]);
    expect(await counts(pool, s.scope)).toEqual({ reservations: 0, tasks: 0 });
  } finally {
    await server.close();
  }
});

test('the simulation names a missing event date and an inactive event', async () => {
  const undated = await scenario({ date: null }),
    undatedDoc = await draftFor(undated, [line(undated.bundle, 1)]),
    cancelled = await scenario({ status: 'cancelled' }),
    cancelledDoc = await draftFor(cancelled, [line(cancelled.bundle, 1)]),
    { server } = await app(pool, undated.scope);
  try {
    const first = await server.inject({
      method: 'GET',
      url: `/api/v1/documents/${undatedDoc.id}/reservation-simulation`,
      cookies: { '__Host-ak-session': 'sim-' + undated.scope },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      reason: 'event_date_missing',
      period: null,
      rows: [],
    });
    const secondApp = await app(pool, cancelled.scope);
    try {
      const second = await secondApp.server.inject({
        method: 'GET',
        url: `/api/v1/documents/${cancelledDoc.id}/reservation-simulation`,
        cookies: { '__Host-ak-session': 'sim-' + cancelled.scope },
      });
      expect(second.statusCode).toBe(200);
      expect(second.json()).toMatchObject({
        reason: 'event_inactive',
        rows: [],
      });
    } finally {
      await secondApp.server.close();
    }
  } finally {
    await server.close();
  }
});

test('the simulation route is tenant-scoped and answers unknown documents with 404', async () => {
  const s = await scenario(),
    other = await scenario(),
    otherDoc = await draftFor(other, [line(other.bundle, 1)]),
    { server } = await app(pool, s.scope);
  try {
    // Without a session the global auth gate answers before the route runs.
    const anonymous = await server.inject({
      method: 'GET',
      url: `/api/v1/documents/${randomUUID()}/reservation-simulation`,
    });
    expect(anonymous.statusCode).toBe(401);
    const unknown = await server.inject({
      method: 'GET',
      url: `/api/v1/documents/${randomUUID()}/reservation-simulation`,
      cookies: { '__Host-ak-session': 'sim-' + s.scope },
    });
    expect(unknown.statusCode).toBe(404);
    // Another tenant's document stays invisible for this tenant.
    const foreign = await server.inject({
      method: 'GET',
      url: `/api/v1/documents/${otherDoc.id}/reservation-simulation`,
      cookies: { '__Host-ak-session': 'sim-' + s.scope },
    });
    expect(foreign.statusCode).toBe(404);
  } finally {
    await server.close();
  }
});
