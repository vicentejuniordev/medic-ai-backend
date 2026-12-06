import 'dotenv/config';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from '../src/lib/database.js';
import { editorialService, resourceHash, entryHash } from '../src/modules/knowledge/editorial.js';
import { retrieveEvidence, reserveDailyGeneration } from '../src/modules/knowledge/retrieval.js';
import { createGroundedProvider, insufficientAnswer } from '../src/modules/chat/grounded.js';
import { buildApp } from '../src/build-app.js';
import { loadConfig } from '../src/config/env.js';

async function fixture(t: TestContext) {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const service = editorialService(db);
  const resources: string[] = [];
  const sessions: string[] = [];
  const cleanups: Array<() => Promise<unknown>> = [];
  t.after(async () => { try {
    for (const cleanup of cleanups) await cleanup();
    await db.session.deleteMany({ where: { id: { in: sessions } } });
    await db.knowledgeEntry.deleteMany({ where: { resourceId: { in: resources } } });
    await db.resource.deleteMany({ where: { id: { in: resources } } });
  } finally { await db.$disconnect(); } });
  const draft = async (content = 'Rastreabilidade sintética para conferir o funcionamento do índice textual e da seleção de evidências.') => {
    const resource = await service.createResource({ topicId: 'prevention', title: 'Recurso sintético de teste', description: 'Fixture sem recomendações clínicas', url: `https://example.org/${randomUUID()}` });
    resources.push(resource.id);
    const entry = await service.createVersion(resource.id, content);
    return { resource, entry };
  };
  const review = (hash: string) => ({ reviewer: 'Revisor sintético de testes', rationale: 'Fixture técnica, sem aprovação de conteúdo clínico', sourceVersion: 'fixture-v1', expectedHash: hash });
  const publish = async (item: Awaited<ReturnType<typeof draft>>) => {
    await service.publishResource(item.resource.id, review(resourceHash(item.resource)));
    await service.publishVersion(item.entry.id, review(entryHash(item.entry)));
    return item;
  };
  return { db, service, draft, review, publish, sessions, cleanups };
}
const signal = () => new AbortController().signal;

test('editorial: revisão vinculada ao hash, versões concorrentes, imutabilidade e arquivo', async t => {
  const f = await fixture(t);
  const item = await f.draft();
  await assert.rejects(f.service.publishVersion(item.entry.id, f.review(entryHash(item.entry))));
  await assert.rejects(f.service.publishResource(item.resource.id, f.review('outdated-hash')));
  assert.equal(await f.db.editorialReview.count({ where: { resourceId: item.resource.id } }), 0);
  await f.publish(item);
  const audit = await f.db.editorialReview.findFirstOrThrow({ where: { knowledgeEntryId: item.entry.id } });
  assert.equal(audit.contentHash, entryHash(item.entry)); assert.equal(audit.reviewer, f.review('').reviewer); assert.equal(audit.sourceUrl, item.resource.url);
  await assert.rejects(f.service.updateResource(item.resource.id, { ...item.resource, title: 'Alterado' }));
  await assert.rejects(f.db.knowledgeEntry.update({ where: { id: item.entry.id }, data: { content: 'Alteração retroativa proibida' } }));
  const versions = await Promise.all([f.service.createVersion(item.resource.id, 'Segunda versão sintética para teste de rastreabilidade.'), f.service.createVersion(item.resource.id, 'Terceira versão sintética para teste de rastreabilidade.')]);
  assert.deepEqual(versions.map(v => v.version).sort(), [2, 3]);
  const latest = versions.find(v => v.version === 3)!;
  await f.service.publishVersion(latest.id, f.review(entryHash(latest)));
  await assert.rejects(f.service.publishVersion(versions.find(v => v.version === 2)!.id, f.review(entryHash(versions.find(v => v.version === 2)!))));
  assert.equal((await f.db.knowledgeEntry.findUniqueOrThrow({ where: { id: item.entry.id } })).status, 'ARCHIVED');
  await assert.rejects(f.db.knowledgeEntry.update({ where: { id: item.entry.id }, data: { content: 'Arquivo também é imutável' } }));
  await assert.rejects(f.db.knowledgeEntry.create({ data: { resourceId: item.resource.id, version: 3, content: 'Duplicata' } }));
  await f.service.archiveResource(item.resource.id);
  await f.service.reopenResource(item.resource.id);
  assert.equal((await f.db.knowledgeEntry.findUniqueOrThrow({ where: { id: latest.id } })).status, 'ARCHIVED');
  const edited = await f.service.updateResource(item.resource.id, { ...item.resource, title: 'Nova revisão sintética' });
  assert.equal(edited.reviewedAt, null);
  await assert.rejects(f.service.publishResource(edited.id, f.review(resourceHash(item.resource))));
  assert.equal((await f.db.knowledgeEntry.findUniqueOrThrow({ where: { id: item.entry.id } })).content, item.entry.content);
});

test('recuperação PostgreSQL: publicação/revisão, termos literais, stopwords, orçamento e índice', async t => {
  const f = await fixture(t);
  const published = await f.publish(await f.draft());
  const hidden = await f.draft();
  assert.deepEqual((await retrieveEvidence(f.db, 'RASTREABILIDADE', signal())).map(e => e.id), [published.entry.id]);
  assert.deepEqual((await retrieveEvidence(f.db, 'O que é rastreabilidade?', signal())).map(e => e.id), [published.entry.id]);
  assert.deepEqual((await retrieveEvidence(f.db, 'O que É rastreabilidade?', signal())).map(e => e.id), [published.entry.id]);
  assert.deepEqual(await retrieveEvidence(f.db, 'é', signal()), []);
  assert.deepEqual(await retrieveEvidence(f.db, 'de e o a', signal()), []);
  assert.deepEqual(await retrieveEvidence(f.db, "') OR true --", signal()), []);
  await f.db.knowledgeEntry.update({ where: { id: hidden.entry.id }, data: { status: 'PUBLISHED', reviewedAt: new Date() } });
  assert.deepEqual((await retrieveEvidence(f.db, 'rastreabilidade', signal())).map(e => e.id), [published.entry.id]);
  await f.db.resource.update({ where: { id: published.resource.id }, data: { reviewedAt: null } });
  assert.deepEqual(await retrieveEvidence(f.db, 'rastreabilidade', signal()), []);
  await f.db.resource.update({ where: { id: published.resource.id }, data: { reviewedAt: new Date() } });
  await f.db.knowledgeEntry.update({ where: { id: published.entry.id }, data: { reviewedAt: null } });
  assert.deepEqual(await retrieveEvidence(f.db, 'rastreabilidade', signal()), []);
  await f.db.knowledgeEntry.update({ where: { id: published.entry.id }, data: { reviewedAt: new Date() } });
  await f.publish(await f.draft('Rastreabilidade ' + 'texto sintético '.repeat(350)));
  const small = await retrieveEvidence(f.db, 'rastreabilidade', signal(), 1000);
  assert.ok(JSON.stringify(small).length <= 1000);
  assert.deepEqual(small.map(e => e.id), [published.entry.id]);
  // Tiny fixture tables may legitimately use a cheaper btree/scan. Validate the
  // actual index definition rather than asserting a cost-based planner choice.
  const indexes = await f.db.$queryRaw<{ indexdef: string }[]>`
    SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'KnowledgeEntry_content_search_idx'`;
  assert.equal(indexes.length, 1);
  assert.match(indexes[0]!.indexdef, /USING gin/i);
  assert.match(indexes[0]!.indexdef, /portuguese/);
  assert.match(indexes[0]!.indexdef, /PUBLISHED/);
  await assert.rejects(retrieveEvidence(f.db, 'a'.repeat(2001), signal()));
});

test('quota diária: reserva atômica compartilhada não ultrapassa o limite com concorrência', async t => {
  const f = await fixture(t);
  const rows = await f.db.$queryRaw<{ day: Date }[]>`SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date AS "day"`;
  const day = rows[0]!.day;
  assert.equal(await f.db.aiDailyUsage.count({ where: { day } }), 0, 'Banco deve ser exclusivo e sem chamadas externas concorrentes');
  f.cleanups.push(() => f.db.aiDailyUsage.deleteMany({ where: { day } }));
  const second = createDatabase(process.env.TEST_DATABASE_URL!);
  f.cleanups.push(() => second.$disconnect());
  const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => reserveDailyGeneration(i % 2 ? f.db : second, 3, signal())));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 3);
  assert.equal((await f.db.aiDailyUsage.findUniqueOrThrow({ where: { day } })).attempts, 3);
});

test('chat fundamentado HTTP: fontes reais do banco, replay, rejeição de citação e arquivo durante geração', async t => {
  const f = await fixture(t);
  const item = await f.publish(await f.draft());
  let calls = 0, reservations = 0, forged = false, archiveDuringGeneration = false;
  const provider = createGroundedProvider({
    retrieve: (question, signal) => retrieveEvidence(f.db, question, signal),
    reserve: async () => { reservations++; },
    model: { async select() {
      calls++;
      if (archiveDuringGeneration) await f.service.archiveResource(item.resource.id);
      return { decision: 'answer', answer: 'A rastreabilidade permite conferir a origem das informações usadas na resposta.', passages: [{ knowledgeEntryId: forged ? randomUUID() : item.entry.id, quote: item.entry.content }] };
    } },
  });
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL });
  const app = await buildApp(config, { database: f.db, answerProvider: provider, checkDatabase: async () => {}, closeDatabase: async () => {} });
  t.after(() => app.close());
  const session = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: { origin: config.frontendOrigin } });
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const { createHash } = await import('node:crypto');
  f.sessions.push((await f.db.session.findUniqueOrThrow({ where: { tokenHash: createHash('sha256').update(cookie.split('=')[1]!).digest('hex') } })).id);
  const headers = { origin: config.frontendOrigin, cookie };
  const conversation = await app.inject({ method: 'POST', url: '/api/v1/conversations', headers, payload: {} });
  const id = conversation.json().id;
  const send = (content: string, clientMessageId = randomUUID()) => app.inject({ method: 'POST', url: `/api/v1/conversations/${id}/messages`, headers, payload: { content, clientMessageId } });
  const clientId = randomUUID();
  const response = await send('Rastreabilidade', clientId);
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json().assistantMessage.sources, [{ title: item.resource.title, url: item.resource.url }]);
  assert.ok(response.json().assistantMessage.content.startsWith('A rastreabilidade'));
  assert.ok(!response.json().assistantMessage.content.includes(item.entry.content));
  assert.equal(response.json().assistantMessage.passages, undefined);
  const history = await app.inject({ url: `/api/v1/conversations/${id}/messages`, headers });
  assert.equal(history.statusCode, 200);
  assert.ok(history.body.includes('A rastreabilidade'));
  assert.ok(!history.body.includes(item.entry.content));
  assert.deepEqual((await send('Rastreabilidade', clientId)).json(), response.json()); assert.equal(calls, 1); assert.equal(reservations, 1);
  forged = true;
  assert.equal((await send('Rastreabilidade')).statusCode, 503);
  forged = false; archiveDuringGeneration = true;
  assert.equal((await send('Rastreabilidade')).statusCode, 503);
  assert.deepEqual((await send('Rastreabilidade', clientId)).json(), response.json());
  const empty = await send('Rastreabilidade');
  assert.equal(empty.statusCode, 200); assert.equal(empty.json().assistantMessage.content, insufficientAnswer); assert.deepEqual(empty.json().assistantMessage.sources, []);
});

test('Gemini configurado na aplicação: capacidades e base vazia sem chamada externa', async t => {
  const f = await fixture(t);
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CHAT_PROVIDER: 'gemini', GEMINI_API_KEY: 'fake-never-call', GEMINI_MODEL: 'gemini-test' });
  const app = await buildApp(config, { database: f.db, checkDatabase: async () => {}, closeDatabase: async () => {} });
  t.after(() => app.close());
  assert.deepEqual((await app.inject('/api/v1/capabilities')).json(), { chatMode: 'grounded-experimental' });
  const session = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: { origin: config.frontendOrigin } });
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const { createHash } = await import('node:crypto');
  f.sessions.push((await f.db.session.findUniqueOrThrow({ where: { tokenHash: createHash('sha256').update(cookie.split('=')[1]!).digest('hex') } })).id);
  const headers = { origin: config.frontendOrigin, cookie };
  const conversation = await app.inject({ method: 'POST', url: '/api/v1/conversations', headers, payload: {} });
  const response = await app.inject({ method: 'POST', url: `/api/v1/conversations/${conversation.json().id}/messages`, headers, payload: { content: 'TermoSemCorrespondenciaSintetico', clientMessageId: randomUUID() } });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().assistantMessage.content, insufficientAnswer);
  assert.equal(await f.db.aiDailyUsage.count(), 0);
});
