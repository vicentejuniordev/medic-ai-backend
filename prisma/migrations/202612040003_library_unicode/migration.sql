-- PostgreSQL 18 + UTF8: Portuguese case-insensitive search must not depend on
-- the host's default locale (the C locale only folds ASCII characters).
-- Prisma does not express column collations; preserve this SQL in migrations.
ALTER TABLE "Resource"
  ALTER COLUMN "title" TYPE VARCHAR(200) COLLATE "pg_catalog"."pg_unicode_fast",
  ALTER COLUMN "description" TYPE TEXT COLLATE "pg_catalog"."pg_unicode_fast";
ALTER TABLE "Topic"
  ALTER COLUMN "title" TYPE VARCHAR(120) COLLATE "pg_catalog"."pg_unicode_fast";
