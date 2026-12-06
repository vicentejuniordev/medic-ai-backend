export type DatabaseFailureKind = 'CONNECTION_TIMEOUT' | 'QUERY_TIMEOUT' | 'CONNECTION_LOST'
  | 'DNS_FAILURE' | 'AUTHENTICATION_FAILED' | 'TOO_MANY_CONNECTIONS' | 'TLS_FAILURE' | 'DAILY_GENERATION_LIMIT' | 'DATABASE_ERROR';

// Return only fixed categories. Prisma/pg errors can contain URLs, SQL and user data.
export function databaseFailureKind(error: unknown): DatabaseFailureKind {
  const pending: unknown[] = [error], seen = new Set<unknown>();
  let connectionTimeout = false;
  for (let count = 0; pending.length && count < 24; count++) {
    const value = pending.shift();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    const row = value as Record<string, unknown>;
    const message = typeof row.message === 'string' ? row.message.slice(0, 4096) : '';
    if (message === 'Limite diário de geração atingido') return 'DAILY_GENERATION_LIMIT';
    if (/Query read timeout/i.test(message)) return 'QUERY_TIMEOUT';
    if (row.code === '53300' || row.kind === 'TooManyConnections') return 'TOO_MANY_CONNECTIONS';
    if (row.code === '28P01' || row.code === '28000' || row.kind === 'AuthenticationFailed') return 'AUTHENTICATION_FAILED';
    if (row.code === 'ENOTFOUND' || row.code === 'EAI_AGAIN') return 'DNS_FAILURE';
    if (row.kind === 'TlsConnectionError' || ['CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ERR_TLS_CERT_ALTNAME_INVALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(String(row.code))) return 'TLS_FAILURE';
    if (row.code === 'ECONNRESET' || row.kind === 'ConnectionClosed') return 'CONNECTION_LOST';
    if (row.code === 'ETIMEDOUT' || row.kind === 'SocketTimeout'
      || /connection timeout|timeout exceeded when trying to connect|timeout expired/i.test(message)) connectionTimeout = true;
    for (const key of ['cause', 'meta', 'driverAdapterError']) pending.push(row[key]);
  }
  return connectionTimeout ? 'CONNECTION_TIMEOUT' : 'DATABASE_ERROR';
}
