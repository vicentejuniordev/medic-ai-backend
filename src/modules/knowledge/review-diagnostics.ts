export type ReviewStage = 'arguments' | 'configuration' | 'read' | 'parse' | 'import' | 'snapshot' | 'write';

// Never print raw database/configuration errors: they may contain connection details.
export function reviewDiagnostic(stage: ReviewStage, error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const message = error instanceof Error ? error.message : '';
  const prefix = 'Preparação editorial não concluída. ';
  if (stage === 'arguments') return prefix + 'Use npm run knowledge:review -- import corpus.json ou export arquivo.json.';
  if (stage === 'configuration') return prefix + 'Confira as variáveis do .env e use desenvolvimento/homologação; produção não é permitida.';
  if (stage === 'read') return prefix + 'Não foi possível ler o corpus. Confira o caminho e a permissão de leitura.';
  if (stage === 'parse') return prefix + 'Corpus inválido: confira o JSON, status, campos e URLs oficiais únicas. Limite: 500 KiB e 50 itens.';
  if (stage === 'write') return prefix + (code === 'EEXIST'
    ? 'O arquivo de exportação já existe. Escolha um caminho novo; o arquivo existente foi preservado.'
    : 'Não foi possível gravar a exportação. Confira o diretório e a permissão de escrita.');
  if (code === 'P2028') return prefix + 'A transação editorial excedeu o prazo ou não conseguiu iniciar (P2028). Confira a disponibilidade e a latência do banco antes de repetir.';
  if (code === 'P2003') return prefix + 'O corpus referencia um tema inexistente no banco (P2003). Confira os topicId e execute o seed no banco correto.';
  if (message === 'Metadados existentes divergem do corpus' || message === 'Recurso existente exige revisão editorial explícita') return prefix + message + '. Nenhum item desta importação foi aplicado.';
  return prefix + 'Falha ao acessar o banco na etapa de ' + (stage === 'import' ? 'importação' : 'exportação') + '. Confira a conexão e as migrations; credenciais e detalhes internos foram omitidos.';
}
