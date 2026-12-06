import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from '../src/lib/database.js';
import { buildApp } from '../src/build-app.js';
import { loadConfig } from '../src/config/env.js';
import { createServer, createConnection, type Socket } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

test('conexão remota: tolera handshake acima de 3s e manutenção reutiliza conexão após 10s', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use banco exclusivo TEST_DATABASE_URL');
  const target = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(target.hostname), 'Proxy de teste exige PostgreSQL local isolado');
  const destination = { host: target.hostname, port: Number(target.port || 5432) };
  const sockets = new Set<Socket>(), timers = new Set<ReturnType<typeof setTimeout>>();
  let db: ReturnType<typeof createDatabase> | undefined;
  let connections = 0;
  const proxy = createServer(client => {
    connections++;
    sockets.add(client);
    client.on('error', () => {});
    client.on('close', () => sockets.delete(client));
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (client.destroyed) return;
      const upstream = createConnection(destination);
      sockets.add(upstream);
      upstream.on('error', () => client.destroy());
      upstream.on('close', () => { sockets.delete(upstream); client.destroy(); });
      client.on('close', () => upstream.destroy());
      client.pipe(upstream).pipe(client);
    }, 3500);
    timers.add(timer);
  });
  t.after(async () => {
    await db?.$disconnect();
    for (const timer of timers) clearTimeout(timer);
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve, reject) => proxy.close(error => error ? reject(error) : resolve()));
  });
  await new Promise<void>(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const address = proxy.address();
  assert.ok(address && typeof address !== 'string');
  target.hostname = '127.0.0.1'; target.port = String(address.port);
  db = createDatabase(target.toString(), 1, 'maintenance');
  const started = performance.now();
  assert.deepEqual(await db.$queryRaw`SELECT 1 AS ok`, [{ ok: 1 }]);
  assert.ok(performance.now() - started >= 3000);
  await delay(11000);
  assert.deepEqual(await db.$queryRaw`SELECT 1 AS ok`, [{ ok: 1 }]);
  assert.equal(connections, 1, 'A avaliação deve reutilizar a conexão durante o intervalo entre chamadas');
});

test('PostgreSQL: readiness, seed, idempotência e exclusão em cascata', async t => {
  // Executar apenas contra banco isolado preparado por migrations + seed.
  assert.ok(process.env.TEST_DATABASE_URL, 'Defina TEST_DATABASE_URL para um banco de testes isolado');
  const config = loadConfig({ ...process.env, NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL });
  const db = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { checkDatabase: async () => { await db.$queryRaw`SELECT 1`; }, closeDatabase: async () => { await db.$disconnect(); } });
  let sessionId: string | undefined;
  t.after(async () => {
    try { if (sessionId) await db.session.deleteMany({ where: { id: sessionId } }); }
    finally { await app.close(); }
  });
  assert.equal((await app.inject('/api/v1/health/ready')).statusCode, 200);
  assert.equal(await db.topic.count(), 4);
  const seedUrls = ['https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/', 'https://www.gov.br/saude/pt-br/vacinacao', 'https://bvsms.saude.gov.br/bvs/publicacoes/guia_alimentar_pop_bras.pdf'];
  assert.equal(await db.resource.count({ where: { url: { in: seedUrls } } }), 3);
  assert.equal(await db.resource.count({ where: { url: { in: seedUrls }, status: 'PUBLISHED' } }), 0);
  const session = await db.session.create({ data: { tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) } });
  sessionId = session.id;
  const conversation = await db.conversation.create({ data: { sessionId: session.id, title: 'Teste' } });
  const clientMessageId = randomUUID();
  const data = { conversationId: conversation.id, clientMessageId, role: 'USER' as const, content: 'Teste de persistência', status: 'COMPLETED' as const };
  await db.message.create({ data });
  await assert.rejects(db.message.create({ data }), (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002');
  await db.message.create({ data: { ...data, role: 'ASSISTANT', content: 'Resposta de teste' } });
  await db.session.delete({ where: { id: session.id } });
  assert.equal(await db.conversation.count({ where: { id: conversation.id } }), 0);
  assert.equal(await db.message.count({ where: { conversationId: conversation.id } }), 0);
});
