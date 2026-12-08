import { createHash } from 'node:crypto';
import type { PrismaClient, Prisma } from '../../generated/prisma/client.js';
import { entryHash, resourceHash } from './editorial.js';

export const hashDocument = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export type CorpusDraft = { topicId: string; title: string; description: string; url: string; content: string; sourceVersion: string; audience: string };
export function parseCorpus(value: unknown): CorpusDraft[] {
  const input = value as { status?: string; items?: CorpusDraft[] };
  if (!input || input.status !== 'DRAFT_REQUIRES_HUMAN_REVIEW' || !Array.isArray(input.items) || !input.items.length || input.items.length > 50) throw new Error('Corpus inválido');
  const urls = new Set<string>();
  for (const item of input.items) {
    for (const [key, max] of Object.entries({ topicId: 40, title: 200, description: 2000, content: 6000, sourceVersion: 200, audience: 300 })) {
      const text = item?.[key as keyof CorpusDraft];
      if (typeof text !== 'string' || !text.trim() || text !== text.trim() || text.length > max) throw new Error('Campo do corpus inválido');
    }
    const url = new URL(item.url);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.endsWith('.gov.br') || item.url.length > 2048 || urls.has(item.url)) throw new Error('Fonte oficial inválida ou duplicada');
    urls.add(item.url);
  }
  return input.items;
}

// A single transaction: repeat imports preserve records; changed metadata requires explicit editorial work.
export async function importDraftCorpus(db: PrismaClient, items: CorpusDraft[]) {
  return db.$transaction(async tx => {
    const ids: string[] = [];
    for (const { content, sourceVersion: _sourceVersion, audience: _audience, ...data } of items) {
      const resource = await tx.resource.upsert({ where: { url: data.url }, create: data, update: {} });
      await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id" = ${resource.id}::uuid FOR UPDATE`;
      if (resourceHash(resource) !== resourceHash(data)) throw new Error('Metadados existentes divergem do corpus');
      const entries = await tx.knowledgeEntry.findMany({ where: { resourceId: resource.id } });
      if (!entries.some(entry => entry.content === content)) {
        if (resource.status !== 'DRAFT' || entries.length) throw new Error('Recurso existente exige revisão editorial explícita');
        await tx.knowledgeEntry.create({ data: { resourceId: resource.id, content, version: 1 } });
      }
      ids.push(resource.id);
    }
    return ids;
  }, { maxWait: 10000, timeout: 30000 });
}

export async function corpusSnapshot(db: PrismaClient) {
  const resources = await db.$transaction(async (tx: Prisma.TransactionClient) => tx.resource.findMany({
    orderBy: { id: 'asc' }, include: { reviews: { orderBy: { id: 'asc' } }, entries: {
      orderBy: { id: 'asc' }, include: { reviews: { orderBy: { id: 'asc' } } },
    } },
  }), { isolationLevel: 'RepeatableRead', maxWait: 10000, timeout: 30000 });
  const rows = resources.map(resource => ({ ...resource, hash: resourceHash(resource), entries: resource.entries.map(entry => ({ ...entry, hash: entryHash(entry) })) }));
  const eligible = rows.filter(row => row.status === 'PUBLISHED' && (row.reviewedAt || row.operatorPublishedAt)).flatMap(resource => resource.entries
    .filter(entry => entry.status === 'PUBLISHED' && (entry.reviewedAt || entry.operatorPublishedAt) && entry.content.length <= 6000 && resource.url.startsWith('https://'))
    .map(entry => ({ resourceId: resource.id, resourceHash: resource.hash, id: entry.id, hash: entry.hash, version: entry.version })));
  return { resources: rows, corpusHash: hashDocument(eligible), eligibleEntries: eligible.length };
}
