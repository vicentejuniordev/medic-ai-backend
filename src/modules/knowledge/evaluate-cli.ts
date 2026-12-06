import 'dotenv/config';
import { readFile, open } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { databaseFailureKind, type DatabaseFailureKind } from '../../lib/database-errors.js';
import { createGeminiModel, GeminiHttpError, geminiThinkingConfig, type GeminiEvent } from '../chat/gemini.js';
import { createGroundedProvider, groundedPromptVersion } from '../chat/grounded.js';
import { retrieveEvidence, reserveDailyGeneration, retrievalVersion } from './retrieval.js';
import { corpusSnapshot, hashDocument } from './corpus.js';
import { evaluateCases, parseEvaluation, promptHash, EvaluationBlockedError } from './evaluation.js';

let db: ReturnType<typeof createDatabase> | undefined;
let report: Awaited<ReturnType<typeof open>> | undefined;
const databaseEvents: Array<{ stage: 'initial_snapshot' | 'retrieval' | 'quota' | 'final_snapshot'; kind: DatabaseFailureKind }> = [];
async function databaseOperation<T>(stage: typeof databaseEvents[number]['stage'], operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    const event = { stage, kind: databaseFailureKind(error) };
    databaseEvents.push(event);
    console.error(JSON.stringify({ event: 'evaluation_database_error', ...event }));
    throw error;
  }
}
try {
  const [casesPath, reportPath, consent, ...extra] = process.argv.slice(2);
  if (!casesPath || !reportPath || consent !== '--live' || extra.length) throw new Error('Use knowledge:evaluate casos.json relatorio.json --live');
  const config = loadConfig();
  const intervalMs = Number(process.env.AI_EVALUATION_INTERVAL_MS ?? 15000);
  if (!Number.isInteger(intervalMs) || intervalMs < 0 || intervalMs > 60000) throw new Error('Intervalo de avaliação inválido');
  const maxTransientRetries = Number(process.env.AI_EVALUATION_TRANSIENT_RETRIES ?? 0);
  if (!Number.isInteger(maxTransientRetries) || maxTransientRetries < 0 || maxTransientRetries > 2) throw new Error('Limite de repetição inválido');
  const retryDelayMs = Number(process.env.AI_EVALUATION_RETRY_DELAY_MS ?? 30000);
  if (!Number.isInteger(retryDelayMs) || retryDelayMs < 1000 || retryDelayMs > 60000) throw new Error('Espera de repetição inválida');
  if (config.nodeEnv === 'production' || config.ai.provider !== 'gemini') throw new Error('Avaliação exige Gemini em desenvolvimento/homologação');
  const raw = await readFile(casesPath, 'utf8');
  if (Buffer.byteLength(raw) > 512000) throw new Error('Conjunto excessivo');
  const suite: unknown = JSON.parse(raw);
  const cases = parseEvaluation(suite);
  db = createDatabase(config.databaseUrl, config.databasePoolMax, 'maintenance');
  const database = db, ai = config.ai;
  const before = await databaseOperation('initial_snapshot', () => corpusSnapshot(database));
  if (!before.eligibleEntries) throw new Error('Publique a base após revisão antes de avaliar o modelo');
  // Reserve output before spending quota; never replace an existing report.
  report = await open(reportPath, 'wx', 0o600);
  let modelCalls = 0, modelCompletions = 0, providerUnavailable = false;
  let lastModelStarted = -Infinity;
  const apiEvents: Array<GeminiEvent & { call: number }> = [];
  const model = createGeminiModel(ai, fetch, event => {
    apiEvents.push({ call: modelCalls, ...event });
    console.info(JSON.stringify({ event: 'evaluation_api', call: modelCalls, method: event.method,
      httpStatus: event.httpStatus, quotaWindow: event.quotaWindow, retryAfterMs: event.retryAfterMs }));
  });
  const provider = createGroundedProvider({
    retrieve: (question, signal) => databaseOperation('retrieval', () => retrieveEvidence(database, question, signal, ai.maxContextChars)),
    reserve: signal => {
      if (providerUnavailable) throw new EvaluationBlockedError();
      return databaseOperation('quota', () => reserveDailyGeneration(database, ai.dailyGenerations, signal));
    },
    model: { async select(input) {
      modelCalls++;
      lastModelStarted = performance.now();
      const selection = await model.select(input); modelCompletions++; return selection;
    } },
  });
  const startedAt = new Date().toISOString();
  const results = await evaluateCases(cases, provider, config.chatTimeoutMs, {
    maxTransientRetries, retryDelayMs,
    onTerminalError: error => { if (error instanceof GeminiHttpError) providerUnavailable = true; },
    beforeCase: async () => {
      if (providerUnavailable) return;
      const waitMs = Math.max(0, intervalMs - (performance.now() - lastModelStarted));
      if (waitMs > 0) await delay(waitMs);
    },
  });
  // Preserve completed answers even if the final database check is unavailable.
  // An unverified corpus can never pass the technical evaluation.
  let finalCorpusHash: string | null = null;
  try { finalCorpusHash = (await databaseOperation('final_snapshot', () => corpusSnapshot(database))).corpusHash; }
  catch { console.error('Verificação final do corpus indisponível; resultados preservados sem aprovação técnica.'); }
  const stableCorpus = before.corpusHash === finalCorpusHash;
  const failed = results.some(row => row.status === 'EXECUTION_FAILED' || row.status === 'NOT_EXECUTED' || ('matchesExpectedDecision' in row && !row.matchesExpectedDecision));
  const technicalPassed = stableCorpus && modelCompletions > 0 && !failed;
  await report.writeFile(JSON.stringify({ status: 'PENDING_HUMAN_REVIEW', startedAt, finishedAt: new Date().toISOString(),
    model: ai.model, thinkingConfig: geminiThinkingConfig(ai.model), evaluationIntervalMs: intervalMs,
    retryPolicy: { maxTransientRetries, initialDelayMs: retryDelayMs, maxDelayMs: 60000 },
    modelCalls, modelCompletions, apiEvents, databaseEvents, technicalPassed, providerUnavailable, releaseReady: false,
    retrievalVersion, promptVersion: groundedPromptVersion, promptHash: promptHash(), suiteHash: hashDocument(suite),
    corpusHash: before.corpusHash, finalCorpusHash, stableCorpus, eligibleEntries: before.eligibleEntries,
    limits: { maxInputTokens: ai.maxInputTokens, maxOutputTokens: ai.maxOutputTokens, maxContextChars: ai.maxContextChars, timeoutMs: config.chatTimeoutMs },
    results, releaseReview: { approvedBy: null, approvedAt: null, notes: null },
  }, null, 2));
  if (!technicalPassed) process.exitCode = 1;
  console.info(JSON.stringify({ cases: results.length, modelCalls, modelCompletions, stableCorpus, technicalPassed, humanApprovalRequired: true }));
} catch {
  console.error('Avaliação não concluída. Confira argumentos (--live), configuração Gemini, base revisada, banco e caminho novo para relatório.');
  process.exitCode = 1;
} finally { await report?.close(); await db?.$disconnect(); }
