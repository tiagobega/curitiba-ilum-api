import {
  decodeCursor,
  encodeCursor,
  MAX_PAGE_SIZE,
  pageQuerySchema,
} from '../../../src/apps/api/pagination.js';

describe('pagination contract', () => {
  it('applies a server side default when the caller asks for nothing', () => {
    expect(pageQuerySchema.parse({}).limit).toBe(20);
  });

  it('refuses a page larger than the server ceiling', () => {
    // O teto e do servidor: listagem sem limite e o par natural do vazamento entre inquilinos.
    expect(() => pageQuerySchema.parse({ limit: MAX_PAGE_SIZE + 1 })).toThrow();
  });

  it('round trips a cursor without exposing its shape', () => {
    const cursor = encodeCursor({ id: 'order-1', createdAt: '2026-01-01' });

    expect(cursor).not.toContain('order-1');
    expect(decodeCursor(cursor)).toEqual({ id: 'order-1', createdAt: '2026-01-01' });
  });

  it('treats a malformed cursor as caller error, not internal failure', () => {
    // O cursor veio da entrada: 422, nao 500.
    expect(() => decodeCursor('not-a-cursor')).toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    );
  });
});
