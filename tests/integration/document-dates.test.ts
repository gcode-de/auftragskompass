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
import { documentLayoutRepository } from '../../packages/core/src/document-layouts.js';
import { documentNumberRepository } from '../../packages/core/src/document-numbers.js';
import {
  documentDeadlineRepository,
  registerDocumentDeadlineRoutes,
} from '../../packages/core/src/document-deadlines.js';
import {
  documentRepository,
  registerDocumentRoutes,
  type DocumentDraftContent,
  type DocumentOfferRow,
} from '../../packages/core/src/documents.js';
import {
  StorageError,
  type StorageAdapter,
} from '../../packages/core/src/storage.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { digest, registerAuth } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

let container: StartedPostgreSqlContainer, pool: Pool;
const site = 'https://admin.example.invalid';
// 27.10.2030, 00:30 in Europe/Berlin: the tenant day is the one that matters,
// never the UTC day that is still the 26th.
const issueDay = new Date('2030-10-26T22:30:00Z');

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

function memoryStore(): StorageAdapter {
  const files = new Map<string, Buffer>();
  return {
    async put(key, bytes) {
      files.set(key, Buffer.from(bytes));
    },
    async read(key) {
      const bytes = files.get(key);
      if (!bytes) throw new StorageError('missing');
      return bytes;
    },
    async remove(key) {
      files.delete(key);
    },
  };
}

type Scenario = {
  scope: string;
  actor: string;
  templateId: string;
  contactId: string;
  eventId: string;
  at: Date;
  rendered: string[];
  repo: ReturnType<typeof documentRepository>;
};

// Every test builds its own tenant, so nothing here depends on the order of the
// suite or on a fixture another slice happens to own.
async function scenario(
  at: Date = issueDay,
  zone = 'Europe/Berlin',
): Promise<Scenario> {
  const scope = randomUUID(),
    email = 'dates-' + scope + '@example.invalid';
  await bootstrapAccess(pool, scope, email, 'Synthetic invoice dates', zone);
  // The bootstrap account is unclaimed until its own first session binds it.
  await accessRepository(pool, scope).issueSession(
    { subject: 'dates-' + scope, email },
    digest('dates-' + scope),
  );
  const actor = (await accessRepository(pool, scope).list())[0]!.userId!,
    contactId = randomUUID(),
    eventId = randomUUID();
  await pool.query(
    `INSERT INTO contacts (tenant_id,id,kind,name,contact_person,street,postal_code,city,country,
      email,phone,mobile,phone_key,mobile_key,state,version)
     VALUES ($1,$2,'private','Fictional Invoice Customer','Robin Example','Example Street 2',
      '12345','Fictional Town','DE','dates@example.invalid','','','','','active',1)`,
    [scope, contactId],
  );
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,event_type_id,package_id,location_id,source,
      event_date,starts_at,ends_at,time_zone,description,notes_html,version)
     VALUES ($1,$2,'Fictional Invoice Wedding','option',NULL,NULL,NULL,'synthetic','2030-11-14',
      NULL,NULL,$3,'','',1)`,
    [scope, eventId, zone],
  );
  const templateId = (
    await documentTemplateRepository(pool, scope).save(actor, {
      kind: 'offer',
      name: 'Fictional invoice offer',
      subject: 'Angebot für {{contact}}',
      introText: 'Fiktive Feier am {{date}}.',
      outroText: 'Gesamt {{total}}.',
      validityDays: 14,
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
  for (const [kind, pattern] of [
    ['offer', 'AN-{YYYY}-{SEQ}'],
    ['order_confirmation', 'AB-{YYYY}-{SEQ}'],
    ['invoice', 'RE-{YYYY}-{SEQ}'],
    ['correction', 'KO-{YYYY}-{SEQ}'],
  ] as const)
    await documentNumberRepository(pool, scope).save(actor, kind, {
      pattern,
      minLength: 4,
      nextValue: 1,
    });
  await documentLayoutRepository(pool, scope, memoryStore()).save(actor, {
    senderName: 'Fictional Studio',
    senderStreet: 'Example Street 1',
    senderPostalCode: '12345',
    senderCity: 'Fictional Town',
    primaryColor: '#2f6f4f',
    textColor: '#1b1b1b',
    fontFamily: 'sans',
    showPageNumbers: true,
    showPositionNumbers: true,
  });
  const rendered: string[] = [];
  return {
    scope,
    actor,
    templateId,
    contactId,
    eventId,
    at,
    rendered,
    repo: documentRepository(pool, scope, {
      origin: site,
      store: memoryStore(),
      now: () => at,
      render: async (html: string) => {
        rendered.push(html);
        return Buffer.from('%PDF-1.4 synthetic ' + html.length);
      },
    }),
  };
}

// The real chain an invoice needs: offer -> accepted -> confirmation -> invoice.
async function invoiceDraft(s: Scenario) {
  const offer = await s.repo.createDraft(s.actor, {
      templateId: s.templateId,
      eventId: s.eventId,
      contactId: s.contactId,
    }),
    offerFinal = await s.repo.finalize(s.actor, offer.id, offer.version),
    sent = await s.repo.changeOfferStatus(s.actor, offerFinal.id, {
      status: 'sent',
      version: offerFinal.version,
    }),
    accepted = await s.repo.changeOfferStatus(s.actor, offerFinal.id, {
      status: 'accepted',
      version: sent.version,
      channel: 'email',
    }),
    confirmation = await s.repo.createOrderConfirmation(
      s.actor,
      accepted.id,
      accepted.version,
    ),
    confirmationFinal = await s.repo.finalize(
      s.actor,
      confirmation.id,
      confirmation.version,
    ),
    invoice = await s.repo.createInvoice(
      s.actor,
      confirmationFinal.id,
      confirmationFinal.version,
    );
  return { offer: accepted, confirmation: confirmationFinal, invoice };
}

function draftContent(
  version: number,
  extra: Partial<DocumentDraftContent> = {},
): DocumentDraftContent {
  return {
    version,
    subject: 'Rechnung für {{contact}}',
    introText: 'Fiktive Einleitung',
    outroText: 'Fiktiver Schluss',
    validityDays: 14,
    ...extra,
  };
}

async function storedDates(scope: string, id: string) {
  return (
    await pool.query<{
      service_date: string | null;
      payment_term_days: number | null;
      due_date: string | null;
    }>(
      `SELECT to_char(service_date,'YYYY-MM-DD') AS service_date,
              payment_term_days,
              to_char(due_date,'YYYY-MM-DD') AS due_date
         FROM documents WHERE tenant_id=$1 AND id=$2`,
      [scope, id],
    )
  ).rows[0]!;
}

// The one place a PostgreSQL error code is answered instead of thrown.
async function sqlState(query: string, values: unknown[]) {
  return pool
    .query(query, values)
    .then(() => 'accepted')
    .catch((error: { code?: string }) => error.code ?? 'rejected');
}

test('an invoice draft keeps its service day and payment term and freezes the due day', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  expect((await storedDates(s.scope, chain.invoice.id)).due_date).toBeNull();

  const saved = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, {
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
    }),
  );
  expect(saved).toMatchObject({
    serviceDate: '2030-10-25',
    paymentTermDays: 14,
    dueDate: null,
  });
  // A draft stores the input, never a computed deadline: the invoice day does not
  // exist yet, so a due day would be a guess.
  expect(await storedDates(s.scope, chain.invoice.id)).toEqual({
    service_date: '2030-10-25',
    payment_term_days: 14,
    due_date: null,
  });

  const changed = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(saved.version, {
      serviceDate: '2030-10-24',
      paymentTermDays: 0,
    }),
  );
  expect(changed).toMatchObject({
    serviceDate: '2030-10-24',
    paymentTermDays: 0,
    dueDate: null,
  });
  await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(changed.version, {
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
    }),
  );

  const finalized = await s.repo.finalize(s.actor, chain.invoice.id);
  // 27.10.2030 + 14 days in the tenant calendar.
  expect(finalized.state).toBe('final');
  expect(await storedDates(s.scope, chain.invoice.id)).toEqual({
    service_date: '2030-10-25',
    payment_term_days: 14,
    due_date: '2030-11-10',
  });
  expect((await s.repo.get(chain.invoice.id))!).toMatchObject({
    serviceDate: '2030-10-25',
    paymentTermDays: 14,
    dueDate: '2030-11-10',
  });
  const printed = s.rendered.at(-1)!;
  expect(printed).toContain('Leistungsdatum 25.10.2030');
  expect(printed).toContain('Zahlungsziel: 14 Tage, fällig 10.11.2030');

  // Frozen means frozen: no second content write and no second finalization.
  await expect(
    s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(finalized.version, { paymentTermDays: 30 }),
    ),
  ).rejects.toMatchObject({ reason: 'invalid_state' });
  await expect(
    s.repo.finalize(s.actor, chain.invoice.id),
  ).rejects.toMatchObject({ reason: 'invalid_state' });
  expect(await storedDates(s.scope, chain.invoice.id)).toEqual({
    service_date: '2030-10-25',
    payment_term_days: 14,
    due_date: '2030-11-10',
  });
});

test('the HTTP draft route accepts the two fields and answers them on read', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    config = {
      origin: site,
      tenantId: s.scope,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    app = createHealthServer(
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
  await registerAuth(
    app,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerDocumentRoutes(app, pool, s.scope, {
    origin: site,
    store: memoryStore(),
    now: () => s.at,
    render: async (html: string) => {
      s.rendered.push(html);
      return Buffer.from('%PDF-1.4 synthetic ' + html.length);
    },
  });
  const cookies = { '__Host-ak-session': 'dates-' + s.scope },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:dates-' + s.scope),
    };
  try {
    const saved = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(chain.invoice.version, {
        serviceDate: '2030-10-25',
        paymentTermDays: 14,
      }),
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
      dueDate: null,
    });
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/documents/' + chain.invoice.id,
      cookies,
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toMatchObject({
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
      dueDate: null,
    });
    // A body without the fields leaves them untouched: an older client must not
    // wipe a number it never knew about.
    const cleared = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(saved.json().version),
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
    });
    // An explicit null is how an operator clears it.
    const nulled = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(cleared.json().version, {
        serviceDate: null,
        paymentTermDays: null,
      }),
    });
    expect(nulled.statusCode).toBe(200);
    expect(nulled.json()).toMatchObject({
      serviceDate: null,
      paymentTermDays: null,
      dueDate: null,
    });
    expect(await storedDates(s.scope, chain.invoice.id)).toEqual({
      service_date: null,
      payment_term_days: null,
      due_date: null,
    });
  } finally {
    await app.close();
  }
});

test('the due day follows the tenant calendar across the 25-hour DST day', async () => {
  // 27.10.2029 23:59:59.999 local is still the 27th; one second later the
  // tenant is on the 28th. A UTC-based computation would answer both with the
  // same day and be a day late on the second.
  const before = await scenario(new Date('2029-10-27T21:59:59.999Z')),
    after = await scenario(new Date('2029-10-27T22:00:00.000Z'));
  for (const [s, expected] of [
    [before, '2029-11-10'],
    [after, '2029-11-11'],
  ] as const) {
    const chain = await invoiceDraft(s),
      saved = await s.repo.updateDraftContent(
        s.actor,
        chain.invoice.id,
        draftContent(chain.invoice.version, {
          serviceDate: '2029-10-20',
          paymentTermDays: 14,
        }),
      );
    expect(saved.dueDate).toBeNull();
    await s.repo.finalize(s.actor, chain.invoice.id);
    expect(
      (await storedDates(s.scope, chain.invoice.id)).due_date,
      String(s.at),
    ).toBe(expected);
    expect((await s.repo.get(chain.invoice.id))!.dueDate, String(s.at)).toBe(
      expected,
    );
  }
  expect(before.rendered.at(-1)).toContain('fällig 10.11.2029');
  expect(after.rendered.at(-1)).toContain('fällig 11.11.2029');
});

test('a payment term is a whole number of days between 0 and 365', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // 0 is "due immediately": the invoice day itself, printed with the same term.
  const immediately = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, { paymentTermDays: 0 }),
  );
  await s.repo.finalize(s.actor, chain.invoice.id);
  expect(await storedDates(s.scope, chain.invoice.id)).toEqual({
    service_date: null,
    payment_term_days: 0,
    due_date: '2030-10-27',
  });
  expect(s.rendered.at(-1)).toContain(
    'Zahlungsziel: 0 Tage, fällig 27.10.2030',
  );
  expect(immediately.paymentTermDays).toBe(0);

  for (const refused of [366, -1, 1.5, Number.NaN]) {
    const other = await scenario(),
      otherChain = await invoiceDraft(other);
    await expect(
      other.repo.updateDraftContent(
        other.actor,
        otherChain.invoice.id,
        draftContent(otherChain.invoice.version, {
          paymentTermDays: refused,
        }),
      ),
      String(refused),
    ).rejects.toMatchObject({ reason: 'invalid_content' });
    expect(await storedDates(other.scope, otherChain.invoice.id)).toEqual({
      service_date: null,
      payment_term_days: null,
      due_date: null,
    });
  }
  // The upper bound itself is legal: one year of payment term.
  const year = await scenario(),
    yearChain = await invoiceDraft(year),
    yearSaved = await year.repo.updateDraftContent(
      year.actor,
      yearChain.invoice.id,
      draftContent(yearChain.invoice.version, { paymentTermDays: 365 }),
    );
  expect(yearSaved.paymentTermDays).toBe(365);
  await year.repo.finalize(year.actor, yearChain.invoice.id);
  expect((await storedDates(year.scope, yearChain.invoice.id)).due_date).toBe(
    '2031-10-27',
  );
});

test('a service day is a real calendar day that has already happened', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // 27.10.2030 is the tenant's own today; anything later is a typing mistake.
  const today = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, { serviceDate: '2030-10-27' }),
  );
  expect(today.serviceDate).toBe('2030-10-27');
  for (const refused of [
    '2030-10-28',
    '2031-02-30',
    '31.10.2030',
    '',
    '2030-10-27T00:00:00Z',
  ]) {
    await expect(
      s.repo.updateDraftContent(
        s.actor,
        chain.invoice.id,
        draftContent(today.version, { serviceDate: refused }),
      ),
      refused,
    ).rejects.toMatchObject({ reason: 'invalid_content' });
  }
  expect((await s.repo.get(chain.invoice.id))!.serviceDate).toBe('2030-10-27');
  // A leap day in the past is a real day and stays legal.
  await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(today.version, { serviceDate: '2028-02-29' }),
  );
  expect((await s.repo.get(chain.invoice.id))!.serviceDate).toBe('2028-02-29');
});

test('only the invoice family carries a service day or a payment term', async () => {
  const s = await scenario(),
    offer = await s.repo.createDraft(s.actor, {
      templateId: s.templateId,
      eventId: s.eventId,
      contactId: s.contactId,
    });
  // An offer has no invoice day, so a term on it would print a deadline nobody
  // agreed to. Refused, never silently dropped.
  for (const extra of [
    { serviceDate: '2030-10-25' },
    { paymentTermDays: 14 },
  ] as Partial<DocumentDraftContent>[]) {
    await expect(
      s.repo.updateDraftContent(
        s.actor,
        offer.id,
        draftContent(offer.version, extra),
      ),
    ).rejects.toMatchObject({ reason: 'invalid_content' });
  }
  expect((await s.repo.get(offer.id))!.serviceDate).toBeNull();
  expect((await s.repo.get(offer.id))!.paymentTermDays).toBeNull();
  // The database repeats the rule, so no other write path can invent it.
  expect(
    await sqlState(
      'UPDATE documents SET service_date=$3::date WHERE tenant_id=$1 AND id=$2',
      [s.scope, offer.id, '2030-10-25'],
    ),
  ).toBe('23514');
  expect(
    await sqlState(
      'UPDATE documents SET payment_term_days=$3 WHERE tenant_id=$1 AND id=$2',
      [s.scope, offer.id, 14],
    ),
  ).toBe('23514');
  // An advance invoice belongs to the same family: it carries its own service
  // day and its own term, exactly like the invoice it settles into.
  const depositScope = await scenario(),
    depositChain = await invoiceDraft(depositScope),
    deposit = await depositScope.repo.createDepositInvoice(
      depositScope.actor,
      depositChain.confirmation.id,
      depositChain.confirmation.version,
    ),
    depositSaved = await depositScope.repo.updateDraftContent(
      depositScope.actor,
      deposit.id,
      draftContent(deposit.version, {
        serviceDate: '2030-10-25',
        paymentTermDays: 7,
      }),
    );
  expect(depositSaved).toMatchObject({
    kind: 'deposit_invoice',
    serviceDate: '2030-10-25',
    paymentTermDays: 7,
    dueDate: null,
  });
});

test('a due day exists only on a final document with a payment term', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // A draft may keep the input, never the computed deadline.
  expect(
    await sqlState(
      'UPDATE documents SET due_date=$3::date WHERE tenant_id=$1 AND id=$2',
      [s.scope, chain.invoice.id, '2030-11-10'],
    ),
  ).toBe('23514');
  // A term is a precondition: without one the day would be invented.
  expect(
    await sqlState(
      `UPDATE documents SET state='final', number='RE-2030-0002', finalized_at=now(),
              snapshot_hash=$3, pdf_hash=$3, due_date=$4::date
        WHERE tenant_id=$1 AND id=$2`,
      [s.scope, chain.invoice.id, 'd'.repeat(64), '2030-11-10'],
    ),
  ).toBe('23514');
  // Out-of-range values are refused by the database as well as by the domain.
  expect(
    await sqlState(
      'UPDATE documents SET payment_term_days=$3 WHERE tenant_id=$1 AND id=$2',
      [s.scope, chain.invoice.id, 366],
    ),
  ).toBe('23514');
  expect(
    await sqlState(
      `INSERT INTO documents (tenant_id,id,kind,template_id,contact_id,issued_at,
        source_document_id,correction_direction,service_date,payment_term_days)
       VALUES ($1,$2,'correction',$3,$4,$5,$6,'credit',DATE '2030-10-25',14)`,
      [
        s.scope,
        randomUUID(),
        s.templateId,
        s.contactId,
        issueDay,
        randomUUID(),
      ],
    ),
  ).toBe('23503');
});

test('non-invoice documents print neither line and keep their exact bytes', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // Pin the DOC-PDF-HEADING-01 output for an offer, a confirmation,
  // and an invoice with no payment term.
  const finalized = await s.repo.finalize(s.actor, chain.invoice.id);
  expect([
    chain.offer.snapshotHash,
    chain.confirmation.snapshotHash,
    finalized.snapshotHash,
  ]).toEqual([
    '9b17525b91922b4ad9c321e560fa8ac95a8246d04717f2689039a5534d01a700',
    'b5cca94918f405889bbdfda02ef815c9e89d2bed50c2d4fa9e9f5669d0d69382',
    '584db0b4a37c92789142984c6915a2640e53c0cb79c97f2b0ffde2584afb9efd',
  ]);
  const invoiceHtml = s.rendered.at(-1)!;
  expect(invoiceHtml).not.toContain('Leistungsdatum');
  expect(invoiceHtml).not.toContain('Zahlungsziel');
  // The offer and the confirmation keep the only deadline they ever printed.
  expect(s.rendered.find((html) => html.includes('Gültig bis'))).toBeDefined();
  const confirmationHtml = s.rendered.filter((html) =>
      html.includes('AB-2030-0001'),
    ),
    offerHtml = s.rendered.filter((html) => html.includes('AN-2030-0001'));
  expect(offerHtml.length).toBeGreaterThan(0);
  for (const html of [...offerHtml, ...confirmationHtml])
    expect(html).not.toContain('Leistungsdatum');
  for (const html of [...offerHtml, ...confirmationHtml])
    expect(html).not.toContain('Zahlungsziel');
});

test('another tenant neither reads nor changes the dates of an invoice', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, {
        serviceDate: '2030-10-25',
        paymentTermDays: 14,
      }),
    ),
    other = await scenario();
  // A foreign id is not found, never a leak of another tenant's dates.
  expect(await other.repo.get(chain.invoice.id)).toBeNull();
  await expect(
    other.repo.updateDraftContent(
      other.actor,
      chain.invoice.id,
      draftContent(1, { paymentTermDays: 30 }),
    ),
  ).rejects.toMatchObject({ reason: 'not_found' });
  expect(await storedDates(s.scope, chain.invoice.id)).toEqual({
    service_date: '2030-10-25',
    payment_term_days: 14,
    due_date: null,
  });
  expect(saved.version).toBe(2);
  // The projection of the other tenant carries the same keys and no values.
  const foreign = await other.repo.list({ include: 'offer' });
  expect(foreign.map((row) => row.id)).not.toContain(chain.invoice.id);
});

test('the opt-in projection carries the three invoice keys', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, {
        serviceDate: '2030-10-25',
        paymentTermDays: 14,
      }),
    );
  expect(saved.dueDate).toBeNull();
  const rows = await s.repo.list({ include: 'offer' }),
    invoiceRow = rows.find((row) => row.id === chain.invoice.id)!,
    offerRow = rows.find((row) => row.id === chain.offer.id)!,
    confirmationRow = rows.find((row) => row.id === chain.confirmation.id)!;
  expect(invoiceRow).toMatchObject({
    serviceDate: '2030-10-25',
    paymentTermDays: 14,
    dueDate: null,
  });
  await s.repo.finalize(s.actor, chain.invoice.id);
  const finalizedRow = (await s.repo.list({ include: 'offer' })).find(
    (row) => row.id === chain.invoice.id,
  )!;
  expect(finalizedRow).toMatchObject({
    serviceDate: '2030-10-25',
    paymentTermDays: 14,
    dueDate: '2030-11-10',
  });
  // Outside the invoice family the three keys are present and empty: no reader
  // has to guess a shape.
  for (const row of [offerRow, confirmationRow])
    expect(row).toMatchObject({
      serviceDate: null,
      paymentTermDays: null,
      dueDate: null,
    });
  // The metadata projection grows by the four payment facts of BKP019.e, because
  // the file index filters and shows them; every other invoice field stays out.
  const metadata = await s.repo.list({ include: 'metadata' });
  expect(Object.keys(metadata[0]!).sort()).not.toContain('bankAccount');
  expect(Object.keys(metadata[0]!).sort()).not.toContain('paymentTermDays');
  expect(Object.keys(metadata[0]!).sort()).toContain('dueDate');
  // DOC-QUICK-01: the offer has its confirmation, the confirmation its
  // invoice; only the last document of the row still waits for a next one.
  const follows = Object.fromEntries(
    metadata.map((row) => [row.id, row as { hasFollowUp?: boolean }]),
  );
  expect(follows[offerRow!.id]).toMatchObject({ hasFollowUp: true });
  expect(follows[confirmationRow!.id]).toMatchObject({ hasFollowUp: true });
  expect(
    metadata
      .filter((row) => row.kind === 'invoice')
      .map((row) => (row as { hasFollowUp?: boolean }).hasFollowUp),
  ).toContain(false);
});

// RG-07b: the account an invoice prints. Free text, frozen at finalization,
// printed under the due line. No IBAN check, no placeholder, no bank logic.
async function storedBank(scope: string, id: string) {
  return (
    await pool.query<{ bank_account: string | null }>(
      'SELECT bank_account FROM documents WHERE tenant_id=$1 AND id=$2',
      [scope, id],
    )
  ).rows[0]!;
}

const fictionalAccount =
  'Fiktive Bank\nIBAN DE00 0000 0000 0000 0000 00\nBIC TESTDEFFXXX';

test('a shared account is printed on offers and invoices, with no changes to finalized artifacts', async () => {
  const s = await scenario();
  const layouts = documentLayoutRepository(pool, s.scope, memoryStore());
  const old = (await layouts.get())!;
  const bankAccount = 'Shared Fictional Bank\nIBAN DE00 1234';
  const layout = await layouts.save(
    s.actor,
    { ...old, fontFamily: 'sans', bankAccount },
    old.version,
  );
  expect(layout.bankAccount).toBe(bankAccount);
  const chain = await invoiceDraft(s);
  for (const html of s.rendered)
    expect(html).toContain(
      '<div>Shared Fictional Bank<br>IBAN DE00 1234</div>',
    );
  const invoice = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, {
      bankAccount: 'Legacy Fictional Bank',
    }),
  );
  expect(invoice.bankAccount).toBe('Legacy Fictional Bank');
  const finalized = await s.repo.finalize(s.actor, invoice.id);
  const printed = s.rendered.at(-1)!;
  expect(printed).toContain(
    '<div>Shared Fictional Bank<br>IBAN DE00 1234</div>',
  );
  expect(printed).not.toContain('Legacy Fictional Bank');
  await expect(
    layouts.save(
      s.actor,
      { ...layout, fontFamily: 'sans', bankAccount: 'F'.repeat(49) },
      layout.version,
    ),
  ).rejects.toMatchObject({ reason: 'invalid_bank_account' });
  const cleared = await layouts.save(
    s.actor,
    { ...layout, fontFamily: 'sans', bankAccount: '' },
    layout.version,
  );
  expect(cleared.bankAccount).toBe('');
  expect((await s.repo.get(finalized.id))?.pdfHash).toBe(finalized.pdfHash);
  expect(s.rendered.at(-1)).toBe(printed);
});

test('an invoice draft keeps a multiline bank account and prints it once finalized', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // Nothing is invented for a document nobody typed an account on.
  expect((await storedBank(s.scope, chain.invoice.id)).bank_account).toBeNull();

  const saved = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, {
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
      bankAccount: fictionalAccount,
    }),
  );
  expect(saved.bankAccount).toBe(fictionalAccount);
  expect((await storedBank(s.scope, chain.invoice.id)).bank_account).toBe(
    fictionalAccount,
  );
  // The preview prints what the finalization would print: the text word for
  // word, every line break as a `<br>`, right under the due line.
  await s.repo.preview(chain.invoice.id);
  const previewHtml = s.rendered.at(-1)!;
  expect(previewHtml).toContain(
    'Bankverbindung: Fiktive Bank<br>IBAN DE00 0000 0000 0000 0000 00<br>BIC TESTDEFFXXX',
  );
  expect(previewHtml.indexOf('Zahlungsziel')).toBeLessThan(
    previewHtml.indexOf('Bankverbindung'),
  );

  const finalized = await s.repo.finalize(s.actor, chain.invoice.id);
  expect(finalized.state).toBe('final');
  // The stored text is the printed text: finalization neither reformats nor
  // clears it, and there is no freeze column to drift from it.
  expect((await storedBank(s.scope, chain.invoice.id)).bank_account).toBe(
    fictionalAccount,
  );
  expect((await s.repo.get(chain.invoice.id))!.bankAccount).toBe(
    fictionalAccount,
  );
  const printed = s.rendered.at(-1)!;
  expect(printed).toContain(
    'Bankverbindung: Fiktive Bank<br>IBAN DE00 0000 0000 0000 0000 00<br>BIC TESTDEFFXXX',
  );
  expect(printed).toContain('Zahlungsziel: 14 Tage');
});

test('the bank account can be changed and cleared while the document is a draft', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, { bankAccount: 'Fiktive Bank' }),
    );
  expect(saved.version).toBe(2);
  const changed = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(saved.version, { bankAccount: 'Andere Bank\nIBAN DE11 1' }),
  );
  expect(changed.bankAccount).toBe('Andere Bank\nIBAN DE11 1');
  expect(changed.version).toBe(3);
  // `null` is how an operator clears it, and a blank text means the same.
  for (const cleared of [null, '', '   ', '\n\n']) {
    const current = await s.repo.get(chain.invoice.id);
    const emptied = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(current!.version, {
        bankAccount: cleared as string | null,
      }),
    );
    expect(emptied.bankAccount, String(cleared)).toBeNull();
    expect(
      (await storedBank(s.scope, chain.invoice.id)).bank_account,
      String(cleared),
    ).toBeNull();
  }
  // A document without an account prints no line at all.
  await s.repo.finalize(s.actor, chain.invoice.id);
  expect(s.rendered.at(-1)).not.toContain('Bankverbindung');
});

test('a bank account is refused on an offer and accepted on an advance and a correction', async () => {
  const s = await scenario(),
    offer = await s.repo.createDraft(s.actor, {
      templateId: s.templateId,
      eventId: s.eventId,
      contactId: s.contactId,
    });
  // An offer has no account to print, so the field is refused, never dropped -
  // and the refusal leaves the draft exactly as it was.
  await expect(
    s.repo.updateDraftContent(
      s.actor,
      offer.id,
      draftContent(offer.version, { bankAccount: 'Fiktive Bank' }),
    ),
  ).rejects.toMatchObject({ reason: 'invalid_content' });
  expect((await s.repo.get(offer.id))!.bankAccount).toBeNull();
  expect((await s.repo.get(offer.id))!.version).toBe(1);
  // The database repeats the rule, so no other write path can invent it.
  expect(
    await sqlState(
      'UPDATE documents SET bank_account=$3 WHERE tenant_id=$1 AND id=$2',
      [s.scope, offer.id, 'Fiktive Bank'],
    ),
  ).toBe('23514');

  const chain = await invoiceDraft(s),
    deposit = await s.repo.createDepositInvoice(
      s.actor,
      chain.confirmation.id,
      chain.confirmation.version,
    ),
    depositSaved = await s.repo.updateDraftContent(
      s.actor,
      deposit.id,
      draftContent(deposit.version, { bankAccount: fictionalAccount }),
    );
  expect(depositSaved).toMatchObject({
    kind: 'deposit_invoice',
    bankAccount: fictionalAccount,
  });

  const invoiceFinal = await s.repo.finalize(s.actor, chain.invoice.id),
    correction = await s.repo.createCorrection(
      s.actor,
      invoiceFinal.id,
      invoiceFinal.version,
      'credit',
    ),
    correctionSaved = await s.repo.updateDraftContent(
      s.actor,
      correction.id,
      draftContent(correction.version, { bankAccount: fictionalAccount }),
    );
  expect(correctionSaved).toMatchObject({
    kind: 'correction',
    bankAccount: fictionalAccount,
  });
});

test('the bank account is bounded by 500 characters', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // The upper bound itself is legal, umlauts and the euro sign included: the
  // domain and PostgreSQL both count characters, not bytes.
  const longest = ('ä'.repeat(250) + '€'.repeat(250)).slice(0, 500),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, { bankAccount: longest }),
    );
  expect(saved.bankAccount).toBe(longest);
  expect(saved.bankAccount!.length).toBe(500);
  // One character more is a typing mistake, and the draft keeps what it had.
  await expect(
    s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(saved.version, { bankAccount: 'a'.repeat(501) }),
    ),
  ).rejects.toMatchObject({ reason: 'invalid_content' });
  expect((await s.repo.get(chain.invoice.id))!.bankAccount).toBe(longest);
  // The database refuses the same value for every other write path.
  expect(
    await sqlState(
      'UPDATE documents SET bank_account=$3 WHERE tenant_id=$1 AND id=$2',
      [s.scope, chain.invoice.id, 'a'.repeat(501)],
    ),
  ).toBe('23514');
});

test('a bank account is a trimmed, control-free text with real line breaks', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  const trimmed = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, {
      bankAccount: '  Fiktive Bank \n IBAN DE00  ',
    }),
  );
  expect(trimmed.bankAccount).toBe('Fiktive Bank \n IBAN DE00');
  // A pasted Windows block keeps its two lines instead of its dialect.
  const pasted = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(trimmed.version, { bankAccount: 'Zeile1\r\nZeile2' }),
  );
  expect(pasted.bankAccount).toBe('Zeile1\nZeile2');
  // Every other control character is refused, the line break is not.
  for (const refused of ['a\tb', 'a\u0001b', 'a\u007fb', 'a\u009fb']) {
    await expect(
      s.repo.updateDraftContent(
        s.actor,
        chain.invoice.id,
        draftContent(pasted.version, { bankAccount: refused }),
      ),
      JSON.stringify(refused),
    ).rejects.toMatchObject({ reason: 'invalid_content' });
  }
  expect((await s.repo.get(chain.invoice.id))!.bankAccount).toBe(
    'Zeile1\nZeile2',
  );
});

test('only the invoice family may carry a bank account in the database', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  // Bounded, trimmed and control-free are database rules too, not only domain
  // rules: a blank or untrimmed text and a smuggled tab are refused.
  for (const refused of ['', '   ', ' Fiktive Bank ', 'a\tb', 'a\u0001b']) {
    expect(
      await sqlState(
        'UPDATE documents SET bank_account=$3 WHERE tenant_id=$1 AND id=$2',
        [s.scope, chain.invoice.id, refused],
      ),
      JSON.stringify(refused),
    ).toBe('23514');
  }
  // The line break is the one control character a printed block may carry.
  expect(
    await sqlState(
      'UPDATE documents SET bank_account=$3 WHERE tenant_id=$1 AND id=$2',
      [s.scope, chain.invoice.id, 'Zeile1\nZeile2'],
    ),
  ).toBe('accepted');
  expect((await storedBank(s.scope, chain.invoice.id)).bank_account).toBe(
    'Zeile1\nZeile2',
  );
});

test('a finalized invoice keeps its bank account and refuses every later write', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, { bankAccount: fictionalAccount }),
    ),
    finalized = await s.repo.finalize(s.actor, chain.invoice.id);
  expect(finalized.bankAccount).toBe(fictionalAccount);
  // Frozen means frozen: the draft path is the only write path, and it is
  // closed after the document is final.
  await expect(
    s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(finalized.version, { bankAccount: 'Andere Bank' }),
    ),
  ).rejects.toMatchObject({ reason: 'invalid_state' });
  await expect(
    s.repo.finalize(s.actor, chain.invoice.id),
  ).rejects.toMatchObject({ reason: 'invalid_state' });
  expect((await storedBank(s.scope, chain.invoice.id)).bank_account).toBe(
    fictionalAccount,
  );
  expect(saved.version).toBe(2);
});

test('documents without a bank account keep their exact bytes', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    finalized = await s.repo.finalize(s.actor, chain.invoice.id);
  // The same DOC-PDF-HEADING-01 documents also have no bank account.
  expect([
    chain.offer.snapshotHash,
    chain.confirmation.snapshotHash,
    finalized.snapshotHash,
  ]).toEqual([
    '9b17525b91922b4ad9c321e560fa8ac95a8246d04717f2689039a5534d01a700',
    'b5cca94918f405889bbdfda02ef815c9e89d2bed50c2d4fa9e9f5669d0d69382',
    '584db0b4a37c92789142984c6915a2640e53c0cb79c97f2b0ffde2584afb9efd',
  ]);
  for (const html of s.rendered) expect(html).not.toContain('Bankverbindung');
});

test('another tenant neither reads nor changes the bank account', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, { bankAccount: fictionalAccount }),
    ),
    other = await scenario();
  // A foreign id is not found, never a leak of another tenant's account.
  expect(await other.repo.get(chain.invoice.id)).toBeNull();
  await expect(
    other.repo.updateDraftContent(
      other.actor,
      chain.invoice.id,
      draftContent(1, { bankAccount: 'Fremde Bank' }),
    ),
  ).rejects.toMatchObject({ reason: 'not_found' });
  expect((await storedBank(s.scope, chain.invoice.id)).bank_account).toBe(
    fictionalAccount,
  );
  expect(saved.version).toBe(2);
  // The foreign projection answers its own rows only - none of them carry the
  // account this tenant typed.
  const foreign = (await other.repo.list({
    include: 'offer',
  })) as DocumentOfferRow[];
  expect(foreign.map((row) => row.id)).not.toContain(chain.invoice.id);
  for (const row of foreign) expect(row.bankAccount).not.toBe(fictionalAccount);
});

test('the opt-in projection carries the bank account for every row', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    saved = await s.repo.updateDraftContent(
      s.actor,
      chain.invoice.id,
      draftContent(chain.invoice.version, { bankAccount: fictionalAccount }),
    );
  expect(saved.bankAccount).toBe(fictionalAccount);
  const rows = (await s.repo.list({
      include: 'offer',
    })) as DocumentOfferRow[],
    invoiceRow = rows.find((row) => row.id === chain.invoice.id)!,
    offerRow = rows.find((row) => row.id === chain.offer.id)!,
    confirmationRow = rows.find((row) => row.id === chain.confirmation.id)!;
  expect(invoiceRow.bankAccount).toBe(fictionalAccount);
  // Outside the invoice family the key is present and empty: no reader has to
  // guess a shape.
  expect(offerRow.bankAccount).toBeNull();
  expect(confirmationRow.bankAccount).toBeNull();
  // The metadata projection stays exactly as narrow as it was.
  const metadata = await s.repo.list({ include: 'metadata' });
  expect(Object.keys(metadata[0]!).sort()).not.toContain('bankAccount');
});

test('the HTTP draft route accepts the bank account and answers it on read', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    config = {
      origin: site,
      tenantId: s.scope,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    app = createHealthServer(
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
  await registerAuth(
    app,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerDocumentRoutes(app, pool, s.scope, {
    origin: site,
    store: memoryStore(),
    now: () => s.at,
    render: async (html: string) => {
      s.rendered.push(html);
      return Buffer.from('%PDF-1.4 synthetic ' + html.length);
    },
  });
  const cookies = { '__Host-ak-session': 'dates-' + s.scope },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:dates-' + s.scope),
    };
  try {
    const saved = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(chain.invoice.version, {
        bankAccount: fictionalAccount,
      }),
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ bankAccount: fictionalAccount });
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/documents/' + chain.invoice.id,
      cookies,
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toMatchObject({ bankAccount: fictionalAccount });
    // A body without the field leaves it untouched: an older client must not
    // wipe an account it never knew about.
    const untouched = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(saved.json().version),
    });
    expect(untouched.statusCode).toBe(200);
    expect(untouched.json()).toMatchObject({ bankAccount: fictionalAccount });
    // The bound is the route's own contract, so an oversized text is a 400
    // before the domain is asked.
    const tooLong = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(untouched.json().version, {
        bankAccount: 'a'.repeat(501),
      }),
    });
    expect(tooLong.statusCode).toBe(400);
    // An explicit null clears it.
    const nulled = await app.inject({
      method: 'PUT',
      url: '/api/v1/documents/' + chain.invoice.id + '/draft',
      cookies,
      headers,
      payload: draftContent(untouched.json().version, { bankAccount: null }),
    });
    expect(nulled.statusCode).toBe(200);
    expect(nulled.json()).toMatchObject({ bankAccount: null });
    expect(
      (await storedBank(s.scope, chain.invoice.id)).bank_account,
    ).toBeNull();
  } finally {
    await app.close();
  }
});

test('the account column opens no second write path for a document', async () => {
  const s = await scenario();
  // A correction that names an account still has to name a real source: the new
  // column widens no invariant of the row it lives on.
  expect(
    await sqlState(
      `INSERT INTO documents (tenant_id,id,kind,template_id,contact_id,issued_at,
        source_document_id,correction_direction,bank_account)
       VALUES ($1,$2,'correction',$3,$4,$5,$6,'credit','Fiktive Bank')`,
      [
        s.scope,
        randomUUID(),
        s.templateId,
        s.contactId,
        issueDay,
        randomUUID(),
      ],
    ),
  ).toBe('23503');
});

// FR-01: Bookitup's central "Fristen". New offers take the offer validity, new
// invoices and deposit invoices the payment term; existing documents and the
// draft editor keep their own values.
test('central deadlines seed new offers and invoices, versioned per tenant', async () => {
  const s = await scenario(),
    other = await scenario(),
    deadlines = documentDeadlineRepository(pool, s.scope);
  // No row: the former behaviour - 14 days, no payment term.
  expect(await deadlines.get()).toEqual({
    offerValidityDays: 14,
    invoicePaymentTermDays: null,
    version: 0,
  });
  const before = await invoiceDraft(s);
  expect(before.invoice.paymentTermDays).toBeNull();

  await expect(
    deadlines.save(s.actor, { offerValidityDays: 30 }, 1),
  ).rejects.toMatchObject({ reason: 'conflict' });
  await expect(
    deadlines.save(s.actor, { offerValidityDays: 366 }, 0),
  ).rejects.toMatchObject({ reason: 'invalid_days' });
  await expect(
    deadlines.save(s.actor, { invoicePaymentTermDays: -1 }, 0),
  ).rejects.toMatchObject({ reason: 'invalid_days' });
  await expect(
    deadlines.save(s.actor, { offerValidityDays: 1.5 }, 0),
  ).rejects.toMatchObject({ reason: 'invalid_days' });
  const saved = await deadlines.save(
    s.actor,
    { offerValidityDays: 30, invoicePaymentTermDays: 10 },
    0,
  );
  expect(saved).toEqual({
    offerValidityDays: 30,
    invoicePaymentTermDays: 10,
    version: 1,
  });
  // A partial save keeps the other value.
  expect(await deadlines.save(s.actor, { offerValidityDays: 0 }, 1)).toEqual({
    offerValidityDays: 0,
    invoicePaymentTermDays: 10,
    version: 2,
  });
  await deadlines.save(s.actor, { offerValidityDays: 30 }, 2);
  // Tenant isolation: the other tenant still has the defaults.
  expect(await documentDeadlineRepository(pool, other.scope).get()).toEqual({
    offerValidityDays: 14,
    invoicePaymentTermDays: null,
    version: 0,
  });

  const offer = await s.repo.createDraft(s.actor, {
      templateId: s.templateId,
      eventId: s.eventId,
      contactId: s.contactId,
    }),
    blankOffer = await s.repo.createBlankOffer(s.actor, {
      eventId: s.eventId,
      contactId: s.contactId,
    }),
    blankInvoice = await s.repo.createBlankInvoice(s.actor, {
      eventId: s.eventId,
      contactId: s.contactId,
      requestId: randomUUID(),
    });
  // The template still stores 14, the central 30 wins for a new offer.
  expect(offer.validityDays).toBe(30);
  expect(blankOffer.validityDays).toBe(30);
  expect(blankInvoice.paymentTermDays).toBe(10);
  const after = await invoiceDraft(s),
    deposit = await s.repo.createDepositInvoice(
      s.actor,
      after.confirmation.id,
      after.confirmation.version,
    );
  expect(after.offer.validityDays).toBe(30);
  expect(after.invoice.paymentTermDays).toBe(10);
  expect(deposit.paymentTermDays).toBe(10);
  // Existing documents keep what they had, and a draft can still deviate.
  expect((await s.repo.get(before.invoice.id))!.paymentTermDays).toBeNull();
  const own = await s.repo.updateDraftContent(
    s.actor,
    after.invoice.id,
    draftContent(after.invoice.version, { paymentTermDays: 3 }),
  );
  expect(own.paymentTermDays).toBe(3);
  // An empty term saved centrally leaves new invoices without one again.
  await deadlines.save(s.actor, { invoicePaymentTermDays: null }, 3);
  expect(
    (
      await s.repo.createBlankInvoice(s.actor, {
        eventId: s.eventId,
        contactId: s.contactId,
        requestId: randomUUID(),
      })
    ).paymentTermDays,
  ).toBeNull();
  // The database repeats the bounds for direct writers.
  expect(
    await sqlState(
      'UPDATE document_deadlines SET offer_validity_days=366 WHERE tenant_id=$1',
      [s.scope],
    ),
  ).toBe('23514');
  expect(
    await sqlState(
      'UPDATE document_deadlines SET invoice_payment_term_days=-1 WHERE tenant_id=$1',
      [s.scope],
    ),
  ).toBe('23514');
});

test('the deadline routes read defaults, save with the version and refuse bad input', async () => {
  const s = await scenario(),
    config = {
      origin: site,
      tenantId: s.scope,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    app = createHealthServer(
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
  await registerAuth(
    app,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerDocumentDeadlineRoutes(app, pool, s.scope);
  const cookies = { '__Host-ak-session': 'dates-' + s.scope },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:dates-' + s.scope),
    },
    put = (payload: unknown) =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/document-deadlines',
        cookies,
        headers,
        payload: payload as Record<string, unknown>,
      });
  try {
    const anonymous = await app.inject({
      method: 'GET',
      url: '/api/v1/document-deadlines',
    });
    expect(anonymous.statusCode).toBe(401);
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/document-deadlines',
      cookies,
    });
    expect(read.json()).toEqual({
      offerValidityDays: 14,
      invoicePaymentTermDays: null,
      version: 0,
    });
    const saved = await put({
      offerValidityDays: 21,
      invoicePaymentTermDays: 7,
      version: 0,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({
      offerValidityDays: 21,
      invoicePaymentTermDays: 7,
      version: 1,
    });
    expect((await put({ offerValidityDays: 10, version: 0 })).statusCode).toBe(
      409,
    );
    expect((await put({ offerValidityDays: 400, version: 1 })).statusCode).toBe(
      400,
    );
    expect(
      (await put({ invoicePaymentTermDays: 'zehn', version: 1 })).statusCode,
    ).toBe(400);
    expect((await put({ offerValidityDays: 10 })).statusCode).toBe(400);
    const cleared = await put({ invoicePaymentTermDays: null, version: 1 });
    expect(cleared.json()).toEqual({
      offerValidityDays: 21,
      invoicePaymentTermDays: null,
      version: 2,
    });
    const noCsrf = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-deadlines',
      cookies,
      headers: { origin: config.origin },
      payload: { offerValidityDays: 5, version: 2 },
    });
    expect(noCsrf.statusCode).toBe(403);
  } finally {
    await app.close();
  }
});

// VA-02: Bookitup's Mahnung, Lieferschein and Packliste in the event file.
test('reminder, delivery note and packing list drafts are created, edited and finalized', async () => {
  const s = await scenario();
  const kinds = ['reminder', 'delivery_note', 'packing_list'] as const;
  for (const [kind, pattern] of [
    ['reminder', 'MA-{SEQ}'],
    ['delivery_note', 'LS-{SEQ}'],
    ['packing_list', 'PL-{SEQ}'],
  ] as const)
    await documentNumberRepository(pool, s.scope).save(s.actor, kind, {
      pattern,
      minLength: 2,
      nextValue: 1,
    });
  for (const kind of kinds) {
    const template = await documentTemplateRepository(pool, s.scope).save(
      s.actor,
      {
        kind,
        name: 'Fictional ' + kind,
        subject: 'Fiktiv für {{contact}}',
        introText: 'Fiktive Einleitung',
        outroText: 'Fiktiver Schluss',
        validityDays: 14,
        state: 'active',
        positions: [
          {
            productId: null,
            description: 'Fictional photo box',
            quantity: 2,
            unit: 'Stück',
            unitPriceMinor: 24900,
            taxBasisPoints: 1900,
            discountBasisPoints: 0,
          },
        ],
      },
    );
    const draft = await s.repo.createDraft(s.actor, {
      templateId: template.id,
      eventId: s.eventId,
      contactId: s.contactId,
    });
    expect(draft).toMatchObject({ kind, state: 'draft', number: null });
    const priced = kind === 'reminder';
    expect(draft.grossMinor).toBe(priced ? 49800 : 0);
    const line = {
      productId: null,
      description: 'Fictional photo box',
      quantity: 3,
      unit: 'Stück',
      unitPriceMinor: 10000,
      taxBasisPoints: 1900,
      discountBasisPoints: 500,
      priceBasis: 'net' as const,
    };
    if (!priced)
      await expect(
        s.repo.updateDraftContent(
          s.actor,
          draft.id,
          draftContent(draft.version, {
            totalDiscountKind: 'amount',
            totalDiscountValue: 100,
          }),
        ),
      ).rejects.toMatchObject({ reason: 'invalid_content' });
    const edited = await s.repo.updateDraftContent(
      s.actor,
      draft.id,
      draftContent(draft.version, { lines: [line] }),
    );
    // A quantity-only kind drops every sent price; a reminder keeps them.
    expect(edited.lines[0]).toMatchObject(
      priced
        ? { unitPriceMinor: 10000, taxBasisPoints: 1900 }
        : {
            quantity: 3,
            unitPriceMinor: 0,
            taxBasisPoints: 0,
            discountBasisPoints: 0,
            priceBasis: 'gross',
          },
    );
    expect(edited.grossMinor).toBe(priced ? 33915 : 0);
    // Invoice fields stay refused on these kinds.
    await expect(
      s.repo.updateDraftContent(
        s.actor,
        draft.id,
        draftContent(edited.version, { paymentTermDays: 10 }),
      ),
    ).rejects.toMatchObject({ reason: 'invalid_content' });
    const rendered = s.rendered.length;
    const final = await s.repo.finalize(s.actor, draft.id, edited.version);
    expect(final.state).toBe('final');
    expect(final.number).toBe(
      { reminder: 'MA-01', delivery_note: 'LS-01', packing_list: 'PL-01' }[
        kind
      ],
    );
    const html = s.rendered.slice(rendered).join('\n');
    expect(html).toContain(
      {
        reminder: 'Mahnung',
        delivery_note: 'Lieferschein',
        packing_list: 'Packliste',
      }[kind] + ' Nr. ',
    );
    if (priced) expect(html).toContain('<th>Einzelpreis</th>');
    else {
      expect(html).toContain('<table class="positions quantities">');
      expect(html).not.toContain('<th>Einzelpreis</th>');
    }
    expect((await storedDates(s.scope, draft.id)).due_date).toBeNull();
  }
});

test('a chosen document date dates the paper and its deadlines, not the number', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s);
  expect(chain.invoice.documentDate).toBeNull();
  for (const bad of ['2030-02-30', 'gestern', '01.10.2030'])
    await expect(
      s.repo.updateDraftContent(
        s.actor,
        chain.invoice.id,
        draftContent(chain.invoice.version, { documentDate: bad }),
      ),
    ).rejects.toMatchObject({ reason: 'invalid_content' });
  const saved = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(chain.invoice.version, {
      documentDate: '2030-10-01',
      paymentTermDays: 14,
    }),
  );
  expect(saved.documentDate).toBe('2030-10-01');
  await s.repo.preview(chain.invoice.id);
  expect(s.rendered.at(-1)).toContain('Datum 01.10.2030');
  // Omitted keeps it, null clears it.
  const kept = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(saved.version),
  );
  expect(kept.documentDate).toBe('2030-10-01');
  const cleared = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(kept.version, { documentDate: null }),
  );
  expect(cleared.documentDate).toBeNull();
  await s.repo.preview(chain.invoice.id);
  expect(s.rendered.at(-1)).toContain('Datum 27.10.2030');
  const again = await s.repo.updateDraftContent(
    s.actor,
    chain.invoice.id,
    draftContent(cleared.version, { documentDate: '2030-10-01' }),
  );

  const finalized = await s.repo.finalize(
    s.actor,
    chain.invoice.id,
    again.version,
  );
  expect(finalized.number).toMatch(/^RE-2030-/);
  // Noon of the chosen Berlin day, so no zone moves the printed day.
  expect(finalized.issuedAt.toISOString()).toBe('2030-10-01T10:00:00.000Z');
  expect((await storedDates(s.scope, chain.invoice.id)).due_date).toBe(
    '2030-10-15',
  );
  expect(s.rendered.at(-1)).toContain('Datum 01.10.2030');
  expect(s.rendered.at(-1)).toContain('fällig 15.10.2030');
});

test('an offer may be dated ahead and its validity counts from that day', async () => {
  const s = await scenario(),
    offer = await s.repo.createDraft(s.actor, {
      templateId: s.templateId,
      eventId: s.eventId,
      contactId: s.contactId,
    }),
    saved = await s.repo.updateDraftContent(
      s.actor,
      offer.id,
      draftContent(offer.version, { documentDate: '2030-11-20' }),
    );
  await s.repo.finalize(s.actor, offer.id, saved.version);
  expect(s.rendered.at(-1)).toContain('Datum 20.11.2030');
  expect(s.rendered.at(-1)).toContain('Gültig bis 04.12.2030');
});

test('a same-number revision keeps the date of the invoice it amends', async () => {
  const s = await scenario(),
    chain = await invoiceDraft(s),
    finalized = await s.repo.finalize(
      s.actor,
      chain.invoice.id,
      chain.invoice.version,
    ),
    revision = await s.repo.createSameNumberRevision(
      s.actor,
      finalized.id,
      finalized.version,
    );
  await expect(
    s.repo.updateDraftContent(
      s.actor,
      revision.id,
      draftContent(revision.version, { documentDate: '2030-10-01' }),
    ),
  ).rejects.toMatchObject({ reason: 'invalid_content' });
});
