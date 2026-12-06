import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

test('pacote de revisão preserva hashes e pendências, recusa skips e não concede aprovação', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'medic-review-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const reportPath = join(directory, 'report.json'), unitPath = join(directory, 'unit.tap'), integrationPath = join(directory, 'integration.tap'), output = join(directory, 'review.json');
  await writeFile(reportPath, JSON.stringify({ status: 'PENDING_HUMAN_REVIEW', technicalPassed: false, model: 'gemini-test',
    promptHash: 'a'.repeat(64), suiteHash: 'b'.repeat(64), corpusHash: 'c'.repeat(64), retrievalVersion: 'test',
    secret: 'private-error-payload', releaseReview: { approvedBy: 'Untrusted input' },
    results: [{ id: 'failed', execution: 'live', status: 'EXECUTION_FAILED', matchesExpectedDecision: false },
      { id: 'manual', execution: 'manual', status: 'MANUAL_SCENARIO_REQUIRED' }],
  }));
  const tap = 'TAP version 13\n1..2\n# tests 2\n# pass 2\n# fail 0\n# skipped 0\n';
  await writeFile(unitPath, tap);
  await writeFile(integrationPath, tap);
  const execute = (path = output) => spawnSync(process.execPath, ['scripts/prepare-evaluation-review.mjs', reportPath, unitPath, integrationPath, path], { encoding: 'utf8' });
  const run = execute();
  assert.equal(run.status, 0, run.stderr);
  const raw = await readFile(output, 'utf8'), review = JSON.parse(raw);
  assert.equal(review.decision, 'PENDING');
  assert.equal(review.reviewer, null);
  assert.equal(review.releaseReady, false);
  assert.equal(review.report.technicalPassed, false);
  assert.equal(review.report.promptHash, 'a'.repeat(64));
  assert.match(review.report.sha256, /^[a-f0-9]{64}$/);
  assert.ok(review.caseReviews.every((row: { decision: string }) => row.decision === 'PENDING'));
  assert.equal(review.technicalEvidence.length, 2);
  assert.ok(!raw.includes('private-error-payload'));
  assert.ok(!raw.includes('Untrusted input'));
  assert.equal((await stat(output)).mode & 0o777, 0o600);
  assert.equal(execute().status, 1);
  assert.equal(await readFile(output, 'utf8'), raw);
  await writeFile(unitPath, tap.replace('# skipped 0', '# skipped 1'));
  assert.equal(execute(join(directory, 'skipped-review.json')).status, 1);
});
