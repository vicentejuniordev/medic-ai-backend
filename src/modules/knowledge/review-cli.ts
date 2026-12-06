import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { corpusSnapshot, importDraftCorpus, parseCorpus } from './corpus.js';
import { reviewDiagnostic, type ReviewStage } from './review-diagnostics.js';

let db: ReturnType<typeof createDatabase> | undefined;
let stage: ReviewStage = 'arguments';
try {
  const [action, path, ...extra] = process.argv.slice(2);
  if (!path || extra.length || !['import', 'export'].includes(action ?? '')) throw new Error('Argumentos inválidos');
  stage = 'configuration';
  const config = loadConfig();
  if (config.nodeEnv === 'production') throw new Error('Prepare a revisão em desenvolvimento/homologação');
  db = createDatabase(config.databaseUrl, config.databasePoolMax);
  if (action === 'import') {
    stage = 'read';
    const raw = await readFile(path, 'utf8');
    stage = 'parse';
    if (Buffer.byteLength(raw) > 512000) throw new Error('Corpus excede 500 KiB');
    const items = parseCorpus(JSON.parse(raw));
    stage = 'import';
    const ids = await importDraftCorpus(db, items);
    console.info(JSON.stringify({ resourceIds: ids, publicationPerformed: false }));
  } else {
    stage = 'snapshot';
    const snapshot = await corpusSnapshot(db);
    stage = 'write';
    await writeFile(path, JSON.stringify({ status: 'PENDING_HUMAN_REVIEW', exportedAt: new Date().toISOString(), ...snapshot }, null, 2), { flag: 'wx', mode: 0o600 });
    console.info('Pacote editorial exportado; conteúdo e auditoria disponíveis no arquivo privado.');
  }
} catch (error) {
  console.error(reviewDiagnostic(stage, error));
  process.exitCode = 1;
} finally { await db?.$disconnect(); }
