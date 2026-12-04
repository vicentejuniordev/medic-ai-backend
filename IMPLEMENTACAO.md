# Documento de implementação do backend Medic AI

Data inicial: 04/12/2026. Stack: Node.js 24, TypeScript, Fastify 5, PostgreSQL 18 e Prisma 7.

## 1. Objetivo e referência

Transformar os recursos do frontend React existente em uma aplicação persistente: assistente educativo, histórico por navegador, temas e biblioteca de materiais oficiais. Fontes analisadas no repositório vizinho: `src/features/chat/service.ts`, `useChat.ts`, `src/data/topics.ts` e `App.tsx`.

O frontend atual tem quatro temas, três links, respostas simuladas, limite de pergunta de 2.000 caracteres e histórico em localStorage. Não possui login, API ou IA conectada.

## 2. Escopo e ordem

1. Fundação HTTP e ambiente reproduzível.
2. Persistência, migration e seed.
3. Sessões anônimas e autorização de histórico.
4. API pública de biblioteca e temas.
5. Chat determinístico e confiabilidade de envio.
6. Integração do frontend e tratamento de falhas.
7. Recuperação de conteúdo e provedor de IA.
8. Preparação para publicação e operação.

As etapas 1 e 2 formam a primeira entrega. O andamento detalhado está em TASKS.md. As demais etapas não devem ser tratadas como implementadas pelo fato de seus modelos já existirem no banco.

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
| GET | /health/live | Implementado |
| GET | /health/ready | Implementado |
| POST | /sessions | Planejado |
| GET | /topics | Planejado |
| GET | /resources?q=&topicId=&cursor=&limit= | Planejado |
| POST | /conversations | Planejado |
| GET | /conversations?cursor=&limit= | Planejado |
| GET | /conversations/:id/messages?cursor=&limit= | Planejado |
| POST | /conversations/:id/messages | Planejado |
| DELETE | /conversations/:id | Planejado |
| DELETE | /conversations | Planejado |

Listagens usarão `{ items, nextCursor }`, limite padrão 20 e máximo 50. Conversas serão ordenadas por updatedAt + ID; mensagens por createdAt + ID. Cursor inválido deve retornar 400. Datas serão ISO 8601.

Criar conversa: `{ "title": "opcional" }`; sem título, usar título provisório e definir pela primeira pergunta. Enviar mensagem:

```json
{ "content": "Como conhecer hábitos saudáveis?", "clientMessageId": "UUID" }
```

Retorno proposto: `{ userMessage, assistantMessage }`. Mensagem contém `id`, `role` em minúsculas, `content`, `status`, `createdAt` e `sources: [{ title, url }]`. O serviço converte os enums do banco para o contrato público. A mensagem do usuário tem limite de 2.000 caracteres após trim; resposta tem limite próprio no provedor.

Erro padrão: `{ error: { code, message, requestId } }`. Usar 400 para validação, 401 para sessão inválida, 404 para conversa inexistente ou alheia, 409 para envio conflitante, 429 para limite e 503 para dependência indisponível. Documentar schemas de resposta e gerar OpenAPI antes da integração.

## 6. Sessões, privacidade e autorização

Gerar token aleatório criptográfico, enviar em cookie HttpOnly e guardar somente SHA-256 do token. Cookie Secure em produção, SameSite adequado à topologia de implantação e TTL alinhado à sessão. Definir política de retenção antes de habilitar coleta de conversas; sugestão inicial sujeita à aprovação de produto: 30 dias.

Não reutilizar o ID público da sessão como credencial. Consultas e exclusões exigem sessão não expirada e filtro de propriedade no banco. Proteger mutações com validação de Origin e estratégia CSRF documentada. CORS isoladamente não substitui essa proteção. Acrescentar rotina de expurgo e política para cópias de segurança.

Logs guardam método, rota, status, latência e requestId gerado pelo servidor. Não registrar cookies, corpos, texto de mensagens ou URLs completas com pesquisa. Erros HTTP não expõem detalhes de conexão. Segredos ficam no ambiente; `.env` permanece fora do Git.

## 7. Processamento de chat

1. Validar sessão, propriedade, tamanho, frequência e idempotência.
2. Persistir pergunta e resposta pendente na mesma transação curta.
3. Gerar resposta fora da transação.
4. Persistir resposta concluída e citações em transação curta.
5. Em falha, marcar status FAILED; repetição com mesmo ID retoma com política definida sem duplicar pergunta.

Serializar envios por conversa e definir recuperação de PENDING abandonado antes de conectar IA. Excluir uma conversa durante geração não deve recriar conteúdo. Primeira implementação usa conteúdo determinístico revisado; não copiar o seletor por palavras-chave como mecanismo suficiente de proteção.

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
