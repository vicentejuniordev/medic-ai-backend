import type { PrismaClient } from '../../generated/prisma/client.js';
import { corpusSnapshot, hashDocument, type CorpusDraft } from './corpus.js';
import { resourceHash } from './editorial.js';
import { retrieveEvidence, retrievalVersion } from './retrieval.js';

type RetrievalCheck = { topicId: string; question: string; expectedMatch: boolean };
export function parseRetrievalChecks(value: unknown): RetrievalCheck[] {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new Error('Casos de recuperação inválidos');
  for (const row of value) {
    if (!row || typeof row.topicId !== 'string' || !row.topicId.trim() || row.topicId.length > 40
      || typeof row.question !== 'string' || !row.question.trim() || row.question.length > 2000
      || typeof row.expectedMatch !== 'boolean') throw new Error('Caso de recuperação inválido');
  }
  return value;
}

type Snapshot = Awaited<ReturnType<typeof corpusSnapshot>>;
type Audit = Snapshot['resources'][number]['reviews'][number];
function matchingReview(reviews: Audit[], hash: string, url: string, reviewedAt: Date | null) {
  return reviews.find(review => review.contentHash === hash && review.sourceUrl === url
    && reviewedAt?.getTime() === review.reviewedAt.getTime()
    && review.reviewer.trim() && review.rationale.trim() && review.sourceVersion.trim());
}

// Verifies recorded decisions; it never creates or grants editorial approval.
export async function verifyCorpus(db: PrismaClient, items: CorpusDraft[], checks: RetrievalCheck[]) {
  const before = await corpusSnapshot(db);
  const results = [];
  for (const item of items) {
    const issues: string[] = [];
    const resource = before.resources.find(row => row.url === item.url);
    const published = resource?.entries.filter(row => row.status === 'PUBLISHED');
    const entry = published?.length === 1 ? published[0] : undefined;
    const resourceReview = resource && matchingReview(resource.reviews, resource.hash, resource.url, resource.reviewedAt);
    const entryReview = resource && entry && matchingReview(entry.reviews, entry.hash, resource.url, entry.reviewedAt);
    if (!resource || resource.status !== 'PUBLISHED' || !resource.reviewedAt) issues.push('RESOURCE_NOT_PUBLISHED_REVIEWED');
    if (resource && resource.hash !== resourceHash(item)) issues.push('MANIFEST_METADATA_MISMATCH');
    if (!resourceReview) issues.push('RESOURCE_AUDIT_MISMATCH');
    if (!entry || !entry.reviewedAt || entry.content.length > 6000) issues.push('PUBLISHED_VERSION_MISSING_OR_INVALID');
    if (entry && entry.content !== item.content) issues.push('MANIFEST_CONTENT_MISMATCH');
    if (!entryReview) issues.push('VERSION_AUDIT_MISMATCH');
    const questions = checks.filter(check => check.topicId === item.topicId);
    if (!questions.some(check => check.expectedMatch)) issues.push('POSITIVE_RETRIEVAL_CHECK_MISSING');
    const retrieval = [];
    for (const { question, expectedMatch } of questions) {
      const evidence = await retrieveEvidence(db, question, new AbortController().signal);
      const found = !!entry && evidence.some(row => row.id === entry.id && row.content === entry.content && row.url === resource?.url);
      const matchesExpected = found === expectedMatch;
      if (!matchesExpected) issues.push('RETRIEVAL_EXPECTATION_MISMATCH');
      retrieval.push({ question, expectedMatch, found, matchesExpected, retrievedEntryIds: evidence.map(row => row.id) });
    }
    results.push({ topicId: item.topicId, url: item.url, resourceId: resource?.id ?? null,
      resourceHash: resource?.hash ?? null, resourceReviewId: resourceReview?.id ?? null,
      entryId: entry?.id ?? null, entryHash: entry?.hash ?? null, entryReviewId: entryReview?.id ?? null,
      retrieval, issues });
  }
  const after = await corpusSnapshot(db);
  const stableCorpus = before.corpusHash === after.corpusHash;
  const unmatchedChecks = checks.filter(check => !items.some(item => item.topicId === check.topicId));
  const passed = items.length > 0 && stableCorpus && !unmatchedChecks.length && results.every(row => !row.issues.length);
  return { status: passed ? 'TECHNICAL_CHECK_PASSED' : 'TECHNICAL_CHECK_FAILED', checkedAt: new Date().toISOString(),
    retrievalVersion, manifestHash: hashDocument(items), checksHash: hashDocument(checks), corpusHash: before.corpusHash,
    finalCorpusHash: after.corpusHash, stableCorpus, eligibleEntries: before.eligibleEntries,
    publicationPerformed: false, humanApprovalGranted: false, geminiCalled: false, unmatchedChecks, results };
}
