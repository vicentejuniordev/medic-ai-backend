import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { loadConfig } from '../../config/env.js';
import { createDatabase } from '../../lib/database.js';
import { editorialService, resourceHash, entryHash } from './editorial.js';

// Trusted operator CLI. Publication input is a recorded human decision, not AI approval.
let db: ReturnType<typeof createDatabase> | undefined;
try {
  const path = process.argv[2];
  if (!path) throw new Error('Uso: knowledge:manage arquivo.json');
  const raw = await readFile(path, 'utf8');
  if (Buffer.byteLength(raw) > 32768) throw new Error('Arquivo editorial excede 32 KiB');
  const input = JSON.parse(raw);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Comando editorial inválido');
  const config = loadConfig();
  db = createDatabase(config.databaseUrl, config.databasePoolMax);
  const service = editorialService(db);
  let result;
  switch (input.action) {
    case 'createResource': result = await service.createResource(input.data); break;
    case 'updateResource': result = await service.updateResource(input.id, input.data); break;
    case 'publishResource': result = await service.publishResource(input.id, input.review); break;
    case 'archiveResource': result = await service.archiveResource(input.id); break;
    case 'reopenResource': result = await service.reopenResource(input.id); break;
    case 'createVersion': result = await service.createVersion(input.resourceId, input.content); break;
    case 'publishVersion': result = await service.publishVersion(input.id, input.review); break;
    case 'archiveVersion': result = await service.archiveVersion(input.id); break;
    case 'inspectResource': result = await db.resource.findUniqueOrThrow({ where: { id: input.id } }); break;
    case 'inspectVersion': result = await db.knowledgeEntry.findUniqueOrThrow({ where: { id: input.id } }); break;
    default: throw new Error('Ação editorial desconhecida');
  }
  // Never dump source content into technical logs. Inspection prints only review identifiers.
  const hash = 'content' in result ? entryHash(result) : resourceHash(result);
  console.info(JSON.stringify({ id: result.id, status: result.status, hash, ...('version' in result ? { version: result.version } : {}) }));
} catch {
  console.error('Operação editorial não concluída. Confira comando, estado e hash da revisão.');
  process.exitCode = 1;
} finally { await db?.$disconnect(); }
