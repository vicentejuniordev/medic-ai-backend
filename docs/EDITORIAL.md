# Fluxo editorial da biblioteca

Este documento define B23. Não há endpoint administrativo nem serviço de edição/publicação nesta entrega. A alteração de dados permanece restrita ao mantenedor do banco, fora da API pública. A implementação do serviço editorial e da base revisada fica para a etapa de preparação de conteúdo (B34), antes da IA. O seed nunca representa aprovação de conteúdo.

## Responsabilidade e evidência de revisão

Cada publicação exige revisão humana do material oficial, de sua URL e da descrição educativa. Registrar responsável, data, fonte, versão e justificativa em um registro interno de revisão. `reviewedAt` guarda apenas a data no banco e não substitui esse registro; o schema atual ainda não armazena a identidade do revisor.

Nesta entrega nenhum dos três recursos iniciais foi revisado ou publicado. A biblioteca vazia é o resultado esperado após o seed.

## Estados e transições

| Estado/transição | Regra |
| --- | --- |
| Novo recurso ou entrada → DRAFT | Criar sem `reviewedAt`; material oculto para clientes públicos. |
| DRAFT → PUBLISHED | Revisar fonte, título, descrição, tema e URL; preencher `reviewedAt` somente após aprovação humana. Publicar recurso não publica suas entradas automaticamente. |
| DRAFT editado | Invalidar a revisão anterior, limpando `reviewedAt`; revisar novamente antes de publicar. |
| PUBLISHED → ARCHIVED | Retirar da biblioteca imediatamente. Preservar o registro e todas as relações históricas. |
| ARCHIVED → nova revisão | Criar nova versão em DRAFT. Não reaproveitar a aprovação anterior. |

A API exige simultaneamente `Resource.status = PUBLISHED` e `reviewedAt IS NOT NULL`. Rascunhos e arquivos permanecem ocultos mesmo com uma data de revisão preenchida. A API não expõe entradas de conhecimento, estado editorial nem campos internos.

## Versionamento e referências

Entradas publicadas de `KnowledgeEntry` são imutáveis por política editorial: qualquer correção gera outro ID e uma versão superior dentro do mesmo recurso. Manter a versão antiga para rastreabilidade; arquivá-la quando necessário. O futuro serviço deve gerar versões em transação, garantir unicidade de `(resourceId, version)` e impedir edição de conteúdo publicado. Essas garantias de escrita ainda não são implementadas nesta entrega.

Para alterar título, descrição, tema ou URL de recurso publicado, arquivar o recurso, criar/revisar outro rascunho e publicar somente após aprovação. URLs são únicas; quando a URL não mudar, a revisão dos metadados ocorre com o recurso oculto (ARCHIVED → DRAFT, limpar `reviewedAt`), preservando as entradas já citadas e os snapshots existentes. Nunca alterar retroativamente o texto de uma entrada publicada.

As citações de mensagens guardam snapshots de título/URL e vínculo com a versão exata da entrada. Arquivamento não apaga referências históricas. As relações de banco impedem apagar um recurso com entradas ou uma entrada citada. Novas respostas da futura IA devem recuperar apenas entradas e recursos publicados e revisados; a implementação e os testes dessa recuperação pertencem a B34–B36.

## Critério antes da publicação do produto

Revisar e aprovar os materiais iniciais, implementar os controles de escrita do serviço editorial antes de permitir edição por uma aplicação administrativa e validar os textos de privacidade. Não converter automaticamente os rascunhos do seed em publicações para preencher a interface.
