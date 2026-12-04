# Chat — demonstração e Gemini experimental

## Contrato HTTP

`POST /api/v1/conversations/:id/messages` exige sessão válida, Origin autorizado e JSON:

```json
{
  "content": "Como explorar os temas?",
  "clientMessageId": "9bb7a6b0-b72c-4abe-8af4-f9fba9b11bfe"
}
```

Retorna 200 com `{ userMessage, assistantMessage }`. Cada mensagem contém `id`, `clientMessageId`, `role`, `status`, `content`, `createdAt` e `sources: [{ title, url }]`. O GET do histórico usa o mesmo formato. Role e status são minúsculos. A pergunta aceita 1–2000 unidades UTF-16 após trim, conforme o limite do textarea do frontend; resposta limitada a 6000. Até cinco IDs de entradas podem ser referenciados pelo provedor.

O navegador deve usar `credentials: include`. Use Content-Type JSON somente quando enviar corpo; DELETE sem corpo não deve declarar um corpo JSON vazio. Crie/retome a sessão e obtenha o ID da conversa via API antes do envio. Não derive IDs de mensagens do relógio nem gere outro clientMessageId para repetir a mesma tentativa.

| Resultado/código | Comportamento do cliente |
| --- | --- |
| 200 | Substituir mensagens otimistas pelo par retornado, usando IDs do servidor. Não adicionar novamente se o par já existir. |
| 400 INVALID_REQUEST | Corrigir corpo, UUID ou tamanho da pergunta. |
| 401 INVALID_SESSION | Criar nova sessão e limpar o estado remoto inacessível. |
| 403 ORIGIN_NOT_ALLOWED | Corrigir configuração de origem/topologia. |
| 404 NOT_FOUND | A conversa não existe ou está inacessível. Não recriar automaticamente uma conversa excluída. |
| 409 MESSAGE_IN_PROGRESS | Mesmo envio ainda em geração. Aguardar e repetir mesmo ID/texto. |
| 409 CONVERSATION_BUSY | Outra pergunta está em geração. Aguardar antes de enviar. |
| 409 MESSAGE_CONFLICT | O ID já pertence a outro texto. Nova pergunta exige novo ID; não alterar o texto de um retry. |
| 409 ATTEMPT_REPLACED | Tentativa expirou ou foi retomada por outro processo. Repetir mesmo ID/texto para obter o resultado atual. |
| 429 RATE_LIMITED | Aguardar o limite informado; máximo de 30 envios/minuto/IP por processo nesta rota. |
| 503 CHAT_UNAVAILABLE | Repetir com mesmo ID/texto após espera. Pergunta pode já estar persistida; não duplicar o envio. |

MESSAGE_IN_PROGRESS e CONVERSATION_BUSY incluem `Retry-After: 1`. Usar espera progressiva e limitar tentativas automáticas. Falha de rede não significa que o servidor parou: preserve o ID e consulte/repita. Um resultado concluído é reutilizado mesmo se a mesma conversa já estiver gerando a próxima resposta.

## Persistência e concorrência

A primeira transação bloqueia somente a linha da conversa (`FOR UPDATE`), valida propriedade/expiração, encontra o par idempotente, recupera pendências abandonadas e persiste usuário COMPLETED + assistente PENDING. Um token de tentativa e a expiração da reserva ficam na conversa. A pergunta e a resposta compartilham clientMessageId, com papéis distintos na restrição única existente.

A geração ocorre fora da transação, liberando conexão e bloqueio. O prazo `CHAT_TIMEOUT_MS` aceita 100–30000 ms, padrão 5000. A reserva usa o relógio do PostgreSQL e dura esse prazo mais 10000 ms de margem. Apenas um envio em geração pode reservar a conversa, inclusive entre instâncias distintas. O rate limit continua local por processo; armazenamento compartilhado permanece em B39.

A transação final bloqueia a conversa, verifica token e prazo e grava conteúdo/citações junto à liberação da reserva. Um processo antigo não pode gravar ou liberar a tentativa de outro. Falha marca o assistente FAILED e libera somente sua própria reserva. Se a aplicação cair ou a limpeza falhar por indisponibilidade do banco, o próximo POST após a expiração marca a pendência anterior FAILED e permite retomada. GET não altera status de pendências. Não há worker ou heartbeat nesta entrega.

Repetir uma mensagem FAILED/PENDING abandonada reutiliza IDs e datas originais do par. Uma nova pergunta após abandono preserva a anterior como FAILED. Respostas concluídas não são regeneradas por retry e não alteram updatedAt. A conversa recebe updatedAt na reserva e conclusão/falha; título automático é definido pela primeira pergunta, até 55 caracteres Unicode. Títulos informados explicitamente são preservados. A migration identifica títulos provisórios legados pelo texto `Nova conversa`.

Datas explícitas crescentes mantêm a pergunta antes da resposta, mesmo se a criação ocorrer no mesmo milissegundo. A exclusão em cascata durante a geração não recria dados: conclusão sem conversa/sessão acessível retorna 404. Expiração após o início impede salvar a resposta; novas requisições da sessão expirada retornam 401.

## Provedor e fontes

`AnswerProvider` recebe texto e AbortSignal, devolvendo conteúdo e IDs de entradas. A implementação padrão devolve apenas a mensagem de demonstração de escopo em provider.ts, sem IA, sem classificação por palavras-chave e sem recomendações clínicas. O texto foi revisado tecnicamente nesta entrega; não representa aprovação de material clínico. Não há busca de conteúdo nem chamada externa nesta etapa.

O timeout aborta o sinal e limita a espera HTTP. Provedores futuros devem respeitar o sinal para encerrar também seu trabalho externo. Mesmo se ignorarem o cancelamento, seu resultado tardio não é persistido pela aplicação. Limites de custo, avaliação de conteúdo e recuperação contextual pertencem a B34–B37.

O provedor não pode fornecer títulos ou URLs de citações diretamente. Na conclusão, cada ID deve pertencer a uma KnowledgeEntry publicada e revisada, cujo Resource também esteja publicado e revisado. IDs inexistentes, rascunhos, arquivos e ausência de revisão falham com 503 sem salvar resposta/citações. Título e URL são obtidos do banco e persistidos como snapshot com vínculo à entrada exata. Um replay mantém os snapshots, mesmo após arquivamento posterior. Essa verificação assegura rastreabilidade; a avaliação semântica das fontes pertence a B36.

O provedor padrão retorna `sources: []`: a base do seed continua em DRAFT e não há conteúdo aprovado para fundamentar respostas. Os testes de referências usam somente fixtures sintéticas em banco isolado, removidas ao terminar.

## Integração do frontend — B30–B33

Implementada em `../medic-ai-frontend`. O serviço usa `/api/v1` pela mesma origem, credentials include e cookies HttpOnly. O proxy de desenvolvimento Vite encaminha à porta 3333 preservando Origin; produção exige proxy próprio HTTPS. IDs de conversa vêm da API; o clientMessageId é gerado uma vez por tentativa e mantido no retry manual.

O hook serializa ações com uma trava imediata, carrega páginas de histórico e reconcilia o par retornado por clientMessageId/papel para substituir os itens otimistas. Falhas transitórias preservam texto/ID; Retry-After é respeitado. Falhas permanentes são apresentadas sem recriar automaticamente conversas. Uma resposta concluída permanece concluída mesmo sem nova consulta à lista da sidebar. Fontes são listas com título/URL e a interface permite somente links HTTP/HTTPS.

Após recarregar, abrir uma conversa permite verificar/repetir respostas pending/failed com o ID/texto persistido. Os pares podem atravessar páginas; a interface exige carregar o usuário correspondente antes de repetir. Não se armazena conteúdo de mensagens novas ou tokens em localStorage. Se o envio nunca chegou ao servidor, a tentativa não é recuperável após recarregar. Histórico local legado permanece intocado; importação futura precisa ser opt-in e ainda não foi implementada.

401 limpa o estado remoto inacessível e cria nova sessão sem reenviar a pergunta anterior. Falha ao criar conversa mantém o texto no composer. Exclusões exigem confirmação e atualizam a interface só após sucesso. A biblioteca e os temas usam a API; materiais do seed continuam ocultos.

Validação realizada: build, 8 testes do serviço e testes em Chromium headless com API compilada e PostgreSQL 18 isolado. O teste de perda de resposta executa a solicitação real no servidor antes de interromper a entrega ao navegador, depois comprova replay com ID/corpo idênticos e ausência de duplicatas após reload. Sessão/cookie, recuperação de 401, biblioteca vazia/busca e exclusões também foram testados com API real. Paginação, múltiplas fontes, 429/Retry-After e retomada pending/failed foram exercitados com fixtures sintéticas de interface em viewport mobile. Não houve revisão visual manual nem aprovação editorial de conteúdo.


## Gemini experimental — entrega 7

O contrato do par/histórico e os códigos de retry permanecem iguais. Quando CHAT_PROVIDER=gemini em desenvolvimento/teste, o provedor recupera evidências PostgreSQL e solicita seleção de trechos literais ao Gemini. Não são aceitos IDs fora da recuperação nem citações inventadas. Falta de evidência/pedido fora de escopo retorna texto fixo com fontes vazias, sem consumir quota local nem chamar Gemini. Falhas de formato, limites, bloqueios e timeout retornam CHAT_UNAVAILABLE sem salvar resposta incompleta; repetir preserva clientMessageId.

O frontend consulta GET /api/v1/capabilities antes da sessão para distinguir demonstration de grounded-experimental e informar sobre o provedor. Detalhes de tokens, quotas, privacidade e avaliação: [GROUNDING.md](GROUNDING.md). A liberação de produção continua bloqueada até B37; as fontes reais do seed permanecem em rascunho.
