import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { HttpError } from '../../lib/http-error.js';
import { messageSchema } from './messages.js';
import type { AnswerProvider } from './provider.js';
import { sendMessage } from './service.js';

export function registerChat(app: FastifyInstance, db: PrismaClient, provider: AnswerProvider, timeoutMs: number) {
  app.post<{ Params: { id: string }; Body: { content: string; clientMessageId: string } }>('/api/v1/conversations/:id/messages', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    preValidation: async request => {
      const body: unknown = request.body;
      if (typeof body === 'object' && body !== null && 'content' in body) {
        if (typeof body.content !== 'string') throw new HttpError(400, 'INVALID_REQUEST', 'A pergunta deve ser texto.');
        body.content = body.content.trim();
      }
    },
    schema: { tags: ['Chat'], summary: 'Enviar pergunta ou retomar uma tentativa com o mesmo identificador',
      description: 'Resposta demonstrativa ou explicação educativa por IA fundamentada na base de conhecimento, conforme o provedor configurado. Mesmo clientMessageId e conteúdo retorna o par já concluído; não altera datas. Em falha, repetir com o mesmo ID e texto. Apenas uma geração ativa por conversa. 409 requer aguardar ou resolver conflito. Pergunta tem até 2000 unidades UTF-16 após trim; resposta até 6000. Referências derivam de entradas e recursos publicados por revisão ou autorização explícita do operador.',
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } },
      body: { type: 'object', required: ['content', 'clientMessageId'], additionalProperties: false,
        properties: { content: { type: 'string', minLength: 1, maxLength: 2000 }, clientMessageId: { type: 'string', format: 'uuid' } } },
      response: { 200: { type: 'object', required: ['userMessage', 'assistantMessage'], additionalProperties: false,
        properties: { userMessage: messageSchema, assistantMessage: messageSchema } } },
    },
  }, async request => sendMessage(db, provider, timeoutMs, { conversationId: request.params.id,
    sessionId: request.getDecorator<string>('sessionId'), content: request.body.content, clientMessageId: request.body.clientMessageId }));
}
