import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, Prisma } from '../../generated/prisma/client.js';
import { decodeCursor, encodeCursor, pageQuerySchema, type PageQuery } from '../../lib/pagination.js';

const topicProperties = {
  id: { type: 'string', maxLength: 40 }, title: { type: 'string' }, description: { type: 'string' },
  question: { type: 'string' }, icon: { type: 'string' }, color: { type: 'string' },
} as const;
const topicSchema = { type: 'object', additionalProperties: false,
  required: Object.keys(topicProperties), properties: topicProperties };
const resourceProperties = {
  id: { type: 'string', format: 'uuid' }, topicId: { type: 'string' }, title: { type: 'string' },
  description: { type: 'string' }, url: { type: 'string', format: 'uri' },
  topic: { type: 'object', required: ['id', 'title'], additionalProperties: false,
    properties: { id: { type: 'string' }, title: { type: 'string' } } },
} as const;
const resourceSchema = { type: 'object', additionalProperties: false,
  required: Object.keys(resourceProperties), properties: resourceProperties };
type ResourceQuery = PageQuery & { q?: string; topicId?: string };

export function registerLibrary(app: FastifyInstance, db: PrismaClient) {
  app.get('/api/v1/topics', {
    schema: { tags: ['Biblioteca'], summary: 'Listar temas em ordem editorial',
      response: { 200: { type: 'object', required: ['items', 'nextCursor'], additionalProperties: false,
        properties: { items: { type: 'array', items: topicSchema }, nextCursor: { type: 'null' } } } } },
  }, async () => ({
    items: await db.topic.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: { id: true, title: true, description: true, question: true, icon: true, color: true } }),
    nextCursor: null,
  }));
  app.get<{ Querystring: ResourceQuery }>('/api/v1/resources', {
    schema: { tags: ['Biblioteca'], summary: 'Buscar materiais publicados',
      description: 'Busca literal sem diferenciar maiúsculas em título, descrição e nome do tema. Acentos são significativos. Ordem crescente por createdAt e ID. Cursor vinculado aos filtros q e topicId.',
      querystring: { ...pageQuerySchema, properties: { ...pageQuerySchema.properties,
        q: { type: 'string', maxLength: 200, description: 'Termo de busca; espaços nas extremidades são ignorados.' },
        topicId: { type: 'string', minLength: 1, maxLength: 40, pattern: '^[a-z0-9-]+$' },
      } },
      response: { 200: { type: 'object', required: ['items', 'nextCursor'], additionalProperties: false,
        properties: { items: { type: 'array', items: resourceSchema }, nextCursor: { anyOf: [{ type: 'string' }, { type: 'null' }] } } } },
    },
  }, async request => {
    const { topicId } = request.query;
    const q = request.query.q?.trim() ?? '';
    const scope = `resources:${createHash('sha256').update(JSON.stringify({ q, topicId: topicId ?? null })).digest('hex')}`;
    const cursor = decodeCursor(request.query.cursor, scope);
    const limit = request.query.limit ?? 20;
    // Prisma contains uses SQL LIKE; escape wildcards so user input remains a literal substring.
    const term = q.replace(/[\\%_]/g, '\\$&');
    const search = { contains: term, mode: 'insensitive' as const };
    const where: Prisma.ResourceWhereInput = {
      status: 'PUBLISHED', ...(topicId ? { topicId } : {}),
      AND: [
        { OR: [{ reviewedAt: { not: null } }, { operatorPublishedAt: { not: null } }] },
        ...(q ? [{ OR: [{ title: search }, { description: search }, { topic: { title: search } }] }] : []),
        ...(cursor ? [{ OR: [
          { createdAt: { gt: new Date(cursor.at) } }, { createdAt: new Date(cursor.at), id: { gt: cursor.id } },
        ] }] : []),
      ],
    };
    const rows = await db.resource.findMany({ where, take: limit + 1,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, topicId: true, title: true, description: true, url: true, createdAt: true,
        topic: { select: { id: true, title: true } } },
    });
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items: items.map(({ createdAt: _createdAt, ...resource }) => resource),
      nextCursor: rows.length > limit && last ? encodeCursor(scope, last.createdAt, last.id) : null };
  });
}
