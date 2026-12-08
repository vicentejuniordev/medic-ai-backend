import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { HttpError } from '../../lib/http-error.js';
import { generateWithTimeout, type AnswerProvider, type ProviderAnswer } from './provider.js';
import { messageSelect, publicMessage, type StoredMessage } from './messages.js';

type Tx = Prisma.TransactionClient;
type LockedConversation = { id: string; title: string; titleIsAutomatic: boolean;
  generationToken: string | null; leaseActive: boolean; now: Date };
type Pair = { userMessage: StoredMessage; assistantMessage: StoredMessage };
type Reservation = { kind: 'cached'; pair: Pair } | { kind: 'reserved'; token: string; pair: Pair };
const missing = () => new HttpError(404, 'NOT_FOUND', 'Conversa não encontrada.');
const unavailable = () => new HttpError(503, 'CHAT_UNAVAILABLE', 'Não foi possível preparar a resposta. Tente novamente com o mesmo identificador.');
const serializePair = (pair: Pair) => ({ userMessage: publicMessage(pair.userMessage), assistantMessage: publicMessage(pair.assistantMessage) });

async function lockConversation(tx: Tx, conversationId: string, sessionId: string) {
  const rows = await tx.$queryRaw<LockedConversation[]>`
    SELECT c."id", c."title", c."titleIsAutomatic", c."generationToken",
      COALESCE(c."generationExpiresAt" > clock_timestamp(), false) AS "leaseActive", clock_timestamp() AS "now"
    FROM "Conversation" c JOIN "Session" s ON s."id" = c."sessionId"
    WHERE c."id" = ${conversationId}::uuid AND c."sessionId" = ${sessionId}::uuid
      AND s."expiresAt" > clock_timestamp()
    FOR UPDATE OF c`;
  const row = rows[0];
  if (!row) throw missing();
  return row;
}

async function reserve(db: PrismaClient, conversationId: string, sessionId: string, clientMessageId: string, content: string, leaseMs: number): Promise<Reservation> {
  return db.$transaction(async tx => {
    const conversation = await lockConversation(tx, conversationId, sessionId);
    const existing = await tx.message.findMany({ where: { conversationId, clientMessageId }, select: messageSelect });
    const user = existing.find(row => row.role === 'USER');
    const assistant = existing.find(row => row.role === 'ASSISTANT');
    if (user && user.content !== content) throw new HttpError(409, 'MESSAGE_CONFLICT', 'O identificador já foi usado para outra pergunta.');
    if (user && assistant?.status === 'COMPLETED') return { kind: 'cached', pair: { userMessage: user, assistantMessage: assistant } };
    if (existing.length && (!user || !assistant)) throw unavailable();
    if (conversation.leaseActive) throw new HttpError(409, user ? 'MESSAGE_IN_PROGRESS' : 'CONVERSATION_BUSY', 'Há uma resposta em andamento nesta conversa. Aguarde e repita o envio.');
    // Lazy recovery: a process may have died without marking its pending response failed.
    await tx.message.updateMany({ where: { conversationId, role: 'ASSISTANT', status: 'PENDING' }, data: { status: 'FAILED', content: '' } });
    let pair: Pair;
    if (user && assistant) {
      await tx.messageCitation.deleteMany({ where: { messageId: assistant.id } });
      const resumed = await tx.message.update({ where: { id: assistant.id }, data: { status: 'PENDING', content: '' }, select: messageSelect });
      pair = { userMessage: user, assistantMessage: resumed };
    } else {
      const latest = await tx.message.findFirst({ where: { conversationId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { createdAt: true } });
      // Explicit timestamps preserve user-before-assistant order even within one millisecond.
      const at = Math.max(conversation.now.getTime(), (latest?.createdAt.getTime() ?? 0) + 1);
      const userMessage = await tx.message.create({ data: { conversationId, clientMessageId, role: 'USER', status: 'COMPLETED', content, createdAt: new Date(at) }, select: messageSelect });
      const assistantMessage = await tx.message.create({ data: { conversationId, clientMessageId, role: 'ASSISTANT', status: 'PENDING', content: '', createdAt: new Date(at + 1) }, select: messageSelect });
      pair = { userMessage, assistantMessage };
      if (!latest && conversation.titleIsAutomatic) {
        await tx.conversation.update({ where: { id: conversationId }, data: { title: Array.from(content).slice(0, 55).join(''), titleIsAutomatic: false } });
      }
    }
    const token = randomUUID();
    await tx.$executeRaw`UPDATE "Conversation" SET "generationToken" = ${token}::uuid,
      "generationExpiresAt" = clock_timestamp() + (${leaseMs}::double precision * interval '1 millisecond'),
      "updatedAt" = clock_timestamp() WHERE "id" = ${conversationId}::uuid`;
    return { kind: 'reserved', token, pair };
  });
}

function validateAnswer(answer: ProviderAnswer) {
  if (!answer || typeof answer.content !== 'string' || !answer.content.trim() || answer.content.length > 6000
    || !Array.isArray(answer.knowledgeEntryIds) || answer.knowledgeEntryIds.length > 5
    || answer.knowledgeEntryIds.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw unavailable();
  return { content: answer.content.trim(), ids: [...new Set(answer.knowledgeEntryIds.map(id => id.toLowerCase()))] };
}

async function complete(db: PrismaClient, conversationId: string, sessionId: string, reservation: Extract<Reservation, { kind: 'reserved' }>, answer: ProviderAnswer) {
  const checked = validateAnswer(answer);
  return db.$transaction(async tx => {
    const conversation = await lockConversation(tx, conversationId, sessionId);
    if (conversation.generationToken !== reservation.token || !conversation.leaseActive) throw new HttpError(409, 'ATTEMPT_REPLACED', 'A tentativa expirou ou foi substituída. Repita o envio.');
    if (checked.ids.length) {
      // Match the editorial lock order (resource, then entry) and serialize archival
      // with citation persistence, without holding locks during model generation.
      await tx.$queryRaw`SELECT r."id" FROM "Resource" r
        WHERE EXISTS (SELECT 1 FROM "KnowledgeEntry" e WHERE e."resourceId" = r."id" AND e."id" = ANY(${checked.ids}::uuid[]))
        ORDER BY r."id" FOR SHARE OF r`;
    }
    const entries = checked.ids.length ? await tx.$queryRaw<{ id: string; title: string; url: string }[]>`
      SELECT e."id", r."title", r."url" FROM "KnowledgeEntry" e
      JOIN "Resource" r ON r."id" = e."resourceId"
      WHERE e."id" = ANY(${checked.ids}::uuid[]) AND e."status" = 'PUBLISHED' AND (e."reviewedAt" IS NOT NULL OR e."operatorPublishedAt" IS NOT NULL)
        AND r."status" = 'PUBLISHED' AND (r."reviewedAt" IS NOT NULL OR r."operatorPublishedAt" IS NOT NULL)
      ORDER BY e."id" FOR SHARE OF e` : [];
    if (entries.length !== checked.ids.length) throw unavailable();
    const assistantMessage = await tx.message.update({ where: { id: reservation.pair.assistantMessage.id },
      data: { content: checked.content, status: 'COMPLETED', citations: { create: entries.map(entry => ({ knowledgeEntryId: entry.id, title: entry.title, url: entry.url })) } },
      select: messageSelect,
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { generationToken: null, generationExpiresAt: null } });
    return serializePair({ userMessage: reservation.pair.userMessage, assistantMessage });
  });
}

async function fail(db: PrismaClient, conversationId: string, sessionId: string, token: string, assistantId: string) {
  await db.$transaction(async tx => {
    // Compare-and-set also locks the conversation; stale workers cannot release another attempt.
    const released = await tx.conversation.updateMany({ where: { id: conversationId, sessionId, generationToken: token }, data: { generationToken: null, generationExpiresAt: null } });
    if (released.count) await tx.message.updateMany({ where: { id: assistantId, conversationId, status: 'PENDING' }, data: { status: 'FAILED', content: '' } });
  });
}

export async function sendMessage(db: PrismaClient, provider: AnswerProvider, timeoutMs: number,
  input: { conversationId: string; sessionId: string; clientMessageId: string; content: string }) {
  const content = input.content.trim();
  if (!content || content.length > 2000) throw new HttpError(400, 'INVALID_REQUEST', 'A pergunta deve ter entre 1 e 2.000 caracteres após remover espaços nas extremidades.');
  let reservation: Reservation;
  try {
    reservation = await reserve(db, input.conversationId, input.sessionId, input.clientMessageId.toLowerCase(), content, timeoutMs + 10000);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw unavailable();
  }
  if (reservation.kind === 'cached') return serializePair(reservation.pair);
  try {
    const answer = await generateWithTimeout(provider, content, timeoutMs);
    return await complete(db, input.conversationId, input.sessionId, reservation, answer);
  } catch (error) {
    // If the DB is temporarily unavailable, the expiring lease allows later recovery.
    await fail(db, input.conversationId, input.sessionId, reservation.token, reservation.pair.assistantMessage.id).catch(() => {});
    if (error instanceof HttpError) throw error;
    throw unavailable();
  }
}
