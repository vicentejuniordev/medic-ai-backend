# IA fundamentada — entrega 7 (experimental)

O provedor escolhido é Gemini. A implementação seleciona **trechos literais** de entradas revisadas, em vez de gerar novas explicações clínicas. O padrão continua `CHAT_PROVIDER=deterministic`; Gemini é opt-in em desenvolvimento/teste e a configuração é recusada em `NODE_ENV=production` enquanto B37 estiver pendente.

## Fluxo e contrato

O contrato de envio/histórico permanece igual. A pergunta e a resposta compartilham clientMessageId; reservas, idempotência, timeout e autorização continuam no serviço de chat. O provedor recebe somente a pergunta atual e evidências recuperadas, sem histórico completo, cookies, IDs de sessão ou chave do cliente.

1. Pedidos individuais detectados pelo filtro conservador de escopo retornam texto fixo educativo, sem consultar Gemini.
2. A recuperação `portuguese-and-v2` ignora o termo gramatical isolado “é” (retido pelo dicionário português), usa `plainto_tsquery('pg_catalog.portuguese', pergunta normalizada)`, busca todos os demais lexemas significativos (AND), ordena por `ts_rank_cd` e ID e considera até cinco entradas. Stopwords ou ausência de correspondência retornam falta de evidência. Não é busca semântica: perguntas longas ou flexões não cobertas podem não encontrar material relevante. A normalização não altera o texto enviado ao provedor nem as evidências.
3. Só entram versões e recursos PUBLISHED com reviewedAt preenchido, conteúdo de até 6.000 caracteres e fonte HTTPS. O índice GIN usa a mesma expressão/configuração; as entradas são incluídas inteiras, respeitando o orçamento JSON de contexto. Não há download, navegação, busca web ou ferramenta externa pelo modelo.
4. Antes da chamada externa, reserva-se uma tentativa na quota diária global PostgreSQL. A reserva é atômica entre processos, usa o dia UTC do banco e não é devolvida em falhas. Replay concluído não consome nova tentativa. Recusas locais e base vazia não consomem quota.
5. O adaptador REST Gemini faz `countTokens` com o generateContentRequest completo. Contagem inválida ou acima do limite impede a geração. Há no máximo uma geração por tentativa, um candidato e nenhum retry interno. `thinkingBudget: 0` evita orçamento de raciocínio implícito; o modelo escolhido precisa aceitar essa configuração e saída JSON Schema. Modelos incompatíveis falham sem fallback automático.
6. A resposta estruturada contém decisão (`answer`, `insufficient_evidence`, `out_of_scope`) e passagens `{ knowledgeEntryId, quote }`. `answer` exige 1–5 trechos, de 20–900 caracteres, literalmente presentes nas evidências recuperadas. IDs desconhecidos, texto inventado, campos extras, instruções maliciosas detectadas, JSON inválido, saída bloqueada ou finishReason diferente de STOP falham com 503. Decisões de recusa exigem passagens vazias e são convertidas em textos fixos.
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

`evals/educational-cases.json` é um conjunto **em rascunho**, com rubric e aprovação vazia. Testes automatizados verificam mecanismos, não aprovam conteúdo ou adequação clínica. O filtro de palavras de escopo é conservador e incompleto; a seleção literal também não garante relevância, completude ou preservação do sentido. A avaliação humana precisa verificar perguntas ambíguas, pertinência dos trechos, contexto, falsos positivos/negativos, tentativas de manipulação e adequação dos materiais à audiência.

A base inicial B34 tem quatro recursos/versões e revisão registrada para o MVP demonstrativo, conferida em 06/12/2026. Para concluir B37: revisar adequação das fontes e direitos de uso ao escopo de liberação; avaliar com Gemini real e modelo fixado; guardar relatório com versão do prompt/recuperação, hash do corpus, resultados, falhas e aprovação por responsável habilitado. O bloqueio de produção só deve ser removido em alteração posterior que registre essa evidência.

Validação desta implementação: testes unitários/HTTP do adaptador com fetch simulado e integração de recuperação/editorial/quota/chat com PostgreSQL real. Não houve chamada ao Google, medição real de qualidade/latência/custo ou aprovação de conteúdo de saúde. Nenhum rascunho do seed foi publicado.

## Referências técnicas

- [Gemini generateContent](https://aistudio.google.com/api-reference/generate-content/generate-content): método REST e instrução de sistema.
- [Gemini countTokens](https://aistudio.google.com/api-reference/tokens/count-tokens): preflight com generateContentRequest.
- [Gemini configuração de geração](https://aistudio.google.com/api-reference/generate-content): saída JSON, limite de tokens, razões de término e configuração de raciocínio.
- [PostgreSQL 18 — índices de busca textual](https://www.postgresql.org/docs/18/textsearch-tables.html): GIN por expressão e configuração explícita.
