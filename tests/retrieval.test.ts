import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSearch } from '../src/modules/knowledge/retrieval.js';
import { parseOperatorCorpus } from '../src/modules/knowledge/operator-publication.js';

test('busca normaliza grafias de alimentação sem alterar a pergunta original ou executar sintaxe', () => {
  for (const question of ['Como ter uma alimentacao saudavel?', 'Como ter uma alimentaçao suadavel?', 'Como ter uma ALIMENTAÇÃO SAUDÁVEL?']) {
    assert.equal(normalizeSearch(question), 'Como ter uma alimentação saudável?');
  }
  assert.equal(normalizeSearch('O que é vacinação?'), 'O que   vacinação?');
  assert.equal(normalizeSearch("') OR true --"), "') OR true --");
});

test('publicação exige manifesto explícito e mantém validação das fontes', () => {
  for (const value of [null, {}, { status: 'DRAFT_REQUIRES_HUMAN_REVIEW', items: [] },
    { status: 'OPERATOR_AUTHORIZED_NO_HUMAN_REVIEW', items: [] }]) assert.throws(() => parseOperatorCorpus(value));
});
