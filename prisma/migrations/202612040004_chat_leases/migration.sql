ALTER TABLE "Conversation"
  ADD COLUMN "titleIsAutomatic" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "generationToken" UUID,
  ADD COLUMN "generationExpiresAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "Conversation_generation_lease_check" CHECK (
    ("generationToken" IS NULL) = ("generationExpiresAt" IS NULL)
  );
-- Existing provisional titles were created before the explicit flag existed.
UPDATE "Conversation" SET "titleIsAutomatic" = true WHERE "title" = 'Nova conversa';
