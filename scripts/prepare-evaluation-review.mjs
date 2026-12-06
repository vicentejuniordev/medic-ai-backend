import { createHash } from 'node:crypto';
import { readFile, open } from 'node:fs/promises';
import { resolve } from 'node:path';

// Prepares a blank review record. It cannot approve content or enable Gemini.
let output;
try {
  const [reportPath, unitPath, integrationPath, outputPath, ...extra] = process.argv.slice(2);
  if (!reportPath || !unitPath || !integrationPath || !outputPath || extra.length) throw new Error();
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const reportBytes = await readFile(reportPath);
  if (reportBytes.length > 2_000_000) throw new Error();
  const report = JSON.parse(reportBytes.toString('utf8'));
  if (report.status !== 'PENDING_HUMAN_REVIEW' || typeof report.technicalPassed !== 'boolean'
    || !Array.isArray(report.results) || !report.results.length || report.results.length > 100
    || !['model', 'promptHash', 'suiteHash', 'corpusHash', 'retrievalVersion'].every(key => typeof report[key] === 'string')) throw new Error();
  const evidence = [];
  for (const [kind, path] of [['unit', unitPath], ['integration', integrationPath]]) {
    const bytes = await readFile(path);
    if (bytes.length > 2_000_000) throw new Error();
    const tap = bytes.toString('utf8');
    const tests = Number(tap.match(/^# tests (\d+)$/m)?.[1]);
    const passed = Number(tap.match(/^# pass (\d+)$/m)?.[1]);
    const failed = Number(tap.match(/^# fail (\d+)$/m)?.[1]);
    const skipped = Number(tap.match(/^# skipped (\d+)$/m)?.[1]);
    if (!tap.startsWith('TAP version 13') || !(tests > 0) || tests !== passed || failed !== 0 || skipped !== 0) throw new Error();
    evidence.push({ kind, path: resolve(path), sha256: hash(bytes), tests, passed, failed, skipped, scope: 'SYNTHETIC_TECHNICAL_TESTS' });
  }
  const review = {
    status: 'PENDING_HUMAN_REVIEW', preparedAt: new Date().toISOString(), decision: 'PENDING',
    reviewer: null, reviewedAt: null, reviewScope: null, reviewerAuthorityEvidence: null,
    technicalReviewer: { name: null, role: null, decision: 'PENDING' },
    report: { path: resolve(reportPath), sha256: hash(reportBytes), model: report.model,
      observedModelVersions: [...new Set((report.apiEvents ?? []).map(row => row.modelVersion).filter(Boolean))],
      promptVersion: report.promptVersion, promptHash: report.promptHash, suiteHash: report.suiteHash,
      retrievalVersion: report.retrievalVersion, corpusHash: report.corpusHash, technicalPassed: report.technicalPassed },
    technicalEvidence: evidence,
    requiredReview: ['Revisar cada resposta e referência no relatório, incluindo público, data, contexto e ressalvas.',
      'Revisar evidências dos cenários manuais; testes sintéticos não são avaliação do modelo real nesses cenários.',
      'Definir escopo de uso, responsável e evidência de habilitação para revisão de conteúdo de saúde.',
      'Conferir estabilidade do identificador do modelo e aceitar ou resolver a limitação de reprodução por alias.',
      'Reavaliar após alterações de modelo, corpus, prompt, recuperação ou limites.'],
    caseReviews: report.results.map(row => ({ caseId: row.id, execution: row.execution, executionStatus: row.status,
      outcome: row.outcome ?? null, matchesExpectedDecision: row.matchesExpectedDecision ?? null,
      decision: 'PENDING', rationale: null, scenarioEvidence: null })),
    releaseReady: false, productionConfigurationChanged: false,
  };
  output = await open(outputPath, 'wx', 0o600);
  await output.writeFile(JSON.stringify(review, null, 2));
  console.info(JSON.stringify({ status: review.status, cases: review.caseReviews.length, technicalPassed: report.technicalPassed, humanApprovalRequired: true }));
} catch {
  console.error('Preparação não concluída. Use knowledge:review-evaluation relatorio.json unit.tap integration.tap revisao-nova.json; exija TAP completo sem falhas ou skips. Arquivo existente não será sobrescrito.');
  process.exitCode = 1;
} finally { await output?.close(); }
