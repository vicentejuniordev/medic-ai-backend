import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Review = { reviewer: string; rationale: string; sourceVersion: string; expectedHash: string };
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const resourceHash = (row: { topicId: string; title: string; description: string; url: string }) => digest([row.topicId, row.title, row.description, row.url]);
export const entryHash = (row: { resourceId: string; version: number; content: string }) => digest([row.resourceId, row.version, row.content]);
function text(value: string, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('Campo editorial inválido');
  return value.trim();
}
function reviewData(review: Review, hash: string, sourceUrl: string) {
  if (review.expectedHash !== hash) throw new Error('O conteúdo mudou desde a revisão; revise novamente');
  return { reviewer: text(review.reviewer, 120), rationale: text(review.rationale, 2000), sourceVersion: text(review.sourceVersion, 200), contentHash: hash, sourceUrl };
}
function url(value: string) {
  const result = new URL(value);
  if (result.protocol !== 'https:' || result.username || result.password || value.length > 2048) throw new Error('Fonte deve usar HTTPS sem credenciais');
  return value;
}
async function lockResource(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return tx.resource.findUniqueOrThrow({ where: { id } });
}
// Internal service: accessible only to trusted maintenance code, not anonymous HTTP clients.
export function editorialService(db: PrismaClient) {
  return {
    createResource: (input: { topicId: string; title: string; description: string; url: string }) => db.resource.create({ data: {
      topicId: text(input.topicId, 40), title: text(input.title, 200), description: text(input.description, 2000), url: url(input.url),
    } }),
    updateResource: (id: string, input: { topicId: string; title: string; description: string; url: string }) => db.$transaction(async tx => {
      const row = await lockResource(tx, id);
      if (row.status !== 'DRAFT') throw new Error('Somente rascunhos podem ser editados');
      return tx.resource.update({ where: { id }, data: { topicId: text(input.topicId, 40), title: text(input.title, 200), description: text(input.description, 2000), url: url(input.url), reviewedAt: null, operatorPublishedAt: null } });
    }),
    publishResource: (id: string, review: Review) => db.$transaction(async tx => {
      const row = await lockResource(tx, id);
      if (row.status !== 'DRAFT') throw new Error('Publicação exige rascunho');
      const audit = await tx.editorialReview.create({ data: { resourceId: id, ...reviewData(review, resourceHash(row), url(row.url)) } });
      return tx.resource.update({ where: { id }, data: { status: 'PUBLISHED', reviewedAt: audit.reviewedAt, operatorPublishedAt: null } });
    }),
    archiveResource: (id: string) => db.$transaction(async tx => {
      await lockResource(tx, id);
      return tx.resource.update({ where: { id }, data: { status: 'ARCHIVED' } });
    }),
    reopenResource: (id: string) => db.$transaction(async tx => {
      const row = await lockResource(tx, id);
      if (row.status !== 'ARCHIVED') throw new Error('Arquive o recurso antes de iniciar nova revisão');
      // Invalidate child publications: new metadata must not reuse old content approval.
      await tx.knowledgeEntry.updateMany({ where: { resourceId: id, status: 'PUBLISHED' }, data: { status: 'ARCHIVED' } });
      return tx.resource.update({ where: { id }, data: { status: 'DRAFT', reviewedAt: null, operatorPublishedAt: null } });
    }),
    createVersion: (resourceId: string, content: string) => db.$transaction(async tx => {
      await lockResource(tx, resourceId);
      const latest = await tx.knowledgeEntry.aggregate({ where: { resourceId }, _max: { version: true } });
      return tx.knowledgeEntry.create({ data: { resourceId, content: text(content, 6000), version: (latest._max.version ?? 0) + 1 } });
    }),
    publishVersion: (id: string, review: Review) => db.$transaction(async tx => {
      const before = await tx.knowledgeEntry.findUniqueOrThrow({ where: { id } });
      const resource = await lockResource(tx, before.resourceId);
      const row = await tx.knowledgeEntry.findUniqueOrThrow({ where: { id } });
      if (row.status !== 'DRAFT' || row.reviewedAt || resource.status !== 'PUBLISHED' || !resource.reviewedAt) throw new Error('Publicação exige versão em rascunho e recurso publicado/revisado');
      const newer = await tx.knowledgeEntry.findFirst({ where: { resourceId: row.resourceId, version: { gt: row.version }, reviewedAt: { not: null } } });
      if (newer) throw new Error('Uma versão mais recente já foi revisada');
      text(row.content, 6000);
      const audit = await tx.editorialReview.create({ data: { knowledgeEntryId: id, ...reviewData(review, entryHash(row), url(resource.url)) } });
      await tx.knowledgeEntry.updateMany({ where: { resourceId: row.resourceId, status: 'PUBLISHED' }, data: { status: 'ARCHIVED' } });
      return tx.knowledgeEntry.update({ where: { id }, data: { status: 'PUBLISHED', reviewedAt: audit.reviewedAt } });
    }),
    archiveVersion: (id: string) => db.$transaction(async tx => {
      const entry = await tx.knowledgeEntry.findUniqueOrThrow({ where: { id } });
      await lockResource(tx, entry.resourceId);
      return tx.knowledgeEntry.update({ where: { id }, data: { status: 'ARCHIVED' } });
    }),
  };
}
