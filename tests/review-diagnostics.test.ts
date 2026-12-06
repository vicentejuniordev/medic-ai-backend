import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewDiagnostic } from '../src/modules/knowledge/review-diagnostics.js';

test('diagnóstico editorial orienta timeout, conflito e arquivo existente', () => {
  assert.match(reviewDiagnostic('import', { code: 'P2028' }), /prazo.*P2028/);
  assert.match(reviewDiagnostic('import', { code: 'P2003' }), /tema inexistente/);
  assert.match(reviewDiagnostic('write', { code: 'EEXIST' }), /caminho novo.*preservado/);
  assert.match(reviewDiagnostic('import', new Error('Metadados existentes divergem do corpus')), /Nenhum item.*aplicado/);
});

test('diagnóstico editorial não expõe mensagens, códigos ou metadados arbitrários', () => {
  const secret = 'postgresql://user:private-password@private-host/db';
  const error = Object.assign(new Error(secret), { code: secret, meta: { connection: secret } });
  for (const stage of ['arguments', 'configuration', 'read', 'parse', 'import', 'snapshot', 'write'] as const) {
    assert.ok(!reviewDiagnostic(stage, error).includes(secret));
  }
});
