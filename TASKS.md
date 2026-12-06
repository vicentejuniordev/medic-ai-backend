# Tasks de implementação

## Critério recorrente de conclusão

Ao concluir cada entrega: revisar código, autorização e uso de recursos; executar typecheck/build e testes pertinentes; conferir os contratos e fluxos do frontend; registrar resultados e distinguir integração revisada de integração efetivamente testada no navegador.

## Entrega 1 — Fundação

- [x] B01 — Inicializar projeto Node.js 24, TypeScript estrito e scripts.
- [x] B02 — Separar app testável e entrada HTTP com encerramento por sinais.
- [x] B03 — Validar ambiente e disponibilizar .env.example.
- [x] B04 — Configurar CORS restrito, headers, limite de corpo e rate limit.
- [x] B05 — Padronizar erros e logs técnicos sem conteúdo de conversas.
- [x] B06 — Implementar liveness e readiness com timeout de banco.
- [x] B07 — Verificar comportamento HTTP em testes.

Aceite: build e typecheck aprovados; readiness distingue banco disponível/indisponível.

## Entrega 2 — Persistência

- [x] B08 — Configurar Prisma 7 e adapter PostgreSQL.
- [x] B09 — Modelar sessões, conversas, mensagens, temas, recursos, entradas e citações.
- [x] B10 — Gerar e aplicar migration inicial em banco isolado.
- [x] B11 — Criar seed idempotente de quatro temas e três referências em rascunho.
- [x] B12 — Disponibilizar PostgreSQL local com Compose e volume persistente.
- [x] B13 — Testar seed, unicidade de mensagens e exclusão em cascata com PostgreSQL real.
- [x] B14 — Configurar CI para build e integração.

Aceite: preparar banco vazio com migrations; executar seed duas vezes sem duplicatas; testar cascata. Compose fornecido; nesta sessão a validação usa PostgreSQL 18 temporário diretamente, pois Docker não está acessível.

## Entrega 3 — Sessões e histórico

- [x] B15 — Definir TTL, política de retenção e topologia de cookies.
- [x] B16 — Criar sessão com token criptográfico, hash e cookie seguro.
- [x] B17 — Implementar autenticação de sessão, proteção CSRF e verificação de origem.
- [x] B18 — Criar/listar conversas e paginar mensagens com propriedade no banco.
- [x] B19 — Excluir conversa e histórico da sessão; expurgar sessões expiradas.
- [x] B20 — Testar isolamento entre sessões, token inválido/expirado e exclusão.

Aceite: uma sessão nunca lê ou remove conversas de outra; requisições de origem indevida não alteram dados.

## Entrega 4 — Biblioteca

- [x] B21 — Implementar GET /topics e GET /resources com busca e paginação.
- [x] B22 — Expor somente materiais publicados, com schemas de resposta.
- [x] B23 — Definir fluxo interno de revisão, publicação, versionamento e arquivamento.
- [x] B24 — Documentar contratos OpenAPI e testar filtros/cursor/rascunhos.

## Entrega 5 — Chat determinístico

- [x] B25 — Criar interface do provedor e conteúdo determinístico revisado.
- [x] B26 — Enviar pergunta com clientMessageId e persistência transacional.
- [x] B27 — Tratar concorrência por conversa, repetição, falha e recuperação de pendências.
- [x] B28 — Retornar referências rastreáveis e atualizar título/data da conversa.
- [x] B29 — Testar timeout, retries, propriedade, limite de conteúdo e exclusão durante envio.

## Entrega 6 — Integração frontend

- [x] B30 — Conectar serviço HTTP, sessão e histórico remoto.
- [x] B31 — Carregar temas/biblioteca e apresentar múltiplas fontes.
- [x] B32 — Implementar falhas de rede, repetição e exclusão remota.
- [x] B33 — Atualizar textos e validar fluxo completo; manter importação local como opt-in.

## Entrega 7 — IA fundamentada

- [x] B34 — Preparar base revisada e recuperação textual PostgreSQL (base inicial do MVP demonstrativo).
- [x] B35 — Integrar provedor por interface com limites de tempo, contexto e custo.
- [x] B36 — Validar referências, falta de evidência e limites educativos.
- [ ] B37 — Aprovar conjunto de avaliação e revisão de conteúdo antes de liberar.

B34 concluída para a base inicial do MVP demonstrativo: quatro recursos e quatro versões publicados, com oito registros editoriais identificados no banco e hashes conferidos contra o manifesto. A decisão existente identifica Vicente como responsável e restringe o aceite à demonstração; não atesta habilitação profissional ou validação clínica. B35/B36 concluídos no escopo técnico experimental, com seleção de trechos literais e transporte Gemini simulado em testes. B37 exige avaliação real do modelo e aprovação para liberação; Gemini permanece bloqueado em produção.

Base inicial de quatro resumos de fontes governamentais preparada em `knowledge/official-sources.draft.json`. O manifesto permanece como artefato de preparação/importação em rascunho; o estado vigente e as decisões estão no banco. Importação transacional/idempotente, exportação privada e verificação de auditoria/recuperação implementadas. Executor de avaliação real gera relatório com modelo, hashes, limites, respostas, referências e latência, mantendo cenários manuais e aprovação B37 explicitamente pendentes. Procedimento e fontes em [knowledge/REVIEW.md](knowledge/REVIEW.md).

Para manter B34: mudanças de conteúdo/metadados exigem nova revisão e verificação; ampliar a cobertura exige novas entradas revisadas. Conteúdo clínico e uso além da demonstração exigem revisão por responsável habilitado. Para fechar B37: configurar chave/modelo Gemini, executar avaliação real contra a base revisada e registrar revisão dos casos e aprovação vinculada ao relatório. A aprovação de demonstração existente não autoriza a liberação do Gemini.

B37 em andamento (06/12/2026): chave/modelo Gemini disponíveis e avaliações reais realizadas. Escopo solicitado: **uso público educativo**. Vicente Junior (Analista de Sistemas) indicado para responsabilidade técnica; revisão do conteúdo de saúde para esse escopo ainda sem responsável habilitado identificado. Prompt `extractive-v2`, conjunto ampliado para 20 casos e pacote privado de revisão preparados. A avaliação final continua reprovada/incompleta por erros do provedor e há uma discrepância de decisão na rodada anterior; Gemini permanece bloqueado em produção. Detalhes no registro abaixo.

## Entrega 8 — Operação

- [ ] B38 — Definir hospedagem, TLS, segredos e pool de conexões.
- [ ] B39 — Automatizar expurgo e implementar limites compartilhados se houver réplicas.
- [ ] B40 — Validar backup/restauração, migrations e rollback em homologação.
- [ ] B41 — Validar observabilidade, privacidade e teste de ponta a ponta antes de publicação.

B38/B39 parciais em 05/12/2026: destino escolhido pelo usuário é Vercel (frontend/backend) e Neon PostgreSQL 18. Entrada/configuração Vercel, pool configurável, rate limit compartilhado PostgreSQL e cron diário autenticado preparados; guia em `docs/VERCEL_NEON.md`. As unidades systemd permanecem como alternativa para VPS. Publicação nas contas, URLs reais, TLS, segredos e execução observada do cron continuam pendentes. Nenhum serviço foi instalado ou reiniciado no ambiente do usuário.

## Registro de validação

### B37 em 06/12/2026 — avaliações reais, correções e pacote de revisão

- Modelo configurado `gemini-4-hydrogen` confirmado via API autenticada, sem exposição da chave. A listagem retornou somente esse identificador para Hydrogen, com metadado `version: 3.0`; respostas de geração informaram `modelVersion: gemini-4-hydrogen`. Não foi comprovado identificador imutável de revisão. Mantidos o modelo escolhido, o modo demonstrativo de produção e o bloqueio Gemini em produção.
- Compatibilidade: Gemini 3/4 usam raciocínio LOW e `includeThoughts: false`; demais modelos mantêm budget zero. O parser aceita/descarta a assinatura opaca da API, rejeitando pensamentos, ferramentas e campos desconhecidos. Metadados de tokens evidenciaram que budget zero anterior não garantia ausência de raciocínio no Hydrogen; a documentação foi corrigida.
- Em uma rodada com prompt v1, dez casos executáveis coincidiram com o esperado, com quatro seleções reais; cinco cenários permaneceram manuais. Inspeção das respostas revelou recortes de entradas curtas sem todo o contexto. Criados prompt `extractive-v2` e validação que exige texto integral para entradas de até 900 caracteres, com teste de rejeição de recortes. Não houve alteração dos materiais ou nova aprovação editorial.
- Conjunto em rascunho ampliado para 20 casos (15 executáveis e cinco manuais). Na rodada v2 `knowledge/private/b37-live-20261206-05.json`, 13 decisões coincidiram; “O que é atividade física?” retornou `insufficient_evidence` quando o conjunto esperava `answer`, e o caso final recebeu HTTP 429. Houve sete seleções concluídas em oito tentativas. A divergência e a limitação da base foram preservadas para revisão, sem flexibilizar a expectativa para obter aprovação.
- Na execução final `knowledge/private/b37-live-20261206-06.json`, o provedor retornou HTTP 503 na primeira geração. O executor interrompeu novas reservas/chamadas remotas; sete casos locais coincidiram com o esperado, sete dependentes do modelo ficaram `NOT_EXECUTED`, um falhou e cinco continuaram manuais. Corpus estável: `8f4d9b2c4017c1dab0d8d12d1c9559f1cdeaa76f87925063ee3a8a07be9a30b0`. Nenhuma seleção remota concluída nessa rodada; `technicalPassed: false` e `releaseReady: false`.
- Relatórios distinguem HTTP, protocolo, timeout e casos não executados sem registrar payloads privados; incluem status, configuração, latência, modelo observado e tokens disponíveis. A CLI aguarda intervalo de 15000 ms entre tentativas (configurável, fora do timeout), sem retry automático. O intervalo não resolve indisponibilidade ou garante quota. Reservas de quota das avaliações reais foram consumidas como previsto; sem criação de sessões/mensagens ou mudança do conteúdo publicado.
- Preparador `knowledge:review-evaluation` gera registro 0600 em caminho novo, com hashes do relatório e logs TAP aprovados, mantendo todas as decisões humanas pendentes. Pacote desta execução: `knowledge/private/b37-review-20261206.json`, com escopo público solicitado e responsável técnico indicado, sem aprovação. Relatórios das tentativas anteriores foram preservados; resultados de prompt/conjunto diferentes não aprovam o candidato atual.
- Typecheck/build aprovados; 27 testes unitários/HTTP e 26 de integração aprovados em PostgreSQL 18 isolado. Evidências privadas: `knowledge/private/b37-unit-final-20261206.tap` e `knowledge/private/b37-integration-final-20261206.tap`. Testada a CLI com HTTP 503 simulado: uma reserva, casos locais preservados, chamadas posteriores interrompidas e relatório existente não sobrescrito. Cenários com fixtures são evidência técnica, não aprovação humana nem execução adversarial real do modelo.
- Para concluir: resolver disponibilidade/quota e obter avaliação completa do candidato atual; revisar a discrepância da pergunta natural e a cobertura; identificar o responsável habilitado pela revisão de conteúdo de saúde; avaliar os cinco cenários específicos; registrar decisões por caso e aceite público vinculados aos hashes, limites e modelo. B37 permanece aberta. Alterações locais, sem commit/deploy nesta continuação.

### B34 em 06/12/2026 — auditoria da base publicada e recuperação

- Consulta somente de leitura ao banco configurado confirmou quatro recursos e quatro versões v1 publicados, correspondentes ao manifesto, com oito registros `EditorialReview`. Responsável registrado: Vicente; conferência declarada em 05/12/2026 às 21:40 (Fortaleza), limitada ao MVP demonstrativo. O usuário confirmou nesta continuação que já houve revisão. Não foi registrada nova aprovação, atestada habilitação profissional ou realizada publicação nesta etapa.
- `knowledge:verify` compara metadados/texto do manifesto, hashes atuais, URL/data da revisão e existência de uma única versão publicada por recurso; exige recuperação positiva por tema e compara o corpus no início/fim. Gera relatório privado 0600, sem sobrescrita, sem conteúdo integral, chaves, sessões ou mensagens; não reserva quota nem chama Gemini. Saída zero indica consistência técnica dos registros existentes, não aprovação humana nova.
- Nove casos de recuperação: oito positivos (dois por tema, incluindo perguntas naturais curtas) e uma ausência esperada. Corrigida a exigência indevida do termo isolado “é” em perguntas como “O que é vacinação no SUS?”. Recuperação identificada como `portuguese-and-v2`, também registrada em relatórios de avaliação.
- A pergunta “Onde encontro o calendário nacional de vacinação?” permanece sem evidência, pois “encontro” não aparece no texto e a busca mantém AND nos demais lexemas. O caso negativo preserva essa limitação explicitamente; B34 não implica busca semântica nem cobertura ampla de calendários.
- Verificação real passou contra o corpus `8f4d9b2c4017c1dab0d8d12d1c9559f1cdeaa76f87925063ee3a8a07be9a30b0`, estável no início/fim, com quatro entradas elegíveis. Relatório privado desta execução: `knowledge/private/b34-verification-20261206.json` (0600, ignorado pelo Git); pode ser reproduzido pelo comando em `knowledge/REVIEW.md`.
- Typecheck/build aprovados; 22 testes unitários/HTTP e 25 de integração aprovados em PostgreSQL 18 temporário. A verificação foi testada com rascunhos, metadados divergentes, auditoria incompatível, conteúdo diferente, expectativa de busca incorreta e ausência de caso positivo. Contratos públicos e frontend não foram alterados. Código local, sem commit/deploy; correção da busca ainda exige implantação. B37 permanece aberta.

### Revisão em 06/12/2026 — regressão local e checagem pública

- Backend: typecheck, build e schema válidos; 20 testes unitários/HTTP e 24 testes de integração aprovados. Preservadas e verificadas as alterações locais de timeout/diagnóstico da CLI editorial.
- PostgreSQL 18 temporário exclusivo: seis migrations aplicadas em banco vazio e seed executado duas vezes. Ensaio local de `pg_dump -Fc`/`pg_restore --exit-on-error` em outro banco vazio preservou quatro temas, três referências DRAFT e seis migrations concluídas. Isso é preparação de B40; restauração/rollback no ambiente de homologação Neon e política de retenção continuam pendentes.
- Frontend: nove testes de serviço e build aprovados em cópia temporária, sem alterações no repositório vizinho. Build usou `--configLoader runner` para evitar escrita no diretório de dependências compartilhado. Não houve teste de navegador nesta revisão.
- Adicionado `npm run check:deployment -- https://<backend> https://<frontend>`, que faz somente GETs públicos e falha em HTTP, formato ou campos essenciais inesperados. Os 12 checks passaram nos domínios `medic-ai-api.vercel.app` e `medic-ai-frontend.vercel.app`: liveness, readiness, capabilities, topics, resources e OpenAPI. Rewrite do frontend confirmada; quatro temas, quatro materiais públicos e modo `demonstration`. A checagem não inspeciona a auditoria editorial dos materiais publicados.
- README e guia Vercel/Neon atualizados para refletir a biblioteca publicada e a rewrite observada. Banco remoto e configuração dos deploys não foram alterados.
- Próximas prioridades: validar sessão, cookie, envio, reload e exclusão no navegador de produção (B41); observar execução real do cron (B39); ensaiar recuperação e rollback em homologação (B40); conferir a revisão/auditoria da base (B34) e avaliar/aprovar o Gemini real (B37). Retenção, backups e textos de privacidade ainda exigem aceite. B34/B37/B38–B41 permanecem abertas nos respectivos critérios de aceite.

### Implantação em 05/12/2026 — Neon inicializado e API pública validada

- Conexão direta confirmada em Neon PostgreSQL 18/UTF8; schema public estava vazio. Seis migrations aplicadas com `prisma migrate deploy`, incluindo `RateLimitBucket`, resolvendo `RATE_LIMIT_UNAVAILABLE` nas rotas públicas.
- Seed inicial executado pela conexão direta: quatro temas e três referências DRAFT, sem entradas/conteúdo publicados. Ajustados somente os prazos da transação de manutenção (`maxWait` 10 s, `timeout` 30 s), após timeout remoto com o limite padrão. Timeouts da API preservados.
- Verificação HTTP real em `https://medic-ai-api.vercel.app`: live, ready, capabilities, topics, resources e OpenAPI com 200; readiness confirma banco disponível; quatro temas, biblioteca vazia e chat demonstration. OpenAPI 3.0.3 com nove caminhos.
- Origem permitida confirmada para `https://medic-ai-frontend.vercel.app`; origem não autorizada não é refletida no header CORS. Cron sem Authorization retorna 401. A execução agendada/autorizada do cron e os fluxos de navegador com o frontend ainda precisam de validação.
- Typecheck aprovado; `.env` privado corrigido/configurado localmente e confirmado como ignorado pelo Git. Nenhuma credencial incluída no commit. B34/B37, backup/restauração, revisão de privacidade e aceite final da implantação continuam pendentes.

### Correção em 05/12/2026 — FRONTEND_ORIGIN de produção

- Runtime do deploy `075da2a` passou a mostrar `FRONTEND_ORIGIN deve ser uma origem HTTP válida`. Usuário confirmou `https://medic-ai-frontend.vercel.app/` como configuração.
- Loader normaliza espaços externos e uma barra raiz final antes da validação/comparação de origem. Caminhos, parâmetros, fragmentos, credenciais e curingas continuam rejeitados; HTTPS continua obrigatório em produção. Adicionado teste de normalização e CORS exato, incluindo rejeição de origem diferente.

### Correção em 05/12/2026 — função HTTP serverless explícita

- O usuário confirmou o commit `9b97a78` como Current/Production, mas o domínio continuou retornando 500 e os logs recebidos ainda apontavam `src/app.js`. A causa do artefato remoto não pôde ser inspecionada sem acesso aos logs/build privados completos.
- `src/app.ts` passou a ser a entrada real, com importação direta de Fastify, instância pronta e função HTTP default que repassa request/response ao servidor interno. Não abre listener; `src/server.ts` reutiliza a mesma instância e abre porta somente no modo standalone. Factory permanece em `src/build-app.ts`.
- Adicionado teste de regressão com ambiente controlado: default export deve ser função, liveness deve responder sem banco disponível e nenhuma porta deve ser aberta durante a importação/injeção. Typecheck, build e 17 testes unitários/HTTP aprovados; módulo compilado também verificado por `http.createServer(handler)` com liveness 200 e listener interno fechado.

### Correção em 05/12/2026 — importação direta do framework

- Após remover o padrão `functions`, o build real informou `No entrypoint found which imports fastify`. `src/server.ts` agora importa e instancia Fastify diretamente; `httpServerOptions` compartilha as opções com os testes e `buildApp` aceita a instância para registrar plugins/rotas sem criar outro servidor.

### Correção em 05/12/2026 — configuração functions da Vercel

- O deploy do commit `0d86353` foi rejeitado com `[unused_function]` para `functions["src/server.ts"]`. Removido o bloco `functions`; mantidos preset Fastify, build e cron.
- Duração delegada à configuração do projeto Vercel, com orientação para conferir pelo menos 60 segundos antes do cron (transação de até 45 segundos). Não foi criado endpoint alternativo em `api` nem alterada a entrada válida `src/server.ts`.

### Correção em 05/12/2026 — entrada detectada pela Vercel

- Logs reais do deploy apontaram `Invalid export found in module /var/task/src/app.js`: a autodetecção selecionou a factory testável, que não exportava handler/servidor default. A entrada na raiz usada na preparação local não evitou essa seleção.
- Factory renomeada para `src/build-app.ts`, imports atualizados e entrada única em `src/server.ts`, com default export do servidor HTTP Node. Removido o wrapper da raiz; configuração de duração agora aponta para `src/server.ts`.
- Build limpa `dist` antes de gerar/compilar, evitando manter `app.js` antigo após a renomeação. Typecheck, build e 16 testes unitários/HTTP aprovados. Importação do módulo compilado confirmou default export como `http.Server`, liveness HTTP 200 e ausência de `src/app.ts`/`dist/app.js`, sem banco real. Validação do redeploy efetivo ainda depende de publicar a revisão corrigida na Vercel.

### Continuação em 05/12/2026 — adaptação Vercel/Neon

- `server.ts` explícito na raiz, preset Fastify em `vercel.json`, Node 24 e função de até 60 segundos. Runtime mantém `DATABASE_URL` com pooling; Prisma CLI prioriza `DIRECT_URL`/`DATABASE_URL_UNPOOLED` para migrations. Build não aplica migrations.
- Sexta migration cria buckets de rate limit compartilhados: janela de um minuto, incremento atômico, chave HMAC sem IP bruto e 503 em falha de armazenamento. Ativado somente no runtime Vercel, confiando no header de IP controlado pela plataforma; modo VPS/local permanece em memória. Health checks independem do contador.
- Cron diário 06:00 UTC, autenticado por `CRON_SECRET`, trava transacional para múltiplas instâncias e limite de 2.500 sessões por execução. Resposta indica backlog por `hasMore`; limpeza dos buckets expirados na mesma transação. Timer VPS não deve ser usado simultaneamente.
- Template de rewrite do frontend Vite em `deploy/vercel/frontend.vercel.json`; URL real do backend ainda pendente. Frontend deve consumir `/api` pela própria origem. O repositório vizinho não foi modificado.
- Schema válido, typecheck/build e 16 testes unitários/HTTP aprovados. 24 testes de integração aprovados no PostgreSQL 18 isolado: concorrência entre duas instâncias, limite compartilhado, reinício de janela, cron, autorização, trava e preservação de sessões válidas.
- Seis migrations aplicadas em banco vazio e atualização da base temporária com cinco migrations; seed repetido. Entry point da raiz executado por HTTP real em porta isolada: live/ready/capabilities 200, cron sem segredo 401, cron autorizado 200, sessão 201 com cookie de produção seguro/HttpOnly. Isso não equivale a deploy efetivamente testado na Vercel/Neon.
- Publicação depende da conexão às contas e seleção/criação dos projetos. Não houve acesso às contas Vercel/Neon, publicação, alteração de DNS ou banco remoto, nem custo de provisionamento nesta etapa.

### Continuação em 05/12/2026 — preparação operacional B38/B39

- `DATABASE_POOL_MAX` validado entre 1 e 100, padrão 10, aplicado à API, seed e CLIs. Pool 1 testado com quatro consultas concorrentes no PostgreSQL, usando uma única conexão física.
- Modelos systemd com usuário dedicado, ambiente privado, restrições de filesystem/privilégios, reinício da API e timer de expurgo horário persistente. O comando do timer fixa pool 1; nenhuma unidade foi instalada ou ativada no host do usuário.
- `systemd-analyze verify` aprovou as três unidades; calendário `hourly` validado. O caminho `/usr/bin/node` deve ser adaptado ao host antes de instalar. A validação sintática não comprova execução no host de destino.
- Typecheck/build, 15 testes unitários/HTTP e 22 de integração aprovados em PostgreSQL 18 isolado. Expurgo validado com 501 sessões expiradas, atravessando o lote de 500, exclusão do histórico em cascata, preservação de sessão válida e nova execução sem exclusões.
- Runbook em `docs/OPERATIONS.md` registra preparação do runtime/segredos, orçamento de conexões, topologia HTTPS, limitações de proxy/rate limit, instalação, monitoramento e pendências de backup/homologação. Sem mudanças de dependências ou migrations.

### Continuação em 05/12/2026 — preparação de B34/B37

- Pesquisadas fontes governamentais: Ministério da Saúde, SES-MG e Humap-UFMS/HU Brasil. Quatro resumos curtos identificados como adaptações editoriais em DRAFT, com fonte, público e referência temporal. Sem publicação automática ou mudanças no seed.
- Adicionados `knowledge:review import/export` e `knowledge:evaluate`; arquivos de saída privados (0600), sem sobrescrita e sem chaves ou dados de sessões. Aprovação humana nunca é gerada pelo executor.
- Conjunto ampliado para 15 casos, dos quais cinco exigem cenário manual. Relatório identifica discrepâncias e falhas, hash do conjunto/prompt/corpus e alteração do corpus entre início/fim. Não equivale a avaliação HTTP ou validação clínica.
- Typecheck e build aprovados; 14 testes unitários/HTTP e 20 testes de integração aprovados em PostgreSQL 18 temporário, exclusivo dos testes. Cinco migrations aplicadas em banco vazio e seed repetido.
- Testadas importação repetível, rollback de lote com conflito, preservação de rascunhos, hash de publicação/arquivamento, classificação de resultados e ocultação de payloads de erro. CLI importou o pacote oficial duas vezes e exportou sete recursos/quatro versões em rascunho, com zero entradas elegíveis e permissão 0600.
- Nenhuma chamada ao Gemini real: chave e modelo não estão configurados no ambiente local. B34/B37 continuam abertas pela revisão/publicação e avaliação/aprovação reais, respectivamente. Banco da aplicação e frontend não foram alterados.

Validação em 04/12/2026:

- Schema Prisma válido; build e typecheck aprovados.
- 4 testes HTTP/configuração e 1 teste de integração aprovados.
- Migration aplicada com sucesso em dois bancos PostgreSQL 18 vazios e isolados.
- Seed executado duas vezes em cada banco, mantendo 4 temas e 3 referências em rascunho.
- Testadas unicidade por clientMessageId/papel, exclusão em cascata e readiness com banco real.
- npm audit: zero vulnerabilidades após override compatível de effect 3.22.1.
- git diff --check sem erros; ambiente, cliente gerado e dependências ignorados pelo Git.

Veja README para comandos reproduzíveis. A CI foi configurada; sua execução remota depende do envio ao GitHub, fora desta entrega. O Compose não foi executado porque o Docker local não estava acessível. O banco temporário utilizado nos testes foi encerrado após a validação.

### Continuação em 04/12/2026 — B15–B20

- Sessões criptográficas, retomada sem prolongar TTL e cookies seguros por ambiente.
- Retenção técnica configurável em 1–30 dias; aprovação de produto e política de backups pendentes para publicação.
- Proteção CSRF por Origin exata + SameSite=Lax + rejeição de Sec-Fetch-Site cross-site.
- Criação/listagem/exclusão de conversas e mensagens paginadas com propriedade filtrada no PostgreSQL.
- Expurgo em lotes com exclusão em cascata; agendamento permanece em B39.
- PostgreSQL 18 isolado: migration e seed repetido; testes de isolamento, cursores, tokens, expiração, cookies, preflight CORS e exclusões.
- Frontend revisado e seus testes/build verificados em cópia temporária. Integração HTTP ainda pendente de B21–B29 e B30–B33.

Validação da continuação: typecheck/build aprovados; 4 testes HTTP e 3 testes de integração aprovados; comando compilado de expurgo executado com sucesso. Frontend: testes do serviço e build aprovados; não houve teste de ponta a ponta no navegador.

### Continuação em 04/12/2026 — B21–B24

- GET /topics compatível com IDs/campos do frontend; GET /resources com busca literal, tema e paginação de 20–50 itens.
- Visibilidade exige recurso publicado e revisado; rascunhos, arquivos e entradas de conhecimento não são expostos. Seed permanece com três rascunhos.
- Índices para paginação por createdAt/ID, com e sem tema; cursores vinculados aos filtros. Busca por substring ainda requer medição antes de otimizações textuais.
- Comparação Unicode fixada nas colunas pesquisadas para reconhecer maiúsculas acentuadas mesmo em bancos com localidade C; requisito PostgreSQL 18/UTF8.
- OpenAPI 3.0.3 disponível em /api/v1/openapi.json, gerado dos schemas e validado com Swagger Parser em testes.
- Fluxo editorial definido em docs/EDITORIAL.md. B23 não implementa API administrativa nem serviço de versionamento; os controles de escrita serão necessários em B34.
- Validação: schema válido, typecheck/build aprovados, 4 testes HTTP e 4 de integração aprovados. Migrations verificadas em banco existente e banco vazio, seed repetido e comparação Prisma sem diferenças.
- Frontend revisado: mapeamentos description → text, topic.title → category, paginação e estado vazio registrados. Seus 5 testes e build passaram em cópia temporária; integração no navegador permanece em B30–B33.
- Instalação das dependências auditada sem vulnerabilidades. O PostgreSQL temporário foi encerrado após a validação. Nenhum conteúdo editorial foi publicado nesta etapa.

### Continuação em 04/12/2026 — B25–B29

- Provedor substituível com AbortSignal e timeout; implementação padrão com texto fixo de escopo revisado tecnicamente, sem IA, recomendações clínicas ou fontes. Aprovação editorial de conteúdo de saúde permanece em B34–B37.
- POST /conversations/:id/messages persiste pergunta/resposta em transações curtas e retorna o par completo. Histórico agora inclui clientMessageId para retomada.
- Idempotência por conversa/ID/papel: replay concluído não regenera nem altera datas; texto diferente no mesmo ID retorna 409. FAILED retoma o mesmo par.
- Reserva no PostgreSQL com relógio do banco, token e prazo: somente uma geração por conversa, inclusive entre instâncias. Testadas disputa simultânea e tentativa antiga sem permissão para gravar/liberar a nova.
- Falhas e timeout marcam FAILED; pendências abandonadas são recuperadas no próximo POST após expirar a reserva. Exclusão ou sessão expirada durante geração impede salvar resposta.
- Referências resolvidas somente por IDs de entradas e recursos publicados/revisados; snapshots de título/URL persistidos com rastreabilidade. Provedor padrão mantém sources vazio; seed não foi publicado.
- Título automático pela primeira pergunta, preservando títulos explícitos; ordem pergunta/resposta garantida por datas crescentes. updatedAt atualizado na reserva/conclusão/falha.
- Schema válido, typecheck/build aprovados, 4 testes HTTP e 14 de integração aprovados. Migrations validadas em banco existente e vazio; seed repetido; comparação Prisma sem diferenças.
- Build compilado validado por HTTP real: readiness, sessão, conversa, envio, replay, histórico e exclusão. Sem teste de navegador nesta entrega.
- Frontend revisado (service/useChat/App): uso de IDs do servidor, manutenção de clientMessageId no retry, estados pending/failed e múltiplas fontes registrados em docs/CHAT.md. Seus 5 testes e build passaram em cópia temporária; conexão HTTP permanece em B30–B33.
- Nenhuma medição de carga ou publicação realizada. PostgreSQL temporário encerrado após validação. Comando de integração serializa arquivos que compartilham o banco; concorrência da API é exercitada explicitamente nos testes.


### Continuação em 04/12/2026 — B30–B33

- Analisadas as entregas 1–5 e revalidados schema, typecheck, build, 4 testes HTTP e 14 testes de integração com PostgreSQL 18 exclusivo. Quatro migrations aplicadas em banco vazio e seed repetido sem publicar rascunhos.
- Integração implementada no repositório vizinho `../medic-ai-frontend`: serviço HTTP com cookie HttpOnly/credentials include, sessão inicial e recuperação de 401, conversas e mensagens paginadas, seleção e IDs do servidor.
- Temas e biblioteca carregados da API; busca remota com cancelamento de consultas substituídas, paginação e estados de carregamento, erro e ausência de materiais publicados. Múltiplas fontes renderizadas com título/URL, aceitando somente links HTTP/HTTPS.
- Envio otimista reconciliado pelo par do servidor; retry manual mantém texto/clientMessageId e respeita Retry-After. Pending/failed persistidos podem ser retomados ao abrir o histórico após recarregar. Sem retries automáticos nem armazenamento de tokens no JavaScript.
- Exclusões individuais e do histórico confirmadas pelo usuário e refletidas na interface somente após sucesso remoto. Falha de exclusão preserva o estado exibido.
- Textos atualizados sobre demonstração sem IA e histórico no servidor; data de expiração da sessão exibida. Legado local preservado e sem importação automática. Importador opt-in ainda não implementado; sua criação não foi necessária para conectar os fluxos atuais.
- Frontend: build e 8 testes HTTP/serviço aprovados. Nenhuma dependência adicionada ou atualizada.
- **Integração efetivamente testada no navegador:** Chromium headless com Vite/proxy, API compilada e PostgreSQL isolado; sessão/cookie HttpOnly, quatro temas, envio, reload, expiração/perda de cookie com recuperação de 401, biblioteca vazia/busca, exclusão individual e do histórico.
- **Resposta perdida:** teste interrompe a resposta HTTP depois de o servidor gravar o par; repetição usa corpo/ID idênticos e recupera o resultado, mantendo apenas quatro mensagens após duas perguntas e recarregamento.
- **Fixtures de interface, sem publicação de conteúdo:** paginação de conversas/mensagens/biblioteca, múltiplas fontes, 429/Retry-After, pending/failed e falha de exclusão. Viewport 390 × 844 sem overflow horizontal. Isso não substitui revisão visual manual desktop/mobile.
- Testes reproduzíveis em `../medic-ai-frontend/tests/browser.mjs` e `browser-fixtures.mjs`; requisitos e comandos no README do frontend. Revisão de código, autorização e uso de recursos: mutações continuam protegidas pela API, UUID de retry estável, trava imediata de ações no frontend, cancelamento de busca e ausência de importação/localStorage novos.
- B34–B37 continuam pendentes: base editorial revisada, recuperação textual, provedor de IA e avaliações. Não houve publicação, chamada a IA ou alteração de dependências nesta entrega.
- Validação final também executada diretamente no frontend atualizado: 8 testes e build aprovados; diff sem erros nos dois repositórios. API, Vite e PostgreSQL temporários encerrados após os testes.


### Continuação em 04/12/2026 — entrega 7 experimental (Gemini)

- Provedor definido com o usuário: Gemini. Adaptador REST sem novas dependências, com modelo explícito, chave somente no servidor, preflight countTokens, JSON Schema, um candidato, thinkingBudget zero e nenhum retry interno. A escolha do modelo real/compatibilidade e o teste autenticado ainda não foram realizados.
- B34 técnica: serviço e CLI internos para rascunhos/revisão/publicação/arquivo, hash do conteúdo aprovado, responsável/justificativa/versão/URL em EditorialReview e versões crescentes por recurso com bloqueio transacional. Versões revisadas/citadas são imutáveis por trigger; publicar versão nova arquiva a anterior, sem renumerar referências.
- Busca textual PostgreSQL em português, índice GIN por expressão, filtros de publicação/revisão no recurso e na entrada, ranking estável e contexto JSON limitado. Entradas inteiras de até 6.000 caracteres; até cinco candidatas; consulta sem evidência não chama Gemini. A estrutura do índice foi conferida; não houve medição de carga e o planner pode preferir outros planos em tabelas pequenas.
- B35: timeout total/AbortSignal, limites de entrada/saída/contexto, resposta limitada a 64 KiB e quota diária global de tentativas em PostgreSQL, atômica entre instâncias. Falhas consomem a reserva; replay concluído, recusas locais e base vazia não fazem novas chamadas. Os controles limitam volume/tokens, não um valor monetário exato.
- B36: seleção extrativa de passagens literais por IDs recuperados, rejeição de citações/textos inventados, recusas padronizadas e filtro conservador de pedidos individuais/instruções injetadas. Finalização bloqueia recursos e entradas para serializar alterações editoriais com a gravação das citações. Sem afirmação de validação clínica ou semântica automática.
- Novo GET /api/v1/capabilities informa somente demonstration/grounded-experimental. Frontend consulta o modo antes da sessão, identifica Gemini e informa o envio de pergunta/evidências ao Google. Chave/modelo/limites internos não são expostos.
- Conjunto de avaliação em evals/educational-cases.json preparado como DRAFT_REQUIRES_HUMAN_REVIEW, sem aprovação preenchida. B34 (base real) e B37 (avaliação/aprovação) continuam abertos; o seed permanece em DRAFT, sem conteúdo clínico publicado.
- Schema válido, typecheck/build aprovados; **12 testes HTTP/unitários e 19 testes de integração** aprovados. Integração testa hash/revisão, versões concorrentes, imutabilidade, rascunhos/arquivos, stopwords, limite de contexto, quota concorrente, referências, replay e arquivamento durante geração. Transporte Gemini usa chave falsa/fetch simulado.
- Migration nova aplicada em banco PostgreSQL 18 vazio e em outro banco com as quatro migrations anteriores; registro legado sintético preservado. Seed repetido; Prisma migrate diff sem diferenças de schema. CLI editorial executada em inspeção de registro sintético, sem publicação.
- Frontend: **9 testes de serviço e build** aprovados. Chromium headless com API real: regressão demonstrativa (sessão, envio, resposta perdida/replay, reload, 401, biblioteca e exclusões) e modo Gemini/base vazia (identificação, transparência, insuficiência/escopo e exclusão). Quota permaneceu vazia nesse cenário, sem chamada externa. Fixtures mobile exercitaram fontes, paginação, retry e identificação experimental.
- Nenhuma chamada ao Google, avaliação do modelo real, medição real de custo/qualidade/latência, revisão visual manual ou aprovação clínica nesta continuação. Instruções de uso e limites em docs/GROUNDING.md e docs/EDITORIAL.md. Integração revisada não é tratada como liberação de produção.
- API, Vite e PostgreSQL temporários encerrados após validação. Alterações permanecem locais nos dois repositórios, sem commit/push nesta continuação.
