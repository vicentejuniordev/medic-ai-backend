# medic-ai-backend

API do assistente educativo Medic AI, em Node.js 24, TypeScript, Fastify, PostgreSQL e Prisma 7.

O plano, as decisões e os contratos estão em [IMPLEMENTACAO.md](IMPLEMENTACAO.md). O acompanhamento por entrega está em [TASKS.md](TASKS.md).

## Estado atual

Primeira entrega: fundação HTTP, configuração validada, logs técnicos, CORS, headers de segurança, rate limit, health checks, schema, migration e seed. Sessões, biblioteca HTTP, histórico e chat ainda serão implementados. O frontend permanece independente.

## Executar localmente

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

## Comandos

| Comando | Uso |
| --- | --- |
| `npm run dev` | Desenvolvimento com recarga |
| `npm run build` | Gerar Prisma Client e compilar TypeScript |
| `npm start` | Executar `dist/server.js` |
| `npm run typecheck` | Verificar aplicação, configuração, seed e testes |
| `npm test` | Testes HTTP com injeção e configuração |
| `npm run test:integration` | Testar PostgreSQL isolado definido por `TEST_DATABASE_URL` |
| `npm run db:validate` | Validar schema |
| `npm run db:migrate -- --name nome` | Criar migration durante desenvolvimento |
| `npm run db:deploy` | Aplicar migrations existentes |
| `npm run db:seed` | Inserir temas e referências sem sobrescrever conteúdo existente |

O Prisma CLI exige `DATABASE_URL` também durante generate/build; `.env` é carregado automaticamente. Nunca use `db:migrate` ou reset no banco de produção.

## Testes com banco

Prepare um banco exclusivo para testes, vazio, e execute:

```bash
DATABASE_URL="$TEST_DATABASE_URL" npm run db:deploy
DATABASE_URL="$TEST_DATABASE_URL" npm run db:seed
DATABASE_URL="$TEST_DATABASE_URL" npm run db:seed
npm run test:integration
```

Defina `TEST_DATABASE_URL` antes desses comandos. Os testes exigem 4 temas e 3 referências do seed. Criam e removem apenas a sessão de teste. O seed mantém as referências como DRAFT; não há conteúdo clínico automaticamente aprovado.

## Dependências

Prisma CLI, Client e adapter usam a mesma versão fixa. O override de `effect` em `@prisma/config` atualiza a dependência transitiva para 3.22.1, corrigindo GHSA-7589-6fvf-x4pw. Validar migrations e auditoria ao atualizar Prisma; remover o override quando a dependência original estiver corrigida.

## Limites desta entrega

Rate limit em memória por processo: antes de múltiplas réplicas, adotar armazenamento compartilhado. Não há login, token de sessão, provedor de IA nem coleta de conversas pela API. Não publicar funcionalidades de histórico antes de implementar autorização e retenção.
