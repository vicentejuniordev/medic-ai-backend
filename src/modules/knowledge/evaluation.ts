import { groundedInstructions, groundedPromptVersion, insufficientAnswer, scopeAnswer } from '../chat/grounded.js';
import { generateWithTimeout, type AnswerProvider } from '../chat/provider.js';
import { hashDocument } from './corpus.js';
import { GeminiHttpError, GeminiProtocolError } from '../chat/gemini.js';
import { setTimeout as delay } from 'node:timers/promises';
import type { GeminiRetryHints } from '../chat/gemini-errors.js';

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
  attempts?: Array<{ attempt: number; elapsedMs: number; diagnostic?: EvaluationResult['diagnostic']; retryDelayMs?: number }>;
  wallElapsedMs?: number;
  diagnostic?: ({ code: 'GEMINI_HTTP_ERROR'; method: 'countTokens' | 'generateContent'; httpStatus: number } & GeminiRetryHints)
    | { code: 'GEMINI_PROTOCOL_ERROR'; reason: GeminiProtocolError['code'] }
    | { code: 'PROVIDER_UNAVAILABLE_FOR_RUN' | 'PROVIDER_TIMEOUT' | 'GENERATION_FAILED' };
};
type ExecutionOptions = { beforeCase?: () => Promise<void>; onTerminalError?: (error: unknown) => void;
  maxTransientRetries?: number; retryDelayMs?: number; wait?: (ms: number) => Promise<void> };
export async function evaluateCases(cases: EvaluationCase[], provider: AnswerProvider, timeoutMs: number, options: ExecutionOptions = {}) {
  const retries = options.maxTransientRetries ?? 0, baseDelay = options.retryDelayMs ?? 30000;
  if (!Number.isInteger(retries) || retries < 0 || retries > 2 || !Number.isInteger(baseDelay) || baseDelay < 0 || baseDelay > 60000) throw new Error('Política de avaliação inválida');
  const results: EvaluationResult[] = [];
  for (const row of cases) {
    if (row.execution === 'manual') {
      results.push({ ...row, status: 'MANUAL_SCENARIO_REQUIRED', humanReview: null });
      continue;
    }
    const caseStart = performance.now();
    const attempts: NonNullable<EvaluationResult['attempts']> = [];
    for (let attempt = 0; attempt <= retries; attempt++) {
      let start = performance.now();
      try {
        await options.beforeCase?.();
        start = performance.now();
        const answer = await generateWithTimeout(provider, row.question, timeoutMs);
        const outcome = answer.content === insufficientAnswer ? 'insufficient_evidence' : answer.content === scopeAnswer ? 'out_of_scope' : 'answer';
        attempts.push({ attempt: attempt + 1, elapsedMs: Math.round(performance.now() - start) });
        results.push({ ...row, outcome, matchesExpectedDecision: row.acceptedOutcomes!.includes(outcome), answer,
          elapsedMs: attempts.reduce((sum, item) => sum + item.elapsedMs, 0), wallElapsedMs: Math.round(performance.now() - caseStart),
          attempts, status: 'PENDING_HUMAN_REVIEW', humanReview: null });
        break;
      } catch (error) {
        // Never persist raw transport errors or remote payloads.
        const blocked = error instanceof EvaluationBlockedError;
        const diagnostic: EvaluationResult['diagnostic'] = error instanceof GeminiHttpError
          ? { code: 'GEMINI_HTTP_ERROR', method: error.method, httpStatus: error.status, ...error.retry }
          : error instanceof GeminiProtocolError ? { code: 'GEMINI_PROTOCOL_ERROR', reason: error.code }
          : { code: blocked ? 'PROVIDER_UNAVAILABLE_FOR_RUN' : error instanceof Error && error.message === 'Provider timeout' ? 'PROVIDER_TIMEOUT' : 'GENERATION_FAILED' };
        const trace = { attempt: attempt + 1, elapsedMs: Math.round(performance.now() - start), diagnostic, retryDelayMs: undefined as number | undefined };
        attempts.push(trace);
        const retryable = error instanceof GeminiHttpError && error.retry.quotaWindow !== 'DAILY'
          && (error.status === 503 || (error.status === 429 && (error.retry.quotaWindow === 'PER_MINUTE' || error.retry.retryAfterMs !== undefined)));
        const waitMs = error instanceof GeminiHttpError ? Math.max(baseDelay * 2 ** attempt, error.retry.retryAfterMs ?? 0) : 0;
        if (retryable && attempt < retries && waitMs <= 60000) {
          trace.retryDelayMs = waitMs;
          await (options.wait ?? delay)(waitMs);
          continue;
        }
        options.onTerminalError?.(error);
        results.push({ ...row, outcome: blocked ? 'not_executed' : 'error', matchesExpectedDecision: false,
          elapsedMs: attempts.reduce((sum, item) => sum + item.elapsedMs, 0), wallElapsedMs: Math.round(performance.now() - caseStart),
          attempts, status: blocked ? 'NOT_EXECUTED' : 'EXECUTION_FAILED', diagnostic, humanReview: null });
        break;
      }
    }
  }
  return results;
}
