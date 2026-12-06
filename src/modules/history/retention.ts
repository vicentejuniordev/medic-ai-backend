import type { PrismaClient } from '../../generated/prisma/client.js';

export async function purgeExpiredSessions(db: Pick<PrismaClient, 'session'>, cutoff = new Date(), maxBatches = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(maxBatches) || maxBatches < 1) throw new Error('Limite de lotes inválido');
  let deleted = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const expired = await db.session.findMany({ where: { expiresAt: { lte: cutoff } },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }], take: 500, select: { id: true } });
    if (!expired.length) return deleted;
    const result = await db.session.deleteMany({ where: { id: { in: expired.map(row => row.id) }, expiresAt: { lte: cutoff } } });
    deleted += result.count;
  }
  return deleted;
}
