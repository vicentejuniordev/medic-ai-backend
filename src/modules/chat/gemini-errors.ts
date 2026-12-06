export type GeminiRetryHints = { retryAfterMs?: number; quotaWindow?: 'PER_MINUTE' | 'DAILY' };
export class GeminiHttpError extends Error {
  constructor(readonly method: 'countTokens' | 'generateContent', readonly status: number, readonly retry: GeminiRetryHints = {}) {
    super('Gemini HTTP request failed');
  }
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

// Inspect only bounded structured retry metadata. Never retain messages, quota
// identifiers, project names, URLs, or the raw remote error body.
export async function geminiRetryHints(response: Response, signal: AbortSignal): Promise<GeminiRetryHints> {
  const hints: GeminiRetryHints = {};
  const header = response.headers.get('retry-after');
  if (header) {
    const value = /^\d+(\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
    if (Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER) hints.retryAfterMs = Math.ceil(value);
  }
  if (!response.body) return hints;
  const reader = response.body.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16384) return hints;
      chunks.push(value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!record(body) || !record(body.error) || !Array.isArray(body.error.details)) return hints;
    for (const detail of body.error.details) {
      if (!record(detail)) continue;
      if (detail['@type'] === 'type.googleapis.com/google.rpc.RetryInfo' && typeof detail.retryDelay === 'string' && /^\d+(\.\d+)?s$/.test(detail.retryDelay)) {
        const value = Math.ceil(Number(detail.retryDelay.slice(0, -1)) * 1000);
        if (Number.isSafeInteger(value) && value >= 0) hints.retryAfterMs = Math.max(hints.retryAfterMs ?? 0, value);
      }
      if (detail['@type'] === 'type.googleapis.com/google.rpc.QuotaFailure' && Array.isArray(detail.violations)) {
        for (const violation of detail.violations) {
          if (!record(violation) || typeof violation.quotaId !== 'string') continue;
          if (/perday|daily|per_day/i.test(violation.quotaId)) hints.quotaWindow = 'DAILY';
          else if (/perminute|per_minute/i.test(violation.quotaId) && hints.quotaWindow !== 'DAILY') hints.quotaWindow = 'PER_MINUTE';
        }
      }
    }
  } catch { /* Malformed/private payloads provide no additional retry hints. */ }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  return hints;
}
