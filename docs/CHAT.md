# Chat determinístico — entrega 5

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

## Revisão de integração

O frontend atual ainda cria UUIDs de conversa e mensagens no navegador, usa sendMessage simulado e persiste em localStorage. Em B30–B33, adaptar o serviço para enviar ID da conversa, texto e clientMessageId; guardar esse ID durante falhas/recarregamento; tratar pending/failed; substituir os dois itens otimistas pelos IDs reais e renderizar múltiplas fontes. Falhas precisam de tratamento explícito no hook, além de finally para liberar busy.

Não importar automaticamente o histórico local. Validar o fluxo completo no navegador quando a integração HTTP for implementada. Esta entrega verifica o contrato e mantém os testes/build do frontend como base, sem afirmar integração de ponta a ponta concluída.
