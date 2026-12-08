import type { PrismaClient } from '../../generated/prisma/client.js';
import { parseCorpus, type CorpusDraft } from './corpus.js';
import { resourceHash } from './editorial.js';

export function parseOperatorCorpus(value: unknown): CorpusDraft[] {
  const input = value as { status?: string; items?: unknown } | null;
  if (input?.status !== 'OPERATOR_AUTHORIZED_NO_HUMAN_REVIEW') throw new Error('Autorização de publicação ausente');
  return parseCorpus({ status: 'DRAFT_REQUIRES_HUMAN_REVIEW', items: input.items });
}

// Trusted CLI only. Never fabricate EditorialReview records or reviewedAt dates.
// Repeated imports preserve IDs, timestamps and archived states.
export async function publishOperatorCorpus(db: PrismaClient, items: CorpusDraft[]) {
  if (!items.length) throw new Error('Corpus vazio');
  return db.$transaction(async tx => {
    const ids: string[] = [];
    for (const { content, sourceVersion: _sourceVersion, audience: _audience, ...data } of items) {
      const resource = await tx.resource.upsert({ where: { url: data.url }, create: data, update: {} });
      await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id" = ${resource.id}::uuid FOR UPDATE`;
      const locked = await tx.resource.findUniqueOrThrow({ where: { id: resource.id } });
      const entries = await tx.knowledgeEntry.findMany({ where: { resourceId: resource.id } });
      if (resourceHash(locked) !== resourceHash(data) || locked.status === 'ARCHIVED' || locked.reviewedAt
        || (locked.status === 'PUBLISHED' && !locked.operatorPublishedAt)
        || entries.length > 1 || entries.some(entry => entry.content !== content || entry.reviewedAt || entry.status === 'ARCHIVED'
          || (entry.status === 'PUBLISHED' && !entry.operatorPublishedAt))) {
        throw new Error('Material existente divergente; não será sobrescrito ou republicado');
      }
      const publishedAt = locked.operatorPublishedAt ?? new Date();
      const entry = entries[0] ?? await tx.knowledgeEntry.create({ data: { resourceId: resource.id, version: 1, content } });
      await tx.resource.update({ where: { id: resource.id }, data: { status: 'PUBLISHED', operatorPublishedAt: publishedAt } });
      await tx.knowledgeEntry.update({ where: { id: entry.id }, data: { status: 'PUBLISHED', operatorPublishedAt: entry.operatorPublishedAt ?? publishedAt } });
      ids.push(entry.id);
    }
    return ids;
  }, { maxWait: 10000, timeout: 30000 });
}
