import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../../config/env.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { HttpError } from '../../lib/http-error.js';
import { decodeCursor, encodeCursor, pageQuerySchema, type PageQuery } from '../../lib/pagination.js';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const publicConversation = (row: { id: string; title: string; createdAt: Date; updatedAt: Date }) => ({
  id: row.id, title: row.title, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
});
const conversationSelect = { id: true, title: true, createdAt: true, updatedAt: true } as const;
const idParams = { type: 'object', required: ['id'], additionalProperties: false, properties: { id: { type: 'string', format: 'uuid' } } } as const;
const conversationSchema = { type: 'object', required: ['id', 'title', 'createdAt', 'updatedAt'], additionalProperties: false,
  properties: { id: { type: 'string', format: 'uuid' }, title: { type: 'string' }, createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' } } } as const;
const messageSchema = { type: 'object', required: ['id', 'role', 'content', 'status', 'createdAt', 'sources'], additionalProperties: false,
  properties: { id: { type: 'string' }, role: { type: 'string', enum: ['user', 'assistant'] }, content: { type: 'string' },
    status: { type: 'string', enum: ['pending', 'completed', 'failed'] }, createdAt: { type: 'string', format: 'date-time' },
    sources: { type: 'array', items: { type: 'object', required: ['title', 'url'], properties: { title: { type: 'string' }, url: { type: 'string' } } } } } } as const;
const pageSchema = (items: object) => ({ type: 'object', required: ['items', 'nextCursor'], additionalProperties: false,
  properties: { items: { type: 'array', items }, nextCursor: { anyOf: [{ type: 'string' }, { type: 'null' }] } } });

export function registerHistory(app: FastifyInstance, config: Config, db: PrismaClient) {
  const cookieName = config.nodeEnv === 'production' ? '__Host-medic_session' : 'medic_session';
  function getToken(request: FastifyRequest): string | undefined {
    const values = (request.headers.cookie ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith(`${cookieName}=`));
    if (values.length !== 1) return;
    const token = values[0]!.slice(cookieName.length + 1);
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
  }
  async function session(request: FastifyRequest) {
    const token = getToken(request);
    const row = token ? await db.session.findFirst({ where: { tokenHash: hash(token), expiresAt: { gt: new Date() } }, select: { id: true, expiresAt: true } }) : null;
    if (!row) throw new HttpError(401, 'INVALID_SESSION', 'Sessão inválida ou expirada.');
    return row;
  }
  function checkOrigin(request: FastifyRequest) {
    // All browser mutations require the exact configured frontend origin; cookies alone are insufficient.
    if (request.headers.origin !== config.frontendOrigin || request.headers['sec-fetch-site'] === 'cross-site') {
      throw new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Origem não autorizada.');
    }
  }
  app.post('/api/v1/sessions', {
    onRequest: async request => { checkOrigin(request); },
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { response: { 200: { type: 'object', required: ['expiresAt'], additionalProperties: false, properties: { expiresAt: { type: 'string', format: 'date-time' } } },
      201: { type: 'object', required: ['expiresAt'], additionalProperties: false, properties: { expiresAt: { type: 'string', format: 'date-time' } } } } },
  }, async (request, reply) => {
    const token = getToken(request);
    const existing = token ? await db.session.findFirst({ where: { tokenHash: hash(token), expiresAt: { gt: new Date() } }, select: { expiresAt: true } }) : null;
    if (existing) return { expiresAt: existing.expiresAt.toISOString() };
    const newToken = randomBytes(32).toString('base64url');
    const maxAge = config.sessionTtlDays * 86400;
    const expiresAt = new Date(Date.now() + maxAge * 1000);
    await db.session.create({ data: { tokenHash: hash(newToken), expiresAt } });
    reply.header('Set-Cookie', `${cookieName}=${newToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Expires=${expiresAt.toUTCString()}${config.nodeEnv === 'production' ? '; Secure' : ''}`);
    return reply.code(201).send({ expiresAt: expiresAt.toISOString() });
  });

  app.register(async history => {
    history.addHook('onRequest', async request => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) checkOrigin(request);
      const owner = await session(request);
      request.setDecorator('sessionId', owner.id);
    });
    history.decorateRequest('sessionId', '');
    const ownerId = (request: FastifyRequest) => request.getDecorator<string>('sessionId');
    history.post<{ Body: { title?: string } }>('/api/v1/conversations', {
      schema: { body: { type: 'object', additionalProperties: false, properties: { title: { type: 'string', maxLength: 100, pattern: '\\S' } } }, response: { 201: conversationSchema } },
    }, async (request, reply) => {
      const row = await db.conversation.create({ data: { sessionId: ownerId(request), title: request.body.title?.trim() ?? 'Nova conversa' }, select: conversationSelect });
      return reply.code(201).send(publicConversation(row));
    });
    history.get<{ Querystring: PageQuery }>('/api/v1/conversations', {
      schema: { querystring: pageQuerySchema, response: { 200: pageSchema(conversationSchema) } },
    }, async request => {
      const sessionId = ownerId(request);
      const cursor = decodeCursor(request.query.cursor, `conversations:${sessionId}`);
      const limit = request.query.limit ?? 20;
      const rows = await db.conversation.findMany({ where: { sessionId, ...(cursor ? { OR: [
        { updatedAt: { lt: new Date(cursor.at) } }, { updatedAt: new Date(cursor.at), id: { lt: cursor.id } },
      ] } : {}) }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: limit + 1, select: conversationSelect });
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return { items: items.map(publicConversation), nextCursor: rows.length > limit && last ? encodeCursor(`conversations:${sessionId}`, last.updatedAt, last.id) : null };
    });
    history.get<{ Params: { id: string }; Querystring: PageQuery }>('/api/v1/conversations/:id/messages', {
      schema: { params: idParams, querystring: pageQuerySchema, response: { 200: pageSchema(messageSchema) } },
    }, async request => {
      const sessionId = ownerId(request);
      const id = request.params.id;
      const conversation = await db.conversation.findFirst({ where: { id, sessionId }, select: { id: true } });
      if (!conversation) throw new HttpError(404, 'NOT_FOUND', 'Conversa não encontrada.');
      const scope = `messages:${sessionId}:${id}`;
      const cursor = decodeCursor(request.query.cursor, scope);
      const limit = request.query.limit ?? 20;
      const rows = await db.message.findMany({ where: { conversationId: id, conversation: { sessionId }, ...(cursor ? { OR: [
        { createdAt: { gt: new Date(cursor.at) } }, { createdAt: new Date(cursor.at), id: { gt: cursor.id } },
      ] } : {}) }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit + 1,
      select: { id: true, role: true, content: true, status: true, createdAt: true, citations: { orderBy: { id: 'asc' }, select: { title: true, url: true } } } });
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return { items: items.map(row => ({ id: row.id, role: row.role.toLowerCase(), content: row.content,
        status: row.status.toLowerCase(), createdAt: row.createdAt.toISOString(), sources: row.citations })),
      nextCursor: rows.length > limit && last ? encodeCursor(scope, last.createdAt, last.id) : null };
    });
    history.delete<{ Params: { id: string } }>('/api/v1/conversations/:id', { schema: { params: idParams, response: { 204: { type: 'null', description: 'Conversa excluída.' } } } }, async (request, reply) => {
      const result = await db.conversation.deleteMany({ where: { id: request.params.id, sessionId: ownerId(request) } });
      if (!result.count) throw new HttpError(404, 'NOT_FOUND', 'Conversa não encontrada.');
      return reply.code(204).send();
    });
    history.delete('/api/v1/conversations', { schema: { response: { 204: { type: 'null', description: 'Histórico excluído.' } } } }, async (request, reply) => {
      await db.conversation.deleteMany({ where: { sessionId: ownerId(request) } });
      return reply.code(204).send();
    });
  });
}
