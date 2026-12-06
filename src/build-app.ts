import { createGroundedProvider } from './modules/chat/grounded.js';
import { createGeminiModel } from './modules/chat/gemini.js';
import { retrieveEvidence, reserveDailyGeneration } from './modules/knowledge/retrieval.js';
import { deterministicProvider, type AnswerProvider } from './modules/chat/provider.js';
import { randomUUID } from 'node:crypto';
import Fastify, { LogController, type FastifyServerOptions } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { registerLibrary } from './modules/library/routes.js';
import { registerOpenApi } from './lib/openapi.js';
import { HttpError } from './lib/http-error.js';
import { postgresRateLimitStore, vercelClientAddress } from './lib/rate-limit.js';
import { registerPurgeCron } from './modules/history/cron.js';
import { registerHistory } from './modules/history/routes.js';
import type { PrismaClient } from './generated/prisma/client.js';
import type { Config } from './config/env.js';

type Dependencies = { answerProvider?: AnswerProvider; database?: PrismaClient; checkDatabase: () => Promise<void>; closeDatabase: () => Promise<void> };

export function httpServerOptions(config: Config): FastifyServerOptions {
  return {
    bodyLimit: 16 * 1024,
    genReqId: () => randomUUID(),
    logController: new LogController({ disableRequestLogging: true }),
    logger: config.nodeEnv === 'test' ? false : { level: config.logLevel,
      redact: ['req.headers.cookie', 'req.headers.authorization', 'req.body', 'res.headers.set-cookie'] },
  };
}

export async function buildApp(config: Config, dependencies: Dependencies, app = Fastify(httpServerOptions(config))) {
  await registerOpenApi(app, config);
  await app.register(cors, { origin: config.frontendOrigin, credentials: true });
  await app.register(helmet);
  if (config.vercel && (!dependencies.database || !config.cronSecret)) throw new Error('Vercel exige banco e segredo para limites compartilhados');
  await app.register(rateLimit, { max: 60, timeWindow: '1 minute', skipOnError: false,
    ...(config.vercel ? { store: postgresRateLimitStore(dependencies.database!, config.cronSecret!), keyGenerator: vercelClientAddress } : {}),
  });
  app.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store'); });
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({ requestId: request.id, method: request.method, route: request.routeOptions.url,
      statusCode: reply.statusCode, elapsedMs: reply.elapsedTime }, 'request completed');
  });
  app.setErrorHandler((error, request, reply) => {
    const candidate = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined;
    const status = typeof candidate === 'number' && candidate >= 400 && candidate <= 599 ? candidate : 500;
    const code = error instanceof HttpError ? error.code : status === 429 ? 'RATE_LIMITED' : status === 413 ? 'PAYLOAD_TOO_LARGE' : status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST';
    if (error instanceof HttpError && ['MESSAGE_IN_PROGRESS', 'CONVERSATION_BUSY'].includes(error.code)) reply.header('Retry-After', '1');
    reply.status(status).send({ error: { code, message: error instanceof HttpError ? error.message : status >= 500 ? 'Erro interno do servidor.' : 'Requisição inválida ou limite excedido.', requestId: request.id } });
  });
  app.setNotFoundHandler((request, reply) => reply.status(404).send({ error: {
    code: 'NOT_FOUND', message: 'Rota não encontrada.', requestId: request.id,
  } }));
  app.get('/api/v1/openapi.json', { schema: { hide: true } }, async () => app.swagger());
  app.get('/api/v1/capabilities', { schema: { response: { 200: {
    type: 'object', additionalProperties: false, required: ['chatMode'], properties: {
      chatMode: { type: 'string', enum: ['demonstration', 'grounded-experimental'] },
    },
  } } } }, async () => ({ chatMode: config.ai.provider === 'gemini' ? 'grounded-experimental' : 'demonstration' }));
  app.get('/api/v1/health/live', { config: { rateLimit: false }, schema: { response: { 200: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['ok'] } } } } } }, async () => ({ status: 'ok' }));
  app.get('/api/v1/health/ready', { config: { rateLimit: false }, schema: { response: {
    200: { type: 'object', required: ['status', 'database'], properties: { status: { type: 'string', enum: ['ok'] }, database: { type: 'string', enum: ['up'] } } },
    503: { type: 'object', required: ['status', 'database'], properties: { status: { type: 'string', enum: ['unavailable'] }, database: { type: 'string', enum: ['down'] } } },
  } } }, async (_request, reply) => {
    try {
      await dependencies.checkDatabase();
      return { status: 'ok', database: 'up' };
    } catch {
      return reply.status(503).send({ status: 'unavailable', database: 'down' });
    }
  });
  if (dependencies.database) {
    const db = dependencies.database;
    if (config.vercel && config.cronSecret) registerPurgeCron(app, db, config.cronSecret);
    const ai = config.ai;
    const provider = dependencies.answerProvider ?? (ai.provider === 'gemini' ? createGroundedProvider({
      retrieve: (question, signal) => retrieveEvidence(db, question, signal, ai.maxContextChars),
      reserve: signal => reserveDailyGeneration(db, ai.dailyGenerations, signal),
      model: createGeminiModel(ai),
    }) : deterministicProvider);
    registerHistory(app, config, db, provider);
    registerLibrary(app, dependencies.database);
  }
  app.addHook('onClose', dependencies.closeDatabase);
  return app;
}
