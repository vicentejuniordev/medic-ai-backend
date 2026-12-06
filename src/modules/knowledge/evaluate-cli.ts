import 'dotenv/config';
import { readFile, open } from 'node:fs/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { createGeminiModel } from '../chat/gemini.js';
import { createGroundedProvider } from '../chat/grounded.js';
import { retrieveEvidence, reserveDailyGeneration, retrievalVersion } from './retrieval.js';
import { corpusSnapshot, hashDocument } from './corpus.js';
import { evaluateCases, parseEvaluation, promptHash } from './evaluation.js';

let db: ReturnType<typeof createDatabase> | undefined;
let report: Awaited<ReturnType<typeof open>> | undefined;
try {
  const [casesPath, reportPath, consent] = process.argv.slice(2);
  if (!casesPath || !reportPath || consent !== '--live') throw new Error('Use knowledge:evaluate casos.json relatorio.json --live');
  const config = loadConfig();
  if (config.nodeEnv === 'production' || config.ai.provider !== 'gemini') throw new Error('Avaliação exige Gemini em desenvolvimento/homologação');
  const raw = await readFile(casesPath, 'utf8');
  if (Buffer.byteLength(raw) > 512000) throw new Error('Conjunto excessivo');
  const suite: unknown = JSON.parse(raw);
  const cases = parseEvaluation(suite);
  db = createDatabase(config.databaseUrl, config.databasePoolMax);
  const database = db, ai = config.ai;
  const before = await corpusSnapshot(db);
  if (!before.eligibleEntries) throw new Error('Publique a base após revisão antes de avaliar o modelo');
  // Reserve output before spending quota; never replace an existing report.
  report = await open(reportPath, 'wx', 0o600);
  let modelCalls = 0;
  const model = createGeminiModel(ai);
  const provider = createGroundedProvider({
    retrieve: (question, signal) => retrieveEvidence(database, question, signal, ai.maxContextChars),
    reserve: signal => reserveDailyGeneration(database, ai.dailyGenerations, signal),
    model: { async select(input) { modelCalls++; return model.select(input); } },
  });
  const startedAt = new Date().toISOString();
  const results = await evaluateCases(cases, provider, config.chatTimeoutMs);
  const after = await corpusSnapshot(db);
  const stableCorpus = before.corpusHash === after.corpusHash;
  await report.writeFile(JSON.stringify({ status: 'PENDING_HUMAN_REVIEW', startedAt, finishedAt: new Date().toISOString(),
    model: ai.model, modelCalls, retrievalVersion, promptVersion: 'extractive-v1', promptHash: promptHash(), suiteHash: hashDocument(suite),
    corpusHash: before.corpusHash, finalCorpusHash: after.corpusHash, stableCorpus, eligibleEntries: before.eligibleEntries,
    limits: { maxInputTokens: ai.maxInputTokens, maxOutputTokens: ai.maxOutputTokens, maxContextChars: ai.maxContextChars, timeoutMs: config.chatTimeoutMs },
    results, releaseReview: { approvedBy: null, approvedAt: null, notes: null },
  }, null, 2));
  const failed = results.some(row => row.status === 'EXECUTION_FAILED' || ('matchesExpectedDecision' in row && !row.matchesExpectedDecision));
  if (!stableCorpus || !modelCalls || failed) process.exitCode = 1;
  console.info(JSON.stringify({ cases: results.length, modelCalls, stableCorpus, humanApprovalRequired: true }));
} catch {
  console.error('Avaliação não concluída. Confira argumentos (--live), configuração Gemini, base revisada, banco e caminho novo para relatório.');
  process.exitCode = 1;
} finally { await report?.close(); await db?.$disconnect(); }
