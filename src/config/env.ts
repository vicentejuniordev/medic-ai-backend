export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  sessionTtlDays: number;
  chatTimeoutMs: number;
  host: string;
  port: number;
  databaseUrl: string;
  frontendOrigin: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error('NODE_ENV inválido');
  const port = Number(env.PORT ?? 3333);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválida');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL obrigatória');
  const database = new URL(env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(database.protocol)) throw new Error('DATABASE_URL deve usar PostgreSQL');
  const frontendOrigin = env.FRONTEND_ORIGIN ?? 'http://localhost:5173';
  const origin = new URL(frontendOrigin);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== frontendOrigin) throw new Error('FRONTEND_ORIGIN deve ser uma origem HTTP válida');
  if (nodeEnv === 'production' && origin.protocol !== 'https:') throw new Error('FRONTEND_ORIGIN deve usar HTTPS em produção');
  const sessionTtlDays = Number(env.SESSION_TTL_DAYS ?? 30);
  if (!Number.isInteger(sessionTtlDays) || sessionTtlDays < 1 || sessionTtlDays > 30) throw new Error('SESSION_TTL_DAYS deve estar entre 1 e 30');
  const chatTimeoutMs = Number(env.CHAT_TIMEOUT_MS ?? 5000);
  if (!Number.isInteger(chatTimeoutMs) || chatTimeoutMs < 100 || chatTimeoutMs > 30000) throw new Error('CHAT_TIMEOUT_MS deve estar entre 100 e 30000');
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel)) throw new Error('LOG_LEVEL inválido');
  return { chatTimeoutMs, sessionTtlDays, nodeEnv: nodeEnv as Config['nodeEnv'], host: env.HOST ?? '127.0.0.1', port,
    databaseUrl: env.DATABASE_URL, frontendOrigin, logLevel: logLevel as Config['logLevel'] };
}
