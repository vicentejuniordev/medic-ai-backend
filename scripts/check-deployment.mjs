// Public GETs only: never creates sessions or changes application data.
const inputs = process.argv.slice(2);
let origins;
try {
  if (!inputs.length) throw new Error();
  origins = inputs.map(input => {
    const url = new URL(input);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) throw new Error();
    return url.origin;
  });
} catch {
  console.error('Uso: npm run check:deployment -- https://<backend> https://<frontend> (somente origens, sem credenciais).');
  process.exit(1);
}

const checks = [
  ['/api/v1/health/live', body => body.status === 'ok'],
  ['/api/v1/health/ready', body => body.status === 'ok' && body.database === 'up'],
  ['/api/v1/capabilities', body => ['demonstration', 'grounded-experimental'].includes(body.chatMode)],
  ['/api/v1/topics', body => Array.isArray(body.items) && body.items.length > 0
    && body.items.every(item => typeof item.id === 'string' && typeof item.title === 'string') && body.nextCursor === null],
  ['/api/v1/resources', body => Array.isArray(body.items)
    && (body.nextCursor === null || typeof body.nextCursor === 'string')
    && body.items.every(item => typeof item.id === 'string' && typeof item.title === 'string'
      && typeof item.url === 'string' && typeof item.topic?.id === 'string')],
  ['/api/v1/openapi.json', body => body.openapi === '3.0.3'
    && !!body.paths?.['/api/v1/sessions']?.post && !!body.paths?.['/api/v1/conversations']?.get],
];

let failed = 0;
for (const origin of new Set(origins)) {
  for (const [path, validate] of checks) {
    try {
      const response = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Resposta não é JSON');
      const body = await response.json();
      if (!body || !validate(body)) throw new Error('Contrato inesperado');
      const detail = path.endsWith('/capabilities') ? ` (${body.chatMode})`
        : path.endsWith('/resources') || path.endsWith('/topics') ? ` (${body.items.length} itens nesta página)` : '';
      console.info(`OK ${origin}${path}${detail}`);
    } catch (error) {
      failed++;
      // Do not print remote response bodies or transport error details.
      const reason = ['Resposta não é JSON', 'Contrato inesperado'].includes(error.message) || /^HTTP \d{3}$/.test(error.message)
        ? error.message : 'Falha de rede, redirecionamento ou timeout';
      console.error(`FALHA ${origin}${path}: ${reason}`);
    }
  }
}
console.info(`Checagem pública concluída: ${failed} falha(s). Sessões, chat, cookies e cron exigem validação separada.`);
process.exitCode = failed ? 1 : 0;
