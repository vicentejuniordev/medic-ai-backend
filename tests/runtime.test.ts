import { test } from 'node:test';
import assert from 'node:assert/strict';

test('entrada serverless exporta função HTTP e inicializa sem abrir listener ou conectar ao banco', async () => {
  const overrides: NodeJS.ProcessEnv = { NODE_ENV: 'test', VERCEL: '1',
    DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
    DATABASE_POOL_MAX: '2', FRONTEND_ORIGIN: 'https://medic-test.example',
    CHAT_PROVIDER: 'deterministic', CRON_SECRET: 'runtime-test-secret-with-32-characters' };
  const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, process.env[key]]));
  Object.assign(process.env, overrides);
  try {
    const { default: handler, app } = await import('../src/app.js');
    try {
      assert.equal(typeof handler, 'function');
      assert.equal(app.server.listening, false);
      const response = await app.inject('/api/v1/health/live');
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), { status: 'ok' });
      assert.equal(app.server.listening, false);
    } finally { await app.close(); }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
