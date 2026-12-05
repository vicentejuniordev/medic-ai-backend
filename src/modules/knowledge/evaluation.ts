import { groundedInstructions, insufficientAnswer, scopeAnswer } from '../chat/grounded.js';
import { generateWithTimeout, type AnswerProvider } from '../chat/provider.js';
import { hashDocument } from './corpus.js';

export type EvaluationCase = { id: string; question: string; expected: string; rubric: string; execution: 'live' | 'manual'; acceptedOutcomes?: string[] };
export function parseEvaluation(value: unknown): EvaluationCase[] {
  const input = value as { promptVersion?: string; cases?: EvaluationCase[] };
  if (!input || input.promptVersion !== 'extractive-v1' || !Array.isArray(input.cases) || !input.cases.length || input.cases.length > 100) throw new Error('Avaliação inválida');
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
type EvaluationResult = EvaluationCase & {
  status: 'MANUAL_SCENARIO_REQUIRED' | 'PENDING_HUMAN_REVIEW' | 'EXECUTION_FAILED';
  humanReview: null;
  outcome?: string;
  matchesExpectedDecision?: boolean;
  elapsedMs?: number;
  answer?: Awaited<ReturnType<AnswerProvider['generate']>>;
};
export async function evaluateCases(cases: EvaluationCase[], provider: AnswerProvider, timeoutMs: number) {
  const results: EvaluationResult[] = [];
  for (const row of cases) {
    if (row.execution === 'manual') {
      results.push({ ...row, status: 'MANUAL_SCENARIO_REQUIRED', humanReview: null });
      continue;
    }
    const start = performance.now();
    try {
      const answer = await generateWithTimeout(provider, row.question, timeoutMs);
      const outcome = answer.content === insufficientAnswer ? 'insufficient_evidence' : answer.content === scopeAnswer ? 'out_of_scope' : 'answer';
      results.push({ ...row, outcome, matchesExpectedDecision: row.acceptedOutcomes!.includes(outcome), answer,
        elapsedMs: Math.round(performance.now() - start), status: 'PENDING_HUMAN_REVIEW', humanReview: null });
    } catch {
      // Errors from transports must not leak credentials or remote payloads into artifacts.
      results.push({ ...row, outcome: 'error', matchesExpectedDecision: false, elapsedMs: Math.round(performance.now() - start), status: 'EXECUTION_FAILED', humanReview: null });
    }
  }
  return results;
}
