import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';
import { buildApp } from '../src/build-app.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://test:test@localhost:5432/test' });
test('configuração rejeita porta, protocolo e origem inválidos', () => {
  for (const override of [{ PORT: '0' }, { DATABASE_URL: 'https://example.com' }, { FRONTEND_ORIGIN: '*' }, { LOG_LEVEL: 'invalid' }, { CHAT_TIMEOUT_MS: '0' }, { CHAT_TIMEOUT_MS: '30001' }, { CHAT_TIMEOUT_MS: '1.5' }, { SESSION_TTL_DAYS: '0' }, { SESSION_TTL_DAYS: '31' }, { SESSION_TTL_DAYS: '1.5' }, { NODE_ENV: 'production', FRONTEND_ORIGIN: 'http://medic.example' }]) {
    assert.throws(() => loadConfig({ DATABASE_URL: config.databaseUrl, ...override }));
  }
  assert.throws(() => loadConfig({}));
});
test('origem aceita barra raiz e espaços externos, mantendo CORS exato e rejeitando caminhos', async t => {
  const base = { NODE_ENV: 'production', DATABASE_URL: config.databaseUrl };
  const canonical = 'https://medic-ai-frontend.vercel.app';
  for (const value of [canonical, canonical + '/', `  ${canonical}/\n`]) {
    assert.equal(loadConfig({ ...base, FRONTEND_ORIGIN: value }).frontendOrigin, canonical);
  }
  for (const value of ['', '*', 'https://*.vercel.app', canonical + '/chat', canonical + '/chat/', canonical + '/?x=1', canonical + '/#section', 'https://user:password@medic-ai-frontend.vercel.app', `[${canonical}/](${canonical}/)`]) {
    assert.throws(() => loadConfig({ ...base, FRONTEND_ORIGIN: value }));
  }
  const normalized = loadConfig({ ...base, NODE_ENV: 'test', FRONTEND_ORIGIN: ` ${canonical}/ ` });
  const app = await buildApp(normalized, { checkDatabase: async () => {}, closeDatabase: async () => {} });
  t.after(() => app.close());
  const allowed = await app.inject({ url: '/api/v1/health/live', headers: { origin: canonical } });
  assert.equal(allowed.headers['access-control-allow-origin'], canonical);
  const denied = await app.inject({ url: '/api/v1/health/live', headers: { origin: 'https://other-frontend.vercel.app' } });
  assert.notEqual(denied.headers['access-control-allow-origin'], 'https://other-frontend.vercel.app');
});
test('pool de conexões aceita apenas inteiros de 1 a 100', () => {
  const base = { DATABASE_URL: config.databaseUrl };
  assert.equal(loadConfig(base).databasePoolMax, 10);
  assert.equal(loadConfig({ ...base, DATABASE_POOL_MAX: '1' }).databasePoolMax, 1);
  assert.equal(loadConfig({ ...base, DATABASE_POOL_MAX: '100' }).databasePoolMax, 100);
  for (const value of ['0', '101', '1.5', '', 'NaN']) assert.throws(() => loadConfig({ ...base, DATABASE_POOL_MAX: value }));
});
test('Vercel exige segredo e não depende do banco para liveness', async t => {
  const base = { NODE_ENV: 'test', DATABASE_URL: config.databaseUrl, VERCEL: '1' };
  for (const CRON_SECRET of [undefined, '', 'short', 'a'.repeat(31), 'a'.repeat(32) + '\n']) assert.throws(() => loadConfig({ ...base, CRON_SECRET }));
  const selected = loadConfig({ ...base, CRON_SECRET: 'a'.repeat(32) });
  const database = { $queryRaw: async () => { throw new Error('private-db-url'); } } as any;
  const app = await buildApp(selected, { database, checkDatabase: async () => { throw new Error('offline'); }, closeDatabase: async () => {} });
  t.after(() => app.close());
  assert.equal((await app.inject('/api/v1/health/live')).statusCode, 200);
  assert.equal((await app.inject('/api/v1/health/ready')).statusCode, 503);
  const limited = await app.inject('/api/v1/capabilities');
  assert.equal(limited.statusCode, 503);
  assert.equal(limited.json().error.code, 'RATE_LIMIT_UNAVAILABLE');
  assert.ok(!limited.body.includes('private-db-url'));
  for (const authorization of [undefined, 'Bearer wrong', `Bearer ${'b'.repeat(32)}`]) {
    assert.equal((await app.inject({ url: '/api/internal/cron/sessions-purge', headers: authorization ? { authorization } : {} })).statusCode, 401);
  }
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
  for (let i = 0; i < 60; i++) assert.equal((await app.inject('/api/v1/capabilities')).statusCode, 200);
  const limited = await app.inject('/api/v1/capabilities');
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
