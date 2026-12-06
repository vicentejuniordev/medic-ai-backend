import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export function createDatabase(databaseUrl: string, max = 10) {
  if (!Number.isInteger(max) || max < 1 || max > 100) throw new Error('Pool de conexões inválido');
  const adapter = new PrismaPg({ connectionString: databaseUrl, connectionTimeoutMillis: 3000,
    query_timeout: 3000, max });
  return new PrismaClient({ adapter });
}
