import type { PrismaClient } from '../../generated/prisma/client.js';
export type Evidence = { id: string; resourceId: string; version: number; content: string; title: string; url: string };
export async function retrieveEvidence(db: PrismaClient, question: string, signal: AbortSignal, maxChars = 12000): Promise<Evidence[]> {
  signal.throwIfAborted();
  if (!question.trim() || question.length > 2000 || !Number.isInteger(maxChars) || maxChars < 1000 || maxChars > 20000) throw new Error('Limite de recuperação inválido');
  const rows = await db.$queryRaw<Evidence[]>`
    SELECT e."id", e."resourceId", e."version", e."content", r."title", r."url"
    FROM "KnowledgeEntry" e JOIN "Resource" r ON r."id" = e."resourceId"
    CROSS JOIN plainto_tsquery('pg_catalog.portuguese'::regconfig, ${question}) q
    WHERE e."status" = 'PUBLISHED' AND e."reviewedAt" IS NOT NULL
      AND r."status" = 'PUBLISHED' AND r."reviewedAt" IS NOT NULL
      AND length(e."content") BETWEEN 1 AND 6000
      AND to_tsvector('pg_catalog.portuguese'::regconfig, e."content") @@ q
    ORDER BY ts_rank_cd(to_tsvector('pg_catalog.portuguese'::regconfig, e."content"), q) DESC, e."id" ASC
    LIMIT 5`;
  signal.throwIfAborted();
  const result: Evidence[] = [];
  let size = 2;
  for (const row of rows) {
    const nextSize = JSON.stringify(row).length + 1;
    // Keep complete entries; never cut away the actual matching evidence.
    if (size + nextSize > maxChars) continue;
    if (!row.url.startsWith('https://')) continue;
    result.push(row); size += nextSize;
  }
  return result;
}

export async function reserveDailyGeneration(db: PrismaClient, limit: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) throw new Error('Limite diário inválido');
  const rows = await db.$queryRaw<{ attempts: number }[]>`
    INSERT INTO "AiDailyUsage" ("day", "attempts") VALUES ((clock_timestamp() AT TIME ZONE 'UTC')::date, 1)
    ON CONFLICT ("day") DO UPDATE SET "attempts" = "AiDailyUsage"."attempts" + 1
    WHERE "AiDailyUsage"."attempts" < ${limit} RETURNING "attempts"`;
  signal.throwIfAborted();
  if (!rows.length) throw new Error('Limite diário de geração atingido');
}
