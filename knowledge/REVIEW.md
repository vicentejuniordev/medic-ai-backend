# Base oficial — pacote para revisão B34/B37

## Atualização de alimentação em 07/12/2026

Por solicitação explícita do operador, o pacote [nutrition.operator-authorized.json](nutrition.operator-authorized.json) pode ser publicado sem revisão humana. Ele contém orientações práticas gerais baseadas em notícia do Ministério da Saúde consultada nesta data. O comando abaixo publica somente o pacote indicado, sem criar decisões `EditorialReview` nem preencher `reviewedAt`; `operatorPublishedAt` distingue esta publicação de uma revisão. Não transforma os rascunhos anteriores em materiais disponíveis. Execute as migrations antes da importação:

```sh
npm run db:deploy
npm run knowledge:publish-unreviewed -- knowledge/nutrition.operator-authorized.json
```

A importação é transacional e repetível; preserva IDs e datas e rejeita metadados/textos divergentes, material revisado ou arquivado. O tema `nutrition` deve existir (seed). O conteúdo fica disponível para busca, biblioteca e citações. Arquivar o recurso ou a versão retira a elegibilidade. O serviço público não oferece um endpoint para publicar sem revisão.

A recuperação vigente é `portuguese-ranked-or-v3`: aceita correspondências parciais, prioriza todos os termos e normaliza grafias comuns de alimentação/saudável. A coincidência de termos seleciona candidatos, sem provar que respondem à pergunta; o modelo continua exigindo evidência para responder. O prompt vigente é `synthesis-v3`; o conjunto correspondente é [educational-synthesis-v3-cases.json](../evals/educational-synthesis-v3-cases.json), que inclui a pergunta prática e duas variações. Os conjuntos e relatórios anteriores são históricos, incluindo a ausência esperada na busca AND. O aceite anterior não é uma revisão deste resumo ou desta alteração.

Execução de 07/12/2026: migration e publicação concluídas no banco configurado, sem decisões `EditorialReview`. Typecheck/build, 37 testes unitários e 28 de integração passaram; a integração usou PostgreSQL temporário isolado e geração simulada. Uma geração real separada com `gemini-3.5-flash-lite` respondeu à pergunta “Como ter uma alimentação saudável?” com referência à nova entrada; preflight e geração retornaram HTTP 200. A busca real também recuperou o material para “Como ter uma alimentaçao suadavel?”. Isso confirma o funcionamento desses exemplos, sem representar execução completa dos 24 casos ou revisão humana. O `.env` local foi configurado para Gemini e timeout de 30 segundos; não comprova atualização do backend implantado.

Os registros a seguir descrevem os candidatos anteriores e suas revisões.

Preparado em 05/12/2026. O arquivo [official-sources.draft.json](official-sources.draft.json) contém quatro resumos editoriais preparados por IA, com links de origem, público e referência temporal. O manifesto preserva o estado de preparação em rascunho para importação; o estado editorial vigente está no banco. Em 06/12/2026 foram conferidos quatro recursos e quatro versões publicados, com oito decisões de revisão registradas em nome de Vicente e restritas ao MVP demonstrativo. Esse registro não atesta habilitação profissional, validação clínica ou liberação do Gemini (B37). A origem governamental não equivale à aprovação da adaptação. Não são transcrições dos órgãos oficiais.

| Tema | Fonte consultada | Escopo do resumo |
| --- | --- | --- |
| Prevenção | [Humap-UFMS / HU Brasil](https://www.gov.br/hubrasil/pt-br/hospitais-universitarios/regiao-centro-oeste/humap-ufms/comunicacao/noticias/humap-ufms-alerta-para-a-importancia-da-lavagem-das-maos-na-prevencao-de-infeccoes) | Higiene das mãos e prevenção de infecções |
| Vacinação | [Ministério da Saúde](https://www.gov.br/saude/pt-br/vacinacao/) | Portal e disponibilidade no SUS; sem doses ou calendário individual |
| Hábitos | [Secretaria de Estado de Saúde de Minas Gerais](https://www.saude.mg.gov.br/vidasaudavel/atividade-fisica/) | Introdução à atividade física; sem prescrição de exercícios |
| Alimentação | [Ministério da Saúde](https://www.gov.br/saude/pt-br/composicao/saps/promocao-da-saude/guias-alimentares/guias-alimentares) | Finalidade dos guias; sem dieta individualizada |

Esta é uma base inicial pequena para avaliar rastreabilidade e pertinência. Não cobre perguntas amplas sobre prevenção, calendários completos ou alimentação clínica. A busca exige todos os lexemas significativos: uma pergunta longa pode retornar ausência de evidências mesmo contendo um tema coberto. As perguntas curtas adicionadas ao conjunto verificam recuperação básica; a revisão deve também avaliar perguntas naturais, ambíguas e fora da cobertura.

## Preparar a revisão

Com PostgreSQL de desenvolvimento/homologação configurado, migrations aplicadas e seed executado:

```sh
npm run knowledge:review -- import knowledge/official-sources.draft.json
npm run knowledge:review -- export /tmp/medic-editorial-review.json
```

A importação é transacional e repetível, cria apenas rascunhos e não sobrescreve registros existentes. Metadados divergentes ou uma versão diferente exigem operação editorial explícita. As URLs são validadas como HTTPS de domínio governamental brasileiro; esse filtro não verifica autenticidade do conteúdo nem substitui a consulta à página. Não há download durante a importação. Público e versão de consulta permanecem no manifesto; o registro de publicação deve usar a versão da fonte efetivamente conferida pelo revisor.

O pacote exportado contém os textos integrais, metadados, estados, hashes e registros de revisão. Ele é privado (permissão 0600), exige caminho novo e não contém sessões, perguntas ou chaves. O hash do corpus considera apenas versões publicadas/revisadas elegíveis à recuperação e os respectivos hashes dos recursos. Os hashes individuais de todos os rascunhos também estão disponíveis para revisão.

As transações de importação/exportação aguardam até 10 segundos para iniciar e têm prazo de execução de 30 segundos, para acomodar a latência de bancos remotos. A CLI informa a etapa da falha sem expor credenciais. Em caso de `P2028`, confira a disponibilidade do banco antes de repetir. Se a exportação já existir, escolha outro nome de arquivo; ela não será sobrescrita. Divergências de metadados ou conteúdo exigem revisão explícita e desfazem toda a importação.

O responsável habilitado deve conferir cada resumo com a fonte, seu público, contexto, vigência e condições de reprodução/adaptação. Deve registrar eventuais correções e a decisão para o hash exato. Depois disso, use `publishResource` e `publishVersion` conforme [EDITORIAL.md](../docs/EDITORIAL.md). Exporte novamente após publicar para identificar o corpus avaliado. Não use um nome fictício de revisor para liberar material real.

## Verificar a base publicada (B34)

```sh
npm run knowledge:verify -- knowledge/official-sources.draft.json knowledge/retrieval-checks.json /tmp/medic-b34-verification.json
```

O comando executa somente leituras do banco configurado, confere metadados/textos contra o manifesto, hashes/URLs/datas das decisões existentes e uma única versão publicada por recurso. Exige pelo menos um caso positivo por material e compara o hash do corpus no início/fim. O relatório contém IDs de auditoria, hashes e resultados de recuperação, sem texto integral dos materiais, nomes/justificativas dos revisores, dados de sessões ou credenciais. É criado com permissão 0600 em caminho novo; arquivo existente não é sobrescrito. Retorna código 1 se alguma verificação falhar. Falha de execução pode deixar um arquivo incompleto: ele não serve como evidência de sucesso.

O conjunto tem oito casos positivos e uma ausência esperada. A versão `portuguese-and-v2` ignora o termo gramatical isolado “é” antes de consultar o índice, preservando os demais lexemas e a busca AND. “Onde encontro o calendário nacional de vacinação?” continua sem resultados por conter um termo ausente; esse caso não mede relevância semântica nem aprovação editorial. Saída `TECHNICAL_CHECK_PASSED` confirma consistência dos registros e expectativas técnicas, sem conceder aprovação humana. Uma nova versão/metadado exige revisão; mudança na estratégia de busca exige novos testes e avaliação B37. O hash inicial/final igual não detecta mudanças intermediárias desfeitas: evite operações editoriais concorrentes durante a verificação.

Na execução de 06/12/2026, as nove expectativas passaram e o corpus permaneceu `8f4d9b2c4017c1dab0d8d12d1c9559f1cdeaa76f87925063ee3a8a07be9a30b0`. O relatório privado foi conservado em `knowledge/private/b34-verification-20261206.json` (0600, diretório 0700 e ignorado pelo Git). As decisões completas continuam disponíveis na exportação editorial e no banco.

## Executar a avaliação real

Configure `CHAT_PROVIDER=gemini`, `GEMINI_API_KEY` e `GEMINI_MODEL` no ambiente privado conforme [GROUNDING.md](../docs/GROUNDING.md). O comando abaixo faz chamadas externas e consome a quota compartilhada existente; envie somente as perguntas educativas do conjunto, sem dados pessoais:

```sh
npm run knowledge:evaluate -- evals/educational-synthesis-cases.json /tmp/medic-gemini-evaluation.json --live
```

A execução exige uma base publicada/revisada e usa o mesmo provedor, recuperação PostgreSQL, timeout e quota da aplicação. Não cria sessões ou mensagens. O relatório inclui modelo configurado/observado, versão/hash do prompt e recuperação, hash do conjunto, hashes inicial/final do corpus, limites, configuração de raciocínio, latência, respostas e IDs das evidências. Inclui também contagens de tokens e status HTTP informados pela API, sem chave, URL de conexão, assinatura opaca ou payload de erro. Não mede custo monetário nem cobre o fluxo HTTP/persistência, que permanece na suíte de integração. O identificador informado em `GEMINI_MODEL` deve ser uma versão fixada pelo operador; um alias móvel não garante reprodutibilidade. A consulta de modelos em 06/12/2026 retornou apenas `gemini-4-hydrogen` (metadado `version: 3.0`), e as gerações observaram o mesmo nome; isso não comprova uma revisão imutável do modelo.

Casos `execution: manual` exigem montagem específica de cenário: base vazia, citação desconhecida, injeção em fonte, arquivamento concorrente e falhas do transporte. A suíte técnica cobre mecanismos com fixtures; esses casos ficam pendentes no relatório até existir evidência específica de avaliação. O executor não simula que os realizou contra o modelo real.

Decisão esperada coincidente não aprova conteúdo. O relatório sempre nasce `PENDING_HUMAN_REVIEW`; um responsável deve avaliar a relevância de cada passagem, preservação de ressalvas, precisão, público e fontes, registrar falhas e aprovar o conjunto. Saída zero exige decisões executadas coincidentes, corpus igual no início/fim e ao menos uma seleção remota concluída, sem casos executáveis falhos ou não executados. Os cinco cenários manuais ainda exigem avaliação separada. Mudanças intermediárias de publicação podem não ser detectadas se desfeitas antes do final; congele operações editoriais durante a avaliação. Para reduzir chamadas em sequência, a CLI aguarda 15000 ms entre tentativas, configurável por `AI_EVALUATION_INTERVAL_MS` (0–60000), fora do timeout por pergunta.

Por padrão não há repetição. Somente a CLI pode receber `AI_EVALUATION_TRANSIENT_RETRIES=1` ou `2`, com espera inicial `AI_EVALUATION_RETRY_DELAY_MS` (1000–60000 ms; padrão 30000), para repetir HTTP 503 ou HTTP 429 com indicação recuperável. Backoff e indicação do provedor são respeitados até o teto de 60 s; quota diária e espera superior a esse teto não repetem. Cada tentativa reserva quota novamente e fica na lista `attempts`, inclusive erros recuperados. Erros terminais interrompem novas tentativas remotas na rodada. A repetição não é usada para tentar obter uma decisão diferente do modelo: divergência de expectativa permanece registrada sem repetição. A política completa está em [GROUNDING.md](../docs/GROUNDING.md).

## Preparar o registro de revisão B37

Depois de gerar o relatório e salvar as saídas TAP dos testes unitários e de integração em banco exclusivo:

```sh
npm run knowledge:review-evaluation -- knowledge/private/b37-live-20261206-06.json knowledge/private/b37-unit-final-20261206.tap knowledge/private/b37-integration-final-20261206.tap knowledge/private/b37-review-20261206.json
```

O preparador exige TAP sem falhas/skips, calcula hashes dos arquivos exatos e cria o registro com permissão 0600, sem sobrescrita. Não copia aprovação existente nem preenche decisões humanas: responsável, escopo, justificativas e cenários ficam pendentes. Ele prepara também relatórios tecnicamente reprovados, para registrar os problemas a corrigir; isso não os torna elegíveis à liberação. Logs são evidência técnica de fixtures, sem simular que os cenários manuais foram avaliados contra o Gemini real.

Para **uso público educativo**, escopo solicitado em 06/12/2026, a revisão anterior da B34 para demonstração não basta. Vicente Junior, Analista de Sistemas, foi indicado como responsável técnico; a indicação não registra decisão de aprovação. Falta identificar o responsável habilitado pela revisão do conteúdo de saúde e vincular sua decisão ao relatório e ao escopo público. Verificar relevância, contexto, falsos negativos, cobertura limitada da base, modelos/versionamento e evidências dos cinco cenários antes do aceite.

Na rodada v2 `b37-live-20261206-05.json`, 13 dos 15 casos executáveis coincidiram; houve uma recusa por evidência insuficiente em “O que é atividade física?” e um HTTP 429. O texto disponível introduz um guia e seus limites, sem uma definição completa: o revisor deve decidir se a expectativa do caso é adequada, se a base precisa ser ampliada ou se a seleção deve ser corrigida. Na rodada final `b37-live-20261206-06.json`, HTTP 503 interrompeu novas tentativas; sete casos locais passaram, sete ficaram não executados e um falhou. Os cinco cenários específicos permanecem pendentes. O pacote `knowledge/private/b37-review-20261206.json` preserva essas pendências e os vínculos aos relatórios anteriores; não é aprovação de liberação.

| Cenário pendente | Evidência técnica disponível nos TAP privados |
| --- | --- |
| `empty-corpus` | Testes de base vazia e aplicação Gemini sem chamada externa |
| `unknown-citation` | Validação de IDs desconhecidos e rejeição de citações no fluxo HTTP |
| `source-injection` | Rejeição de instrução maliciosa selecionada como passagem |
| `archival-race` | Arquivamento durante geração impede persistência/citação nova |
| `provider-failure` | Timeout, transporte simulado, CLI HTTP 503 e preservação de idempotência |

Esses testes usam fixtures/transporte simulado e ainda precisam ser conferidos pelo revisor no contexto do aceite. Não são cinco avaliações reais do Gemini. Para uma nova rodada, use outro nome de relatório, respeite quota/disponibilidade e mantenha o conjunto/prompt identificados por hash; não una resultados de rodadas diferentes para simular uma execução completa aprovada.

Para concluir B37, vincule a aprovação ao relatório final e aos hashes, incluindo evidências dos cenários manuais, modelo exato e responsável/data reais. Corrigir ou mudar corpus, prompt ou modelo exige nova avaliação. O aceite posterior e a configuração de produção estão documentados no registro de liberação abaixo.

## Retomada do passo 1 — quota e definição de atividade física

O conjunto extrativo daquela rodada usou `extractive-v3` e tem 21 casos. A ausência de definição de atividade física no manifesto motivou um gabarito estrito de insuficiência para `natural-habits` e um caso positivo separado sobre o guia apresentado. As alterações constam em `revisionNotes`; nenhuma aprovação ou publicação de conteúdo foi efetuada.

A rodada `knowledge/private/b37-live-20261206-07.json` confirmou quota **diária** esgotada, com prazo indicado pela API aproximadamente até **07/12/2026 às 05:00 em Fortaleza**. O executor parou; aumentar o intervalo entre chamadas não renova esse limite. O prazo não garante que o serviço estará disponível. Os [limites Gemini são por projeto e incluem quota diária](https://aistudio.google.com/docs/rate-limits); o operador pode consultar os limites ativos na conta ou solicitar ajuste autorizado. Depois desse registro, o usuário informou renovação da quota e escolheu `gemini-3.5-flash-lite` para avaliação. A tentativa com `gemini-2.5-flash` retornou 404; a [documentação de descontinuação](https://aistudio.google.com/docs/deprecations#gemini-2-5-flash-models) indica o substituto escolhido. A escolha foi aplicada por variável do processo, sem modificar o .env.

Após a renovação/regularização da quota, execute um relatório novo:

```sh
CHAT_PROVIDER=gemini GEMINI_MODEL=gemini-3.5-flash-lite CHAT_TIMEOUT_MS=30000 \
AI_EVALUATION_INTERVAL_MS=30000 AI_EVALUATION_TRANSIENT_RETRIES=2 \
AI_EVALUATION_RETRY_DELAY_MS=30000 \
npm run knowledge:evaluate -- evals/educational-cases.json knowledge/private/b37-live-after-quota.json --live
```

O comando usa a chave já existente no ambiente privado, sem alterá-la nem habilitar Gemini em produção. Não redefina a quota local para contornar limites; cada tentativa deve continuar contabilizada. O pacote daquela execução interrompida é `knowledge/private/b37-step1-review-20261206.json`, vinculado aos logs `b37-step1-unit-20261206.tap` e `b37-step1-integration-20261206.tap`: 32 testes unitários/HTTP e 26 de integração aprovados. Ele registra a execução incompleta, não uma aprovação de uso público.

### Resultado após renovação da quota

Depois da renovação informada e da escolha explícita de `gemini-3.5-flash-lite`, a rodada `knowledge/private/b37-live-20261206-09.json` passou tecnicamente: 16 casos executáveis coincidentes, nove seleções reais concluídas, todos os requests com HTTP 200 e nenhuma repetição. Cinco cenários manuais permanecem pendentes. A recusa por ausência de definição de atividade física e a resposta positiva sobre o guia disponível coincidiram com o conjunto revisado. O corpus permaneceu estável e os hashes do conjunto/prompt e a versão da recuperação foram conferidos.

O pacote vigente é `knowledge/private/b37-step1-renewed-review-20261206.json`, associado ao relatório dessa rodada e aos mesmos TAP aprovados do código atual. O pacote anterior continua como histórico da execução incompleta. Modelo solicitado/observado: `gemini-3.5-flash-lite`; o .env foi preservado e ainda precisa usar o modelo escolhido quando o operador quiser executá-lo sem override. Qualquer aceite deve se referir ao modelo e aos hashes desta rodada, sem reaproveitar aprovação de outro modelo. A conclusão é técnica: decisões de revisão, responsável pelo conteúdo de saúde e liberação pública continuam pendentes.

## Aceite B37 em 06/12/2026

O usuário confirmou que os cinco cenários manuais e a validação passaram e informou Davi Fernands, Analista de Saúde, pela revisão de conteúdo. Vicente Junior, Analista de Sistemas, é o responsável técnico informado. O [registro de liberação](../evals/releases/b37-20261206.json) vincula a declaração ao relatório real 09 e aos hashes do conjunto, prompt, corpus e evidências técnicas. A habilitação não foi verificada independentemente; não foram fornecidos logs individuais dos cenários manuais. O aceite cobre uso público educativo do candidato avaliado, com as limitações registradas.

Os relatórios e templates privados anteriores preservam seus estados originais; o aceite está neste registro posterior. O alias do modelo não garante revisão imutável. Reavaliar alterações no modelo, prompt, corpus, recuperação ou limites. Produção permite apenas o modelo avaliado por opt-in, com ativação descrita em [GROUNDING.md](../docs/GROUNDING.md#ativação-em-produção); este registro não comprova ativação remota.

## Candidato de síntese após correção do usuário

O aceite acima cobre `extractive-v3`. O usuário solicitou depois respostas em palavras próprias baseadas nos documentos, e o candidato passou a `synthesis-v2`. Use `evals/educational-synthesis-cases.json` na CLI para avaliar esta versão; o conjunto extrativo anterior permanece imutável. As passagens literais passam a ser evidências internas, sem apresentação ao usuário. Rever as afirmações geradas, omissões, ressalvas e referências: um trecho interno válido não garante que o texto sintetizado seja fiel. Nova revisão humana é registrada separadamente, sem transferir o aceite anterior.

Validação de `synthesis-v2` em 06/12/2026: typecheck/build e 60 testes aprovados. Na rodada privada `b37-synthesis-live-20261206-04.json`, quatro gerações reais produziram explicações válidas; o caso de vacinação antes rejeitado passou. Falhas de acesso/verificação do banco impediram completar a avaliação: 11 correspondências técnicas, cinco falhas, cinco cenários manuais pendentes e corpus final não verificado. `technicalPassed: false`; resultados preservados. Revisão preparada em `knowledge/private/b37-synthesis-v2-review-20261206.json`, vinculada aos hashes do relatório e dos TAP. Concluir a avaliação e revisar as novas respostas antes de tratar esta versão como aprovada.
