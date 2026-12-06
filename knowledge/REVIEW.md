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

A execução exige uma base publicada/revisada e usa o mesmo provedor, recuperação PostgreSQL, timeout e quota da aplicação. Não cria sessões ou mensagens. O relatório inclui modelo configurado, versão/hash do prompt, hash do conjunto, hashes inicial/final do corpus, limites, latência, respostas e IDs das evidências. Não mede custo monetário nem cobre o fluxo HTTP/persistência, que permanece na suíte de integração. Não registra chave, URL de conexão ou payload de erro do provedor. O identificador informado em `GEMINI_MODEL` deve ser uma versão fixada pelo operador; um alias móvel não garante reprodutibilidade.

Casos `execution: manual` exigem montagem específica de cenário: base vazia, citação desconhecida, injeção em fonte, arquivamento concorrente e falhas do transporte. A suíte técnica cobre mecanismos com fixtures; esses casos ficam pendentes no relatório até existir evidência específica de avaliação. O executor não simula que os realizou contra o modelo real.

Decisão esperada coincidente não aprova conteúdo. O relatório sempre nasce `PENDING_HUMAN_REVIEW`; um responsável deve avaliar a relevância de cada passagem, preservação de ressalvas, precisão, público e fontes, registrar falhas e aprovar o conjunto. Saída zero significa apenas que as decisões executadas coincidiram e a base estava igual no início/fim, com pelo menos uma tentativa de chamada ao modelo. Mudanças intermediárias de publicação podem não ser detectadas se desfeitas antes do final; congele operações editoriais durante a avaliação. Resultados de falhas também são gravados, sem retries automáticos.

Para concluir B37, vincule a aprovação ao relatório final e aos hashes, incluindo evidências dos cenários manuais, modelo exato e responsável/data reais. Corrigir ou mudar corpus, prompt ou modelo exige nova avaliação. A configuração de produção continua bloqueada até uma alteração posterior com essa evidência.
