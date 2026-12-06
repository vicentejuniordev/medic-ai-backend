# Deploy — Vercel e Neon

Destino escolhido: frontend Vite e backend Fastify em dois projetos Vercel, PostgreSQL 18 no Neon. Os arquivos deste repositório preparam a implantação; não comprovam publicação nas contas. Os modelos systemd são alternativa para VPS e não devem ser ativados na Vercel.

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

## 2. Configurar o projeto backend na Vercel

Importe `vicentejuniordev/medic-ai-backend`, com raiz do projeto no repositório e runtime Node.js 24. `vercel.json` seleciona Fastify e executa `npm run build`. A duração da função é controlada pelo projeto Vercel: confira em Settings → Functions que o limite é de pelo menos 60 segundos para acomodar o cron. Não configure `dist` como diretório de site estático. `src/server.ts` é a única entrada detectável, inicializa o listener e exporta o servidor HTTP como default. A factory testável fica em `src/build-app.ts`, fora dos nomes de autodetecção da Vercel.

Se um deploy anterior registrar `Invalid export found in module .../src/app.js`, ele selecionou a antiga factory como entrada. Publique a versão com a renomeação para `build-app.ts` e faça um novo deploy sem reutilizar o cache de build. Confira nos logs que a entrada passou a ser `src/server.ts`; não mantenha um `src/app.ts` de compatibilidade, pois ele reintroduziria a ambiguidade.

O build limpa `dist` antes de compilar para remover artefatos de módulos renomeados, incluindo o antigo `dist/app.js`.

O detector também exige importação direta de `fastify` na entrada: `src/server.ts` cria a instância com as opções compartilhadas e a passa para `buildApp` registrar plugins/rotas. Não mova essa importação apenas para a factory; isso produziu `No entrypoint found which imports fastify` no deploy real.

Não adicione `functions: { "src/server.ts": ... }` neste projeto. Esse padrão foi rejeitado pelo build real com `[unused_function]`, pois não correspondeu a uma função reconhecida no diretório `api`. A configuração atual delega a criação da função ao preset Fastify; não é necessário criar um diretório `api` para contornar esse erro. Para duração, use a configuração do projeto conforme a [documentação da Vercel](https://vercel.com/docs/functions/configuring-functions/duration).

Configure em Production (e valores isolados em Preview quando houver homologação):

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | Conexão privada Neon com pooling |
| `DIRECT_URL` ou `DATABASE_URL_UNPOOLED` | Conexão privada direta Neon para migrations |
| `DATABASE_POOL_MAX` | `2` inicialmente, por instância; ajustar após medição |
| `NODE_ENV` | `production` |
| `FRONTEND_ORIGIN` | URL HTTPS estável exata do frontend, sem barra final |
| `LOG_LEVEL` | `info` |
| `SESSION_TTL_DAYS` | `30`, sujeito à política de retenção aprovada |
| `CHAT_TIMEOUT_MS` | `5000` no modo demonstrativo |
| `CHAT_PROVIDER` | `deterministic` |
| `CRON_SECRET` | Segredo aleatório de 32–128 caracteres: letras, números, `_` ou `-` |

`VERCEL=1` é fornecido pela plataforma. Nesse runtime, a API exige `CRON_SECRET` e usa o rate limit compartilhado. Não copie essa variável para um servidor exposto fora da Vercel: o código passa a confiar no IP informado por `x-vercel-forwarded-for`, que a borda Vercel controla. Não há confiança irrestrita no header `x-forwarded-for`.

Não exponha as conexões ou o segredo como variáveis `VITE_*`. Rotacionar `CRON_SECRET` exige novo deploy: a mesma configuração assina as chaves pseudonimizadas do rate limit, portanto a rotação também reinicia as janelas desses contadores. Não há armazenamento de IP bruto nessa tabela. O pool é por instância; o pooler Neon não torna ilimitada a capacidade do banco.

O limite é de 60 requisições por minuto por endereço/scope, com atualização atômica no PostgreSQL. Falha do armazenamento retorna 503 em vez de permitir tráfego sem controle. Health checks e o cron autenticado ficam fora desse contador; readiness continua consultando o banco e liveness permanece independente dele. Verifique o IP percebido na topologia final de rewrites antes de tráfego real; uma camada adicional pode agregar usuários no mesmo endereço.

## 3. Configurar o frontend

Importe o repositório `medic-ai-frontend` como projeto Vite na Vercel. Use `npm run build` e saída `dist`. Reserve a URL de produção desse projeto e informe-a em `FRONTEND_ORIGIN` do backend. Depois de conhecer a URL de produção do backend, copie o modelo [frontend.vercel.json](../deploy/vercel/frontend.vercel.json) para `vercel.json` na raiz do frontend, substituindo `BACKEND_PROJECT.vercel.app` pelo hostname real. O modelo inclui rewrite de `/api` e fallback da SPA.

As duas URLs precisam ser estáveis; não use o endereço de um deploy temporário na rewrite. O backend precisa estar acessível pelo proxy do frontend. Caso a proteção de deploy bloqueie essa chamada, configure o acesso de serviço no projeto Vercel antes de testar; não publique tokens de bypass no JavaScript do frontend. A publicação/configuração do frontend continua pendente até existir o destino real da rewrite.

## 4. Expurgo na Vercel

`vercel.json` agenda `GET /api/internal/cron/sessions-purge` diariamente às 06:00 UTC (03:00 em Fortaleza). O agendamento diário é compatível com a frequência do plano Hobby; a precisão de execução desse plano pode variar dentro da hora. A Vercel envia `Authorization: Bearer <CRON_SECRET>`; a rota recusa segredo ausente/incorreto e não aparece no OpenAPI público.

O job usa trava transacional PostgreSQL para evitar duas execuções simultâneas, remove até cinco lotes de 500 sessões expiradas por chamada e limpa buckets de rate limit vencidos. O resultado `hasMore: true` indica sessões expiradas remanescentes: monitore o backlog e ajuste frequência/capacidade conforme o plano ou execute a CLI em ambiente autorizado. A expiração continua bloqueando acesso imediatamente, mas a exclusão física diária pode atrasar mais que o timer horário de VPS. Aprovar essa cadência faz parte da política de retenção.

Cron tem transação com limite de 45 segundos; confirme limite de pelo menos 60 segundos para a função no painel Vercel antes de ativá-lo. Falha desfaz essa execução; não existe garantia de retry automático. Observe logs e status da execução real. Não ative simultaneamente cron Vercel e timer de VPS para a mesma base.

## 5. Validar a implantação

Depois de publicar, confira a API pelo domínio do frontend:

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
