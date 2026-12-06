import type { GroundedModel } from './grounded.js';
import { groundedInstructions } from './grounded.js';
import { GeminiHttpError, geminiRetryHints, type GeminiRetryHints } from './gemini-errors.js';
export { GeminiHttpError } from './gemini-errors.js';
export type GeminiOptions = { apiKey: string; model: string; maxInputTokens: number; maxOutputTokens: number };
type GeminiMethod = 'countTokens' | 'generateContent';
export class GeminiProtocolError extends Error {
  constructor(readonly code: 'UNEXPECTED_PART' | 'INCOMPLETE_RESPONSE' | 'INVALID_JSON' | 'INPUT_TOKEN_LIMIT') { super('Invalid Gemini response'); }
}
export const geminiThinkingConfig = (model: string) => /^gemini-(3|4)[.-]/.test(model)
  ? { thinkingLevel: 'LOW' as const, includeThoughts: false }
  : { thinkingBudget: 0, includeThoughts: false };
export type GeminiEvent = GeminiRetryHints & { method: GeminiMethod; httpStatus: number; elapsedMs: number;
  inputTokens?: number; modelVersion?: string; usage?: { promptTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number } };
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const selectionSchema = {
  type: 'object', additionalProperties: false, required: ['decision', 'answer', 'passages'],
  properties: {
    decision: { type: 'string', enum: ['answer', 'insufficient_evidence', 'out_of_scope'] },
    answer: { type: 'string', maxLength: 2000 },
    passages: { type: 'array', maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['knowledgeEntryId', 'quote'], properties: {
      knowledgeEntryId: { type: 'string' }, quote: { type: 'string', maxLength: 900 },
    } } },
  },
};
// Native fetch avoids SDK retries. Errors never include response bodies, keys or prompts.
export function createGeminiModel(options: GeminiOptions, fetcher: typeof fetch = fetch, observe?: (event: GeminiEvent) => void): GroundedModel {
  if (!/^gemini-[a-zA-Z0-9.-]{1,100}$/.test(options.model) || !options.apiKey.trim()
    || !Number.isInteger(options.maxInputTokens) || options.maxInputTokens < 100 || options.maxInputTokens > 16000
    || !Number.isInteger(options.maxOutputTokens) || options.maxOutputTokens < 128 || options.maxOutputTokens > 2048) throw new Error('Invalid Gemini configuration');
  const model = `models/${options.model}`;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/${model}`;
  async function post(method: GeminiMethod, body: unknown, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const started = performance.now();
    const response = await fetcher(`${endpoint}:${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.apiKey }, body: JSON.stringify(body), signal, redirect: 'error' });
    const event: GeminiEvent = { method, httpStatus: response.status, elapsedMs: Math.round(performance.now() - started) };
    if (!response.ok) {
      const hints = await geminiRetryHints(response, signal);
      observe?.({ ...event, ...hints });
      throw new GeminiHttpError(method, response.status, hints);
    }
    if (!response.body) throw new Error('Missing Gemini body');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        signal.throwIfAborted();
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) throw new Error('Gemini response too large');
        chunks.push(value);
      }
      signal.throwIfAborted();
      let data: unknown;
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { throw new GeminiProtocolError('INVALID_JSON'); }
      const tokens = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
      if (object(data)) {
        event.inputTokens = tokens(data.totalTokens);
        if (typeof data.modelVersion === 'string' && /^gemini-[a-zA-Z0-9.-]{1,100}$/.test(data.modelVersion)) event.modelVersion = data.modelVersion;
        if (object(data.usageMetadata)) event.usage = { promptTokens: tokens(data.usageMetadata.promptTokenCount),
          outputTokens: tokens(data.usageMetadata.candidatesTokenCount), thinkingTokens: tokens(data.usageMetadata.thoughtsTokenCount), totalTokens: tokens(data.usageMetadata.totalTokenCount) };
      }
      event.elapsedMs = Math.round(performance.now() - started);
      observe?.(event);
      return data;
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
  return { async select({ question, evidence, signal }) {
    const request = {
      model,
      systemInstruction: { parts: [{ text: groundedInstructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify({ question, evidence: evidence.map(({ id, content }) => ({ knowledgeEntryId: id, content })) }) }] }],
      generationConfig: { thinkingConfig: geminiThinkingConfig(options.model), candidateCount: 1, maxOutputTokens: options.maxOutputTokens, responseMimeType: 'application/json', responseJsonSchema: selectionSchema },
    };
    // Hard serialized cap is independent of tokenization/model changes.
    if (Buffer.byteLength(JSON.stringify(request), 'utf8') > 80000) throw new Error('Gemini input too large');
    const count = await post('countTokens', { generateContentRequest: request }, signal);
    if (!object(count) || typeof count.totalTokens !== 'number' || !Number.isInteger(count.totalTokens) || count.totalTokens < 1 || count.totalTokens > options.maxInputTokens) throw new GeminiProtocolError('INPUT_TOKEN_LIMIT');
    signal.throwIfAborted();
    const result = await post('generateContent', request, signal);
    if (!object(result) || !Array.isArray(result.candidates) || result.candidates.length !== 1
      || (object(result.promptFeedback) && result.promptFeedback.blockReason)) throw new GeminiProtocolError('INCOMPLETE_RESPONSE');
    const candidate: unknown = result.candidates[0];
    if (!object(candidate) || candidate.finishReason !== 'STOP' || !object(candidate.content)
      || !Array.isArray(candidate.content.parts) || !candidate.content.parts.length) throw new GeminiProtocolError('INCOMPLETE_RESPONSE');
    const texts = candidate.content.parts.map((part: unknown) => {
      if (!object(part) || typeof part.text !== 'string' || (part.thought !== undefined && part.thought !== false)
        || (part.thoughtSignature !== undefined && typeof part.thoughtSignature !== 'string')
        || Object.keys(part).some(key => !['text', 'thought', 'thoughtSignature'].includes(key))) throw new GeminiProtocolError('UNEXPECTED_PART');
      return part.text;
    });
    try { return JSON.parse(texts.join('')); }
    catch { throw new GeminiProtocolError('INVALID_JSON'); }
  } };
}
