import { HttpError } from '../../lib/http-error.js';

export type PageQuery = { cursor?: string; limit?: number };
type Cursor = { at: string; id: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function encodeCursor(scope: string, at: Date, id: string): string {
  return Buffer.from(JSON.stringify({ scope, at: at.toISOString(), id })).toString('base64url');
}
export function decodeCursor(value: string | undefined, scope: string): Cursor | undefined {
  if (value === undefined) return;
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null) throw new Error();
    const cursor = parsed as Record<string, unknown>;
    if (cursor.scope !== scope || typeof cursor.at !== 'string' || typeof cursor.id !== 'string'
      || !uuid.test(cursor.id) || new Date(cursor.at).toISOString() !== cursor.at) throw new Error();
    return { at: cursor.at, id: cursor.id };
  } catch {
    throw new HttpError(400, 'INVALID_CURSOR', 'Cursor de paginação inválido.');
  }
}
export const pageQuerySchema = {
  type: 'object', additionalProperties: false,
  properties: { cursor: { type: 'string', minLength: 1, maxLength: 512 }, limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
} as const;
