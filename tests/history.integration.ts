import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { buildApp } from '../src/build-app.js';
import { loadConfig } from '../src/config/env.js';
import { createDatabase } from '../src/lib/database.js';
import { purgeExpiredSessions } from '../src/modules/history/retention.js';

// Requires an isolated database; never point TEST_DATABASE_URL at a shared environment.
test('sessões e histórico: cookies, origem, isolamento, paginação, expiração e expurgo', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Defina TEST_DATABASE_URL para banco isolado');
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL });
  const db = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { database: db, checkDatabase: async () => {}, closeDatabase: () => db.$disconnect() });
  const sessionIds: string[] = [];
  t.after(async () => {
    try { await db.session.deleteMany({ where: { id: { in: sessionIds } } }); }
    finally { await app.close(); }
  });
  const origin = config.frontendOrigin;
  const start = async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: { origin } });
    assert.equal(response.statusCode, 201, response.body);
    const setCookie = String(response.headers['set-cookie']);
    assert.match(setCookie, /HttpOnly; SameSite=Lax; Max-Age=2592000/);
    const cookie = setCookie.split(';')[0]!;
    const token = cookie.split('=')[1]!;
    const row = await db.session.findUniqueOrThrow({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } });
    sessionIds.push(row.id);
    assert.notEqual(row.tokenHash, token);
    assert.deepEqual(Object.keys(response.json()), ['expiresAt']);
    return { cookie, id: row.id };
  };
  const a = await start();
  const b = await start();
  const headers = { origin, cookie: a.cookie };
  const resumed = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers });
  assert.equal(resumed.statusCode, 200);
  assert.equal(resumed.headers['set-cookie'], undefined);
  assert.equal(await db.session.count({ where: { id: { in: sessionIds } } }), 2);
  for (const badHeaders of [{}, { origin: 'https://evil.example' }, { origin: 'null' }, { origin, 'sec-fetch-site': 'cross-site' }]) {
    const denied = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: badHeaders });
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.json().error.code, 'ORIGIN_NOT_ALLOWED');
  }
  for (const cookie of ['', 'medic_session=invalid', `medic_session=${randomBytes(32).toString('base64url')}`, `${a.cookie}; ${a.cookie}`]) {
    assert.equal((await app.inject({ url: '/api/v1/conversations', headers: { cookie } })).statusCode, 401);
  }
  const create = async (title: string) => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/conversations', headers, payload: { title } });
    assert.equal(response.statusCode, 201, response.body);
    assert.equal(response.json().sessionId, undefined);
    return response.json().id as string;
  };
  const first = await create('  Primeira  ');
  const second = await create('Segunda');
  const sameDate = new Date('2026-01-01T00:00:00.000Z');
  await db.conversation.updateMany({ where: { id: { in: [first, second] } }, data: { updatedAt: sameDate } });
  const list = await app.inject({ url: '/api/v1/conversations?limit=1', headers });
  assert.equal(list.statusCode, 200, list.body);
  assert.equal(list.json().items.length, 1);
  assert.ok(list.json().nextCursor);
  const next = await app.inject({ url: `/api/v1/conversations?limit=1&cursor=${list.json().nextCursor}`, headers });
  assert.equal(next.statusCode, 200);
  assert.notEqual(next.json().items[0].id, list.json().items[0].id);
  assert.equal(next.json().nextCursor, null);
  const otherList = await app.inject({ url: '/api/v1/conversations', headers: { cookie: b.cookie } });
  assert.deepEqual(otherList.json(), { items: [], nextCursor: null });
  const reusedCursor = await app.inject({ url: `/api/v1/conversations?cursor=${list.json().nextCursor}`, headers: { cookie: b.cookie } });
  assert.equal(reusedCursor.statusCode, 400);
  for (const query of ['cursor=garbage', 'limit=0', 'limit=51', 'limit=1.5']) {
    assert.equal((await app.inject({ url: `/api/v1/conversations?${query}`, headers })).statusCode, 400);
  }
  for (const method of ['GET', 'DELETE'] as const) {
    const denied = await app.inject({ method, url: `/api/v1/conversations/${first}${method === 'GET' ? '/messages' : ''}`, headers: { origin, cookie: b.cookie } });
    assert.equal(denied.statusCode, 404, denied.body);
    assert.equal(denied.json().error.code, 'NOT_FOUND');
  }
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/conversations/${first}`, headers: { cookie: a.cookie } })).statusCode, 403);
  const foreignOrigin = await app.inject({ method: 'DELETE', url: '/api/v1/conversations', headers: { origin: 'https://evil.example', cookie: a.cookie } });
  assert.equal(foreignOrigin.statusCode, 403);
  assert.equal(await db.conversation.count({ where: { sessionId: a.id } }), 2);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/conversations', headers, payload: { title: '  ' } })).statusCode, 400);
  assert.equal((await app.inject({ url: '/api/v1/conversations/not-uuid/messages', headers })).statusCode, 400);
  await db.message.createMany({ data: [0, 1, 2].map(i => ({ conversationId: first, clientMessageId: randomUUID(), role: i === 1 ? 'ASSISTANT' as const : 'USER' as const,
    status: 'COMPLETED', content: `Mensagem ${i}`, createdAt: sameDate })) });
  const messages = await app.inject({ url: `/api/v1/conversations/${first}/messages?limit=2`, headers });
  assert.equal(messages.statusCode, 200, messages.body);
  assert.equal(messages.json().items.length, 2);
  assert.ok(['user', 'assistant'].includes(messages.json().items[0].role));
  assert.equal(messages.json().items[0].status, 'completed');
  assert.deepEqual(messages.json().items[0].sources, []);
  const more = await app.inject({ url: `/api/v1/conversations/${first}/messages?limit=2&cursor=${messages.json().nextCursor}`, headers });
  assert.equal(more.statusCode, 200);
  assert.equal(more.json().items.length, 1);
  assert.equal(more.json().nextCursor, null);
  assert.equal(new Set([...messages.json().items, ...more.json().items].map(m => m.id)).size, 3);
  const wrongScope = await app.inject({ url: `/api/v1/conversations/${second}/messages?cursor=${messages.json().nextCursor}`, headers });
  assert.equal(wrongScope.statusCode, 400);
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/conversations/${first}`, headers })).statusCode, 204);
  assert.equal(await db.message.count({ where: { conversationId: first } }), 0);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/v1/conversations', headers: { origin, cookie: b.cookie } })).statusCode, 204);
  assert.equal(await db.conversation.count({ where: { sessionId: a.id } }), 1);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/v1/conversations', headers })).statusCode, 204);
  assert.equal(await db.conversation.count({ where: { sessionId: a.id } }), 0);
  const expiredConversation = await create('Expira');
  await db.message.create({ data: { conversationId: expiredConversation, clientMessageId: randomUUID(), role: 'USER', content: 'Teste' } });
  await db.session.update({ where: { id: a.id }, data: { expiresAt: new Date(0) } });
  assert.equal((await app.inject({ url: '/api/v1/conversations', headers })).statusCode, 401);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/v1/conversations', headers })).statusCode, 401);
  assert.ok(await purgeExpiredSessions(db) >= 1);
  assert.equal(await db.session.count({ where: { id: a.id } }), 0);
  assert.equal(await db.message.count({ where: { conversationId: expiredConversation } }), 0);
  assert.equal(await db.session.count({ where: { id: b.id } }), 1);
  const renewed = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers });
  assert.equal(renewed.statusCode, 201);
  const newToken = String(renewed.headers['set-cookie']).split(';')[0]!.split('=')[1]!;
  assert.notEqual(newToken, a.cookie.split('=')[1]);
  const replacement = await db.session.findUniqueOrThrow({ where: { tokenHash: createHash('sha256').update(newToken).digest('hex') } });
  sessionIds.push(replacement.id);
});

test('produção: cookie __Host com Secure e TTL configurado', async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const config = loadConfig({ NODE_ENV: 'production', LOG_LEVEL: 'silent', DATABASE_URL: process.env.TEST_DATABASE_URL, FRONTEND_ORIGIN: 'https://medic.example', SESSION_TTL_DAYS: '1' });
  const db = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { database: db, checkDatabase: async () => {}, closeDatabase: () => db.$disconnect() });
  let tokenHash: string | undefined;
  t.after(async () => { try { if (tokenHash) await db.session.deleteMany({ where: { tokenHash } }); } finally { await app.close(); } });
  const response = await app.inject({ method: 'POST', url: '/api/v1/sessions', headers: { origin: config.frontendOrigin } });
  assert.equal(response.statusCode, 201, response.body);
  const cookie = String(response.headers['set-cookie']);
  assert.match(cookie, /^__Host-medic_session=/);
  assert.match(cookie, /; Secure$/);
  assert.match(cookie, /Max-Age=86400/);
  assert.ok(!cookie.includes('Domain='));
  tokenHash = createHash('sha256').update(cookie.split(';')[0]!.split('=')[1]!).digest('hex');
  const cors = await app.inject({ method: 'OPTIONS', url: '/api/v1/conversations', headers: {
    origin: config.frontendOrigin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type',
  } });
  assert.equal(cors.statusCode, 204);
  assert.equal(cors.headers['access-control-allow-credentials'], 'true');
});
