export type ProviderAnswer = { content: string; knowledgeEntryIds: string[] };
export interface AnswerProvider {
  generate(input: { content: string; signal: AbortSignal }): Promise<ProviderAnswer>;
}

// Scope-only copy, without clinical claims or unreviewed source attribution.
export const demonstrationAnswer = 'Esta é uma resposta demonstrativa, sem inteligência artificial conectada. O Medic AI é um espaço de educação em saúde: você pode explorar os temas de prevenção, vacinação, alimentação e hábitos saudáveis. Não consigo avaliar casos individuais, indicar tratamentos ou fazer diagnósticos. A biblioteca exibe os materiais publicados na base de conhecimento; se estiver vazia, a publicação desses materiais ainda está pendente.';
export const deterministicProvider: AnswerProvider = {
  async generate({ signal }) {
    signal.throwIfAborted();
    return { content: demonstrationAnswer, knowledgeEntryIds: [] };
  },
};

export async function generateWithTimeout(provider: AnswerProvider, content: string, timeoutMs: number): Promise<ProviderAnswer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      // Also converts a synchronous throw from an injected provider into a rejection.
      Promise.resolve().then(() => provider.generate({ content, signal: controller.signal })),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('Provider timeout'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
