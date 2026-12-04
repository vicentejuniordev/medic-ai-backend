import type { PrismaClient } from '../../generated/prisma/client.js';

export async function purgeExpiredSessions(db: PrismaClient, cutoff = new Date()) {
  let deleted = 0;
  for (;;) {
    const expired = await db.session.findMany({ where: { expiresAt: { lte: cutoff } },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }], take: 500, select: { id: true } });
    if (!expired.length) return deleted;
    const result = await db.session.deleteMany({ where: { id: { in: expired.map(row => row.id) }, expiresAt: { lte: cutoff } } });
    deleted += result.count;
  }
}
