import { expect, test, vi } from 'vitest';
import { registerAddressSuggestionRoute } from '../../packages/core/src/address-suggestions.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';

function server() {
  return createHealthServer(
    loadRuntimeConfig(
      {
        AK_DB_HOST: 'synthetic',
        AK_DB_NAME: 'synthetic',
        AK_DB_USER: 'synthetic',
        AK_DB_PASSWORD_FILE: 'synthetic',
        AK_LOG_LEVEL: 'silent',
      },
      () => 'synthetic-long-password',
    ),
    { database: async () => true, worker: async () => true },
  );
}
const place = (name: string, formatted = name + ', Beispielstadt') => ({
  name,
  formatted,
  street: 'Musterweg',
  postcode: '00000',
  city: 'Beispielstadt',
  country_code: 'de',
});
async function suggest(
  query: string,
  answer: (url: URL) => object[] | number,
  home?: () => Promise<string | null>,
  scope?: 'address',
) {
  const app = server();
  registerAddressSuggestionRoute(app, 'synthetic-key', home);
  const urls: URL[] = [];
  const upstream = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const url = input as URL;
      urls.push(url);
      const results = answer(url);
      return typeof results === 'number'
        ? new Response('{}', { status: results })
        : Response.json({ results });
    });
  try {
    const reply = await app.inject({
      method: 'POST',
      url: '/api/v1/address-suggestions',
      payload: { query, ...(scope && { scope }) },
    });
    return { status: reply.statusCode, body: reply.json(), urls };
  } finally {
    upstream.mockRestore();
    await app.close();
  }
}

test('named places lead and the own town ranks them', async () => {
  const { body, urls } = await suggest(
    'Fiktivschule',
    (url) =>
      url.pathname.endsWith('/search')
        ? [{ lon: 8.1, lat: 48.7 }]
        : url.searchParams.get('type') === 'amenity'
          ? [place('Fiktivschule')]
          : [place('Fiktivschule'), place('Fiktivschulstraße')],
    async () => '00000 Beispielstadt',
  );
  expect(body.map((item: { name: string }) => item.name)).toEqual([
    'Fiktivschule',
    'Fiktivschulstraße',
  ]);
  expect(urls.slice(1).map((url) => url.searchParams.get('bias'))).toEqual([
    'proximity:8.1,48.7|countrycode:de',
    'proximity:8.1,48.7|countrycode:de',
  ]);
});

test('a name nobody found is asked for once more in the own town', async () => {
  const { body, urls } = await suggest(
    'Fiktiv-Gymnasium',
    (url) => {
      const text = url.searchParams.get('text')!;
      if (text === '00000 Beispielstadt') return [{ lon: 8.1, lat: 48.7 }];
      if (text === 'Fiktiv-Gymnasium, 00000 Beispielstadt')
        return [place('Fiktiv-Gymnasium'), place('Andere Bäckerei')];
      return [];
    },
    async () => '00000 Beispielstadt',
  );
  expect(body.map((item: { name: string }) => item.name)).toEqual([
    'Fiktiv-Gymnasium',
  ]);
  expect(urls).toHaveLength(4);
});

test('one failed question keeps the other answer, two name the outage', async () => {
  const half = await suggest('Fiktivhalle', (url) =>
    url.searchParams.get('type') ? 500 : [place('Fiktivhalle')],
  );
  expect(half.body).toHaveLength(1);
  const none = await suggest('Fiktivhalle', () => 401);
  expect(none.status).toBe(502);
  expect(none.body).toEqual({ error: 'address_suggestions_unavailable' });
  const noHome = await suggest(
    'Fiktivhalle',
    () => [],
    async () => {
      throw new Error('synthetic');
    },
  );
  expect(noHome.body).toEqual([]);
});

test('unconfigured autocomplete leaves manual entry available without contacting a provider', async () => {
  const config = loadRuntimeConfig(
    {
      AK_DB_HOST: 'synthetic',
      AK_DB_NAME: 'synthetic',
      AK_DB_USER: 'synthetic',
      AK_DB_PASSWORD_FILE: 'synthetic',
      AK_LOG_LEVEL: 'silent',
    },
    () => 'synthetic-long-password',
  );
  const app = createHealthServer(config, {
    database: async () => true,
    worker: async () => true,
  });
  registerAddressSuggestionRoute(app);
  const upstream = vi.spyOn(globalThis, 'fetch');
  try {
    const reply = await app.inject({
      method: 'POST',
      url: '/api/v1/address-suggestions',
      payload: { query: 'Fiktiver Saal' },
    });
    expect(reply.statusCode).toBe(503);
    expect(reply.json()).toEqual({
      error: 'address_suggestions_not_configured',
    });
    expect(upstream).not.toHaveBeenCalled();
  } finally {
    upstream.mockRestore();
    await app.close();
  }
});

test('a street search asks once and returns addresses only', async () => {
  const { body, urls } = await suggest(
    'Musterweg 3',
    () => [
      place('', 'Musterweg 3, Beispielstadt'),
      { ...place('Musterdorf'), street: undefined },
    ],
    undefined,
    'address',
  );
  expect(body.map((item: { formatted: string }) => item.formatted)).toEqual([
    'Musterweg 3, Beispielstadt',
  ]);
  expect(urls).toHaveLength(1);
  expect(urls[0]!.searchParams.has('type')).toBe(false);
});
