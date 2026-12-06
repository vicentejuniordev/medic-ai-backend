import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export function createDatabase(databaseUrl: string, max = 10, mode: 'runtime' | 'maintenance' = 'runtime') {
  if (!Number.isInteger(max) || max < 1 || max > 100) throw new Error('Pool de conexões inválido');
  // Opening a remote connection can take longer than executing a query (TLS,
  // network latency or compute startup). Keep these two deadlines separate.
  const adapter = new PrismaPg({ connectionString: databaseUrl, connectionTimeoutMillis: 15000,
    query_timeout: 3000, idleTimeoutMillis: mode === 'maintenance' ? 60000 : 10000, max });
  return new PrismaClient({ adapter });
}
