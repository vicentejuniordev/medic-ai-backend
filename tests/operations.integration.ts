import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createDatabase } from '../src/lib/database.js';
import { purgeExpiredSessions } from '../src/modules/history/retention.js';
import { buildApp } from '../src/build-app.js';
import { loadConfig } from '../src/config/env.js';

test('operação: pool de uma conexão serializa consultas concorrentes', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL, 1);
  t.after(() => db.$disconnect());
  const results = await Promise.all(Array.from({ length: 4 }, () => db.$queryRaw<{ pid: number }[]>`
    SELECT pg_backend_pid() AS pid FROM pg_sleep(0.02)`));
  assert.equal(new Set(results.flat().map(row => row.pid)).size, 1);
});

test('operação: expurgo atravessa lotes, apaga histórico e preserva sessões válidas', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const db = createDatabase(process.env.TEST_DATABASE_URL, 1);
  const expired = Array.from({ length: 501 }, () => randomUUID());
  const active = randomUUID();
  const cutoff = new Date('2000-01-01T00:00:00Z');
  t.after(async () => {
    try { await db.session.deleteMany({ where: { id: { in: [...expired, active] } } }); }
    finally { await db.$disconnect(); }
  });
  await db.session.createMany({ data: [
    ...expired.map(id => ({ id, tokenHash: randomUUID(), expiresAt: cutoff })),
    { id: active, tokenHash: randomUUID(), expiresAt: new Date('2100-01-01T00:00:00Z') },
  ] });
  const conversation = await db.conversation.create({ data: { sessionId: expired[0]!, title: 'Fixture expurgo' } });
  await db.message.create({ data: { conversationId: conversation.id, clientMessageId: randomUUID(), role: 'USER', content: 'Fixture técnica' } });
  assert.ok(await purgeExpiredSessions(db, cutoff) >= expired.length);
  assert.equal(await db.session.count({ where: { id: { in: expired } } }), 0);
  assert.equal(await db.conversation.count({ where: { id: conversation.id } }), 0);
  assert.equal(await db.message.count({ where: { conversationId: conversation.id } }), 0);
  assert.equal(await db.session.count({ where: { id: active } }), 1);
  assert.equal(await purgeExpiredSessions(db, cutoff), 0);
});

test('Vercel: limite compartilhado entre instâncias, IP do edge e reinício da janela', async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const secret = randomUUID().replaceAll('-', '');
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, VERCEL: '1', CRON_SECRET: secret });
  const db = createDatabase(config.databaseUrl);
  const db2 = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { database: db, checkDatabase: async () => {}, closeDatabase: () => db.$disconnect() });
  const second = await buildApp(config, { database: db2, checkDatabase: async () => {}, closeDatabase: () => db2.$disconnect() });
  const address = '198.51.100.8';
  const key = createHmac('sha256', secret).update(JSON.stringify(['rate-limit-v1', 'global', address])).digest('hex');
  t.after(async () => { try { await db.rateLimitBucket.deleteMany({ where: { key } }); } finally { await Promise.all([app.close(), second.close()]); } });
  const responses = await Promise.all(Array.from({ length: 65 }, (_, index) => (index % 2 ? app : second).inject({
    url: '/api/v1/capabilities', headers: { 'x-vercel-forwarded-for': address, 'x-forwarded-for': `192.0.2.${index + 1}` },
  })));
  assert.equal(responses.filter(response => response.statusCode === 200).length, 60);
  assert.equal(responses.filter(response => response.statusCode === 429).length, 5);
  const bucket = await db.rateLimitBucket.findUniqueOrThrow({ where: { key } });
  assert.equal(bucket.attempts, 61);
  assert.ok(!JSON.stringify(bucket).includes(address));
  await db.rateLimitBucket.update({ where: { key }, data: { expiresAt: new Date(0) } });
  assert.equal((await second.inject({ url: '/api/v1/capabilities', headers: { 'x-vercel-forwarded-for': address } })).statusCode, 200);
  assert.equal((await db.rateLimitBucket.findUniqueOrThrow({ where: { key } })).attempts, 1);
});

test('Vercel: cron autenticado expurga sessões e buckets, respeitando trava entre instâncias', async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, VERCEL: '1', CRON_SECRET: randomUUID().replaceAll('-', '') });
  const db = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { database: db, checkDatabase: async () => {}, closeDatabase: () => db.$disconnect() });
  const expired = randomUUID(), valid = randomUUID(), key = 'f'.repeat(64);
  t.after(async () => { try {
    await db.session.deleteMany({ where: { id: { in: [expired, valid] } } });
    await db.rateLimitBucket.deleteMany({ where: { key } });
  } finally { await app.close(); } });
  await db.session.createMany({ data: [
    { id: expired, tokenHash: randomUUID(), expiresAt: new Date(0) },
    { id: valid, tokenHash: randomUUID(), expiresAt: new Date('2100-01-01') },
  ] });
  await db.rateLimitBucket.create({ data: { key, attempts: 1, expiresAt: new Date(0) } });
  const request = { url: '/api/internal/cron/sessions-purge', headers: { authorization: `Bearer ${config.cronSecret}` } };
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(651734228) AS acquired`;
    const busy = await app.inject(request);
    assert.equal(busy.statusCode, 200);
    assert.equal(busy.json().skipped, true);
    assert.equal(await db.session.count({ where: { id: expired } }), 1);
  });
  const response = await app.inject(request);
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().skipped, false);
  assert.equal(response.json().hasMore, false);
  assert.ok(response.json().deleted >= 1);
  assert.equal(await db.session.count({ where: { id: expired } }), 0);
  assert.equal(await db.session.count({ where: { id: valid } }), 1);
  assert.equal(await db.rateLimitBucket.count({ where: { key } }), 0);
});
