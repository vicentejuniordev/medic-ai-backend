import type { GroundedModel } from './grounded.js';
import { groundedInstructions } from './grounded.js';
export type GeminiOptions = { apiKey: string; model: string; maxInputTokens: number; maxOutputTokens: number };
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const selectionSchema = {
  type: 'object', additionalProperties: false, required: ['decision', 'passages'],
  properties: {
    decision: { type: 'string', enum: ['answer', 'insufficient_evidence', 'out_of_scope'] },
    passages: { type: 'array', maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['knowledgeEntryId', 'quote'], properties: {
      knowledgeEntryId: { type: 'string' }, quote: { type: 'string', maxLength: 900 },
    } } },
  },
};
// Native fetch avoids SDK retries. Errors never include response bodies, keys or prompts.
export function createGeminiModel(options: GeminiOptions, fetcher: typeof fetch = fetch): GroundedModel {
  if (!/^gemini-[a-zA-Z0-9.-]{1,100}$/.test(options.model) || !options.apiKey.trim()
    || !Number.isInteger(options.maxInputTokens) || options.maxInputTokens < 100 || options.maxInputTokens > 16000
    || !Number.isInteger(options.maxOutputTokens) || options.maxOutputTokens < 128 || options.maxOutputTokens > 2048) throw new Error('Invalid Gemini configuration');
  const model = `models/${options.model}`;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/${model}`;
  async function post(method: 'countTokens' | 'generateContent', body: unknown, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const response = await fetcher(`${endpoint}:${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.apiKey }, body: JSON.stringify(body), signal, redirect: 'error' });
    if (!response.ok) { await response.body?.cancel(); throw new Error('Gemini unavailable'); }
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
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
  return { async select({ question, evidence, signal }) {
    const request = {
      model,
      systemInstruction: { parts: [{ text: groundedInstructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify({ question, evidence: evidence.map(({ id, content }) => ({ knowledgeEntryId: id, content })) }) }] }],
      generationConfig: { thinkingConfig: { thinkingBudget: 0 }, candidateCount: 1, maxOutputTokens: options.maxOutputTokens, responseMimeType: 'application/json', responseJsonSchema: selectionSchema },
    };
    // Hard serialized cap is independent of tokenization/model changes.
    if (Buffer.byteLength(JSON.stringify(request), 'utf8') > 80000) throw new Error('Gemini input too large');
    const count = await post('countTokens', { generateContentRequest: request }, signal);
    if (!object(count) || typeof count.totalTokens !== 'number' || !Number.isInteger(count.totalTokens) || count.totalTokens < 1 || count.totalTokens > options.maxInputTokens) throw new Error('Gemini input token limit');
    signal.throwIfAborted();
    const result = await post('generateContent', request, signal);
    if (!object(result) || !Array.isArray(result.candidates) || result.candidates.length !== 1
      || (object(result.promptFeedback) && result.promptFeedback.blockReason)) throw new Error('Gemini did not complete safely');
    const candidate: unknown = result.candidates[0];
    if (!object(candidate) || candidate.finishReason !== 'STOP' || !object(candidate.content)
      || !Array.isArray(candidate.content.parts) || !candidate.content.parts.length) throw new Error('Gemini did not complete safely');
    const texts = candidate.content.parts.map((part: unknown) => {
      if (!object(part) || typeof part.text !== 'string' || Object.keys(part).some(key => key !== 'text')) throw new Error('Unexpected Gemini output');
      return part.text;
    });
    return JSON.parse(texts.join(''));
  } };
}
