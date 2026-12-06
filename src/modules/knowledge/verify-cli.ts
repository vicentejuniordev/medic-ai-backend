import 'dotenv/config';
import { readFile, open } from 'node:fs/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { parseCorpus } from './corpus.js';
import { parseRetrievalChecks, verifyCorpus } from './verification.js';

let db: ReturnType<typeof createDatabase> | undefined;
let output: Awaited<ReturnType<typeof open>> | undefined;
try {
  const [manifestPath, checksPath, outputPath, ...extra] = process.argv.slice(2);
  if (!manifestPath || !checksPath || !outputPath || extra.length) throw new Error('Argumentos inválidos');
  const readJson = async (path: string) => {
    const raw = await readFile(path, 'utf8');
    if (Buffer.byteLength(raw) > 512000) throw new Error('Arquivo excessivo');
    return JSON.parse(raw) as unknown;
  };
  const items = parseCorpus(await readJson(manifestPath));
  const checks = parseRetrievalChecks(await readJson(checksPath));
  const config = loadConfig();
  // Reserve a new private file before doing any database work.
  output = await open(outputPath, 'wx', 0o600);
  db = createDatabase(config.databaseUrl, config.databasePoolMax);
  const report = await verifyCorpus(db, items, checks);
  await output.writeFile(JSON.stringify(report, null, 2));
  console.info(JSON.stringify({ status: report.status, resources: report.results.length, eligibleEntries: report.eligibleEntries,
    stableCorpus: report.stableCorpus, publicationPerformed: false, geminiCalled: false }));
  if (report.status !== 'TECHNICAL_CHECK_PASSED') process.exitCode = 1;
} catch {
  console.error('Verificação não concluída. Use knowledge:verify manifesto.json casos.json relatorio-novo.json; confira arquivos, conexão e migrations. O relatório existente é preservado; detalhes privados foram omitidos.');
  process.exitCode = 1;
} finally { await output?.close(); await db?.$disconnect(); }
