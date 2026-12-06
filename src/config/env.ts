export type Config = {
  ai: { provider: 'deterministic' } | { provider: 'gemini'; apiKey: string; model: string; maxInputTokens: number; maxOutputTokens: number; maxContextChars: number; dailyGenerations: number };
  nodeEnv: 'development' | 'test' | 'production';
  sessionTtlDays: number;
  chatTimeoutMs: number;
  host: string;
  port: number;
  databaseUrl: string;
  databasePoolMax: number;
  vercel: boolean;
  cronSecret?: string;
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
  // Browser Origin never includes the root slash. Accept a pasted website URL
  // while still requiring a single exact origin for CORS and CSRF checks.
  const frontendOrigin = (env.FRONTEND_ORIGIN ?? 'http://localhost:5173').trim().replace(/\/$/, '');
  let origin: URL;
  try { origin = new URL(frontendOrigin); }
  catch { throw new Error('FRONTEND_ORIGIN deve conter somente a origem, como https://seu-frontend.vercel.app'); }
  if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== frontendOrigin || origin.hostname.includes('*')) throw new Error('FRONTEND_ORIGIN deve conter somente a origem, sem caminho, parâmetros, credenciais ou curingas');
  if (nodeEnv === 'production' && origin.protocol !== 'https:') throw new Error('FRONTEND_ORIGIN deve usar HTTPS em produção');
  const sessionTtlDays = Number(env.SESSION_TTL_DAYS ?? 30);
  if (!Number.isInteger(sessionTtlDays) || sessionTtlDays < 1 || sessionTtlDays > 30) throw new Error('SESSION_TTL_DAYS deve estar entre 1 e 30');
  const chatTimeoutMs = Number(env.CHAT_TIMEOUT_MS ?? 5000);
  if (!Number.isInteger(chatTimeoutMs) || chatTimeoutMs < 100 || chatTimeoutMs > 30000) throw new Error('CHAT_TIMEOUT_MS deve estar entre 100 e 30000');
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel)) throw new Error('LOG_LEVEL inválido');
  const provider = env.CHAT_PROVIDER ?? 'deterministic';
  if (!['deterministic', 'gemini'].includes(provider)) throw new Error('CHAT_PROVIDER inválido');
  const boundedInt = (key: string, fallback: number, min: number, max: number) => {
    const value = Number(env[key] ?? fallback);
    if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${key} fora dos limites`);
    return value;
  };
  const databasePoolMax = boundedInt('DATABASE_POOL_MAX', 10, 1, 100);
  const vercel = env.VERCEL === '1';
  const cronSecret = env.CRON_SECRET;
  if (vercel && (!cronSecret || !/^[A-Za-z0-9_-]{32,128}$/.test(cronSecret))) throw new Error('CRON_SECRET deve conter 32–128 caracteres alfanuméricos, _ ou - na Vercel');
  let ai: Config['ai'] = { provider: 'deterministic' };
  if (provider === 'gemini') {
    if (!env.GEMINI_API_KEY?.trim()) throw new Error('GEMINI_API_KEY obrigatória para Gemini');
    const model = env.GEMINI_MODEL ?? '';
    if (!/^gemini-[a-zA-Z0-9.-]{1,100}$/.test(model)) throw new Error('GEMINI_MODEL obrigatório e inválido');
    // B37 approval is scoped to this evaluated model; changing it requires a new review.
    if (nodeEnv === 'production' && model !== 'gemini-3.5-flash-lite') throw new Error('GEMINI_MODEL não aprovado para produção pela revisão B37');
    ai = { provider: 'gemini', apiKey: env.GEMINI_API_KEY.trim(), model,
      maxInputTokens: boundedInt('AI_MAX_INPUT_TOKENS', 6000, 100, 16000),
      maxOutputTokens: boundedInt('AI_MAX_OUTPUT_TOKENS', 1536, 128, 2048),
      maxContextChars: boundedInt('AI_MAX_CONTEXT_CHARS', 12000, 1000, 20000),
      dailyGenerations: boundedInt('AI_DAILY_GENERATIONS', 100, 1, 10000),
    };
  }
  return { ai, chatTimeoutMs, sessionTtlDays, nodeEnv: nodeEnv as Config['nodeEnv'], host: env.HOST ?? '127.0.0.1', port,
    databaseUrl: env.DATABASE_URL, databasePoolMax, vercel, cronSecret, frontendOrigin, logLevel: logLevel as Config['logLevel'] };
}
