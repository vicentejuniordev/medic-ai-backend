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

- [ ] B34 — Preparar base revisada e recuperação textual PostgreSQL.
- [ ] B35 — Integrar provedor por interface com limites de tempo, contexto e custo.
- [ ] B36 — Validar referências, falta de evidência e limites educativos.
- [ ] B37 — Aprovar conjunto de avaliação e revisão de conteúdo antes de liberar.

## Entrega 8 — Operação

- [ ] B38 — Definir hospedagem, TLS, segredos e pool de conexões.
- [ ] B39 — Automatizar expurgo e implementar limites compartilhados se houver réplicas.
- [ ] B40 — Validar backup/restauração, migrations e rollback em homologação.
- [ ] B41 — Validar observabilidade, privacidade e teste de ponta a ponta antes de publicação.

## Registro de validação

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
