# Deploy — Vercel e Neon

Destino escolhido: frontend Vite e backend Fastify em dois projetos Vercel, PostgreSQL 18 no Neon. Backend publicado em `https://medic-ai-api.vercel.app`: seis migrations aplicadas no Neon e seed inicial executado. Em 06/12/2026, seis endpoints públicos responderam com sucesso tanto pela API quanto pela rewrite do frontend; o modo era `demonstration`, com quatro temas e quatro materiais públicos. A integração de navegador com o frontend e a execução agendada do cron ainda precisam de validação. Os modelos systemd são alternativa para VPS e não devem ser ativados na Vercel.

## Topologia

O navegador abre o domínio estável do frontend e usa `/api`. Uma rewrite do projeto frontend encaminha esse caminho ao domínio de produção do backend, preservando o caminho e `Origin`. O cookie `__Host-medic_session` é recebido pelo navegador no domínio do frontend, com Secure, HttpOnly e SameSite=Lax. O frontend continua usando URLs relativas e `credentials: include`; não precisa de chaves ou URL de banco.

Não aponte o frontend diretamente para um segundo domínio `vercel.app`: essa topologia entre sites não faz parte do contrato atual de sessões. Previews precisam de frontend/backend/banco próprios e uma `FRONTEND_ORIGIN` correspondente; não conecte previews à base de produção.

## 1. Preparar o Neon

Crie ou escolha um projeto com **PostgreSQL 18 e encoding UTF8**. As migrations dependem da collation `pg_catalog.pg_unicode_fast`; não use PostgreSQL 17. Escolha a região do banco e da função próximas uma da outra conforme disponibilidade nas contas.

Guarde as duas conexões no ambiente privado:

- `DATABASE_URL`: endpoint com pooling (`-pooler` no hostname), usado pelo runtime.
- `DIRECT_URL`: endpoint direto da mesma base/branch, usado pelo Prisma CLI nas migrations. Também é aceito `DATABASE_URL_UNPOOLED`, nome fornecido pela integração Neon.

Use as URLs com TLS fornecidas pelo Neon. Não use `sslmode=disable` ou desligue validação de certificado para contornar falhas. O adapter PostgreSQL TCP já presente funciona no runtime Node da Vercel; não há mudança para Edge ou adição de driver nesta entrega.

Antes da primeira implantação, aplique as seis migrations e o seed em banco vazio/homologação. Em base com dados, prepare backup/branch de recuperação e confira o diff antes de aplicar:

```sh
npm ci
npm run db:deploy
npm run db:seed
npm run db:seed
npm run db:validate
npm run build
```

Esses comandos leem as conexões do ambiente privado. O seed usa `DATABASE_URL` e mantém referências em DRAFT. Não use `db:migrate`, reset ou testes de integração no banco de produção. O build da Vercel gera o client e compila, mas **não aplica migrations nem publica conteúdo**. Execute migrations de forma controlada antes de promover um deploy que dependa delas; rollback do código não desfaz migrations.

Para executar o seed por conexão direta, configure `DATABASE_URL` desse processo de manutenção para a mesma URL de `DIRECT_URL`, sem colocar o segredo na linha de comando ou no Git. O seed é idempotente e usa `maxWait` de 10 segundos e transação de até 30 segundos para acomodar a conexão remota; isso não altera os timeouts da API.

## 2. Configurar o projeto backend na Vercel

Importe `vicentejuniordev/medic-ai-backend`, com raiz do projeto no repositório e runtime Node.js 24. `vercel.json` seleciona Fastify e executa `npm run build`. A duração da função é controlada pelo projeto Vercel: confira em Settings → Functions que o limite é de pelo menos 60 segundos para acomodar o cron. Não configure `dist` como diretório de site estático. `src/app.ts` é a entrada serverless: importa Fastify diretamente, monta e prepara uma instância por processo e exporta uma função HTTP como default, sem chamar `listen`. A factory testável permanece em `src/build-app.ts`. `src/server.ts` importa essa instância e abre o listener apenas no desenvolvimento/VPS.

Se um deploy registrar `Invalid export found in module .../src/app.js`, confira o commit e o horário do erro no deployment marcado Current/Production. A antiga factory nesse caminho não tinha default export; a entrada atual tem uma função HTTP explícita que repassa as requisições à instância pronta do Fastify. Após atualizar, faça um deploy sem reutilizar o cache se os logs ainda apontarem para um artefato antigo. O arquivo não reexporta a factory como handler.

O build limpa `dist` antes de compilar para remover artefatos antigos. `dist/app.js` agora deve conter a função HTTP da entrada serverless; não deve conter somente `buildApp`.

O detector exige importação direta de `fastify` na entrada: `src/app.ts` cria a instância com as opções compartilhadas e a passa para `buildApp` registrar plugins/rotas. Não mova essa importação apenas para a factory; isso produziu `No entrypoint found which imports fastify` no deploy real. O listener standalone não importa Fastify diretamente e não concorre com a entrada serverless na seleção do framework.

Não adicione `functions: { "src/server.ts": ... }` neste projeto. Esse padrão foi rejeitado pelo build real com `[unused_function]`, pois não correspondeu a uma função reconhecida no diretório `api`. A configuração atual delega a criação da função ao preset Fastify; não é necessário criar um diretório `api` para contornar esse erro. Para duração, use a configuração do projeto conforme a [documentação da Vercel](https://vercel.com/docs/functions/configuring-functions/duration).

Configure em Production (e valores isolados em Preview quando houver homologação):

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | Conexão privada Neon com pooling |
| `DIRECT_URL` ou `DATABASE_URL_UNPOOLED` | Conexão privada direta Neon para migrations |
| `DATABASE_POOL_MAX` | `2` inicialmente, por instância; ajustar após medição |
| `NODE_ENV` | `production` |
| `FRONTEND_ORIGIN` | `https://medic-ai-frontend.vercel.app` (origem pública confirmada pelo usuário) |
| `LOG_LEVEL` | `info` |
| `SESSION_TTL_DAYS` | `30`, sujeito à política de retenção aprovada |
| `CHAT_TIMEOUT_MS` | `5000` no modo demonstrativo |
| `CHAT_PROVIDER` | `deterministic` |
| `CRON_SECRET` | Segredo aleatório de 32–128 caracteres: letras, números, `_` ou `-` |

`VERCEL=1` é fornecido pela plataforma. Nesse runtime, a API exige `CRON_SECRET` e usa o rate limit compartilhado. Não copie essa variável para um servidor exposto fora da Vercel: o código passa a confiar no IP informado por `x-vercel-forwarded-for`, que a borda Vercel controla. Não há confiança irrestrita no header `x-forwarded-for`.

`FRONTEND_ORIGIN` aceita a barra raiz final e espaços externos ao colar a URL: `https://medic-ai-frontend.vercel.app/` é normalizado para a origem sem barra enviada pelo navegador. Caminhos, query, fragmentos, credenciais e curingas continuam rejeitados. Configure somente o texto da URL; não cole sintaxe Markdown como `[URL](URL)`.

Não exponha as conexões ou o segredo como variáveis `VITE_*`. Rotacionar `CRON_SECRET` exige novo deploy: a mesma configuração assina as chaves pseudonimizadas do rate limit, portanto a rotação também reinicia as janelas desses contadores. Não há armazenamento de IP bruto nessa tabela. O pool é por instância; o pooler Neon não torna ilimitada a capacidade do banco. O adaptador permite até 15 segundos para abrir/adquirir conexão e mantém `query_timeout` de leitura em 3 segundos. O runtime descarta conexões ociosas após 10 segundos; a CLI de avaliação usa 60 segundos para reutilizá-las nos intervalos entre chamadas e fecha o pool ao terminar. Isso não altera o timeout total do chat: use 30000 ms no Gemini conforme `GROUNDING.md`.

O limite é de 60 requisições por minuto por endereço/scope, com atualização atômica no PostgreSQL. Falha do armazenamento retorna 503 em vez de permitir tráfego sem controle. Health checks e o cron autenticado ficam fora desse contador; readiness continua consultando o banco e liveness permanece independente dele. Verifique o IP percebido na topologia final de rewrites antes de tráfego real; uma camada adicional pode agregar usuários no mesmo endereço.

## 3. Configurar o frontend

Importe o repositório `medic-ai-frontend` como projeto Vite na Vercel. Use `npm run build` e saída `dist`. Reserve a URL de produção desse projeto e informe-a em `FRONTEND_ORIGIN` do backend. Depois de conhecer a URL de produção do backend, copie o modelo [frontend.vercel.json](../deploy/vercel/frontend.vercel.json) para `vercel.json` na raiz do frontend, substituindo `BACKEND_PROJECT.vercel.app` pelo hostname real. O modelo inclui rewrite de `/api` e fallback da SPA.

As duas URLs precisam ser estáveis; não use o endereço de um deploy temporário na rewrite. O backend precisa estar acessível pelo proxy do frontend. Caso a proteção de deploy bloqueie essa chamada, configure o acesso de serviço no projeto Vercel antes de testar; não publique tokens de bypass no JavaScript do frontend. A rewrite em `https://medic-ai-frontend.vercel.app` foi conferida por GETs públicos em 06/12/2026; o fluxo de sessão e chat no navegador ainda precisa de validação nesse domínio.

## 4. Expurgo na Vercel

`vercel.json` agenda `GET /api/internal/cron/sessions-purge` diariamente às 06:00 UTC (03:00 em Fortaleza). O agendamento diário é compatível com a frequência do plano Hobby; a precisão de execução desse plano pode variar dentro da hora. A Vercel envia `Authorization: Bearer <CRON_SECRET>`; a rota recusa segredo ausente/incorreto e não aparece no OpenAPI público.

O job usa trava transacional PostgreSQL para evitar duas execuções simultâneas, remove até cinco lotes de 500 sessões expiradas por chamada e limpa buckets de rate limit vencidos. O resultado `hasMore: true` indica sessões expiradas remanescentes: monitore o backlog e ajuste frequência/capacidade conforme o plano ou execute a CLI em ambiente autorizado. A expiração continua bloqueando acesso imediatamente, mas a exclusão física diária pode atrasar mais que o timer horário de VPS. Aprovar essa cadência faz parte da política de retenção.

Cron tem transação com limite de 45 segundos; confirme limite de pelo menos 60 segundos para a função no painel Vercel antes de ativá-lo. Falha desfaz essa execução; não existe garantia de retry automático. Observe logs e status da execução real. Não ative simultaneamente cron Vercel e timer de VPS para a mesma base.

## 5. Validar a implantação

Depois de publicar, confira a API pelo domínio do frontend:

```sh
npm run check:deployment -- https://medic-ai-api.vercel.app https://medic-ai-frontend.vercel.app
```

O comando exige origens explícitas, consulta seis endpoints em cada domínio, verifica HTTP 200/JSON e campos essenciais dos contratos, e retorna código 1 se alguma checagem falhar. Não segue redirecionamentos nem imprime corpos de erro. Usa apenas GETs públicos, sem criar sessões, enviar mensagens ou executar o expurgo. Aceita biblioteca vazia ou publicada e informa o modo atual do chat; não concede aprovação editorial nem liberação do Gemini. Não substitui os testes de navegador abaixo.

```text
GET https://<frontend>/api/v1/health/live       → 200
GET https://<frontend>/api/v1/health/ready      → 200
GET https://<frontend>/api/v1/capabilities      → demonstration
```

No navegador, verifique criação de sessão/cookie, envio demonstrativo, reload do histórico e exclusão. Biblioteca vazia é esperada enquanto os materiais não forem publicados após revisão. Confirme também cron sem autorização → 401, execução autorizada → 200, ausência de segredos nos logs e aplicação do rate limit entre instâncias. Teste ponta a ponta no domínio real ainda é necessário: os testes locais não verificam o roteamento, tracing de arquivos, proteção de deploy, TLS ou limites da conta Vercel.

## Referências oficiais

- [Fastify na Vercel](https://vercel.com/docs/frameworks/backend/fastify)
- [Prisma e Neon: conexões de runtime e migrations](https://neon.com/docs/guides/prisma)
- [Headers de IP da Vercel](https://vercel.com/docs/headers/request-headers)
- [Proteção de cron com CRON_SECRET](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)
- [Frequência de cron por plano](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)

## Diagnóstico de acesso em 06/12/2026

Consultas de leitura reproduziram falhas por prazo de conexão: com timeout de 3 segundos e idle de 10 segundos, 3/4 amostras falharam por timeout, sem fila no pool local. Na comparação com conexão de até 15 segundos e idle de 60 segundos, 4/4 passaram; a primeira consulta completa levou 9,5 segundos. A resolução DNS funcionou e as conexões bem-sucedidas autenticaram normalmente. Não foram acessadas métricas do projeto Neon para atribuir o tempo de abertura especificamente a cold start, região ou rede.

Com a correção aplicada ao Prisma e mantendo a leitura de cada consulta em 3 segundos, três rodadas de snapshot/recuperação passaram em 8,1 s, 3,6 s e 6,8 s (tempo total de várias operações), separadas por 16 segundos. Corpus e entradas publicadas permaneceram iguais. O relatório privado `knowledge/private/database-access-diagnostic-20261206.json` contém medidas sem hostname, URL, chave ou senha. A avaliação agora distingue a etapa e a categoria de falha de banco nos logs e no campo `databaseEvents`, sem copiar erros brutos.

Referências: [configuração de pool node-postgres](https://node-postgres.com/apis/pool), [timeouts no cliente](https://node-postgres.com/apis/client), [cuidados de pooling serverless no Neon](https://neon.com/docs/guides/serverless-connection-pooling). O idle curto do runtime foi preservado para não estender a retenção de conexões nas instâncias serverless.
