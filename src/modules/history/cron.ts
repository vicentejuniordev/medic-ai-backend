import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { HttpError } from '../../lib/http-error.js';
import { purgeExpiredSessions } from './retention.js';

export function registerPurgeCron(app: FastifyInstance, db: PrismaClient, secret: string) {
  app.get('/api/internal/cron/sessions-purge', { config: { rateLimit: false }, schema: { hide: true } }, async request => {
    const expected = Buffer.from(`Bearer ${secret}`);
    const supplied = Buffer.from(request.headers.authorization ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new HttpError(401, 'UNAUTHORIZED', 'Autorização inválida.');
    return db.$transaction(async tx => {
      const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(651734228) AS acquired`;
      if (!lock?.acquired) return { skipped: true, deleted: 0, hasMore: false };
      const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      const cutoff = clock!.now;
      const deleted = await purgeExpiredSessions(tx, cutoff, 5);
      await tx.rateLimitBucket.deleteMany({ where: { expiresAt: { lte: cutoff } } });
      const hasMore = !!await tx.session.findFirst({ where: { expiresAt: { lte: cutoff } }, select: { id: true } });
      request.log.info({ event: 'expired_sessions_purged', deleted, hasMore });
      return { skipped: false, deleted, hasMore };
    }, { timeout: 45000, maxWait: 3000 });
  });
}
