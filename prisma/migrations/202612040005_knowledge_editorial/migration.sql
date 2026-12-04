-- Refuse ambiguous existing versions rather than renumbering historical citations.
CREATE UNIQUE INDEX "KnowledgeEntry_resourceId_version_key" ON "KnowledgeEntry"("resourceId", "version");
ALTER TABLE "KnowledgeEntry" ADD CONSTRAINT "KnowledgeEntry_version_positive" CHECK ("version" > 0);

CREATE TABLE "EditorialReview" (
  "id" UUID NOT NULL,
  "resourceId" UUID,
  "knowledgeEntryId" UUID,
  "reviewer" VARCHAR(120) NOT NULL,
  "rationale" VARCHAR(2000) NOT NULL,
  "sourceVersion" VARCHAR(200) NOT NULL,
  "sourceUrl" VARCHAR(2048) NOT NULL,
  "contentHash" VARCHAR(64) NOT NULL,
  "reviewedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EditorialReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EditorialReview_one_target" CHECK (num_nonnulls("resourceId", "knowledgeEntryId") = 1),
  CONSTRAINT "EditorialReview_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EditorialReview_knowledgeEntryId_fkey" FOREIGN KEY ("knowledgeEntryId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EditorialReview_resourceId_idx" ON "EditorialReview"("resourceId");
CREATE INDEX "EditorialReview_knowledgeEntryId_idx" ON "EditorialReview"("knowledgeEntryId");
CREATE TABLE "AiDailyUsage" (
  "day" DATE NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
  CONSTRAINT "AiDailyUsage_pkey" PRIMARY KEY ("day")
);

-- Keep a cited/reviewed version immutable even after archival or return to draft.
CREATE FUNCTION protect_knowledge_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD."status" <> 'DRAFT' OR OLD."reviewedAt" IS NOT NULL
      OR EXISTS (SELECT 1 FROM "EditorialReview" WHERE "knowledgeEntryId" = OLD."id")
      OR EXISTS (SELECT 1 FROM "MessageCitation" WHERE "knowledgeEntryId" = OLD."id"))
     AND (NEW."content", NEW."resourceId", NEW."version", NEW."id") IS DISTINCT FROM
         (OLD."content", OLD."resourceId", OLD."version", OLD."id") THEN
    RAISE EXCEPTION 'Reviewed knowledge versions are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "KnowledgeEntry_immutable_version" BEFORE UPDATE ON "KnowledgeEntry"
FOR EACH ROW EXECUTE FUNCTION protect_knowledge_version();

-- Explicit Portuguese configuration matches the retrieval query, independent of cluster locale.
CREATE INDEX "KnowledgeEntry_content_search_idx" ON "KnowledgeEntry"
USING GIN (to_tsvector('pg_catalog.portuguese'::regconfig, "content"))
WHERE "status" = 'PUBLISHED' AND "reviewedAt" IS NOT NULL;
