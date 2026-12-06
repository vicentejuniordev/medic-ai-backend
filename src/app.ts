import 'dotenv/config';
import Fastify from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadConfig } from './config/env.js';
import { createDatabase } from './lib/database.js';
import { buildApp, httpServerOptions } from './build-app.js';

// This is the production HTTP entrypoint, not the testable buildApp factory.
export const config = loadConfig();
const database = createDatabase(config.databaseUrl, config.databasePoolMax);
export const app = await buildApp(config, {
  database,
  checkDatabase: async () => { await database.$queryRaw`SELECT 1`; },
  closeDatabase: async () => { await database.$disconnect(); },
}, Fastify(httpServerOptions(config)));
await app.ready();

// Both the framework builder and the Node runtime accept a function export.
// Vercel owns the listener; Fastify dispatches requests on its ready instance.
export default function handler(request: IncomingMessage, response: ServerResponse): void {
  app.server.emit('request', request, response);
}
