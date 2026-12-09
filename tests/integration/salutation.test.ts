import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import { registerContactRoutes } from '../../packages/core/src/contacts.js';
import { registerAddressFormRoutes } from '../../packages/core/src/address-form.js';
import { mailRepository } from '../../packages/core/src/mail.js';
import {
  registerSalutationRoutes,
  salutationRepository,
} from '../../packages/core/src/salutation.js';

// SAL-01: synthetic tenant, synthetic contacts (@example.invalid).
const tenantId = randomUUID(),
  email = 'salutation.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
// SAL-02: a fake genderize.io; nothing leaves the test.
const lookups: string[] = [];
const answers: Record<
  string,
  { gender: 'female' | 'male' | null; probability: number; count: number }
> = {
  erika: { gender: 'female', probability: 0.99, count: 5000 },
  kai: { gender: 'male', probability: 0.95, count: 800 },
  kim: { gender: 'female', probability: 0.6, count: 900 },
  rarus: { gender: 'male', probability: 1, count: 3 },
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  actorId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(
    pool,
    tenantId,
    email,
    'Fictional salutation business',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.salutation.owner',
    () => password,
  );
  actorId = (
    await pool.query<{ user_id: string }>(
      'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1',
      [tenantId],
    )
  ).rows[0]!.user_id;
  app = Fastify();
  await registerAuth(app, pool, config);
  registerSalutationRoutes(app, pool, tenantId, async (name) => {
    lookups.push(name);
    const answer = answers[name];
    if (!answer) throw new Error('offline');
    return answer;
  });
  registerContactRoutes(app, pool, tenantId);
  registerAddressFormRoutes(app, pool, tenantId);
}, 120000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});

async function signedIn() {
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.salutation.owner', password },
  });
  const cookie = login.cookies[0]!,
    headers = {
      cookie: `${cookie.name}=${cookie.value}`,
      origin: config.origin,
    };
  const csrf = {
    'x-csrf-token': (await app.inject({ url: '/auth/me', headers })).json()
      .csrfToken,
  };
  return { headers, csrf };
}

test('the settings start with defaults, save with versions and refuse empty text', async () => {
  const { headers, csrf } = await signedIn();
  expect(
    (await app.inject({ url: '/api/v1/settings/salutation' })).statusCode,
  ).toBe(401);
  const initial = await app.inject({
    url: '/api/v1/settings/salutation',
    headers,
  });
  expect(initial.json()).toEqual({
    greetingFormal: 'Hallo',
    greetingInformal: 'Hallo',
    closingFormal: 'Mit freundlichen Grüßen',
    closingInformal: 'Viele Grüße',
    suggestSalutation: true,
    version: 0,
  });
  const put = (payload: Record<string, unknown>) =>
    app.inject({
      method: 'PUT',
      url: '/api/v1/settings/salutation',
      headers: { ...headers, ...csrf },
      payload,
    });
  const input = {
    greetingFormal: '  Guten   Tag ',
    greetingInformal: 'Liebe/r',
    closingFormal: 'Mit freundlichen Grüßen \r\n Ihr Kai Fiktiv',
    closingInformal: 'Viele Grüße\n\n\n\nDein Kai',
  };
  const saved = await put({ ...input, version: 0 });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual({
    greetingFormal: 'Guten Tag',
    greetingInformal: 'Liebe/r',
    closingFormal: 'Mit freundlichen Grüßen\nIhr Kai Fiktiv',
    closingInformal: 'Viele Grüße\n\nDein Kai',
    suggestSalutation: true,
    version: 1,
  });
  // A second "first save" and a stale version are conflicts.
  expect((await put({ ...input, version: 0 })).statusCode).toBe(409);
  expect((await put({ ...input, version: 7 })).statusCode).toBe(409);
  expect(
    (await put({ ...input, greetingFormal: '   ', version: 1 })).statusCode,
  ).toBe(400);
  expect(
    (await put({ ...input, closingInformal: 'x'.repeat(301), version: 1 }))
      .statusCode,
  ).toBe(400);
  const updated = await put({ ...input, greetingFormal: 'Hallo', version: 1 });
  expect(updated.json()).toMatchObject({ greetingFormal: 'Hallo', version: 2 });
  const audit = await pool.query(
    "SELECT count(*)::int AS n FROM audit_events WHERE tenant_id=$1 AND action='mail.salutation_saved'",
    [tenantId],
  );
  expect(audit.rows[0].n).toBe(2);
  // Only an administrator of the tenant reads or writes the words.
  await expect(
    salutationRepository(pool, tenantId).get(randomUUID()),
  ).rejects.toThrow();
  await expect(
    salutationRepository(pool, tenantId).save(randomUUID(), {
      ...input,
      version: 2,
    }),
  ).rejects.toThrow();
  expect(await salutationRepository(pool, tenantId).get(actorId)).toMatchObject(
    { version: 2 },
  );
});

test('contacts store Anrede, Ansprache and an own greeting line', async () => {
  const { headers, csrf } = await signedIn();
  const base = {
    kind: 'private',
    name: 'Kai Fiktiv',
    firstName: 'Kai',
    contactPerson: '',
    street: '',
    postalCode: '',
    city: '',
    country: 'DE',
    email: 'kai.fiktiv@example.invalid',
    phone: '',
    mobile: '',
    state: 'active',
  };
  // An old client without the fields gets the defaults.
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/contacts',
    headers: { ...headers, ...csrf },
    payload: base,
  });
  expect(created.statusCode).toBe(201);
  expect(created.json()).toMatchObject({
    salutation: '',
    addressForm: 'formal',
    greeting: '',
  });
  const id = created.json().id as string;
  const updated = await app.inject({
    method: 'PUT',
    url: '/api/v1/contacts/' + id,
    headers: { ...headers, ...csrf },
    payload: {
      ...base,
      salutation: 'mr',
      addressForm: 'informal',
      greeting: '  Moin   Kai ',
      version: 1,
    },
  });
  expect(updated.json()).toMatchObject({
    salutation: 'mr',
    addressForm: 'informal',
    greeting: 'Moin Kai',
    version: 2,
  });
  // Omitting the fields keeps them.
  const kept = await app.inject({
    method: 'PUT',
    url: '/api/v1/contacts/' + id,
    headers: { ...headers, ...csrf },
    payload: { ...base, version: 2 },
  });
  expect(kept.json()).toMatchObject({
    salutation: 'mr',
    addressForm: 'informal',
    greeting: 'Moin Kai',
  });
  const invalid = await app.inject({
    method: 'PUT',
    url: '/api/v1/contacts/' + id,
    headers: { ...headers, ...csrf },
    payload: { ...base, salutation: 'divers', version: 3 },
  });
  expect(invalid.statusCode).toBe(400);
});

test('the first name suggests Frau or Herr only when clear, cached and switchable', async () => {
  const { headers, csrf } = await signedIn();
  const ask = async (firstName: string) =>
    (
      await app.inject({
        url:
          '/api/v1/salutation-suggestion?firstName=' +
          encodeURIComponent(firstName),
        headers,
      })
    ).json();
  expect(
    (
      await app.inject({
        url: '/api/v1/salutation-suggestion?firstName=Erika',
      })
    ).statusCode,
  ).toBe(401);
  lookups.length = 0;
  expect(await ask('Erika Maria')).toEqual({
    salutation: 'ms',
    probability: 0.99,
    unavailable: false,
    enabled: true,
  });
  expect(await ask('kai')).toMatchObject({
    salutation: 'mr',
    probability: 0.95,
  });
  // Unclear or rare names suggest nothing; nameless input asks nobody.
  expect(await ask('Kim')).toMatchObject({
    salutation: null,
    probability: null,
  });
  expect(await ask('Rarus')).toMatchObject({ salutation: null });
  expect(await ask('  ')).toMatchObject({
    salutation: null,
    unavailable: false,
  });
  // A failed lookup is "unavailable" and asked again next time.
  expect(await ask('Offline')).toMatchObject({
    salutation: null,
    unavailable: true,
  });
  expect(await ask('ERIKA')).toMatchObject({ salutation: 'ms' });
  expect(await ask('Offline')).toMatchObject({ unavailable: true });
  expect(lookups).toEqual([
    'erika',
    'kai',
    'kim',
    'rarus',
    'offline',
    'offline',
  ]);
  const cached = await pool.query(
    'SELECT name, gender FROM first_name_genders ORDER BY name',
  );
  expect(cached.rows).toEqual([
    { name: 'erika', gender: 'female' },
    { name: 'kai', gender: 'male' },
    { name: 'kim', gender: 'female' },
    { name: 'rarus', gender: 'male' },
  ]);
  // An expired entry is asked again.
  await pool.query(
    "UPDATE first_name_genders SET fetched_at = now() - interval '400 days' WHERE name='kai'",
  );
  await ask('Kai');
  expect(lookups.at(-1)).toBe('kai');
  // Switched off: nothing is asked; a write without the switch keeps it.
  const current = (
    await app.inject({ url: '/api/v1/settings/salutation', headers })
  ).json();
  const off = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/salutation',
    headers: { ...headers, ...csrf },
    payload: { ...current, suggestSalutation: false },
  });
  expect(off.json()).toMatchObject({ suggestSalutation: false });
  const withoutSwitch = off.json();
  delete withoutSwitch.suggestSalutation;
  const kept = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/salutation',
    headers: { ...headers, ...csrf },
    payload: withoutSwitch,
  });
  expect(kept.json()).toMatchObject({ suggestSalutation: false });
  lookups.length = 0;
  expect(await ask('Neu')).toEqual({
    salutation: null,
    probability: null,
    unavailable: false,
    enabled: false,
  });
  expect(lookups).toEqual([]);
});

// SAL-04: Du or Sie from sent mails, as suggestions to take over.
test('sent mails suggest the other address form and one click takes it over', async () => {
  const { headers, csrf } = await signedIn();
  const accountId = (
    await mailRepository(pool, tenantId, Buffer.alloc(32, 7)).saveAccount(
      actorId,
      {
        name: 'Fictional outbox',
        fromAddress: 'info@example.invalid',
        smtpHost: 'smtp.example.invalid',
        smtpPort: 587,
        imapHost: 'imap.example.invalid',
        imapPort: 993,
        username: 'info@example.invalid',
        secret: 'synthetic-secret',
      },
    )
  ).id;
  const contact = async (name: string, firstName: string, form = 'formal') => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO contacts (tenant_id,id,kind,name,first_name,contact_person,
         street,postal_code,city,country,email,phone,mobile,phone_key,
         mobile_key,state,address_form)
       VALUES ($1,$2,'private',$3,$4,'','','','','DE','','','','','','active',$5)`,
      [tenantId, id, name, firstName, form],
    );
    return id;
  };
  const mail = (contactId: string, text: string, state = 'sent', minutes = 0) =>
    pool.query(
      `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
         send_state,sent_at,contact_id,body_text)
       VALUES ($1,$2,$3,'out',$4,$5,
               CASE WHEN $5='sent' THEN now() - make_interval(mins => $7) END,
               $6,$8)`,
      [
        tenantId,
        randomUUID(),
        accountId,
        state === 'sent' ? 'sent' : 'drafts',
        state,
        contactId,
        minutes,
        text,
      ],
    );
  const du = await contact('Alex Beispiel', 'Alex');
  await mail(du, 'Hallo Alex,\nanbei das Angebot.', 'sent', 1);
  await mail(du, 'Hallo Alex,\nkurze Frage.', 'sent', 2);
  await mail(du, 'Hallo Herr Beispiel,\nalt.', 'sent', 3);
  const same = await contact('Kim Fiktiv', 'Kim');
  await mail(same, 'Hallo Herr Fiktiv,\nText.');
  const back = await contact('Eva Muster', 'Eva', 'informal');
  await mail(back, 'Sehr geehrte Frau Muster,\nText.');
  // Drafts and unclear mails never count; archived contacts are skipped.
  const draft = await contact('Uli Probe', 'Uli');
  await mail(draft, 'Hallo Uli,\nEntwurf.', 'none');
  const unclear = await contact('Pat Test', 'Pat');
  await mail(unclear, 'Guten Tag,\nDanke.');
  const archived = await contact('Ria Alt', 'Ria');
  await mail(archived, 'Hallo Ria,\nText.');
  await pool.query("UPDATE contacts SET state='archived' WHERE id=$1", [
    archived,
  ]);
  expect(
    (await app.inject({ url: '/api/v1/address-form-suggestions' })).statusCode,
  ).toBe(401);
  const found = await app.inject({
    url: '/api/v1/address-form-suggestions',
    headers,
  });
  expect(found.statusCode).toBe(200);
  expect(found.json()).toEqual({
    checked: 4,
    suggestions: [
      {
        contactId: du,
        name: 'Alex Beispiel',
        version: 1,
        current: 'formal',
        suggested: 'informal',
        mails: 2,
      },
      {
        contactId: back,
        name: 'Eva Muster',
        version: 1,
        current: 'informal',
        suggested: 'formal',
        mails: 1,
      },
    ],
  });
  const take = (id: string, payload: Record<string, unknown>) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/contacts/' + id + '/address-form',
      headers: { ...headers, ...csrf },
      payload,
    });
  const taken = await take(du, { addressForm: 'informal', version: 1 });
  expect(taken.json()).toEqual({ id: du, addressForm: 'informal', version: 2 });
  expect(
    (await take(du, { addressForm: 'formal', version: 1 })).statusCode,
  ).toBe(409);
  expect(
    (await take(randomUUID(), { addressForm: 'formal', version: 1 }))
      .statusCode,
  ).toBe(404);
  expect(
    (await take(du, { addressForm: 'casual', version: 2 })).statusCode,
  ).toBe(400);
  const audit = await pool.query(
    "SELECT count(*)::int AS n FROM audit_events WHERE tenant_id=$1 AND action='contact.updated' AND record_id=$2",
    [tenantId, du],
  );
  expect(audit.rows[0].n).toBe(1);
  const again = await app.inject({
    url: '/api/v1/address-form-suggestions',
    headers,
  });
  expect(
    again.json().suggestions.map((row: { contactId: string }) => row.contactId),
  ).toEqual([back]);
});
