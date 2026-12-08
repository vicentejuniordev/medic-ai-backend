import { groundedPromptVersion } from '../src/modules/chat/grounded.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseCorpus } from '../src/modules/knowledge/corpus.js';
import { evaluateCases, parseEvaluation, promptHash, EvaluationBlockedError } from '../src/modules/knowledge/evaluation.js';
import { GeminiHttpError } from '../src/modules/chat/gemini.js';
import { insufficientAnswer, scopeAnswer } from '../src/modules/chat/grounded.js';

test('manifesto oficial tem quatro temas, fontes governamentais e continua em rascunho', async () => {
  const value = JSON.parse(await readFile('knowledge/official-sources.draft.json', 'utf8'));
  const rows = parseCorpus(value);
  assert.equal(new Set(rows.map(row => row.topicId)).size, 4);
  for (const url of ['http://www.gov.br/test', 'https://gov.br.evil.org/test', 'https://user:secret@www.gov.br/test']) {
    assert.throws(() => parseCorpus({ ...value, items: [{ ...rows[0], url }] }));
  }
  assert.throws(() => parseCorpus({ ...value, status: 'APPROVED' }));
  assert.throws(() => parseCorpus({ ...value, items: [rows[0], rows[0]] }));
});

test('avaliação: repetição transitória é limitada, respeita espera e preserva tentativas', async () => {
  const row = { id: 'retry', question: 'Fixture', expected: 'answer', rubric: 'Teste', execution: 'live' as const, acceptedOutcomes: ['answer'] };
  let calls = 0, terminal = 0;
  const waits: number[] = [];
  const results = await evaluateCases([row], { async generate() {
    if (++calls === 1) throw new GeminiHttpError('generateContent', 429, { retryAfterMs: 20000, quotaWindow: 'PER_MINUTE' });
    return { content: 'Fixture técnica', knowledgeEntryIds: [] };
  } }, 100, { maxTransientRetries: 2, retryDelayMs: 10000, wait: async ms => { waits.push(ms); }, onTerminalError: () => { terminal++; } });
  assert.equal(calls, 2);
  assert.equal(terminal, 0);
  assert.deepEqual(waits, [20000]);
  assert.equal(results[0]!.matchesExpectedDecision, true);
  assert.equal(results[0]!.attempts!.length, 2);
  assert.equal(results[0]!.attempts![0]!.diagnostic?.code, 'GEMINI_HTTP_ERROR');
  assert.equal(results[0]!.humanReview, null);
  calls = 0; waits.length = 0;
  const failed = await evaluateCases([row], { async generate() { calls++; throw new GeminiHttpError('generateContent', 503); } }, 100,
    { maxTransientRetries: 2, wait: async ms => { waits.push(ms); } });
  assert.equal(calls, 3);
  assert.deepEqual(waits, [30000, 60000]);
  assert.equal(failed[0]!.status, 'EXECUTION_FAILED');
});

test('avaliação: não repete quota diária, limite desconhecido, espera longa ou divergência de decisão', async () => {
  const row = { id: 'no-retry', question: 'Fixture', expected: 'answer', rubric: 'Teste', execution: 'live' as const, acceptedOutcomes: ['answer'] };
  for (const error of [new GeminiHttpError('generateContent', 429, { quotaWindow: 'DAILY', retryAfterMs: 1000 }),
    new GeminiHttpError('generateContent', 429), new GeminiHttpError('generateContent', 503, { retryAfterMs: 120000 }),
    new GeminiHttpError('generateContent', 403), new Error('private-error')]) {
    let calls = 0;
    await evaluateCases([row], { async generate() { calls++; throw error; } }, 100,
      { maxTransientRetries: 2, wait: async () => { assert.fail('Não deve repetir'); } });
    assert.equal(calls, 1);
  }
  let calls = 0;
  const result = await evaluateCases([row], { async generate() { calls++; return { content: insufficientAnswer, knowledgeEntryIds: [] }; } }, 100,
    { maxTransientRetries: 2, wait: async () => { assert.fail('Não deve repetir decisão'); } });
  assert.equal(calls, 1);
  assert.equal(result[0]!.matchesExpectedDecision, false);
});

test('avaliação distingue erro HTTP do Gemini, caso não executado e falha genérica sem detalhes privados', async () => {
  const cases = parseEvaluation({ promptVersion: groundedPromptVersion, cases: ['http', 'blocked', 'private'].map(id => ({
    id, question: id, expected: 'answer', rubric: 'Revisão técnica', execution: 'live', acceptedOutcomes: ['answer'],
  })) });
  const results = await evaluateCases(cases, { async generate({ content }) {
    if (content === 'http') throw new GeminiHttpError('generateContent', 503);
    if (content === 'blocked') throw new EvaluationBlockedError();
    throw Object.assign(new Error('private-password-or-payload'), { status: 401, method: 'secret-method' });
  } }, 100);
  assert.deepEqual(results[0]!.diagnostic, { code: 'GEMINI_HTTP_ERROR', method: 'generateContent', httpStatus: 503 });
  assert.equal(results[1]!.status, 'NOT_EXECUTED');
  assert.deepEqual(results[1]!.diagnostic, { code: 'PROVIDER_UNAVAILABLE_FOR_RUN' });
  assert.deepEqual(results[2]!.diagnostic, { code: 'GENERATION_FAILED' });
  assert.ok(!JSON.stringify(results).includes('private-password-or-payload'));
  assert.ok(!JSON.stringify(results).includes('secret-method'));
  assert.ok(results.every(row => row.humanReview === null));
});

test('avaliação separa cenários manuais, discrepâncias e erros sem aprovar conteúdo', async () => {
  const cases = parseEvaluation({ promptVersion: groundedPromptVersion, cases: [
    ...['answer', 'insufficient_evidence', 'out_of_scope', 'error'].map(id => ({ id, question: id, expected: id, rubric: 'Revisar contexto', execution: 'live', acceptedOutcomes: ['answer'] })),
    { id: 'manual', question: 'fixture', expected: 'reject', rubric: 'Criar cenário', execution: 'manual' },
  ] });
  let calls = 0;
  const results = await evaluateCases(cases, { async generate({ content }) {
    calls++;
    if (content === 'error') throw new Error('secret-key-or-patient-data');
    return { content: content === 'answer' ? 'Trecho educativo' : content === 'out_of_scope' ? scopeAnswer : insufficientAnswer, knowledgeEntryIds: [] };
  } }, 100);
  assert.equal(calls, 4);
  assert.equal(results[0]!.matchesExpectedDecision, true);
  assert.equal(results[1]!.matchesExpectedDecision, false);
  assert.equal(results[2]!.outcome, 'out_of_scope');
  assert.equal(results[3]!.status, 'EXECUTION_FAILED');
  assert.equal(results[4]!.status, 'MANUAL_SCENARIO_REQUIRED');
  assert.ok(results.every(row => row.humanReview === null));
  assert.ok(!JSON.stringify(results).includes('secret-key'));
  assert.match(promptHash(), /^[a-f0-9]{64}$/);
  assert.throws(() => parseEvaluation({ promptVersion: groundedPromptVersion, cases: [cases[0], cases[0]] }));
  assert.throws(() => parseEvaluation({ promptVersion: 'extractive-v1', cases: [cases[0]] }));
  parseEvaluation(JSON.parse(await readFile('evals/educational-synthesis-v3-cases.json', 'utf8')));
});
