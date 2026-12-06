import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databaseFailureKind } from '../src/lib/database-errors.js';

test('diagnóstico de banco distingue conexão, consulta, autenticação e limites sem copiar dados privados', () => {
  const cases = [
    [new Error('Connection terminated due to connection timeout'), 'CONNECTION_TIMEOUT'],
    [new Error('timeout exceeded when trying to connect'), 'CONNECTION_TIMEOUT'],
    [{ meta: { driverAdapterError: { cause: { kind: 'SocketTimeout' } } } }, 'CONNECTION_TIMEOUT'],
    [new Error('Query read timeout'), 'QUERY_TIMEOUT'],
    [{ code: '28P01', message: 'secret-password' }, 'AUTHENTICATION_FAILED'],
    [{ code: '53300', message: 'private-project-name' }, 'TOO_MANY_CONNECTIONS'],
    [{ code: 'EAI_AGAIN', hostname: 'private-host' }, 'DNS_FAILURE'],
    [{ cause: { code: 'ECONNRESET' } }, 'CONNECTION_LOST'],
    [{ meta: { driverAdapterError: { cause: { kind: 'TlsConnectionError', reason: 'private-host' } } } }, 'TLS_FAILURE'],
    [new Error('Limite diário de geração atingido'), 'DAILY_GENERATION_LIMIT'],
    [new Error('postgresql://user:secret@private-host/db'), 'DATABASE_ERROR'],
  ] as const;
  for (const [error, expected] of cases) assert.equal(databaseFailureKind(error), expected);
  const cyclic: Record<string, unknown> = { message: 'private-user-question', code: 'private-code' };
  cyclic.cause = cyclic;
  assert.equal(databaseFailureKind(cyclic), 'DATABASE_ERROR');
});
