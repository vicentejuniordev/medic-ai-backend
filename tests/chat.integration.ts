import 'dotenv/config';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { buildApp } from '../src/build-app.js';
import { loadConfig } from '../src/config/env.js';
import { createDatabase } from '../src/lib/database.js';
import { demonstrationAnswer, type AnswerProvider, type ProviderAnswer } from '../src/modules/chat/provider.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const answer = (content = 'Resposta de teste'): ProviderAnswer => ({ content, knowledgeEntryIds: [] });
async function fixture(t: TestContext, provider?: AnswerProvider, timeoutMs = 5000) {
  assert.ok(process.env.TEST_DATABASE_URL, 'Defina TEST_DATABASE_URL para banco isolado');
  const config = { ...loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL }), chatTimeoutMs: timeoutMs };
  const db = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { database: db, answerProvider: provider, checkDatabase: async () => {}, closeDatabase: () => db.$disconnect() });
  let sessionId: string | undefined;
  const cleanups: Array<() => Promise<void>> = [];
  t.after(async () => { try {
    if (sessionId) await db.session.deleteMany({ where: { id: sessionId } });
    for (const cleanup of cleanups) await cleanup();
  } finally { await app.close(); } });
  const session = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: { origin: config.frontendOrigin } });
  assert.equal(session.statusCode, 201);
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const tokenHash = createHash('sha256').update(cookie.split('=')[1]!).digest('hex');
  sessionId = (await db.session.findUniqueOrThrow({ where: { tokenHash } })).id;
  const headers = { origin: config.frontendOrigin, cookie };
  const create = async (title?: string) => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/conversations', headers, payload: title === undefined ? {} : { title } });
    assert.equal(response.statusCode, 201, response.body);
    return response.json().id as string;
  };
  const send = (id: string, clientMessageId: string = randomUUID(), content = 'Pergunta de teste') => app.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers, payload: { content, clientMessageId } });
  return { app, db, config, headers, sessionId, create, send, cleanups };
}

test('chat determinístico: contrato, título, ordem, idempotência e propriedade', async t => {
  const f = await fixture(t);
  const id = await f.create();
  const clientId = randomUUID();
  const response = await f.send(id, clientId, '  Como explorar os temas?  ');
  assert.equal(response.statusCode, 200, response.body);
  const pair = response.json();
  assert.equal(pair.userMessage.content, 'Como explorar os temas?');
  assert.equal(pair.assistantMessage.content, demonstrationAnswer);
  assert.deepEqual(pair.assistantMessage.sources, []);
  assert.equal(pair.userMessage.clientMessageId, clientId);
  assert.equal(pair.assistantMessage.clientMessageId, clientId);
  assert.equal(pair.userMessage.status, 'completed');
  assert.equal(pair.assistantMessage.status, 'completed');
  assert.ok(pair.userMessage.createdAt < pair.assistantMessage.createdAt);
  assert.equal(pair.assistantMessage.generationToken, undefined);
  const conversation = await f.db.conversation.findUniqueOrThrow({ where: { id } });
  assert.equal(conversation.title, 'Como explorar os temas?');
  assert.equal(conversation.titleIsAutomatic, false);
  assert.equal(conversation.generationToken, null);
  const replay = await f.send(id, clientId.toUpperCase(), 'Como explorar os temas?');
  assert.deepEqual(replay.json(), pair);
  assert.equal((await f.db.conversation.findUniqueOrThrow({ where: { id } })).updatedAt.getTime(), conversation.updatedAt.getTime());
  const conflict = await f.send(id, clientId, 'Outro texto');
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.json().error.code, 'MESSAGE_CONFLICT');
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 2);
  const history = await f.app.inject({ url: `/api/v1/conversations/${id}/messages`, headers: f.headers });
  assert.deepEqual(history.json().items, [pair.userMessage, pair.assistantMessage]);
  const custom = await f.create('Nova conversa');
  assert.equal((await f.send(custom)).statusCode, 200);
  assert.equal((await f.db.conversation.findUniqueOrThrow({ where: { id: custom } })).title, 'Nova conversa');
  const foreign = await f.db.session.create({ data: { tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) } });
  try {
    const other = await f.db.conversation.create({ data: { sessionId: foreign.id, title: 'Alheia' } });
    assert.equal((await f.send(other.id)).statusCode, 404);
    assert.equal(await f.db.message.count({ where: { conversationId: other.id } }), 0);
  } finally { await f.db.session.delete({ where: { id: foreign.id } }); }
  assert.equal((await f.send(randomUUID())).statusCode, 404);
  assert.equal((await f.app.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: { origin: f.config.frontendOrigin }, payload: { clientMessageId: randomUUID(), content: 'Teste' } })).statusCode, 401);
  assert.equal((await f.app.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: { ...f.headers, origin: 'https://evil.example' }, payload: { clientMessageId: randomUUID(), content: 'Teste' } })).statusCode, 403);
});

test('chat: limite após trim e validação sem persistir envios inválidos', async t => {
  const f = await fixture(t);
  const id = await f.create();
  for (const payload of [{ content: '   ', clientMessageId: randomUUID() }, { content: 'a'.repeat(2001), clientMessageId: randomUUID() },
    { content: '😀'.repeat(1001), clientMessageId: randomUUID() }, { content: 123, clientMessageId: randomUUID() },
    { content: 'Teste', clientMessageId: 'invalid' }, { content: 'Teste' }, {}]) {
    const response = await f.app.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: f.headers, payload });
    assert.equal(response.statusCode, 400, response.body);
  }
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 0);
  const accepted = await f.send(id, randomUUID(), `  ${'a'.repeat(2000)}  `);
  assert.equal(accepted.statusCode, 200, accepted.body);
  assert.equal(accepted.json().userMessage.content.length, 2000);
  assert.equal((await f.db.conversation.findUniqueOrThrow({ where: { id } })).title.length, 55);
});

test('chat: falha do provedor e retry preservam IDs e não duplicam a pergunta', async t => {
  let calls = 0;
  const f = await fixture(t, { async generate() { if (++calls === 1) throw new Error('sensitive provider key'); return answer(); } });
  const id = await f.create();
  const clientId = randomUUID();
  const failed = await f.send(id, clientId);
  assert.equal(failed.statusCode, 503, failed.body);
  assert.equal(failed.json().error.code, 'CHAT_UNAVAILABLE');
  assert.ok(!failed.body.includes('sensitive'));
  const before = await f.db.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'asc' } });
  assert.deepEqual(before.map(m => m.status), ['COMPLETED', 'FAILED']);
  const retried = await f.send(id, clientId);
  assert.equal(retried.statusCode, 200, retried.body);
  assert.equal(retried.json().userMessage.id, before[0]!.id);
  assert.equal(retried.json().assistantMessage.id, before[1]!.id);
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 2);
  assert.deepEqual((await f.send(id, clientId)).json(), retried.json());
  assert.equal(calls, 2);
});

test('chat: duas instâncias serializam envios e permitem replay concluído durante outra geração', async t => {
  const started = deferred<void>();
  const release = deferred<ProviderAnswer>();
  t.after(() => release.resolve(answer()));
  const f = await fixture(t, { async generate() { started.resolve(); return release.promise; } });
  const db2 = createDatabase(f.config.databaseUrl);
  const app2 = await buildApp(f.config, { database: db2, checkDatabase: async () => {}, closeDatabase: () => db2.$disconnect() });
  t.after(() => app2.close());
  const id = await f.create();
  const clientId = randomUUID();
  const running = f.send(id, clientId);
  await started.promise;
  for (const [messageId, code] of [[clientId, 'MESSAGE_IN_PROGRESS'], [randomUUID(), 'CONVERSATION_BUSY']]) {
    const conflict = await app2.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: f.headers, payload: { content: 'Pergunta de teste', clientMessageId: messageId } });
    assert.equal(conflict.statusCode, 409, conflict.body);
    assert.equal(conflict.json().error.code, code);
    assert.equal(conflict.headers['retry-after'], '1');
  }
  release.resolve(answer());
  const completed = await running;
  assert.equal(completed.statusCode, 200, completed.body);
  const started2 = deferred<void>();
  const release2 = deferred<ProviderAnswer>();
  t.after(() => release2.resolve(answer()));
  const app3 = await buildApp(f.config, { database: db2, answerProvider: { async generate() { started2.resolve(); return release2.promise; } }, checkDatabase: async () => {}, closeDatabase: async () => {} });
  t.after(() => app3.close());
  const second = app3.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: f.headers, payload: { content: 'Segunda pergunta', clientMessageId: randomUUID() } });
  await started2.promise;
  const replay = await f.send(id, clientId);
  assert.deepEqual(replay.json(), completed.json());
  release2.resolve(answer('Segunda resposta'));
  assert.equal((await second).statusCode, 200);
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 4);
});

test('chat: disputa simultânea pelo mesmo ID reserva um único par de mensagens', async t => {
  let calls = 0;
  const started = deferred<void>(); const release = deferred<ProviderAnswer>();
  t.after(() => release.resolve(answer()));
  const provider: AnswerProvider = { async generate() { calls++; started.resolve(); return release.promise; } };
  const f = await fixture(t, provider);
  const db2 = createDatabase(f.config.databaseUrl);
  const app2 = await buildApp(f.config, { database: db2, answerProvider: provider, checkDatabase: async () => {}, closeDatabase: () => db2.$disconnect() });
  t.after(() => app2.close());
  const id = await f.create(); const clientMessageId = randomUUID();
  const a = f.send(id, clientMessageId);
  const b = app2.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: f.headers, payload: { content: 'Pergunta de teste', clientMessageId } });
  await started.promise;
  const first = await Promise.race([a, b]);
  assert.equal(first.statusCode, 409, first.body);
  assert.equal(first.json().error.code, 'MESSAGE_IN_PROGRESS');
  release.resolve(answer());
  const results = await Promise.all([a, b]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409]);
  assert.equal(calls, 1);
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 2);
});

test('chat: timeout cancela o sinal e resultado tardio não sobrescreve retry', async t => {
  let calls = 0;
  let aborted = false;
  const late = deferred<ProviderAnswer>();
  t.after(() => late.resolve(answer('Resposta tardia')));
  const f = await fixture(t, { async generate({ signal }) {
    if (++calls > 1) return answer('Resposta da repetição');
    signal.addEventListener('abort', () => { aborted = true; }, { once: true });
    return late.promise; // Intentionally ignores cancellation, exercising Promise.race.
  } }, 30);
  const id = await f.create();
  const clientId = randomUUID();
  const response = await f.send(id, clientId);
  assert.equal(response.statusCode, 503, response.body);
  assert.equal(aborted, true);
  const repeated = await f.send(id, clientId);
  assert.equal(repeated.statusCode, 200);
  late.resolve(answer('Resposta tardia'));
  await late.promise;
  assert.equal((await f.send(id, clientId)).json().assistantMessage.content, 'Resposta da repetição');
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 2);
});

test('chat: lease expirada permite retomada e impede gravação/liberação pelo worker antigo', async t => {
  const aStarted = deferred<void>(); const aRelease = deferred<ProviderAnswer>();
  const bStarted = deferred<void>(); const bRelease = deferred<ProviderAnswer>();
  t.after(() => { aRelease.resolve(answer()); bRelease.resolve(answer()); });
  const f = await fixture(t, { async generate() { aStarted.resolve(); return aRelease.promise; } });
  const db2 = createDatabase(f.config.databaseUrl);
  const app2 = await buildApp(f.config, { database: db2, answerProvider: { async generate() { bStarted.resolve(); return bRelease.promise; } }, checkDatabase: async () => {}, closeDatabase: () => db2.$disconnect() });
  t.after(() => app2.close());
  const id = await f.create(); const clientId = randomUUID();
  const oldAttempt = f.send(id, clientId);
  await aStarted.promise;
  await f.db.conversation.update({ where: { id }, data: { generationExpiresAt: new Date(0) } });
  const newerAttempt = app2.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers: f.headers, payload: { clientMessageId: clientId, content: 'Pergunta de teste' } });
  await bStarted.promise;
  const token = (await f.db.conversation.findUniqueOrThrow({ where: { id } })).generationToken;
  aRelease.resolve(answer('Antiga'));
  const stale = await oldAttempt;
  assert.equal(stale.statusCode, 409, stale.body);
  assert.equal(stale.json().error.code, 'ATTEMPT_REPLACED');
  assert.equal((await f.db.conversation.findUniqueOrThrow({ where: { id } })).generationToken, token);
  assert.equal(await f.db.message.count({ where: { conversationId: id, status: 'PENDING' } }), 1);
  bRelease.resolve(answer('Nova'));
  const completed = await newerAttempt;
  assert.equal(completed.statusCode, 200, completed.body);
  assert.equal(completed.json().assistantMessage.content, 'Nova');
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 2);
});

test('chat: nova pergunta recupera pendência abandonada sem apagá-la', async t => {
  const f = await fixture(t);
  const id = await f.create();
  const abandonedId = randomUUID();
  await f.db.message.createMany({ data: [
    { conversationId: id, clientMessageId: abandonedId, role: 'USER', status: 'COMPLETED', content: 'Pergunta anterior', createdAt: new Date(0) },
    { conversationId: id, clientMessageId: abandonedId, role: 'ASSISTANT', status: 'PENDING', content: '', createdAt: new Date(1) },
  ] });
  await f.db.conversation.update({ where: { id }, data: { generationToken: randomUUID(), generationExpiresAt: new Date(0) } });
  const completed = await f.send(id);
  assert.equal(completed.statusCode, 200, completed.body);
  const abandoned = await f.db.message.findFirstOrThrow({ where: { conversationId: id, clientMessageId: abandonedId, role: 'ASSISTANT' } });
  assert.equal(abandoned.status, 'FAILED');
  assert.equal(await f.db.message.count({ where: { conversationId: id } }), 4);
});

test('chat: excluir conversa ou expirar sessão durante geração impede persistir resposta', async t => {
  for (const action of ['delete', 'expire'] as const) {
    const started = deferred<void>(); const release = deferred<ProviderAnswer>();
    t.after(() => release.resolve(answer()));
    const f = await fixture(t, { async generate() { started.resolve(); return release.promise; } });
    const id = await f.create();
    const running = f.send(id);
    await started.promise;
    if (action === 'delete') {
      assert.equal((await f.app.inject({ method: 'DELETE', url: `/api/v1/conversations/${id}`, headers: f.headers })).statusCode, 204);
    } else {
      await f.db.session.update({ where: { id: f.sessionId }, data: { expiresAt: new Date(0) } });
    }
    release.resolve(answer());
    const result = await running;
    assert.equal(result.statusCode, 404, result.body);
    assert.equal(await f.db.message.count({ where: { conversationId: id, role: 'ASSISTANT', status: 'COMPLETED' } }), 0);
    assert.equal(await f.db.conversation.count({ where: { id } }), action === 'delete' ? 0 : 1);
  }
});

test('chat: citações verificadas, snapshots estáveis e rejeição de fontes/respostas inválidas', async t => {
  let output = answer();
  const f = await fixture(t, { async generate() { return output; } });
  const resource = await f.db.resource.create({ data: { title: 'Fonte sintética de teste', description: 'Fixture sem conteúdo clínico', topicId: 'prevention', url: `https://example.com/${randomUUID()}`, status: 'PUBLISHED', reviewedAt: new Date() } });
  f.cleanups.push(async () => { await f.db.knowledgeEntry.deleteMany({ where: { resourceId: resource.id } }); await f.db.resource.delete({ where: { id: resource.id } }); });
  const entry = await f.db.knowledgeEntry.create({ data: { resourceId: resource.id, content: 'Texto sintético de teste', status: 'PUBLISHED', reviewedAt: new Date() } });
  const id = await f.create(); const clientId = randomUUID();
  output = { content: 'Resposta de fixture', knowledgeEntryIds: [entry.id, entry.id] };
  const completed = await f.send(id, clientId);
  assert.equal(completed.statusCode, 200, completed.body);
  assert.deepEqual(completed.json().assistantMessage.sources, [{ title: resource.title, url: resource.url }]);
  assert.equal(await f.db.messageCitation.count({ where: { knowledgeEntryId: entry.id } }), 1);
  await f.db.resource.update({ where: { id: resource.id }, data: { title: 'Título alterado', status: 'ARCHIVED' } });
  assert.deepEqual((await f.send(id, clientId)).json(), completed.json());
  const archived = await f.send(id);
  assert.equal(archived.statusCode, 503);
  await f.db.resource.update({ where: { id: resource.id }, data: { status: 'PUBLISHED' } });
  await f.db.knowledgeEntry.update({ where: { id: entry.id }, data: { reviewedAt: null } });
  assert.equal((await f.send(id)).statusCode, 503);
  await f.db.knowledgeEntry.update({ where: { id: entry.id }, data: { reviewedAt: new Date(), status: 'DRAFT' } });
  assert.equal((await f.send(id)).statusCode, 503);
  await f.db.knowledgeEntry.update({ where: { id: entry.id }, data: { status: 'PUBLISHED' } });
  await f.db.resource.update({ where: { id: resource.id }, data: { reviewedAt: null } });
  assert.equal((await f.send(id)).statusCode, 503);
  for (const invalid of [{ content: 'Teste', knowledgeEntryIds: Array.from({ length: 6 }, () => randomUUID()) }, { content: '', knowledgeEntryIds: [] }, { content: 'a'.repeat(6001), knowledgeEntryIds: [] },
    { content: 'Teste', knowledgeEntryIds: [randomUUID()] }, { content: 'Teste', knowledgeEntryIds: ['not-uuid'] }]) {
    output = invalid;
    assert.equal((await f.send(id)).statusCode, 503);
  }
  assert.equal(await f.db.message.count({ where: { conversationId: id, role: 'ASSISTANT', status: 'COMPLETED' } }), 1);
  assert.equal((await f.db.conversation.findUniqueOrThrow({ where: { id } })).generationToken, null);
});
