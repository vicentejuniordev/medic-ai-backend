import swagger from '@fastify/swagger';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config/env.js';

const errorSchema = {
  type: 'object', required: ['error'], additionalProperties: false,
  properties: { error: { type: 'object', required: ['code', 'message', 'requestId'], additionalProperties: false,
    properties: { code: { type: 'string' }, message: { type: 'string' }, requestId: { type: 'string' } } } },
};

export async function registerOpenApi(app: FastifyInstance, config: Config) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3', info: { title: 'Medic AI API', version: '0.2.0',
        description: 'API educativa. Mutações exigem Origin igual à origem configurada e rejeitam Sec-Fetch-Site: cross-site. Sessões usam cookie HttpOnly com TTL fixo. POST /sessions retoma ou cria sessão. Biblioteca pública exibe apenas materiais publicados e revisados.' },
      components: { securitySchemes: { sessionCookie: { type: 'apiKey', in: 'cookie',
        name: config.nodeEnv === 'production' ? '__Host-medic_session' : 'medic_session',
        description: 'Cookie enviado por POST /sessions. No navegador, usar credentials: include. Secure em produção; mesmo site obrigatório.' } } },
    },
    transform: ({ schema, url, route }) => {
      const protectedRoute = url.startsWith('/api/v1/conversations');
      const mutation = ['POST', 'DELETE'].includes(String(route.method));
      const responses = { 429: { ...errorSchema, description: 'Limite de requisições excedido.' },
        500: { ...errorSchema, description: 'Falha interna sem detalhes sensíveis.' },
        ...(typeof schema.response === 'object' && schema.response !== null ? schema.response : {}),
        ...(schema.querystring || schema.params || schema.body ? { 400: { ...errorSchema, description: 'Entrada ou cursor inválido.' } } : {}),
        ...(url.endsWith('/:id/messages') && mutation ? {
          409: { ...errorSchema, description: 'Mensagem em andamento, conversa ocupada, identificador reutilizado com outro texto ou tentativa substituída.' },
          503: { ...errorSchema, description: 'Geração indisponível; repetir com o mesmo identificador e texto.' },
        } : {}),
        ...(protectedRoute ? { 401: { ...errorSchema, description: 'Sessão inválida ou expirada.' } } : {}),
        ...(url.includes('/:id') ? { 404: { ...errorSchema, description: 'Conversa inexistente ou de outra sessão.' } } : {}),
        ...(mutation ? { 403: { ...errorSchema, description: 'Origem não autorizada.' } } : {}),
      };
      return { url, schema: { ...schema, response: responses,
        tags: schema.tags ?? [protectedRoute ? 'Histórico' : url.endsWith('/sessions') ? 'Sessões' : 'Saúde da API'],
        ...(protectedRoute ? { security: [{ sessionCookie: [] }] } : {}),
        ...(mutation ? { headers: { type: 'object', required: ['origin'], properties: { origin: { type: 'string', enum: [config.frontendOrigin] } } } } : {}),
      } };
    },
  });
}
