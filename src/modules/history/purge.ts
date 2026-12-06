import 'dotenv/config';
import { purgeExpiredSessions } from './retention.js';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';

// Run periodically in a single scheduler. Small batches bound transaction size and locks.
const config = loadConfig();
const db = createDatabase(config.databaseUrl, config.databasePoolMax);
try {
  const deleted = await purgeExpiredSessions(db);
  console.info(JSON.stringify({ event: 'expired_sessions_purged', deleted }));
} catch {
  console.error('Não foi possível expurgar as sessões expiradas.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
