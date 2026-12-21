import { ReadinessService } from '../../src/infrastructure/observability/readiness.js';

describe('ReadinessService', () => {
  it('checks every required dependency and hides implementation errors', async () => {
    const readiness = new ReadinessService([
      { name: 'database', check: () => Promise.resolve() },
      { name: 'broker', check: () => Promise.reject(new Error('connection string leaked')) },
    ]);

    await expect(readiness.inspect()).resolves.toEqual({
      status: 'not_ready',
      checks: [
        { name: 'database', status: 'up' },
        { name: 'broker', status: 'down' },
      ],
    });
  });
});
