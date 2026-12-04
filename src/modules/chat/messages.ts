import type { Prisma } from '../../generated/prisma/client.js';

export const messageSelect = {
  id: true, clientMessageId: true, role: true, status: true, content: true, createdAt: true,
  citations: { orderBy: { id: 'asc' }, select: { title: true, url: true } },
} as const satisfies Prisma.MessageSelect;
export type StoredMessage = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;
export function publicMessage(row: StoredMessage) {
  return { id: row.id, clientMessageId: row.clientMessageId, role: row.role.toLowerCase(),
    status: row.status.toLowerCase(), content: row.content, createdAt: row.createdAt.toISOString(), sources: row.citations };
}
export const messageSchema = {
  type: 'object', additionalProperties: false,
  required: ['id', 'clientMessageId', 'role', 'status', 'content', 'createdAt', 'sources'],
  properties: {
    id: { type: 'string', format: 'uuid' }, clientMessageId: { type: 'string', format: 'uuid' },
    role: { type: 'string', enum: ['user', 'assistant'] }, status: { type: 'string', enum: ['pending', 'completed', 'failed'] },
    content: { type: 'string' }, createdAt: { type: 'string', format: 'date-time' },
    sources: { type: 'array', items: { type: 'object', required: ['title', 'url'], additionalProperties: false,
      properties: { title: { type: 'string' }, url: { type: 'string', format: 'uri' } } } },
  },
} as const;
