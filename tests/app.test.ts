import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';
import { buildApp } from '../src/app.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://test:test@localhost:5432/test' });
test('configuração rejeita porta, protocolo e origem inválidos', () => {
  for (const override of [{ PORT: '0' }, { DATABASE_URL: 'https://example.com' }, { FRONTEND_ORIGIN: '*' }, { LOG_LEVEL: 'invalid' }, { CHAT_TIMEOUT_MS: '0' }, { CHAT_TIMEOUT_MS: '30001' }, { CHAT_TIMEOUT_MS: '1.5' }, { SESSION_TTL_DAYS: '0' }, { SESSION_TTL_DAYS: '31' }, { SESSION_TTL_DAYS: '1.5' }, { NODE_ENV: 'production', FRONTEND_ORIGIN: 'http://medic.example' }]) {
    assert.throws(() => loadConfig({ DATABASE_URL: config.databaseUrl, ...override }));
  }
  assert.throws(() => loadConfig({}));
});
test('liveness independe do banco e readiness retorna 503 sem expor detalhes', async t => {
  let closed = false;
  const app = await buildApp(config, { checkDatabase: async () => { throw new Error('sensitive database credentials'); }, closeDatabase: async () => { closed = true; } });
  t.after(async () => { await app.close(); assert.equal(closed, true); });
  const live = await app.inject('/api/v1/health/live');
  assert.equal(live.statusCode, 200);
  assert.equal(live.headers['cache-control'], 'no-store');
  const ready = await app.inject('/api/v1/health/ready');
  assert.equal(ready.statusCode, 503);
  assert.deepEqual(ready.json(), { status: 'unavailable', database: 'down' });
  assert.ok(!ready.body.includes('credentials'));
});
test('readiness confirma a dependência, CORS restringe origens e 404 é padronizado', async t => {
  let calls = 0;
  const app = await buildApp(config, { checkDatabase: async () => { calls++; }, closeDatabase: async () => {} });
  t.after(() => app.close());
  const ready = await app.inject('/api/v1/health/ready');
  assert.equal(ready.statusCode, 200);
  assert.equal(calls, 1);
  const allowed = await app.inject({ url: '/api/v1/health/live', headers: { origin: config.frontendOrigin } });
  assert.equal(allowed.headers['access-control-allow-origin'], config.frontendOrigin);
  const denied = await app.inject({ url: '/api/v1/health/live', headers: { origin: 'https://untrusted.example' } });
  assert.notEqual(denied.headers['access-control-allow-origin'], 'https://untrusted.example');
  const missing = await app.inject('/missing');
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error.code, 'NOT_FOUND');
  assert.ok(missing.json().error.requestId);
});
test('limita requisições por endereço', async t => {
  const app = await buildApp(config, { checkDatabase: async () => {}, closeDatabase: async () => {} });
  t.after(() => app.close());
  for (let i = 0; i < 60; i++) assert.equal((await app.inject('/api/v1/health/live')).statusCode, 200);
  const limited = await app.inject('/api/v1/health/live');
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().error.code, 'RATE_LIMITED');
});


test('capacidades publicam somente modo do chat, inclusive na configuração experimental', async t => {
  for (const experimental of [false, true]) {
    const selected = experimental ? loadConfig({ DATABASE_URL: config.databaseUrl, CHAT_PROVIDER: 'gemini', GEMINI_API_KEY: 'secret-test-key', GEMINI_MODEL: 'gemini-test', NODE_ENV: 'test' }) : config;
    const app = await buildApp(selected, { checkDatabase: async () => {}, closeDatabase: async () => {} });
    t.after(() => app.close());
    const result = await app.inject('/api/v1/capabilities');
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.json(), { chatMode: experimental ? 'grounded-experimental' : 'demonstration' });
    assert.ok(!result.body.includes('secret-test-key'));
    assert.ok(!result.body.includes('gemini-test'));
  }
});
