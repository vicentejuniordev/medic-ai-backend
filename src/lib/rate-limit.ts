import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { FastifyRequest, RouteOptions } from 'fastify';
import type { PrismaClient } from '../generated/prisma/client.js';
import { HttpError } from './http-error.js';

export function vercelClientAddress(request: FastifyRequest): string {
  // Only enable on the Vercel runtime, where this header is set by its edge.
  const header = request.headers['x-vercel-forwarded-for'];
  if (typeof header === 'string' && isIP(header.trim())) return header.trim();
  return request.ip;
}

export function postgresRateLimitStore(db: PrismaClient, secret: string) {
  return class PostgresRateLimitStore {
    constructor(_options?: unknown, private readonly scope = 'global') {}
    incr(address: string, callback: (error: Error | null, result?: { current: number; ttl: number }) => void) {
      const key = createHmac('sha256', secret).update(JSON.stringify(['rate-limit-v1', this.scope, address])).digest('hex');
      void db.$queryRaw<{ current: number; ttl: number }[]>`
        INSERT INTO "RateLimitBucket" ("key", "attempts", "expiresAt")
        VALUES (${key}, 1, clock_timestamp() + interval '1 minute')
        ON CONFLICT ("key") DO UPDATE SET
          "attempts" = CASE WHEN "RateLimitBucket"."expiresAt" <= clock_timestamp() THEN 1 ELSE LEAST("RateLimitBucket"."attempts" + 1, 61) END,
          "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= clock_timestamp() THEN clock_timestamp() + interval '1 minute' ELSE "RateLimitBucket"."expiresAt" END
        RETURNING "attempts" AS current, GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - clock_timestamp())) * 1000))::int AS ttl`
        .then(rows => { if (!rows[0]) throw new Error('Missing rate limit result'); callback(null, rows[0]); })
        .catch(() => callback(new HttpError(503, 'RATE_LIMIT_UNAVAILABLE', 'Controle de requisições temporariamente indisponível.')));
    }
    child(route: RouteOptions & { path: string; prefix: string }) {
      return new PostgresRateLimitStore(undefined, `${route.prefix}:${route.path}`);
    }
  };
}
