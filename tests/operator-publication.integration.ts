import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createDatabase } from '../src/lib/database.js';
import { loadConfig } from '../src/config/env.js';
import { buildApp } from '../src/build-app.js';
import { parseOperatorCorpus, publishOperatorCorpus } from '../src/modules/knowledge/operator-publication.js';
import { retrieveEvidence } from '../src/modules/knowledge/retrieval.js';
import { corpusSnapshot } from '../src/modules/knowledge/corpus.js';
import { createGroundedProvider } from '../src/modules/chat/grounded.js';

test('publicação sem revisão: pergunta natural, variações, biblioteca, citação e arquivamento', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const items = parseOperatorCorpus(JSON.parse(await readFile('knowledge/nutrition.operator-authorized.json', 'utf8')));
  const item = { ...items[0]!, url: `https://fixture.gov.br/${randomUUID()}` };
  const extraUrl = `https://fixture.gov.br/${randomUUID()}`;
  const sessions: string[] = [];
  t.after(async () => { try {
    await db.session.deleteMany({ where: { id: { in: sessions } } });
    const resources = await db.resource.findMany({ where: { url: { in: [item.url, extraUrl] } } });
    await db.knowledgeEntry.deleteMany({ where: { resourceId: { in: resources.map(row => row.id) } } });
    await db.resource.deleteMany({ where: { url: { in: [item.url, extraUrl] } } });
  } finally { await db.$disconnect(); } });
  const before = await corpusSnapshot(db);
  const [id] = await publishOperatorCorpus(db, [item]);
  const entry = await db.knowledgeEntry.findUniqueOrThrow({ where: { id } });
  const resource = await db.resource.findUniqueOrThrow({ where: { id: entry.resourceId } });
  assert.equal(entry.reviewedAt, null); assert.equal(resource.reviewedAt, null);
  assert.ok(entry.operatorPublishedAt); assert.ok(resource.operatorPublishedAt);
  assert.equal(await db.editorialReview.count({ where: { OR: [{ resourceId: resource.id }, { knowledgeEntryId: id }] } }), 0);
  assert.deepEqual(await publishOperatorCorpus(db, [item]), [id]);
  assert.deepEqual(await db.knowledgeEntry.findUniqueOrThrow({ where: { id } }), entry);
  assert.equal((await corpusSnapshot(db)).eligibleEntries, before.eligibleEntries + 1);
  assert.notEqual((await corpusSnapshot(db)).corpusHash, before.corpusHash);
  const signal = () => new AbortController().signal;
  for (const question of ['Como posso ter uma alimentação saudável?', 'como ter uma alimentacao saudavel', 'Como ter uma alimentaçao suadavel?']) {
    assert.equal((await retrieveEvidence(db, question, signal()))[0]?.id, id, question);
  }
  assert.deepEqual(await retrieveEvidence(db, 'termoexclusivosemcorrespondencia', signal()), []);
  await db.knowledgeEntry.update({ where: { id }, data: { operatorPublishedAt: null } });
  assert.deepEqual(await retrieveEvidence(db, 'alimentação saudável', signal()), []);
  await db.knowledgeEntry.update({ where: { id }, data: { operatorPublishedAt: entry.operatorPublishedAt } });
  await db.resource.update({ where: { id: resource.id }, data: { operatorPublishedAt: null } });
  assert.deepEqual(await retrieveEvidence(db, 'alimentação saudável', signal()), []);
  await db.resource.update({ where: { id: resource.id }, data: { operatorPublishedAt: resource.operatorPublishedAt } });
  await assert.rejects(db.knowledgeEntry.update({ where: { id }, data: { content: 'Conteúdo alterado sem nova versão.' } }));
  await assert.rejects(publishOperatorCorpus(db, [{ ...item, url: extraUrl }, { ...item, content: 'Conteúdo divergente.' }]));
  assert.equal(await db.resource.count({ where: { url: extraUrl } }), 0);

  let archive = false;
  const provider = createGroundedProvider({ retrieve: (q, s) => retrieveEvidence(db, q, s), reserve: async () => {},
    model: { async select({ evidence }) {
      assert.ok(evidence.some(row => row.id === id));
      if (archive) await db.resource.update({ where: { id: resource.id }, data: { status: 'ARCHIVED' } });
      return { decision: 'answer', answer: 'Prefira alimentos in natura ou minimamente processados e preparações culinárias no dia a dia.',
        passages: [{ knowledgeEntryId: id, quote: 'a alimentação pode se apoiar principalmente em alimentos in natura ou minimamente processados e em preparações culinárias.' }] };
    } },
  });
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL });
  const app = await buildApp(config, { database: db, answerProvider: provider, checkDatabase: async () => {}, closeDatabase: async () => {} });
  t.after(() => app.close());
  const library = await app.inject(`/api/v1/resources?topicId=nutrition&q=${encodeURIComponent(item.title)}`);
  assert.ok(library.json().items.some((row: { id: string }) => row.id === resource.id));
  const session = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: { origin: config.frontendOrigin } });
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  sessions.push((await db.session.findUniqueOrThrow({ where: { tokenHash: createHash('sha256').update(cookie.split('=')[1]!).digest('hex') } })).id);
  const headers = { origin: config.frontendOrigin, cookie };
  const conversation = await app.inject({ method: 'POST', url: '/api/v1/conversations', headers, payload: {} });
  const send = () => app.inject({ method: 'POST', url: `/api/v1/conversations/${conversation.json().id}/messages`, headers,
    payload: { content: 'Como posso ter uma alimentação saudável?', clientMessageId: randomUUID() } });
  const response = await send();
  assert.equal(response.statusCode, 200, response.body);
  assert.ok(response.json().assistantMessage.content.startsWith('Prefira alimentos'));
  assert.deepEqual(response.json().assistantMessage.sources, [{ title: item.title, url: item.url }]);
  archive = true;
  assert.equal((await send()).statusCode, 503);
  assert.equal((await corpusSnapshot(db)).corpusHash, before.corpusHash);
  await assert.rejects(publishOperatorCorpus(db, [item]));
});
