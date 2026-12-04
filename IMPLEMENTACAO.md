# Documento de implementação do backend Medic AI

Data inicial: 04/12/2026. Stack: Node.js 24, TypeScript, Fastify 5, PostgreSQL 18 e Prisma 7.

## 1. Objetivo e referência

Transformar os recursos do frontend React existente em uma aplicação persistente: assistente educativo, histórico por navegador, temas e biblioteca de materiais oficiais. Fontes analisadas no repositório vizinho: `src/features/chat/service.ts`, `useChat.ts`, `src/data/topics.ts` e `App.tsx`.

O frontend inicial tinha quatro temas, três links, respostas simuladas e histórico em localStorage. A entrega 6 conectou sessões, histórico, temas, biblioteca e chat à API; mantém limite de pergunta de 2.000 caracteres, sem login ou IA conectada.

## 2. Escopo e ordem

1. Fundação HTTP e ambiente reproduzível.
2. Persistência, migration e seed.
3. Sessões anônimas e autorização de histórico.
4. API pública de biblioteca e temas.
5. Chat determinístico e confiabilidade de envio.
6. Integração do frontend e tratamento de falhas.
7. Recuperação de conteúdo e provedor de IA.
8. Preparação para publicação e operação.

As etapas 1 e 2 formam a primeira entrega. As etapas 3–6 foram implementadas nas continuações, com frontend conectado, provedor demonstrativo de escopo, fluxo editorial definido e controles administrativos de escrita ainda pendentes. O andamento detalhado está em TASKS.md. As demais etapas não devem ser tratadas como implementadas pelo fato de seus modelos já existirem no banco.

## 3. Arquitetura

Monólito modular REST com prefixo `/api/v1`. Rotas validam contratos; serviços aplicam regras e autorização; acesso ao banco usa Prisma. O provedor de resposta terá interface substituível. A API nunca recebe chave de IA do navegador.

```text
src/
  config/env.ts         validação de ambiente
  lib/database.ts       Prisma + adapter PostgreSQL
  app.ts                composição HTTP testável
  server.ts             entrada e encerramento
  generated/prisma/     cliente gerado, ignorado no Git
  modules/              próximas entregas, por funcionalidade
prisma/
  schema.prisma
  migrations/
  seed.ts
tests/
```

O bootstrap separa a aplicação de listen e recebe operações de banco injetadas. Isso permite verificar readiness saudável e indisponível, sem simular conectividade real no teste de integração.

## 4. Modelo de dados

| Modelo | Responsabilidade | Restrições |
| --- | --- | --- |
| Session | Proprietário anônimo do histórico | Hash de token único e expiração indexada |
| Conversation | Título e mensagens de uma sessão | Índice de sessão, atualização e ID |
| Message | Pergunta ou resposta com status | Unicidade de conversa, clientMessageId e papel |
| Topic | Tema, sugestão e apresentação | Identificador estável compatível com frontend |
| Resource | Link e descrição editorial | URL única; rascunho por padrão |
| KnowledgeEntry | Versão de conteúdo revisável | Recurso de origem obrigatório |
| MessageCitation | Referência usada na resposta | Snapshot de título/URL e vínculo à entrada |

IDs técnicos usam UUID; datas usam timestamptz. Excluir sessão remove conversas, mensagens e citações. Conteúdo referenciado não pode ser apagado inadvertidamente: recursos e entradas usam relações restritas e poderão ser arquivados.

A unicidade de Message permite associar a pergunta e sua resposta ao mesmo clientMessageId. A deduplicação e a retomada após falha ainda precisam de serviço transacional. `updatedAt` da conversa deve ser atualizado explicitamente quando novas mensagens forem persistidas.

Entradas publicadas serão imutáveis: alteração editorial cria nova entrada/versão, preservando as referências existentes. A regra será implementada no serviço editorial. O seed cadastra somente metadados de quatro temas e três referências como rascunho; não baixa páginas nem declara revisão de saúde concluída.

## 5. Contratos previstos

| Método | Caminho relativo a /api/v1 | Estado nesta entrega |
| --- | --- | --- |
| GET | /openapi.json | Implementado |
| GET | /health/live | Implementado |
| GET | /health/ready | Implementado |
| POST | /sessions | Implementado |
| GET | /topics | Implementado |
| GET | /resources?q=&topicId=&cursor=&limit= | Implementado |
| POST | /conversations | Implementado |
| GET | /conversations?cursor=&limit= | Implementado |
| GET | /conversations/:id/messages?cursor=&limit= | Implementado |
| POST | /conversations/:id/messages | Implementado |
| DELETE | /conversations/:id | Implementado |
| DELETE | /conversations | Implementado |

Listagens usarão `{ items, nextCursor }`, limite padrão 20 e máximo 50. Conversas serão ordenadas por updatedAt + ID; mensagens por createdAt + ID. Cursor inválido retorna 400. Cursores opacos incluem data/ID e escopo da sessão/conversa, sem credenciais; nunca substituem o filtro de propriedade. Conversas são descendentes; mensagens ascendentes. A paginação reflete o estado atual: alterações em conversas durante navegação podem mudar sua posição. Datas são ISO 8601.

Criar conversa: `{ "title": "opcional" }`; sem título, usar título provisório e definir pela primeira pergunta. Enviar mensagem:

```json
{ "content": "Como conhecer hábitos saudáveis?", "clientMessageId": "UUID" }
```

Retorno proposto: `{ userMessage, assistantMessage }`. Mensagem contém `id`, `role` em minúsculas, `content`, `status`, `createdAt` e `sources: [{ title, url }]`. O serviço converte os enums do banco para o contrato público. Mensagens também incluem clientMessageId para retomada após falha/recarregamento. A mensagem do usuário tem limite de 2.000 caracteres após trim; resposta tem limite próprio no provedor.

Erro padrão: `{ error: { code, message, requestId } }`. Usar 400 para validação, 401 para sessão inválida, 404 para conversa inexistente ou alheia, 403 para origem não autorizada, 409 para envio conflitante, 429 para limite e 503 para dependência indisponível. Schemas de resposta e OpenAPI dinâmico estão disponíveis em /api/v1/openapi.json. O contrato inclui cookie de sessão, Origin obrigatório em mutações e schemas de erro, inclusive envio de mensagens e seus conflitos/falhas.

## 6. Sessões, privacidade e autorização

Sessões usam tokens criptográficos de 32 bytes e armazenam somente SHA-256. Cookie HttpOnly, Path=/, SameSite=Lax; em produção, Secure e nome __Host-medic_session, sem Domain. FRONTEND_ORIGIN exige HTTPS em produção. A topologia suportada é de mesmo site (mesmo esquema e domínio registrável), preferencialmente API por proxy no mesmo domínio; desenvolvimento deve usar localhost em ambos os serviços. Sites diferentes são rejeitados por Sec-Fetch-Site.

A retenção técnica é fixa desde a criação, sem renovação automática: SESSION_TTL_DAYS entre 1 e 30 (padrão 30). POST /sessions retoma uma sessão válida com 200; cria outra com 201 se ausente/inválida/expirada. Retorna somente expiresAt. A aprovação de produto da retenção e dos textos de privacidade, bem como a retenção dos backups, permanece pré-requisito para publicação. Sessões expiradas perdem acesso imediatamente; executar sessions:purge periodicamente para remover dados em cascata, em lotes de até 500 sessões. O agendamento será definido na hospedagem (B39).

Não reutilizar o ID público da sessão como credencial. Consultas e exclusões exigem sessão não expirada e filtro de propriedade no banco. Todas as mutações, inclusive criação de sessão, exigem Origin exatamente igual a FRONTEND_ORIGIN e rejeitam Sec-Fetch-Site: cross-site. Isso, junto a SameSite=Lax e CORS restrito com credentials, constitui a proteção CSRF para a topologia suportada. Clientes de terminal também precisam enviar Origin. GET/HEAD não alteram dados; não há suporte a mutações de clientes cross-site.

Logs guardam método, rota, status, latência e requestId gerado pelo servidor. Não registrar cookies, corpos, texto de mensagens ou URLs completas com pesquisa. Erros HTTP não expõem detalhes de conexão. Segredos ficam no ambiente; `.env` permanece fora do Git.

## 7. Processamento de chat

1. Validar sessão, propriedade, tamanho, frequência e idempotência.
2. Persistir pergunta e resposta pendente na mesma transação curta.
3. Gerar resposta fora da transação.
4. Persistir resposta concluída e citações em transação curta.
5. Em falha, marcar status FAILED; repetição com mesmo ID retoma com política definida sem duplicar pergunta.

Envios são serializados por reserva com token e expiração no PostgreSQL; pendências abandonadas são recuperadas no próximo POST. Excluir conversa durante geração impede recriar conteúdo. O provedor demonstrativo usa texto fixo de escopo revisado tecnicamente, sem afirmações clínicas ou fontes; não utiliza seletor por palavras-chave. Conteúdo clínico e recuperação ainda dependem da revisão editorial em B34–B37.

Na etapa de IA, recuperar somente entradas publicadas e revisadas; começar com busca textual PostgreSQL. Não inventar fontes. Ausência de base deve resultar em resposta explícita de insuficiência. Validar escopo educativo, referências, perguntas fora de escopo, manipulação de instruções, timeout e limites de custo em conjunto de avaliação revisado. Busca vetorial e filas entram apenas quando necessárias.

## 8. Integração do frontend

Substituir sendMessage por HTTP e adaptar useChat para carregar conversas e IDs do servidor. Usar credentials include e origem configurada. Apresentar erro de envio e repetição com mesmo clientMessageId. Carregar temas e biblioteca da API; atualizar textos sobre armazenamento e simulação conforme o provedor ativo.

Não importar localStorage automaticamente. A eventual importação será uma ação explícita. A primeira entrega não altera o repositório do frontend.

## 9. Validação e entrega

Testes HTTP verificam configuração, liveness/readiness, falhas sem vazamento, CORS, limites e fechamento de recursos. Integração usa PostgreSQL real e verifica seed repetível, unicidade e cascata. Expandir para isolamento entre sessões e idempotência ao implementar esses serviços.

CI executa npm ci, schema validation, typecheck, build, testes HTTP, migrations, seed duas vezes e integração em PostgreSQL isolado. Produção usa migrations revisadas via db:deploy, backup e restauração verificada, TLS, segredos externos e rollback da aplicação compatível com o schema. Nunca executar reset ou migrations de desenvolvimento em produção.

## 10. Referências técnicas

- [Fastify: validação e serialização](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)
- [Prisma 7: introdução e adapter](https://www.prisma.io/docs/orm/v7)
- [Prisma 7: configuração](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference)
- [Node.js: versões suportadas](https://nodejs.org/en/about/previous-releases)

## 11. Revisão da continuação — sessões e histórico

B15–B20 implementados. Nenhuma migration adicional foi necessária. Respostas possuem schemas de serialização que omitem tokenHash e sessionId. A criação de sessão tem limite de 10 chamadas/minuto por IP; demais rotas mantêm 60/minuto por processo. O expurgo usa o índice de expiração existente.

Frontend revisado em src/features/chat/service.ts, useChat.ts e App.tsx: ainda usa respostas simuladas e localStorage. A integração HTTP completa permanece em B30–B33, após biblioteca e envio de mensagens. O contrato exige credentials: include, criação/retomada da sessão antes do histórico, paginação e tratamento de 401. sources é uma lista de título/URL; adaptar o campo source único do frontend. Nenhuma importação automática ou alteração no frontend foi feita nesta etapa.

## 12. Biblioteca e contratos — B21–B24

GET /topics preserva IDs, ícones e cores do frontend e devolve `{ items, nextCursor: null }` em ordem de sortOrder + ID. GET /resources é público e exige PUBLISHED + reviewedAt não nulo; mantém rascunhos, arquivos e conteúdo de KnowledgeEntry ocultos. Retorna metadados do recurso e `topic: { id, title }`.

A busca literal em título/descrição/tema ignora maiúsculas e minúsculas, mantendo acentos significativos. SQL LIKE tem seus caracteres especiais escapados. A migration de collation fixa a comparação Unicode nas colunas pesquisadas, inclusive em bancos com localidade C. Referência técnica: [PostgreSQL 18: collations](https://www.postgresql.org/docs/18/collation.html). PostgreSQL 18 e UTF8 são requisitos; o SQL deve ser preservado em futuras migrations, pois Prisma não modela collations.

Paginação ascendente por createdAt + ID; índices atendem listagem geral e por tema. Cursor inclui hash dos filtros normalizados, sendo rejeitado ao mudar q/topicId. O helper de paginação de histórico foi movido para src/lib/pagination.ts para reuso. Busca por substring não usa índice textual; começar simples e medir antes de introduzir FTS/trigramas. Nenhuma medição de carga foi realizada nesta entrega.

O plugin oficial @fastify/swagger gera OpenAPI 3.0.3 a partir dos schemas registrados. /api/v1/openapi.json não lista a si próprio, não exige sessão e documenta rotas implementadas, respostas e requisitos de cookies/origem. O contrato reflete o ambiente (nome do cookie e origem permitida); nenhuma chave ou URL de banco é exposta.

B23 define o processo em docs/EDITORIAL.md; não cria API administrativa, não implementa serviço de versionamento e não aprova conteúdo. Esses controles de escrita serão necessários na preparação da base B34. Os três recursos iniciais continuam em DRAFT e a biblioteca pós-seed está vazia por decisão editorial.

Frontend revisado em src/data/topics.ts e App.tsx: temas são diretamente compatíveis. Cards da biblioteca precisam mapear description → text e topic.title → category, usar id como chave e apresentar busca/paginação remota e estado vazio. A integração no navegador permanece em B30–B33, após o envio de mensagens B25–B29.

## 13. Chat determinístico — B25–B29

Implementado POST /conversations/:id/messages, com provedor substituível, pergunta/resposta transacionais, retries sem duplicação e controle de concorrência entre instâncias. A migration acrescenta titleIsAutomatic, generationToken e generationExpiresAt à conversa, com constraint de consistência da reserva. O cliente nunca recebe os campos de reserva.

A geração não mantém transação/conexão ocupada. CHAT_TIMEOUT_MS (100–30000, padrão 5000) limita a espera; reserva dura timeout + 10000 ms e usa relógio do banco. A conclusão verifica token e prazo; uma tentativa antiga não pode gravar nem liberar outra. Pendências expiradas viram FAILED na próxima tentativa. Exclusão ou sessão expirada durante geração impede persistência da resposta.

O contrato público agora inclui clientMessageId tanto no POST quanto no GET do histórico. Mesmo ID/texto devolve resposta concluída sem regenerar ou alterar datas. Outro texto no mesmo ID retorna 409. Retomada de FAILED reutiliza os IDs/datas originais. Resposta é limitada a 6000 unidades UTF-16, pergunta a 2000 após trim; até 5 entradas citadas, verificadas como publicadas/revisadas junto aos recursos. Citações guardam snapshots e vínculo à entrada.

Provedor padrão: mensagem fixa de demonstração e limites do produto, sem recomendações clínicas, IA ou fontes. O texto passou por revisão técnica; não houve aprovação clínica nem publicação de rascunhos. B34–B37 permanecem necessários para respostas baseadas em conteúdo de saúde.

Detalhes de status, repetição, recuperação e integração estão em docs/CHAT.md. Os testes de integração executam arquivos em sequência por compartilharem banco/seed; os testes de concorrência criam explicitamente duas instâncias e conexões independentes dentro do cenário. O frontend permanece com mock/localStorage até B30–B33; revisão de contrato não substitui teste no navegador.


## 14. Integração frontend — B30–B33

Concluída no repositório `../medic-ai-frontend`; contratos e detalhes em docs/CHAT.md. O serviço usa proxy de mesma origem, credentials include, sessão antes do histórico e IDs do servidor. O hook trata 401, falhas de rede, retry com mesmo clientMessageId, paginação e exclusões remotas. A biblioteca usa busca remota e renderiza somente os materiais retornados pela API. Fontes são múltiplas, com título/URL. Textos descrevem histórico no servidor e demonstração sem IA. O legado local é preservado, sem importação automática; um importador opt-in permanece fora da implementação atual.

Build e 8 testes do serviço frontend passaram. A integração foi efetivamente testada em Chromium headless com API compilada/PostgreSQL isolado, incluindo perda de resposta após persistência, replay sem duplicatas, reload, cookie HttpOnly, 401 e exclusões. Fixtures sintéticas em viewport mobile verificaram paginação, múltiplas fontes e erros. Nenhum material do seed foi publicado. Revisão visual manual, base revisada, recuperação e IA continuam pendentes nas próximas etapas.


## 15. Entrega 7 experimental — Gemini

A infraestrutura de B34 e os controles técnicos de B35/B36 foram implementados: serviço/CLI editorial com revisão vinculada ao hash, histórico de revisão, versões imutáveis e busca textual PostgreSQL com índice GIN; adaptador Gemini por fetch, preflight de tokens, seleção extrativa estruturada, limites e quota diária compartilhada. O provedor padrão permanece demonstrativo. GET /api/v1/capabilities permite ao frontend identificar o modo e informar o envio ao provedor.

B34 ainda depende de preparar/revisar a base real; B37 depende de avaliação com o modelo real e aprovação humana do conjunto em evals/educational-cases.json. A configuração Gemini é experimental e recusada em produção até essa aprovação ser registrada em entrega posterior. Nenhum material do seed foi publicado e nenhuma chamada ao Google foi feita nesta validação.

Testes: 12 HTTP/unitários e 19 de integração PostgreSQL; schema/typecheck/build aprovados; migrations em banco vazio e atualização de banco legado sintético sem perda; migrate diff sem diferenças. Frontend: 9 testes/build e Chromium headless com API real em demonstração e modo experimental com base vazia; seleção com múltiplas fontes e paginação exercitadas por fixtures. Políticas, configuração, evidências e limites detalhados em docs/GROUNDING.md, docs/EDITORIAL.md e TASKS.md.
