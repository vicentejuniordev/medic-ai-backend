import 'dotenv/config';
import SwaggerParser from '@apidevtools/swagger-parser';
import type { LightMyRequestResponse } from 'fastify';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/build-app.js';
import { loadConfig } from '../src/config/env.js';
import { createDatabase } from '../src/lib/database.js';

// All content below is synthetic, created only in the isolated test database.
test('biblioteca: temas, publicação/revisão, busca literal e paginação vinculada aos filtros', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Defina TEST_DATABASE_URL para banco isolado');
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL });
  const db = createDatabase(config.databaseUrl);
  const app = await buildApp(config, { database: db, checkDatabase: async () => {}, closeDatabase: () => db.$disconnect() });
  const ids = Array.from({ length: 7 }, () => randomUUID()).sort();
  t.after(async () => {
    try { await db.resource.deleteMany({ where: { id: { in: ids } } }); }
    finally { await app.close(); }
  });
  const topics = await app.inject('/api/v1/topics');
  assert.equal(topics.statusCode, 200, topics.body);
  assert.deepEqual(topics.json().items.map((item: { id: string }) => item.id), ['prevention', 'vaccines', 'habits', 'nutrition']);
  assert.equal(topics.json().nextCursor, null);
  assert.deepEqual(Object.keys(topics.json().items[0]).sort(), ['id', 'title', 'description', 'question', 'icon', 'color'].sort());
  const empty = await app.inject('/api/v1/resources');
  assert.deepEqual(empty.json(), { items: [], nextCursor: null }, 'seed não deve publicar referências');
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  await db.resource.createMany({ data: ids.map((id, i) => ({
    id, topicId: i === 2 ? 'nutrition' : 'vaccines', title: i === 1 ? 'Marcador 100%_teste\\literal' : `Marcador material ${i}`,
    description: i === 2 ? 'Descrição exclusiva de teste' : 'Descrição de fixture',
    url: `https://example.com/test/${id}`, createdAt,
    status: i === 3 ? 'DRAFT' as const : i === 4 ? 'ARCHIVED' as const : 'PUBLISHED' as const,
    reviewedAt: i === 5 ? null : createdAt,
  })) });
  const all = await app.inject('/api/v1/resources?limit=50');
  assert.equal(all.statusCode, 200, all.body);
  assert.deepEqual(all.json().items.map((item: { id: string }) => item.id), [ids[0], ids[1], ids[2], ids[6]]);
  const draftFilter = await app.inject('/api/v1/resources?status=DRAFT');
  assert.deepEqual(draftFilter.json().items.map((item: { id: string }) => item.id), [ids[0], ids[1], ids[2], ids[6]]);
  const first = all.json().items[0];
  assert.deepEqual(Object.keys(first).sort(), ['id', 'topicId', 'title', 'description', 'url', 'topic'].sort());
  assert.deepEqual(first.topic, { id: 'vaccines', title: 'Vacinação' });
  const pages: string[] = [];
  let cursor: string | null = null;
  let firstCursor = '';
  do {
    const response: LightMyRequestResponse = await app.inject(`/api/v1/resources?limit=1${cursor ? `&cursor=${cursor}` : ''}`);
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().items.length, 1);
    pages.push(response.json().items[0].id);
    cursor = response.json().nextCursor;
    if (!firstCursor && cursor) firstCursor = cursor;
  } while (cursor);
  assert.deepEqual(pages, [ids[0], ids[1], ids[2], ids[6]]);
  const byTopic = await app.inject('/api/v1/resources?topicId=nutrition');
  assert.deepEqual(byTopic.json().items.map((item: { id: string }) => item.id), [ids[2]]);
  for (const q of ['MARCADOR', '  marcador  ', 'fixture']) {
    const response = await app.inject(`/api/v1/resources?q=${encodeURIComponent(q)}`);
    assert.equal(response.statusCode, 200);
    assert.ok(response.json().items.length >= 3);
  }
  for (const q of ['100%', '_teste', '\\literal']) {
    const response = await app.inject(`/api/v1/resources?q=${encodeURIComponent(q)}`);
    assert.deepEqual(response.json().items.map((item: { id: string }) => item.id), [ids[1]], response.body);
  }
  const description = await app.inject(`/api/v1/resources?q=${encodeURIComponent('EXCLUSIVA')}`);
  assert.deepEqual(description.json().items.map((item: { id: string }) => item.id), [ids[2]]);
  const category = await app.inject(`/api/v1/resources?q=${encodeURIComponent('vacinação')}&topicId=nutrition`);
  assert.deepEqual(category.json(), { items: [], nextCursor: null });
  const categoryOnly = await app.inject(`/api/v1/resources?q=${encodeURIComponent('VACINAÇÃO')}`);
  assert.equal(categoryOnly.json().items.length, 3);
  for (const query of ['topicId=unknown', 'q=nonexistent', 'q=vacinacao', 'q=MARCADOR&topicId=habits']) {
    assert.deepEqual((await app.inject(`/api/v1/resources?${query}`)).json(), { items: [], nextCursor: null });
  }
  for (const query of ['cursor=invalid', 'cursor=', 'limit=0', 'limit=51', 'limit=1.5', 'topicId=', 'topicId=a/b', `q=${'a'.repeat(201)}`,
    `cursor=${firstCursor}&q=changed`, `cursor=${firstCursor}&topicId=nutrition`]) {
    const response = await app.inject(`/api/v1/resources?${query}`);
    assert.equal(response.statusCode, 400, `${query}: ${response.body}`);
    assert.ok(response.json().error.requestId);
  }
  // Removing publication hides the material immediately; an old cursor doesn't restore access.
  await db.resource.update({ where: { id: ids[1] }, data: { status: 'ARCHIVED' } });
  const archived = await app.inject(`/api/v1/resources?cursor=${firstCursor}`);
  assert.equal(archived.statusCode, 200);
  assert.ok(!archived.json().items.some((item: { id: string }) => item.id === ids[1]));
  const documented = await app.inject({ url: '/api/v1/openapi.json', headers: { origin: config.frontendOrigin } });
  assert.equal(documented.statusCode, 200);
  assert.equal(documented.headers['cache-control'], 'no-store');
  assert.equal(documented.headers['access-control-allow-origin'], config.frontendOrigin);
  assert.ok(documented.headers['x-content-type-options']);
  const spec = documented.json();
  assert.equal(spec.openapi, '3.0.3');
  for (const path of ['/api/v1/topics', '/api/v1/resources', '/api/v1/sessions', '/api/v1/conversations', '/api/v1/conversations/{id}/messages']) {
    assert.ok(spec.paths[path], `OpenAPI sem ${path}`);
  }
  assert.deepEqual(spec.paths['/api/v1/conversations'].get.security, [{ sessionCookie: [] }]);
  assert.equal(spec.paths['/api/v1/resources'].get.security, undefined);
  assert.equal(spec.components.securitySchemes.sessionCookie.name, 'medic_session');
  const resourceGet = spec.paths['/api/v1/resources'].get;
  assert.deepEqual(resourceGet.parameters.map((p: { name: string }) => p.name).sort(), ['cursor', 'limit', 'q', 'topicId']);
  assert.ok(resourceGet.responses['200'].content['application/json'].schema);
  assert.ok(resourceGet.responses['400'].content['application/json'].schema);
  assert.ok(spec.paths['/api/v1/conversations'].delete.responses['204']);
  assert.ok(!spec.paths['/api/v1/openapi.json']);
  await SwaggerParser.validate(spec);
});
