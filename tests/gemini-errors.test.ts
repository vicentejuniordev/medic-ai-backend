import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geminiRetryHints } from '../src/modules/chat/gemini-errors.js';

test('Gemini: extrai espera e janela sem persistir corpo, projeto ou identificadores de quota', async () => {
  const response = Response.json({ error: { message: 'private-project-and-key', details: [
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1.5s' },
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProject', subject: 'private-project-and-key' }] },
  ] } }, { status: 429, headers: { 'retry-after': '10' } });
  const hints = await geminiRetryHints(response, new AbortController().signal);
  assert.deepEqual(hints, { retryAfterMs: 10000, quotaWindow: 'PER_MINUTE' });
  assert.ok(!JSON.stringify(hints).includes('private-project-and-key'));
});

test('Gemini: quota diária prevalece e espera longa não é reduzida', async () => {
  const hints = await geminiRetryHints(Response.json({ error: { details: [
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '120s' },
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'RequestsPerDay' }, { quotaId: 'RequestsPerMinute' }] },
  ] } }, { status: 429 }), new AbortController().signal);
  assert.deepEqual(hints, { retryAfterMs: 120000, quotaWindow: 'DAILY' });
});

test('Gemini: corpo excessivo, JSON inválido e instruções arbitrárias não viram metadados', async () => {
  for (const body of ['x'.repeat(17000), 'not JSON', JSON.stringify({ error: { message: 'retry in 0 seconds', details: [{ retryDelay: '0s', quotaId: 'RequestsPerMinute' }] } })]) {
    assert.deepEqual(await geminiRetryHints(new Response(body, { status: 503, headers: { 'retry-after': 'invalid' } }), new AbortController().signal), {});
  }
});
