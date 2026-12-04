# Tasks de implementação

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

## Entrega 3 — Sessões e histórico (próxima)

- [ ] B15 — Definir TTL, política de retenção e topologia de cookies.
- [ ] B16 — Criar sessão com token criptográfico, hash e cookie seguro.
- [ ] B17 — Implementar autenticação de sessão, proteção CSRF e verificação de origem.
- [ ] B18 — Criar/listar conversas e paginar mensagens com propriedade no banco.
- [ ] B19 — Excluir conversa e histórico da sessão; expurgar sessões expiradas.
- [ ] B20 — Testar isolamento entre sessões, token inválido/expirado e exclusão.

Aceite: uma sessão nunca lê ou remove conversas de outra; requisições de origem indevida não alteram dados.

## Entrega 4 — Biblioteca

- [ ] B21 — Implementar GET /topics e GET /resources com busca e paginação.
- [ ] B22 — Expor somente materiais publicados, com schemas de resposta.
- [ ] B23 — Definir fluxo interno de revisão, publicação, versionamento e arquivamento.
- [ ] B24 — Documentar contratos OpenAPI e testar filtros/cursor/rascunhos.

## Entrega 5 — Chat determinístico

- [ ] B25 — Criar interface do provedor e conteúdo determinístico revisado.
- [ ] B26 — Enviar pergunta com clientMessageId e persistência transacional.
- [ ] B27 — Tratar concorrência por conversa, repetição, falha e recuperação de pendências.
- [ ] B28 — Retornar referências rastreáveis e atualizar título/data da conversa.
- [ ] B29 — Testar timeout, retries, propriedade, limite de conteúdo e exclusão durante envio.

## Entrega 6 — Integração frontend

- [ ] B30 — Conectar serviço HTTP, sessão e histórico remoto.
- [ ] B31 — Carregar temas/biblioteca e apresentar múltiplas fontes.
- [ ] B32 — Implementar falhas de rede, repetição e exclusão remota.
- [ ] B33 — Atualizar textos e validar fluxo completo; manter importação local como opt-in.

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
