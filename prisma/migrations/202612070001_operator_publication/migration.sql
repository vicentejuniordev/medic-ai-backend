-- Operator publication is explicitly separate from a recorded human review.
ALTER TABLE "Resource" ADD COLUMN "operatorPublishedAt" TIMESTAMPTZ(3);
ALTER TABLE "KnowledgeEntry" ADD COLUMN "operatorPublishedAt" TIMESTAMPTZ(3);

DROP INDEX "KnowledgeEntry_content_search_idx";
CREATE INDEX "KnowledgeEntry_content_search_idx" ON "KnowledgeEntry"
USING GIN (to_tsvector('pg_catalog.portuguese'::regconfig, "content"))
WHERE "status" = 'PUBLISHED' AND ("reviewedAt" IS NOT NULL OR "operatorPublishedAt" IS NOT NULL);

CREATE OR REPLACE FUNCTION protect_knowledge_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD."status" <> 'DRAFT' OR OLD."reviewedAt" IS NOT NULL OR OLD."operatorPublishedAt" IS NOT NULL
      OR EXISTS (SELECT 1 FROM "EditorialReview" WHERE "knowledgeEntryId" = OLD."id")
      OR EXISTS (SELECT 1 FROM "MessageCitation" WHERE "knowledgeEntryId" = OLD."id"))
     AND (NEW."content", NEW."resourceId", NEW."version", NEW."id") IS DISTINCT FROM
         (OLD."content", OLD."resourceId", OLD."version", OLD."id") THEN
    RAISE EXCEPTION 'Published knowledge versions are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
