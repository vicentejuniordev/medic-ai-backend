// Standalone listener for local development and VPS. Vercel uses src/app.ts.
import { app, config } from './app.js';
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
