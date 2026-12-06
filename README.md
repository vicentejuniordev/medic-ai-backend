# medic-ai-backend

API do assistente educativo Medic AI, em Node.js 24, TypeScript, Fastify, PostgreSQL e Prisma 7.

O plano, as decisões e os contratos estão em [IMPLEMENTACAO.md](IMPLEMENTACAO.md). O acompanhamento por entrega está em [TASKS.md](TASKS.md).

## Estado atual

Entregas 1–6 concluídas: fundação HTTP, persistência, sessões anônimas, proteção CSRF, histórico, biblioteca pública, OpenAPI e chat determinístico. O projeto vizinho `../medic-ai-frontend` está conectado à API, com paginação, repetição de envios, múltiplas fontes e exclusão remota. O provedor continua demonstrativo, sem IA; a entrega 7 adiciona controles editoriais, recuperação PostgreSQL e adaptador Gemini experimental. B34 está concluída para os quatro materiais da base inicial do MVP demonstrativo, com auditoria e recuperação conferidas. B37 teve aceite informado pelo usuário para a versão extrativa, registrado em [evals/releases/b37-20261206.json](evals/releases/b37-20261206.json). A correção solicitada depois desse aceite passa a gerar explicações fundamentadas (`synthesis-v2`); a revisão das respostas deve considerar esta nova versão. A ativação no ambiente de produção depende das variáveis e de novo deploy.

## Executar localmente

Deploy escolhido: frontend e backend na Vercel, PostgreSQL 18 no Neon. Backend publicado em `https://medic-ai-api.vercel.app`, com migrations e seed inicial aplicados e endpoints públicos de leitura/saúde validados. Configuração, cookies via rewrite, rate limit compartilhado, cron e pendências de integração com o frontend estão em [docs/VERCEL_NEON.md](docs/VERCEL_NEON.md).

Requisitos: Node.js 24 e Docker Compose (ou PostgreSQL existente).

```bash
npm ci
cp .env.example .env
# Confira DATABASE_URL e FRONTEND_ORIGIN antes de executar.
docker compose up -d --wait
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

API: `http://127.0.0.1:3333`. O PostgreSQL do Compose fica em `localhost:5433`. As credenciais do Compose são apenas para desenvolvimento local.

```bash
curl http://127.0.0.1:3333/api/v1/health/live
curl http://127.0.0.1:3333/api/v1/health/ready
```

Liveness retorna 200 com o processo ativo. Readiness consulta `SELECT 1` e retorna 503 quando o banco está indisponível. A conexão tem timeout e o pool é encerrado junto com a API.

`DATABASE_POOL_MAX` configura o máximo de conexões por processo (1–100, padrão 10). API e CLIs possuem pools separados. Os modelos de serviço da API, timer horário de expurgo e instruções de configuração privada estão em [docs/OPERATIONS.md](docs/OPERATIONS.md). São preparação para hospedagem em instância única; ainda exigem instalação e validação no host de destino.

## Comandos

| Comando | Uso |
| --- | --- |
| `npm run knowledge:manage -- arquivo.json` | Operação editorial interna, com decisão humana registrada |
| `npm run knowledge:review -- import corpus.json` | Importar base governamental como rascunho, sem publicação |
| `npm run knowledge:review -- export arquivo.json` | Exportar textos, hashes e auditoria para revisão privada |
| `npm run knowledge:verify -- manifesto.json casos.json relatorio-novo.json` | Conferir publicação, hashes, auditoria e recuperação por tema, somente com leituras |
| `npm run knowledge:evaluate -- casos.json relatorio.json --live` | Avaliar Gemini real e gerar relatório pendente de revisão |
| `npm run knowledge:review-evaluation -- relatorio.json unit.tap integration.tap revisao-nova.json` | Preparar registro privado de revisão com hashes e decisões pendentes |
| `npm run sessions:purge` | Expurgar sessões expiradas após build (produção) |
| `npm run sessions:purge:dev` | Expurgar sessões em desenvolvimento |
| `npm run dev` | Desenvolvimento com recarga |
| `npm run build` | Gerar Prisma Client e compilar TypeScript |
| `npm start` | Executar `dist/server.js` |
| `npm run typecheck` | Verificar aplicação, configuração, seed e testes |
| `npm test` | Testes HTTP com injeção e configuração |
| `npm run test:integration` | Testar PostgreSQL isolado definido por `TEST_DATABASE_URL` |
| `npm run check:deployment -- https://<backend> https://<frontend>` | Conferir saúde, modo do chat, temas, biblioteca e OpenAPI nos domínios publicados, somente com GETs públicos |
| `npm run db:validate` | Validar schema |
| `npm run db:migrate -- --name nome` | Criar migration durante desenvolvimento |
| `npm run db:deploy` | Aplicar migrations existentes |
| `npm run db:seed` | Inserir temas e referências sem sobrescrever conteúdo existente |

O runtime exige `DATABASE_URL`. O Prisma CLI usa `DIRECT_URL`, depois `DATABASE_URL_UNPOOLED`, depois `DATABASE_URL`; `.env` é carregado automaticamente. Generate/build não se conectam ao banco. Nunca use `db:migrate` ou reset no banco de produção.

## Testes com banco

Prepare um banco exclusivo para testes, vazio, e execute:

```bash
DIRECT_URL="$TEST_DATABASE_URL" DATABASE_URL="$TEST_DATABASE_URL" npm run db:deploy
DATABASE_URL="$TEST_DATABASE_URL" npm run db:seed
DATABASE_URL="$TEST_DATABASE_URL" npm run db:seed
npm run test:integration
```

Defina `TEST_DATABASE_URL` antes desses comandos. Os testes exigem 4 temas e 3 referências do seed. Criam e removem suas sessões, conversas e fixtures sintéticas de conteúdo; use somente um banco exclusivo para testes. O seed mantém as referências como DRAFT; não há conteúdo clínico automaticamente aprovado.

## Dependências

Prisma CLI, Client e adapter usam a mesma versão fixa. O override de `effect` em `@prisma/config` atualiza a dependência transitiva para 3.22.1, corrigindo GHSA-7589-6fvf-x4pw. Validar migrations e auditoria ao atualizar Prisma; remover o override quando a dependência original estiver corrigida.

## Limites desta entrega

Rate limit em memória por processo no runtime local/VPS; na Vercel, usa contadores atômicos compartilhados no PostgreSQL. Não há login de usuário. O provedor padrão é demonstrativo; Gemini é opt-in e produção aceita somente o modelo avaliado `gemini-3.5-flash-lite`. A API permite criar conversas, enviar mensagens e consultar histórico; no modo padrão, o provedor retorna demonstração de escopo, sem conteúdo clínico ou IA. Antes da publicação, aprovar retenção/textos de privacidade, validar o expurgo agendado e definir retenção de backups.

## Sessões e histórico

Todos os caminhos abaixo usam o prefixo `/api/v1`:

| Método | Caminho | Retorno |
| --- | --- | --- |
| POST | /sessions | 201 ao criar, 200 ao retomar; `{ expiresAt }` e cookie na criação |
| POST | /conversations | 201; `{ id, title, createdAt, updatedAt }`, corpo `{ "title": "opcional" }` |
| GET | /conversations?limit=20&cursor=... | `{ items, nextCursor }`, mais recentes primeiro |
| POST | /conversations/:id/messages | 200; `{ userMessage, assistantMessage }`, corpo `{ content, clientMessageId }` |
| GET | /conversations/:id/messages?limit=20&cursor=... | `{ items, nextCursor }`, ordem cronológica |
| DELETE | /conversations/:id | 204; 404 para inexistente ou de outra sessão |
| DELETE | /conversations | 204; apaga apenas o histórico da sessão |

Listas aceitam até 50 itens. Mensagens incluem `clientMessageId`, usam role/status em minúsculas e `sources: [{ title, url }]`. Requisições sem sessão válida retornam 401. `nextCursor: null` indica o fim. Para criar conversa sem título, envie `{}`. Cada erro inclui `{ error: { code, message, requestId } }`.

No frontend, use `fetch(url, { credentials: 'include' })` e `Content-Type: application/json` para corpos JSON. O navegador fornece Origin; clientes como curl devem enviá-lo em POST/DELETE. Reutilize o cookie recebido de POST /sessions. Nunca salve tokens em localStorage. A sessão não renova o prazo ao ser retomada; 401 exige criar nova sessão e limpar o estado remoto da interface.

Desenvolvimento: use `http://localhost:5173` no frontend e `http://localhost:3333` na API (mesmo hostname). Produção: HTTPS, frontend e API no mesmo site, preferencialmente por proxy em um domínio. Sites distintos não são suportados por esta configuração. O cookie de produção usa o prefixo `__Host-`, Secure, HttpOnly e SameSite=Lax.

`SESSION_TTL_DAYS` aceita 1–30, padrão 30; a expiração é fixa e não altera sessões já existentes ao mudar a variável. Acesso a sessões expiradas é bloqueado imediatamente. Após build, agende `npm run sessions:purge` em um único scheduler; o comando remove sessões expiradas e seu histórico em lotes. O timer em `deploy/systemd` fornece agendamento horário com recuperação após inatividade, para instalar em um único host. Sua ativação e a retenção dos backups ainda precisam ser validadas na implantação.

## Temas, biblioteca e OpenAPI

- `GET /api/v1/topics`: `{ items, nextCursor: null }`, temas em ordem editorial. Campos compatíveis com os cards do frontend: `id`, `title`, `description`, `question`, `icon`, `color`.
- `GET /api/v1/resources?q=&topicId=&cursor=&limit=20`: biblioteca pública paginada, limite máximo 50. Retorna `{ items, nextCursor }`; cada recurso inclui `id`, `topicId`, `title`, `description`, `url` e `topic: { id, title }`.
- `GET /api/v1/openapi.json`: contrato OpenAPI 3.0.3 gerado dos schemas das rotas, incluindo histórico, sessão, cookies, origem exigida e erros. Não exige sessão. Não há interface Swagger UI nesta entrega.

A busca ignora espaços nas extremidades e diferenças entre maiúsculas/minúsculas, incluindo letras acentuadas em português; acentos continuam significativos (`vacinação` difere de `vacinacao`). Consulta título, descrição e nome do tema. `%`, `_` e barra invertida são texto literal. Tema desconhecido e busca sem correspondência retornam lista vazia. Filtro editorial não é aceito como controle de visibilidade: apenas recursos publicados **e** com `reviewedAt` preenchido são retornados.

Recursos usam ordem crescente por data de criação e ID, com índices para os casos com e sem tema. O cursor permanece válido se o último item for removido/arquivado, mas exige os mesmos filtros de busca/tema; ao mudar filtros, reinicie a paginação. A lista reflete o estado atual das publicações. A busca por substring pode examinar os materiais publicados; considerar índice textual somente quando volume e medições justificarem.

Execute `npm run db:deploy` para aplicar os índices e a comparação Unicode. A stack exige PostgreSQL 18 com encoding UTF8. A migration configura `pg_unicode_fast` em Resource.title/description e Topic.title para evitar diferenças causadas pela localidade do servidor. Essa configuração fica no SQL das migrations, pois o schema Prisma não representa collations. Em bases grandes, revisar a janela de alteração de colunas e criação de índices antes de aplicar.

O seed mantém a biblioteca vazia até a revisão dos materiais. Na checagem pública de 06/12/2026, a implantação retornou quatro materiais; o seed local continua em rascunho. A checagem de leitura não inspeciona a auditoria editorial desses materiais. O fluxo editorial está em [docs/EDITORIAL.md](docs/EDITORIAL.md). O frontend integrado usa `description`, `topic.title` e `id` diretamente, exibe estado vazio e permite carregar páginas de materiais. A busca é executada no servidor e consultas substituídas são canceladas.

## Envio de mensagens

Após `npm run db:deploy`, envie `{ "content": "Como explorar os temas?", "clientMessageId": "UUID" }` para `POST /api/v1/conversations/:id/messages`, com cookie e Origin. Retorna o par completo e seus IDs. Preserve clientMessageId/texto para repetir após falha de rede ou 503; repetir uma resposta concluída não cria mensagens nem chama o provedor outra vez.

Conflitos retornam 409: identificador com outro texto, resposta já em andamento, conversa ocupada ou tentativa substituída. A geração usa reserva temporária no PostgreSQL e não mantém transação durante o provedor. Pendências abandonadas são recuperadas no próximo POST após expirar a reserva. `CHAT_TIMEOUT_MS` controla o prazo da geração (padrão 5000, entre 100 e 30000 ms); a reserva dura esse prazo mais 10 segundos.

O provedor padrão responde sempre com uma demonstração de escopo, sem IA e sem afirmações clínicas; fontes permanecem vazias até haver base revisada. A interface de provedores já valida referências por IDs de entradas publicadas/revisadas e salva snapshots de título/URL. Não houve publicação de conteúdo do seed.

Contrato, códigos de erro e estratégia de retry: [docs/CHAT.md](docs/CHAT.md). A integração HTTP de B30–B33 está implementada no projeto vizinho e foi validada em Chromium headless com API e PostgreSQL isolado. Os testes de integração usam arquivos em sequência por compartilharem o banco isolado; a concorrência da API é exercitada explicitamente dentro dos testes.


## Frontend conectado

No backend, use `FRONTEND_ORIGIN=http://localhost:5173` e a porta padrão 3333. No repositório `../medic-ai-frontend`, execute:

```bash
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

Abra `http://localhost:5173`. O proxy Vite encaminha `/api` para `http://localhost:3333`, preservando Origin e cookies. Para produção, configure um proxy HTTPS de mesma origem para `/api`; o proxy Vite existe apenas no desenvolvimento.

O frontend cria/retoma sessão antes de carregar conversas, limpa o estado inacessível ao receber 401 e permite repetir envios com mesmo texto/clientMessageId após falhas transitórias. Ao recarregar, mensagens pending/failed podem ser retomadas pelo histórico remoto. Tentativas que não chegaram ao servidor não são recuperadas após recarregar. O legado em localStorage não é importado nem apagado; um importador futuro deverá exigir opt-in.

Os comandos e requisitos da suíte de navegador estão no README do frontend. O registro em TASKS.md distingue os testes com API real das fixtures de interface para múltiplas fontes/paginação. Não houve revisão visual manual nesta entrega.


## Entrega 7 — Gemini experimental e base de conhecimento

Aplique `npm run db:deploy` antes de usar a nova etapa. O serviço editorial interno e a CLI registram revisão vinculada ao hash, controlam publicação/arquivamento e criam versões imutáveis. O PostgreSQL recupera somente entradas publicadas/revisadas, com índice textual português e contexto limitado. O seed permanece sem conteúdo aprovado.

O adaptador Gemini usa REST com contagem prévia de tokens, um candidato, raciocínio LOW em Gemini 3/4 (budget zero para os modelos anteriores), saída estruturada e quota diária compartilhada no banco. O prompt `synthesis-v2` produz uma explicação em palavras próprias usando exclusivamente os documentos recuperados. Evidências literais ficam internas para validar as referências; o usuário recebe a explicação, o aviso educativo e fontes do banco, sem blocos de transcrição. A validação estrutural não comprova fidelidade factual da síntese; as respostas precisam de revisão. Sem evidência suficiente, o chat informa a limitação. Os contratos de mensagens permanecem compatíveis com o frontend.

`GET /api/v1/capabilities` publica apenas o modo do chat; o frontend o identifica e informa o envio de dados ao Gemini. Não são expostos chave, modelo ou limites internos. O padrão continua `CHAT_PROVIDER=deterministic`; a configuração Gemini exige chave/modelo explícitos; em produção, aceita somente `gemini-3.5-flash-lite`, aprovado no escopo B37.

Configuração e limites: [docs/GROUNDING.md](docs/GROUNDING.md). Fluxo editorial e CLI: [docs/EDITORIAL.md](docs/EDITORIAL.md). O conjunto atual é `evals/educational-synthesis-cases.json`, com revisão humana pendente. `evals/educational-cases.json` e o [registro B37](evals/releases/b37-20261206.json) preservam a avaliação e o aceite da versão extrativa anterior; eles não aprovam a síntese. Não houve verificação independente de habilitação do revisor. Ativação: [docs/GROUNDING.md](docs/GROUNDING.md#ativação-em-produção).
