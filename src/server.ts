import 'dotenv/config';
import Fastify from 'fastify';
import { loadConfig } from './config/env.js';
import { createDatabase } from './lib/database.js';
import { buildApp, httpServerOptions } from './build-app.js';

const config = loadConfig();
const database = createDatabase(config.databaseUrl, config.databasePoolMax);
// The Vercel framework detector requires a direct Fastify import in this entrypoint.
const http = Fastify(httpServerOptions(config));
const app = await buildApp(config, {
  database,
  checkDatabase: async () => { await database.$queryRaw`SELECT 1`; },
  closeDatabase: async () => { await database.$disconnect(); },
}, http);
// Vercel accepts a Node HTTP server as the entrypoint's default export.
export default app.server;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
}
try {
  await app.listen({ host: config.host, port: config.port });
} catch {
  console.error('Não foi possível iniciar a API. Verifique a configuração e a porta.');
  await app.close();
  process.exitCode = 1;
}
