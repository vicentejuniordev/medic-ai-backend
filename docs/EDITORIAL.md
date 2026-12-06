# Fluxo editorial da biblioteca

B23 definiu a política; B34 implementa serviço interno, CLI, auditoria e versionamento. Não há endpoint administrativo público. As operações exigem acesso confiável ao ambiente/banco do servidor; os clientes anônimos não podem editar ou publicar. O seed continua com três referências em rascunho e não representa aprovação de conteúdo.

## Revisão e estados

Novos recursos e versões começam em DRAFT, sem reviewedAt. A publicação exige decisão humana previamente registrada, com responsável, justificativa, versão/data da fonte e hash exato do conteúdo revisado. O serviço compara expectedHash, registra EditorialReview (incluindo URL, hash e data) e publica na mesma transação. Hash diferente exige nova revisão; apenas informar um nome ao CLI não substitui revisão humana.

Metadados do recurso são editáveis apenas em DRAFT. Para rever um recurso publicado: archiveResource → reopenResource → updateResource → revisão/publicação. Reabrir limpa reviewedAt e arquiva versões publicadas para impedir reaproveitar aprovação do conteúdo com outros metadados. A URL deve ser HTTPS, sem credenciais. Não há download automático da fonte.

Versões revisadas são imutáveis, inclusive depois de arquivadas. Correções usam createVersion, que bloqueia o recurso e aloca número crescente com unicidade `(resourceId, version)` no banco. publishVersion exige recurso publicado/revisado, rascunho de até 6.000 caracteres e hash correto. A publicação arquiva a versão anteriormente publicada; uma versão antiga não pode substituir outra mais recente já revisada. Conteúdo clínico real precisa de responsável habilitado e revisão de contexto/direitos de uso antes disso.

A migration adiciona trigger que impede alterar texto/ID/recurso/número de versão quando ela já foi publicada, revisada, citada ou possui registro de revisão. Status de arquivo pode mudar; snapshots de mensagens não mudam. Recursos/entradas citados continuam protegidos pelas relações existentes. Registros de auditoria acompanham seu alvo; a exclusão de alvos não citados por um operador privilegiado também exclui a auditoria relacionada. A CLI não oferece exclusão. Contas com escrita direta no banco permanecem confiáveis; não há autenticação de revisores pela API.

## CLI interna

```sh
npm run knowledge:manage -- /caminho/privado/comando.json
```

O comando recebe JSON de até 32 KiB e imprime apenas ID/status/hash/versão, sem despejar conteúdo nos logs. As ações são createResource, updateResource, inspectResource, publishResource, archiveResource, reopenResource, createVersion, inspectVersion, publishVersion e archiveVersion. IDs UUID são os do banco. Não armazene chaves ou dados de pacientes nesses arquivos.

Criar rascunho sintético para desenvolvimento (não executar em produção):

```json
{
  "action": "createResource",
  "data": {
    "topicId": "prevention",
    "title": "Recurso sintético para testes",
    "description": "Fixture técnica sem orientação clínica",
    "url": "https://example.org/recurso-sintetico"
  }
}
```

Criar uma versão separada do recurso:

```json
{
  "action": "createVersion",
  "resourceId": "<id-do-recurso>",
  "content": "Texto sintético para verificar a rastreabilidade do sistema."
}
```

Para registrar uma publicação **depois de revisão humana**, use o hash correspondente ao recurso/versão revisado:

```json
{
  "action": "publishResource",
  "id": "<id-do-recurso>",
  "review": {
    "expectedHash": "<hash-do-conteudo-revisado>",
    "reviewer": "<responsavel-pela-revisao>",
    "rationale": "<evidencia-e-justificativa-da-aprovacao>",
    "sourceVersion": "<versao-ou-data-da-fonte-revisada>"
  }
}
```

publishVersion usa a mesma estrutura, com o ID e hash da entrada. Publicar recurso não publica versão automaticamente. A inspeção imprime o hash atual para comparação; revise o texto e os metadados reais, não apenas o hash. O histórico de revisões fica em EditorialReview, fora dos contratos públicos.

## Aplicação da migration

A migration `202612040005_knowledge_editorial` adiciona unicidade de versão, versão positiva, auditoria, quota diária, trigger e índice GIN por expressão. Ela recusa duplicatas ou versões não positivas existentes, sem renumerar silenciosamente citações. Antes de aplicar em ambiente com dados reais, confira essas condições, backup e janela de criação do índice. A aplicação em banco vazio e a atualização de banco com as quatro migrations anteriores são verificadas em ambientes isolados.

O schema Prisma não representa índice por expressão, trigger ou CHECKs; esses controles permanecem no SQL versionado. O seed não cria entradas nem aprova os materiais reais. A recuperação textual e seus limites estão em [GROUNDING.md](GROUNDING.md). B34 foi conferida em 06/12/2026 para os quatro materiais da base inicial do MVP demonstrativo, com decisões existentes vinculadas aos hashes; isso não atesta revisão clínica por profissional habilitado. B37 continua dependendo da avaliação/aprovação do conjunto de liberação. O comando `knowledge:verify` e seus limites estão em [knowledge/REVIEW.md](../knowledge/REVIEW.md).

## Pacote de fontes oficiais e exportação

A base inicial em `knowledge/official-sources.draft.json` reúne resumos em revisão de fontes governamentais para os quatro temas. Use `knowledge:review import` para criar os rascunhos de forma transacional e idempotente, e `knowledge:review export` para entregar texto integral, hashes e auditoria ao responsável. O fluxo completo, limitações e fontes estão em [knowledge/REVIEW.md](../knowledge/REVIEW.md). Esses comandos não registram aprovação humana nem publicam materiais.
