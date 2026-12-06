import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { corpusSnapshot, importDraftCorpus, parseCorpus } from './corpus.js';

let db: ReturnType<typeof createDatabase> | undefined;
try {
  const [action, path] = process.argv.slice(2);
  if (!path || !['import', 'export'].includes(action ?? '')) throw new Error('Use knowledge:review import corpus.json ou export arquivo.json');
  const config = loadConfig();
  if (config.nodeEnv === 'production') throw new Error('Prepare a revisão em desenvolvimento/homologação');
  db = createDatabase(config.databaseUrl, config.databasePoolMax);
  if (action === 'import') {
    const raw = await readFile(path, 'utf8');
    if (Buffer.byteLength(raw) > 512000) throw new Error('Corpus excede 500 KiB');
    const ids = await importDraftCorpus(db, parseCorpus(JSON.parse(raw)));
    console.info(JSON.stringify({ resourceIds: ids, publicationPerformed: false }));
  } else {
    const snapshot = await corpusSnapshot(db);
    await writeFile(path, JSON.stringify({ status: 'PENDING_HUMAN_REVIEW', exportedAt: new Date().toISOString(), ...snapshot }, null, 2), { flag: 'wx', mode: 0o600 });
    console.info('Pacote editorial exportado; conteúdo e auditoria disponíveis no arquivo privado.');
  }
} catch {
  console.error('Preparação editorial não concluída. Confira argumentos, arquivo, banco e divergências do corpus.');
  process.exitCode = 1;
} finally { await db?.$disconnect(); }
