import { z } from 'zod';
import { ValidationError } from '../../core/errors/application-error.js';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Toda listagem e paginada e limitada.
 *
 * Consulta sem teto e o par natural do vazamento entre inquilinos: quando alguem esquece o filtro,
 * o limite e o que evita que a resposta seja a base inteira. O teto e do servidor, nao do chamador.
 */
export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  cursor: z.string().max(512).optional(),
});

export type PageQuery = z.infer<typeof pageQuerySchema>;

export interface Page<T> {
  readonly items: readonly T[];
  /** Opaco de proposito: o formato e detalhe do repositorio e nao deve ser construido pelo cliente. */
  readonly nextCursor?: string;
}

export function encodeCursor(value: Readonly<Record<string, unknown>>): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('cursor is not an object');
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    // Cursor invalido e erro do chamador, nao falha interna: ele veio da entrada.
    throw new ValidationError('Invalid pagination cursor.', { cause: error });
  }
}

export function pageResponseSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    next_cursor: z.string().optional(),
  });
}
