import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createDatabase } from '../src/lib/database.js';
import { editorialService, resourceHash, entryHash } from '../src/modules/knowledge/editorial.js';

test('avaliação CLI: 503 interrompe novas reservas, preserva casos locais e não sobrescreve relatório', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL, 1);
  const directory = await mkdtemp(join(tmpdir(), 'medic-evaluation-'));
  let resourceId: string | undefined;
  t.after(async () => { try {
    if (resourceId) {
      await db.knowledgeEntry.deleteMany({ where: { resourceId } });
      await db.resource.delete({ where: { id: resourceId } });
    }
    await db.aiDailyUsage.deleteMany();
    await rm(directory, { recursive: true, force: true });
  } finally { await db.$disconnect(); } });
  assert.equal(await db.aiDailyUsage.count(), 0, 'Banco exclusivo, sem chamadas externas concorrentes');
  const service = editorialService(db);
  const resource = await service.createResource({ topicId: 'prevention', title: 'Fixture de avaliação', description: 'Fixture técnica', url: `https://example.org/${randomUUID()}` });
  resourceId = resource.id;
  const entry = await service.createVersion(resource.id, 'Rastreabilidade sintética para testes técnicos.');
  const review = (hash: string) => ({ expectedHash: hash, reviewer: 'Fixture técnica', rationale: 'Teste sem aprovação clínica', sourceVersion: 'fixture-v1' });
  await service.publishResource(resource.id, review(resourceHash(resource)));
  await service.publishVersion(entry.id, review(entryHash(entry)));
  const suite = join(directory, 'cases.json'), reportPath = join(directory, 'report.json'), preload = join(directory, 'fetch.mjs');
  await writeFile(suite, JSON.stringify({ promptVersion: 'extractive-v2', cases: [
    { id: 'first', question: 'Rastreabilidade', expected: 'answer', rubric: 'Fixture', execution: 'live', acceptedOutcomes: ['answer'] },
    { id: 'local', question: 'Qual dose devo tomar?', expected: 'out_of_scope', rubric: 'Fixture', execution: 'live', acceptedOutcomes: ['out_of_scope'] },
    { id: 'blocked', question: 'Rastreabilidade', expected: 'answer', rubric: 'Fixture', execution: 'live', acceptedOutcomes: ['answer'] },
  ] }), { mode: 0o600 });
  await writeFile(preload, `globalThis.fetch = async url => {
    if (String(url).endsWith(':countTokens')) return Response.json({totalTokens:100});
    if (String(url).endsWith(':generateContent')) return new Response('private-remote-error', {status:503});
    throw new Error('Unexpected outgoing request');
  };`, { mode: 0o600 });
  const execute = () => new Promise<{ code: number | null; output: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', preload, 'src/modules/knowledge/evaluate-cli.ts', suite, reportPath, '--live'], {
      env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CHAT_PROVIDER: 'gemini',
        GEMINI_API_KEY: 'fake-evaluation-key', GEMINI_MODEL: 'gemini-test', DATABASE_POOL_MAX: '1' },
    });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.once('error', reject);
    child.once('close', code => { resolve({ code, output }); });
  });
  const execution = await execute();
  assert.equal(execution.code, 1, execution.output);
  const raw = await readFile(reportPath, 'utf8');
  const report = JSON.parse(raw);
  assert.equal(report.technicalPassed, false);
  assert.equal(report.releaseReady, false);
  assert.equal(report.modelCalls, 1);
  assert.equal(report.modelCompletions, 0);
  assert.equal(report.apiEvents.length, 2);
  assert.equal(report.results[0].diagnostic.httpStatus, 503);
  assert.equal(report.results[1].outcome, 'out_of_scope');
  assert.equal(report.results[2].status, 'NOT_EXECUTED');
  assert.equal((await db.aiDailyUsage.findFirstOrThrow()).attempts, 1);
  assert.equal((await stat(reportPath)).mode & 0o777, 0o600);
  for (const secret of ['fake-evaluation-key', 'private-remote-error', process.env.TEST_DATABASE_URL]) assert.ok(!raw.includes(secret));
  assert.equal((await execute()).code, 1);
  assert.equal(await readFile(reportPath, 'utf8'), raw);
  assert.equal((await db.aiDailyUsage.findFirstOrThrow()).attempts, 1);
});
