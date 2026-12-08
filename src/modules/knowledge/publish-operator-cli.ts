import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { parseOperatorCorpus, publishOperatorCorpus } from './operator-publication.js';

let db: ReturnType<typeof createDatabase> | undefined;
try {
  const [path, ...extra] = process.argv.slice(2);
  if (!path || extra.length) throw new Error('Uso: knowledge:publish-unreviewed manifesto.json');
  const raw = await readFile(path, 'utf8');
  if (Buffer.byteLength(raw) > 512000) throw new Error('Arquivo excessivo');
  const items = parseOperatorCorpus(JSON.parse(raw));
  const config = loadConfig();
  db = createDatabase(config.databaseUrl, config.databasePoolMax);
  const entryIds = await publishOperatorCorpus(db, items);
  console.info(JSON.stringify({ status: 'PUBLISHED_BY_OPERATOR', entryIds, humanReviewRecorded: false }));
} catch {
  console.error('Publicação não concluída. Confira manifesto, conexão, migrations e divergências com materiais existentes. Nenhuma revisão humana foi registrada.');
  process.exitCode = 1;
} finally { await db?.$disconnect(); }
