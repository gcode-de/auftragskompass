import type { FastifyInstance } from 'fastify';

const fields = {
  formatted: 400,
  attribution: 240,
  name: 200,
  street: 200,
  postalCode: 20,
  city: 120,
  country: 2,
} as const;
const clean = (value: unknown, length: number) =>
  typeof value === 'string' ? value.trim().slice(0, length) : '';

type Provider = Record<string, unknown>;
class ProviderError extends Error {
  constructor(readonly status: number) {
    super('Address provider unavailable');
  }
}
const providerBase = 'https://api.geoapify.com/v1/geocode/';
const words = (value: string) =>
  value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export function registerAddressSuggestionRoute(
  app: FastifyInstance,
  key?: string,
  /** The own town ("12345 Beispielstadt"); places nearby come first. */
  home?: () => Promise<string | null>,
) {
  async function ask(path: string, params: Record<string, string>) {
    const url = new URL(providerBase + path);
    url.search = new URLSearchParams({
      format: 'json',
      lang: 'de',
      ...params,
      apiKey: key!,
    }).toString();
    const response = await fetch(url, {
      signal: AbortSignal.timeout(3000),
      redirect: 'error',
    });
    if (!response.ok) throw new ProviderError(response.status);
    const { results } = (await response.json()) as { results?: Provider[] };
    if (!Array.isArray(results)) throw new ProviderError(502);
    return results;
  }
  const located = new Map<string, string>();
  // The town's position never blocks a search: without it Germany counts.
  async function nearby() {
    try {
      const town = (await home?.())?.trim();
      if (!town) return { town: '', bias: 'countrycode:de' };
      if (!located.has(town)) {
        const [hit] = await ask('search', {
          text: town,
          filter: 'countrycode:de',
          limit: '1',
        });
        if (typeof hit?.lon !== 'number' || typeof hit.lat !== 'number')
          return { town, bias: 'countrycode:de' };
        located.set(town, `proximity:${hit.lon},${hit.lat}|countrycode:de`);
      }
      return { town, bias: located.get(town)! };
    } catch {
      return { town: '', bias: 'countrycode:de' };
    }
  }
  // Named places (schools, halls, companies) are asked for on their own;
  // the plain address search ranks streets and towns above them.
  async function lookUp(query: string, addressOnly: boolean) {
    const { town, bias } = await nearby();
    if (addressOnly)
      return (
        await ask('autocomplete', { text: query, limit: '6', bias })
      ).filter((item) => clean(item.street, fields.street));
    const answers = await Promise.allSettled([
      ask('autocomplete', { text: query, type: 'amenity', limit: '5', bias }),
      ask('autocomplete', { text: query, limit: '5', bias }),
    ]);
    const found = answers.flatMap((answer) =>
      answer.status === 'fulfilled' ? answer.value : [],
    );
    const failed = answers.find((answer) => answer.status === 'rejected');
    if (failed && !found.length) throw failed.reason;
    const wanted = words(query);
    const named = found.some((item) => {
      const name = words(clean(item.name, fields.name)).join(' ');
      return wanted.every((word) => name.includes(word));
    });
    if (named || !town || query.length < 5 || /\d/.test(query)) return found;
    const local = await ask('search', {
      text: `${query}, ${town}`,
      type: 'amenity',
      limit: '3',
      bias,
    }).catch(() => []);
    // Without a match by name the provider answers with any place in town.
    return [
      ...local.filter((item) => {
        const name = words(clean(item.name, fields.name)).join(' ');
        return wanted.some((word) => word.length > 3 && name.includes(word));
      }),
      ...found,
    ];
  }
  app.post<{ Body: { query: string; scope?: 'address' } }>(
    '/api/v1/address-suggestions',
    {
      bodyLimit: 2048,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['query'],
          properties: {
            query: { type: 'string', minLength: 3, maxLength: 200 },
            // CONTACT-ADDR-01: a street is looked up without place names.
            scope: { type: 'string', enum: ['address'] },
          },
        },
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              required: Object.keys(fields),
              properties: Object.fromEntries(
                Object.entries(fields).map(([name, maxLength]) => [
                  name,
                  { type: 'string', maxLength },
                ]),
              ),
            },
          },
        },
      },
    },
    async (request, reply) => {
      const query = request.body.query.trim();
      if (query.length < 3) return [];
      if (!key)
        return reply
          .code(503)
          .send({ error: 'address_suggestions_not_configured' });
      try {
        const seen = new Set<string>();
        return (await lookUp(query, request.body.scope === 'address'))
          .map((item) => ({
            formatted: clean(item.formatted, fields.formatted),
            attribution: [
              'Geoapify',
              clean(
                (item.datasource as { attribution?: unknown } | undefined)
                  ?.attribution,
                228,
              ) || '© OpenStreetMap-Mitwirkende',
            ].join(' · '),
            name: clean(item.name, fields.name),
            street: [
              clean(item.street, fields.street),
              clean(item.housenumber, 30),
            ]
              .join(' ')
              .trim()
              .slice(0, fields.street),
            postalCode: clean(item.postcode, fields.postalCode),
            city: clean(item.city, fields.city),
            country: clean(item.country_code, fields.country).toUpperCase(),
          }))
          .filter((item) => {
            const known = item.formatted.toLowerCase();
            if (!known || seen.has(known)) return false;
            seen.add(known);
            return true;
          })
          .slice(0, 6);
      } catch (error) {
        // The status names the cause (key, quota); the query stays private.
        request.log.warn(
          { status: error instanceof ProviderError ? error.status : null },
          'address suggestions unavailable',
        );
        return reply
          .code(502)
          .send({ error: 'address_suggestions_unavailable' });
      }
    },
  );
}
