-- Match library keyset pagination with and without a topic filter.
CREATE INDEX "Resource_status_topicId_createdAt_id_idx" ON "Resource"("status", "topicId", "createdAt", "id");
CREATE INDEX "Resource_status_createdAt_id_idx" ON "Resource"("status", "createdAt", "id");
DROP INDEX "Resource_status_topicId_id_idx";
