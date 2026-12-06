import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from '../src/lib/database.js';
import { corpusSnapshot, importDraftCorpus, parseCorpus } from '../src/modules/knowledge/corpus.js';
import { editorialService, entryHash, resourceHash } from '../src/modules/knowledge/editorial.js';
import { verifyCorpus } from '../src/modules/knowledge/verification.js';

test('corpus: importação idempotente, rollback e hash da base publicada', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const urls = [`https://fixture.gov.br/${randomUUID()}`, `https://fixture.gov.br/${randomUUID()}`];
  t.after(async () => { try {
    const resources = await db.resource.findMany({ where: { url: { in: urls } } });
    await db.knowledgeEntry.deleteMany({ where: { resourceId: { in: resources.map(row => row.id) } } });
    await db.resource.deleteMany({ where: { url: { in: urls } } });
  } finally { await db.$disconnect(); } });
  const rows = parseCorpus({ status: 'DRAFT_REQUIRES_HUMAN_REVIEW', items: [{ topicId: 'prevention', title: 'Fixture', description: 'Teste técnico sintético', url: urls[0], content: 'Fixture técnica para conferir importação e revisão sem conteúdo clínico.', sourceVersion: 'fixture-v1', audience: 'Testes' }] });
  const before = await corpusSnapshot(db);
  const ids = await importDraftCorpus(db, rows);
  assert.deepEqual(await importDraftCorpus(db, rows), ids);
  const resource = await db.resource.findUniqueOrThrow({ where: { id: ids[0] } });
  const entry = await db.knowledgeEntry.findFirstOrThrow({ where: { resourceId: resource.id } });
  assert.equal(resource.status, 'DRAFT'); assert.equal(entry.reviewedAt, null);
  assert.equal(await db.knowledgeEntry.count({ where: { resourceId: resource.id } }), 1);
  assert.equal((await corpusSnapshot(db)).corpusHash, before.corpusHash);
  await assert.rejects(importDraftCorpus(db, [{ ...rows[0]!, url: urls[1]! }, { ...rows[0]!, title: 'Metadados divergentes' }]));
  assert.equal(await db.resource.count({ where: { url: urls[1] } }), 0);
  const review = (hash: string) => ({ expectedHash: hash, reviewer: 'Fixture técnica', rationale: 'Teste, sem aprovação clínica', sourceVersion: 'fixture-v1' });
  const service = editorialService(db);
  await service.publishResource(resource.id, review(resourceHash(resource)));
  await service.publishVersion(entry.id, review(entryHash(entry)));
  const published = await corpusSnapshot(db);
  assert.notEqual(published.corpusHash, before.corpusHash);
  assert.equal(published.eligibleEntries, before.eligibleEntries + 1);
  assert.equal(published.corpusHash, (await corpusSnapshot(db)).corpusHash);
  assert.ok(published.resources.find(row => row.id === resource.id)!.entries[0]!.reviews.length);
  await service.archiveResource(resource.id);
  assert.equal((await corpusSnapshot(db)).corpusHash, before.corpusHash);
});

test('verificação B34: exige publicação, auditoria exata, manifesto e recuperação sem mutações', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const url = `https://fixture.gov.br/${randomUUID()}`;
  t.after(async () => { try {
    const resource = await db.resource.findUnique({ where: { url } });
    if (resource) {
      await db.knowledgeEntry.deleteMany({ where: { resourceId: resource.id } });
      await db.resource.delete({ where: { id: resource.id } });
    }
  } finally { await db.$disconnect(); } });
  const items = parseCorpus({ status: 'DRAFT_REQUIRES_HUMAN_REVIEW', items: [{ topicId: 'prevention', title: 'Fixture B34',
    description: 'Teste técnico', url, content: 'Rastreabilidade sintética de documentos.', sourceVersion: 'fixture-v1', audience: 'Testes' }] });
  const checks = [{ topicId: 'prevention', question: 'rastreabilidade', expectedMatch: true },
    { topicId: 'prevention', question: 'semcorrespondenciasintetica', expectedMatch: false }];
  const ids = await importDraftCorpus(db, items);
  const resource = await db.resource.findUniqueOrThrow({ where: { id: ids[0] } });
  const entry = await db.knowledgeEntry.findFirstOrThrow({ where: { resourceId: resource.id } });
  const draftReport = await verifyCorpus(db, items, checks);
  assert.equal(draftReport.status, 'TECHNICAL_CHECK_FAILED');
  assert.ok(draftReport.results[0]!.issues.includes('RESOURCE_NOT_PUBLISHED_REVIEWED'));
  const service = editorialService(db);
  const review = (hash: string) => ({ expectedHash: hash, reviewer: 'Fixture técnica', rationale: 'Teste sem aprovação clínica', sourceVersion: 'fixture-v1' });
  await service.publishResource(resource.id, review(resourceHash(resource)));
  await service.publishVersion(entry.id, review(entryHash(entry)));
  const before = await corpusSnapshot(db);
  const quotas = await db.aiDailyUsage.count();
  const report = await verifyCorpus(db, items, checks);
  assert.equal(report.status, 'TECHNICAL_CHECK_PASSED');
  assert.ok(report.results[0]!.resourceReviewId);
  assert.ok(report.results[0]!.entryReviewId);
  assert.ok(report.results[0]!.retrieval.every(row => row.matchesExpected));
  assert.equal(report.humanApprovalGranted, false);
  assert.equal(report.publicationPerformed, false);
  assert.equal(report.geminiCalled, false);
  assert.equal(await db.aiDailyUsage.count(), quotas);
  assert.deepEqual(await corpusSnapshot(db), before);
  const verifyIssues = async (expected: string) => {
    const result = await verifyCorpus(db, items, checks);
    assert.equal(result.status, 'TECHNICAL_CHECK_FAILED');
    assert.ok(result.results[0]!.issues.includes(expected), JSON.stringify(result));
  };
  await db.resource.update({ where: { id: resource.id }, data: { title: 'Metadados alterados diretamente' } });
  await verifyIssues('MANIFEST_METADATA_MISMATCH');
  await verifyIssues('RESOURCE_AUDIT_MISMATCH');
  await db.resource.update({ where: { id: resource.id }, data: { title: resource.title } });
  const audit = await db.editorialReview.findFirstOrThrow({ where: { knowledgeEntryId: entry.id } });
  await db.editorialReview.update({ where: { id: audit.id }, data: { contentHash: '0'.repeat(64) } });
  await verifyIssues('VERSION_AUDIT_MISMATCH');
  await db.editorialReview.update({ where: { id: audit.id }, data: { contentHash: audit.contentHash } });
  const changed = await verifyCorpus(db, [{ ...items[0]!, content: 'Outra versão' }], checks);
  assert.ok(changed.results[0]!.issues.includes('MANIFEST_CONTENT_MISMATCH'));
  const wrongExpectation = await verifyCorpus(db, items, [{ ...checks[0]!, question: 'semcorrespondenciasintetica' }]);
  assert.ok(wrongExpectation.results[0]!.issues.includes('RETRIEVAL_EXPECTATION_MISMATCH'));
  const noPositive = await verifyCorpus(db, items, [checks[1]!]);
  assert.ok(noPositive.results[0]!.issues.includes('POSITIVE_RETRIEVAL_CHECK_MISSING'));
  await service.archiveVersion(entry.id);
  await verifyIssues('PUBLISHED_VERSION_MISSING_OR_INVALID');
});
