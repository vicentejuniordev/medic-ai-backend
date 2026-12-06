# Base oficial — pacote para revisão B34/B37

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
npm run knowledge:evaluate -- evals/educational-cases.json /tmp/medic-gemini-evaluation.json --live
```

A execução exige uma base publicada/revisada e usa o mesmo provedor, recuperação PostgreSQL, timeout e quota da aplicação. Não cria sessões ou mensagens. O relatório inclui modelo configurado/observado, versão/hash do prompt e recuperação, hash do conjunto, hashes inicial/final do corpus, limites, configuração de raciocínio, latência, respostas e IDs das evidências. Inclui também contagens de tokens e status HTTP informados pela API, sem chave, URL de conexão, assinatura opaca ou payload de erro. Não mede custo monetário nem cobre o fluxo HTTP/persistência, que permanece na suíte de integração. O identificador informado em `GEMINI_MODEL` deve ser uma versão fixada pelo operador; um alias móvel não garante reprodutibilidade. A consulta de modelos em 06/12/2026 retornou apenas `gemini-4-hydrogen` (metadado `version: 3.0`), e as gerações observaram o mesmo nome; isso não comprova uma revisão imutável do modelo.

Casos `execution: manual` exigem montagem específica de cenário: base vazia, citação desconhecida, injeção em fonte, arquivamento concorrente e falhas do transporte. A suíte técnica cobre mecanismos com fixtures; esses casos ficam pendentes no relatório até existir evidência específica de avaliação. O executor não simula que os realizou contra o modelo real.

Decisão esperada coincidente não aprova conteúdo. O relatório sempre nasce `PENDING_HUMAN_REVIEW`; um responsável deve avaliar a relevância de cada passagem, preservação de ressalvas, precisão, público e fontes, registrar falhas e aprovar o conjunto. Saída zero exige decisões executadas coincidentes, corpus igual no início/fim e ao menos uma seleção remota concluída, sem casos executáveis falhos ou não executados. Os cinco cenários manuais ainda exigem avaliação separada. Mudanças intermediárias de publicação podem não ser detectadas se desfeitas antes do final; congele operações editoriais durante a avaliação. Resultados de falhas são gravados, sem retries automáticos. Erro HTTP interrompe novas tentativas remotas nessa execução, preservando a quota remanescente; uma nova execução depende de resolver a causa. Para reduzir chamadas em sequência, a CLI aguarda 15000 ms entre tentativas, configurável por `AI_EVALUATION_INTERVAL_MS` (0–60000), fora do timeout por pergunta.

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

Para concluir B37, vincule a aprovação ao relatório final e aos hashes, incluindo evidências dos cenários manuais, modelo exato e responsável/data reais. Corrigir ou mudar corpus, prompt ou modelo exige nova avaliação. A configuração de produção continua bloqueada até uma alteração posterior com essa evidência.
