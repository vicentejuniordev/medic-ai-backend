import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseRetrievalChecks } from '../src/modules/knowledge/verification.js';

test('verificação: casos exigem expectativas explícitas e entrada limitada', () => {
  const row = { topicId: 'prevention', question: 'Rastreabilidade', expectedMatch: true };
  assert.deepEqual(parseRetrievalChecks([row]), [row]);
  for (const value of [null, [], [null], [{ ...row, expectedMatch: undefined }], [{ ...row, question: '' }],
    [{ ...row, question: 'a'.repeat(2001) }], Array(101).fill(row)]) assert.throws(() => parseRetrievalChecks(value));
});

test('verificação: conjunto histórico da base oficial preserva quatro temas e o falso negativo da busca AND', async () => {
  const checks = parseRetrievalChecks(JSON.parse(await readFile('knowledge/retrieval-checks.json', 'utf8')));
  for (const topic of ['prevention', 'vaccines', 'habits', 'nutrition']) {
    assert.equal(checks.filter(row => row.topicId === topic && row.expectedMatch).length, 2);
  }
  assert.equal(checks.filter(row => !row.expectedMatch).length, 1);
});
