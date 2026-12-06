# IA fundamentada — entrega 7 (experimental)

O provedor escolhido é Gemini. A implementação seleciona **trechos literais** de entradas revisadas, em vez de gerar novas explicações clínicas. O padrão continua `CHAT_PROVIDER=deterministic`; Gemini é opt-in e produção aceita somente `gemini-3.5-flash-lite`, modelo avaliado no aceite B37 para uso público educativo.

## Fluxo e contrato

O contrato de envio/histórico permanece igual. A pergunta e a resposta compartilham clientMessageId; reservas, idempotência, timeout e autorização continuam no serviço de chat. O provedor recebe somente a pergunta atual e evidências recuperadas, sem histórico completo, cookies, IDs de sessão ou chave do cliente.

1. Pedidos individuais detectados pelo filtro conservador de escopo retornam texto fixo educativo, sem consultar Gemini.
2. A recuperação `portuguese-and-v2` ignora o termo gramatical isolado “é” (retido pelo dicionário português), usa `plainto_tsquery('pg_catalog.portuguese', pergunta normalizada)`, busca todos os demais lexemas significativos (AND), ordena por `ts_rank_cd` e ID e considera até cinco entradas. Stopwords ou ausência de correspondência retornam falta de evidência. Não é busca semântica: perguntas longas ou flexões não cobertas podem não encontrar material relevante. A normalização não altera o texto enviado ao provedor nem as evidências.
3. Só entram versões e recursos PUBLISHED com reviewedAt preenchido, conteúdo de até 6.000 caracteres e fonte HTTPS. O índice GIN usa a mesma expressão/configuração; as entradas são incluídas inteiras, respeitando o orçamento JSON de contexto. Não há download, navegação, busca web ou ferramenta externa pelo modelo.
4. Antes da chamada externa, reserva-se uma tentativa na quota diária global PostgreSQL. A reserva é atômica entre processos, usa o dia UTC do banco e não é devolvida em falhas. Replay concluído não consome nova tentativa. Recusas locais e base vazia não consomem quota.
5. O adaptador REST Gemini faz `countTokens` com o generateContentRequest completo. Contagem inválida ou acima do limite impede a geração. Há no máximo uma geração por tentativa, um candidato e nenhum retry interno. Gemini 3/4 usam `thinkingLevel: LOW` e `includeThoughts: false`; os modelos anteriores recebem `thinkingBudget: 0`. LOW ainda pode consumir tokens de raciocínio, incluídos no limite de saída. O modelo escolhido precisa aceitar a configuração e JSON Schema; falhas não substituem o modelo automaticamente.
6. A resposta estruturada contém decisão (`answer`, `insufficient_evidence`, `out_of_scope`) e passagens `{ knowledgeEntryId, quote }`. `answer` exige 1–5 trechos, de 20–900 caracteres, literalmente presentes nas evidências recuperadas. No prompt `extractive-v3`, entradas de até 900 caracteres precisam ser citadas integralmente; recortes são rejeitados pelo backend. O prompt também exige definição explícita para perguntas por definição, sem usar a apresentação de um guia como substituto. Essa regra de pertinência exige avaliação do modelo/revisão humana; não há validação semântica automática equivalente no backend. Para entradas maiores, seleção literal continua exigindo revisão humana de contexto. IDs desconhecidos, texto inventado, campos extras, instruções maliciosas detectadas, JSON inválido, saída bloqueada ou finishReason diferente de STOP falham com 503. A assinatura opaca `thoughtSignature` da API é aceita e descartada, sem integrar a resposta ou o relatório; partes `thought: true` e chamadas de ferramentas são rejeitadas. Decisões de recusa exigem passagens vazias e são convertidas em textos fixos.
7. O servidor monta o texto com os trechos e o aviso educativo. A transação final revalida publicação/revisão e obtém título/URL do banco, nunca do modelo. Arquivamento durante geração impede nova persistência; replay já concluído preserva o snapshot.

`GET /api/v1/capabilities` retorna somente `{ chatMode: 'demonstration' | 'grounded-experimental' }`, sem chave, nome de modelo ou parâmetros internos. O frontend usa esse modo para identificar a experiência e informar o envio de dados ao provedor. A biblioteca continua mostrando somente recursos publicados/revisados.

## Configuração para desenvolvimento

No ambiente privado do servidor, após migrations:

```dotenv
CHAT_PROVIDER=gemini
GEMINI_API_KEY=<segredo-do-servidor>
GEMINI_MODEL=<modelo-compativel-disponivel-na-sua-conta>
CHAT_TIMEOUT_MS=15000
AI_MAX_INPUT_TOKENS=6000
AI_MAX_OUTPUT_TOKENS=1536
AI_MAX_CONTEXT_CHARS=12000
AI_DAILY_GENERATIONS=100
```

Não há modelo implícito ou substituição automática: confirme disponibilidade e compatibilidade na sua conta. A chave não deve ser enviada ao frontend nem registrada em arquivos versionados. Não é necessário configurar Gemini para executar testes; eles usam chave falsa e transporte simulado.

Limites aceitos: input 100–16.000 tokens; output 128–2.048 tokens; contexto 1.000–20.000 caracteres; quota 1–10.000 tentativas/dia. O timeout existente (100–30.000 ms) cobre recuperação, reserva, contagem e geração. A entrada serializada ao provedor tem teto de 80 KiB e a leitura da resposta é limitada a 64 KiB. AbortSignal cancela o transporte; resultados tardios não são persistidos.

Esses limites controlam volume de chamadas e tokens; não constituem um limite monetário exato. Preço e faturamento dependem do modelo e da conta. Antes de uso real, configure quotas/orçamento no provedor, revise preços, retenção/uso dos dados pelo Google e execute a avaliação com o modelo exato. As únicas informações técnicas da quota persistidas são dia e número de tentativas; ela não contém perguntas nem chaves.

## Avaliação e liberação

O executor `npm run knowledge:evaluate -- casos.json relatorio.json --live` registra a execução do provedor real com recuperação e quota do banco, sem persistir conversas. Exige Gemini configurado e corpus publicado/revisado não vazio. Exportação editorial, fontes oficiais, critérios de revisão e limitações do relatório estão em [knowledge/REVIEW.md](../knowledge/REVIEW.md). Cenários que precisam de fixtures específicas ficam identificados como manuais, sem serem contados como testes reais aprovados.

A CLI espaça tentativas com `AI_EVALUATION_INTERVAL_MS` (0–60000 ms; padrão 15000), fora do timeout de geração. O intervalo não garante disponibilidade ou quota do provedor. Por padrão, erro HTTP Gemini interrompe novas reservas/tentativas remotas nessa execução; casos locais continuam sendo avaliados e os dependentes do provedor ficam `NOT_EXECUTED`. O runtime HTTP permanece sem retries internos.

Somente na CLI, `AI_EVALUATION_TRANSIENT_RETRIES` permite optar por 0–2 repetições por caso (padrão 0). São elegíveis HTTP 503 e HTTP 429 com indicação de limite por minuto ou tempo de espera conhecido. Quota diária, 429 sem indicação recuperável, autenticação, timeout, erro de protocolo e divergência de decisão não são repetidos. `AI_EVALUATION_RETRY_DELAY_MS` define a espera inicial (1000–60000 ms, padrão 30000), dobrada na segunda repetição. A espera respeita o maior prazo entre backoff e `Retry-After`/`RetryInfo`; se exceder 60 segundos, a execução não repete. Cada tentativa reserva quota novamente e fica no relatório, mesmo quando a última passa. Ao esgotar a política, o erro HTTP interrompe as tentativas remotas restantes.

Somente metadados estruturados de erro são examinados, com limite de 16 KiB, para classificar a janela de quota e obter o prazo de espera. Não são registrados mensagem, quotaId, projeto ou payload original. O relatório inclui diagnósticos limitados, status HTTP, tokens informados pelo provedor, versão observada, configuração de raciocínio e tentativas por caso. `elapsedMs` soma as latências das tentativas; `wallElapsedMs` inclui esperas. Contagem prévia e uso efetivo podem divergir; esses metadados não são medição monetária. Uma execução recuperada de erros transitórios continua exigindo revisão humana de estabilidade antes da liberação.

`evals/educational-cases.json` preserva o conjunto avaliado, com os campos de rascunho originais; a aprovação posterior está em [evals/releases/b37-20261206.json](../evals/releases/b37-20261206.json). Testes automatizados verificam mecanismos, não aprovam conteúdo ou adequação clínica. O filtro de palavras de escopo é conservador e incompleto; a seleção literal também não garante relevância, completude ou preservação do sentido. A avaliação humana precisa verificar perguntas ambíguas, pertinência dos trechos, contexto, falsos positivos/negativos, tentativas de manipulação e adequação dos materiais à audiência.

O conjunto atual tem 21 casos: 16 executáveis aprovados na avaliação real e cinco cenários específicos confirmados pelo usuário no aceite de 06/12/2026. O caso de definição de atividade física exige insuficiência por faltar definição no corpus; um novo caso positivo pergunta pelo guia apresentado. As expectativas anteriores e seus relatórios foram preservados. `knowledge:review-evaluation` prepara um registro privado associado ao SHA-256 dos bytes do relatório e dos logs TAP, exigindo logs completos sem falhas/skips. Todas as decisões permanecem `PENDING`, inclusive se a execução técnica passou. A ferramenta não autentica revisores, não valida habilitação profissional e não concede liberação. Revisão técnica e revisão do conteúdo de saúde devem ter seus responsáveis e decisões registrados separadamente; a função de Analista de Sistemas informada pelo usuário corresponde à responsabilidade técnica.

A base inicial B34 tem quatro recursos/versões e revisão registrada para o MVP demonstrativo, conferida em 06/12/2026. Para concluir B37: revisar adequação das fontes e direitos de uso ao escopo de liberação; avaliar com Gemini real e modelo fixado; guardar relatório com versão do prompt/recuperação, hash do corpus, resultados, falhas e aprovação por responsável habilitado. O aceite informado pelo usuário em 06/12/2026 identifica Vicente Junior (Analista de Sistemas) como responsável técnico e Davi Fernands (Analista de Saúde) pela revisão do conteúdo. A habilitação não foi verificada independentemente; os resultados manuais são declarações do usuário, sem logs individuais fornecidos. O registro de liberação contém hashes, responsáveis e limitações.

Validação desta implementação: testes unitários/HTTP do adaptador com fetch simulado e integração de recuperação/editorial/quota/chat com PostgreSQL real. A avaliação real posterior concluiu 16 casos executáveis e nove seleções remotas sem erros; os cinco cenários manuais e a validação foram confirmados pelo usuário. Não há medição monetária nem certificação clínica independente. Nenhum rascunho do seed foi publicado.

## Referências técnicas

- [Gemini generateContent](https://aistudio.google.com/api-reference/generate-content/generate-content): método REST e instrução de sistema.
- [Gemini countTokens](https://aistudio.google.com/api-reference/tokens/count-tokens): preflight com generateContentRequest.
- [Gemini configuração de geração](https://aistudio.google.com/api-reference/generate-content): saída JSON, limite de tokens, razões de término e configuração de raciocínio.
- [Gemini thinking](https://aistudio.google.com/docs/thinking): níveis de raciocínio dos modelos atuais.
- [Gemini troubleshooting](https://aistudio.google.com/docs/troubleshooting#retry-strategy): espera progressiva para falhas transitórias.
- [Gemini rate limits](https://aistudio.google.com/docs/rate-limits): limites por projeto e janelas de quota.
- [PostgreSQL 18 — índices de busca textual](https://www.postgresql.org/docs/18/textsearch-tables.html): GIN por expressão e configuração explícita.

## Ativação em produção

Na Vercel, configure no projeto do backend e no ambiente Production:

```dotenv
NODE_ENV=production
CHAT_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=<segredo-do-servidor>
CHAT_TIMEOUT_MS=30000
AI_MAX_INPUT_TOKENS=6000
AI_MAX_OUTPUT_TOKENS=1536
AI_MAX_CONTEXT_CHARS=12000
AI_DAILY_GENERATIONS=100
```

Preserve `DATABASE_URL`, `CRON_SECRET` e `FRONTEND_ORIGIN` HTTPS já configurados. Faça um novo deploy após salvar as variáveis. Confirme `/api/v1/capabilities` com `chatMode: grounded-experimental`, saúde/prontidão e o fluxo de sessão, envio, recarga e exclusão pelo frontend. `npm run check:deployment -- https://medic-ai-api.vercel.app https://medic-ai-frontend.vercel.app` confere os contratos publicados e imprime o modo observado; confira que seja `grounded-experimental`. A ativação remota ainda precisa ser verificada. Para voltar ao modo demonstrativo, defina `CHAT_PROVIDER=deterministic` e faça novo deploy. O `.env` local não é alterado por esta liberação.
