import {
  currentCorrelationId,
  withCorrelationId,
} from '../../../src/infrastructure/observability/correlation-context.js';

describe('correlation context', () => {
  it('has no correlation outside a correlated flow', () => {
    expect(currentCorrelationId()).toBeUndefined();
  });

  it('keeps the correlation across await boundaries and nested calls', async () => {
    async function deep(): Promise<string | undefined> {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return currentCorrelationId();
    }

    // Um publisher chamado no fundo da pilha precisa enxergar a mesma correlacao.
    const seen = await withCorrelationId('request-123', () => deep());

    expect(seen).toBe('request-123');
  });

  it('does not leak between concurrent flows', async () => {
    const observed: string[] = [];
    await Promise.all([
      withCorrelationId('slow', async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        observed.push(currentCorrelationId() ?? 'missing');
      }),
      withCorrelationId('fast', async () => {
        await new Promise((resolve) => setTimeout(resolve, 1));
        observed.push(currentCorrelationId() ?? 'missing');
      }),
    ]);

    expect(observed.sort()).toEqual(['fast', 'slow']);
    expect(currentCorrelationId()).toBeUndefined();
  });
});
