import { MemoryIdempotencyStore } from '../../../src/infrastructure/memory/memory-idempotency-store.js';
import { MemoryLock } from '../../../src/infrastructure/memory/memory-lock.js';
import { MemoryOutboxStore } from '../../../src/infrastructure/memory/memory-outbox-store.js';
import { MemoryUnitOfWork } from '../../../src/infrastructure/memory/memory-unit-of-work.js';
import { anEvent, describePlatformContract } from '../../support/platform-contract.js';

describePlatformContract('memory', () => {
  const unitOfWork = new MemoryUnitOfWork();
  return Promise.resolve({
    unitOfWork,
    outbox: new MemoryOutboxStore(unitOfWork),
    idempotency: new MemoryIdempotencyStore(unitOfWork),
    lock: new MemoryLock(),
  });
});

describe('memory unit of work', () => {
  it('reuses the outer unit of work when one runs inside another', async () => {
    const unitOfWork = new MemoryUnitOfWork();
    const outbox = new MemoryOutboxStore(unitOfWork);

    await expect(
      unitOfWork.run(async () => {
        await unitOfWork.run(() => outbox.append([anEvent()]));
        throw new Error('outer failed');
      }),
    ).rejects.toThrow('outer failed');

    // A unidade interna nao confirmou sozinha: a falha da externa desfez as duas.
    expect(outbox.pending()).toEqual([]);
  });

  it('writes immediately outside a unit of work', async () => {
    const unitOfWork = new MemoryUnitOfWork();
    const outbox = new MemoryOutboxStore(unitOfWork);

    await outbox.append([anEvent()]);

    expect(outbox.pending()).toHaveLength(1);
  });

  it('lets an expired lock be taken over', async () => {
    const lock = new MemoryLock();
    vi.useFakeTimers();
    try {
      let takeover: unknown;
      const holder = lock.runExclusive('expiring', 1_000, async () => {
        vi.advanceTimersByTime(2_000);
        takeover = await lock.runExclusive('expiring', 1_000, () => Promise.resolve('taken'));
      });
      await holder;
      expect(takeover).toEqual({ acquired: true, value: 'taken' });
    } finally {
      vi.useRealTimers();
    }
  });
});
