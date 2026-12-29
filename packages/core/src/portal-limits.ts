import type { FastifyRequest } from 'fastify';

/**
 * PORTAL-07: the gateway stands behind a tunnel, so every visitor arrives from
 * the same address. Counted by address, the guests of one party shut out each
 * other and every other customer. Links are unguessable, so each one is
 * counted for itself; anything that is no link shares one count.
 */
export const perLink = (max: number) => ({
  max,
  timeWindow: '1 minute',
  keyGenerator: (request: FastifyRequest) => {
    const token = (request.params as { token?: string } | undefined)?.token;
    return token && /^[A-Za-z0-9_-]{43}$/.test(token)
      ? 'link:' + token
      : request.ip;
  },
});
