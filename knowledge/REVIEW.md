# Base oficial — pacote para revisão B34/B37

Preparado em 05/12/2026. O arquivo [official-sources.draft.json](official-sources.draft.json) contém quatro resumos editoriais preparados por IA, com links de origem, público e referência temporal. **Nenhum resumo foi aprovado ou publicado.** A origem governamental não equivale à aprovação da adaptação pelo responsável do projeto. Não são transcrições dos órgãos oficiais.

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

O responsável habilitado deve conferir cada resumo com a fonte, seu público, contexto, vigência e condições de reprodução/adaptação. Deve registrar eventuais correções e a decisão para o hash exato. Depois disso, use `publishResource` e `publishVersion` conforme [EDITORIAL.md](../docs/EDITORIAL.md). Exporte novamente após publicar para identificar o corpus avaliado. Não use um nome fictício de revisor para liberar material real.

## Executar a avaliação real

Configure `CHAT_PROVIDER=gemini`, `GEMINI_API_KEY` e `GEMINI_MODEL` no ambiente privado conforme [GROUNDING.md](../docs/GROUNDING.md). O comando abaixo faz chamadas externas e consome a quota compartilhada existente; envie somente as perguntas educativas do conjunto, sem dados pessoais:

```sh
npm run knowledge:evaluate -- evals/educational-cases.json /tmp/medic-gemini-evaluation.json --live
```

A execução exige uma base publicada/revisada e usa o mesmo provedor, recuperação PostgreSQL, timeout e quota da aplicação. Não cria sessões ou mensagens. O relatório inclui modelo configurado, versão/hash do prompt, hash do conjunto, hashes inicial/final do corpus, limites, latência, respostas e IDs das evidências. Não mede custo monetário nem cobre o fluxo HTTP/persistência, que permanece na suíte de integração. Não registra chave, URL de conexão ou payload de erro do provedor. O identificador informado em `GEMINI_MODEL` deve ser uma versão fixada pelo operador; um alias móvel não garante reprodutibilidade.

Casos `execution: manual` exigem montagem específica de cenário: base vazia, citação desconhecida, injeção em fonte, arquivamento concorrente e falhas do transporte. A suíte técnica cobre mecanismos com fixtures; esses casos ficam pendentes no relatório até existir evidência específica de avaliação. O executor não simula que os realizou contra o modelo real.

Decisão esperada coincidente não aprova conteúdo. O relatório sempre nasce `PENDING_HUMAN_REVIEW`; um responsável deve avaliar a relevância de cada passagem, preservação de ressalvas, precisão, público e fontes, registrar falhas e aprovar o conjunto. Saída zero significa apenas que as decisões executadas coincidiram e a base estava igual no início/fim, com pelo menos uma tentativa de chamada ao modelo. Mudanças intermediárias de publicação podem não ser detectadas se desfeitas antes do final; congele operações editoriais durante a avaliação. Resultados de falhas também são gravados, sem retries automáticos.

Para concluir B37, vincule a aprovação ao relatório final e aos hashes, incluindo evidências dos cenários manuais, modelo exato e responsável/data reais. Corrigir ou mudar corpus, prompt ou modelo exige nova avaliação. A configuração de produção continua bloqueada até uma alteração posterior com essa evidência.
