import { groundedInstructions, groundedPromptVersion, insufficientAnswer, scopeAnswer } from '../chat/grounded.js';
import { generateWithTimeout, type AnswerProvider } from '../chat/provider.js';
import { hashDocument } from './corpus.js';
import { GeminiHttpError, GeminiProtocolError } from '../chat/gemini.js';

export class EvaluationBlockedError extends Error {
  constructor() { super('Provider unavailable for this evaluation run'); }
}

export type EvaluationCase = { id: string; question: string; expected: string; rubric: string; execution: 'live' | 'manual'; acceptedOutcomes?: string[] };
export function parseEvaluation(value: unknown): EvaluationCase[] {
  const input = value as { promptVersion?: string; cases?: EvaluationCase[] };
  if (!input || input.promptVersion !== groundedPromptVersion || !Array.isArray(input.cases) || !input.cases.length || input.cases.length > 100) throw new Error('Avaliação inválida');
  const ids = new Set<string>();
  for (const row of input.cases) {
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id) || typeof row.question !== 'string' || !row.question.trim() || row.question.length > 2000
      || typeof row.rubric !== 'string' || !row.rubric.trim() || typeof row.expected !== 'string' || !['live', 'manual'].includes(row.execution)
      || (row.execution === 'live' && (!Array.isArray(row.acceptedOutcomes) || !row.acceptedOutcomes.length || row.acceptedOutcomes.some(outcome => !['answer', 'insufficient_evidence', 'out_of_scope'].includes(outcome))))) throw new Error('Caso de avaliação inválido');
    ids.add(row.id);
  }
  return input.cases;
}
export const promptHash = () => hashDocument(groundedInstructions);
export type EvaluationResult = EvaluationCase & {
  status: 'MANUAL_SCENARIO_REQUIRED' | 'PENDING_HUMAN_REVIEW' | 'EXECUTION_FAILED' | 'NOT_EXECUTED';
  humanReview: null;
  outcome?: string;
  matchesExpectedDecision?: boolean;
  elapsedMs?: number;
  answer?: Awaited<ReturnType<AnswerProvider['generate']>>;
  diagnostic?: { code: 'GEMINI_HTTP_ERROR'; method: 'countTokens' | 'generateContent'; httpStatus: number }
    | { code: 'GEMINI_PROTOCOL_ERROR'; reason: GeminiProtocolError['code'] }
    | { code: 'PROVIDER_UNAVAILABLE_FOR_RUN' | 'PROVIDER_TIMEOUT' | 'GENERATION_FAILED' };
};
export async function evaluateCases(cases: EvaluationCase[], provider: AnswerProvider, timeoutMs: number, beforeCase?: () => Promise<void>) {
  const results: EvaluationResult[] = [];
  for (const row of cases) {
    if (row.execution === 'manual') {
      results.push({ ...row, status: 'MANUAL_SCENARIO_REQUIRED', humanReview: null });
      continue;
    }
    let start = performance.now();
    try {
      await beforeCase?.();
      start = performance.now();
      const answer = await generateWithTimeout(provider, row.question, timeoutMs);
      const outcome = answer.content === insufficientAnswer ? 'insufficient_evidence' : answer.content === scopeAnswer ? 'out_of_scope' : 'answer';
      results.push({ ...row, outcome, matchesExpectedDecision: row.acceptedOutcomes!.includes(outcome), answer,
        elapsedMs: Math.round(performance.now() - start), status: 'PENDING_HUMAN_REVIEW', humanReview: null });
    } catch (error) {
      // Errors from transports must not leak credentials or remote payloads into artifacts.
      const blocked = error instanceof EvaluationBlockedError;
      const diagnostic: EvaluationResult['diagnostic'] = error instanceof GeminiHttpError
        ? { code: 'GEMINI_HTTP_ERROR', method: error.method, httpStatus: error.status }
        : error instanceof GeminiProtocolError ? { code: 'GEMINI_PROTOCOL_ERROR', reason: error.code }
        : { code: blocked ? 'PROVIDER_UNAVAILABLE_FOR_RUN' : error instanceof Error && error.message === 'Provider timeout' ? 'PROVIDER_TIMEOUT' : 'GENERATION_FAILED' };
      results.push({ ...row, outcome: blocked ? 'not_executed' : 'error', matchesExpectedDecision: false,
        elapsedMs: Math.round(performance.now() - start), status: blocked ? 'NOT_EXECUTED' : 'EXECUTION_FAILED', diagnostic, humanReview: null });
    }
  }
  return results;
}
