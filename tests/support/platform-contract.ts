import { randomUUID } from 'node:crypto';
import type { IdempotencyStore } from '../../src/core/contracts/idempotency.js';
import type { Lock } from '../../src/core/contracts/lock.js';
import type { OutboxEvent, OutboxRecord, OutboxStore } from '../../src/core/contracts/outbox.js';
import type { UnitOfWork } from '../../src/core/contracts/unit-of-work.js';
import { currentExecutionSignal } from '../../src/infrastructure/transactions/transaction-scope.js';

/**
 * O contrato das pecas da plataforma (ADR 0020), o mesmo para toda engine: a implementacao em
 * memoria passa nele sempre, e cada engine passa quando o banco de integracao esta disponivel.
 */
export interface PlatformUnderTest {
  readonly unitOfWork: UnitOfWork;
  readonly outbox: OutboxStore;
  readonly idempotency: IdempotencyStore;
  readonly lock: Lock;
}

/**
 * Reserva tudo o que esta pendente, em lotes, ate esvaziar. O banco de integracao e compartilhado
 * entre execucoes: um lote fixo pode trazer so eventos de uma execucao anterior, cuja reserva venceu,
 * e deixar o do teste de fora.
 */
export async function claimAll(outbox: OutboxStore): Promise<OutboxRecord[]> {
  const records: OutboxRecord[] = [];
  for (;;) {
    const batch = await outbox.claim(100, 30_000);
    if (batch.length === 0) return records;
    records.push(...batch);
  }
}

export function anEvent(overrides: Partial<OutboxEvent> = {}): OutboxEvent {
  return {
    id: randomUUID(),
    name: 'contract.happened',
    version: 1,
    occurredAt: new Date('2026-10-02T12:00:00.000Z').toISOString(),
    correlationId: 'contract-correlation',
    payload: { value: 1 },
    ...overrides,
  };
}

class RollbackSignal extends Error {}

export function describePlatformContract(
  engine: string,
  create: () => Promise<PlatformUnderTest>,
  options: { readonly skip?: boolean } = {},
): void {
  const suite = options.skip === true ? describe.skip : describe;

  suite(`platform contract: ${engine}`, () => {
    let platform: PlatformUnderTest;

    beforeEach(async () => {
      platform = await create();
    });

    it('inherits explicit cancellation and rolls back an event before confirmation', async () => {
      const event = anEvent();
      const controller = new AbortController();
      const reason = new Error('Execution cancelled');
      await expect(
        platform.unitOfWork.run(
          async () => {
            expect(currentExecutionSignal()).toBe(controller.signal);
            await platform.outbox.append([event]);
            controller.abort(reason);
          },
          { signal: controller.signal },
        ),
      ).rejects.toBe(reason);
      expect((await claimAll(platform.outbox)).map((row) => row.event.id)).not.toContain(event.id);
    });

    it('refuses pre-cancelled work and preserves an event confirmed before cancellation', async () => {
      const event = anEvent();
      const controller = new AbortController();
      await platform.unitOfWork.run(() => platform.outbox.append([event]), {
        signal: controller.signal,
      });
      controller.abort(new Error('Execution cancelled'));
      const work = vi.fn(() => Promise.resolve());
      await expect(platform.unitOfWork.run(work, { signal: controller.signal })).rejects.toThrow(
        'Execution cancelled',
      );
      expect(work).not.toHaveBeenCalled();
      expect((await claimAll(platform.outbox)).map((row) => row.event.id)).toContain(event.id);
    });

    it('keeps an event appended in a committed unit of work and claims it once', async () => {
      const event = anEvent();
      await platform.unitOfWork.run(() => platform.outbox.append([event]));

      const first = await claimAll(platform.outbox);
      const second = await claimAll(platform.outbox);

      expect(first.map((record) => record.event)).toContainEqual(event);
      expect(first.find((record) => record.event.id === event.id)?.attempts).toBe(1);
      expect(second.map((record) => record.event.id)).not.toContain(event.id);
    });

    it('discards an event appended in a unit of work that failed', async () => {
      const event = anEvent();

      await expect(
        platform.unitOfWork.run(async () => {
          await platform.outbox.append([event]);
          throw new RollbackSignal('rollback');
        }),
      ).rejects.toThrow(RollbackSignal);

      const claimed = await claimAll(platform.outbox);
      expect(claimed.map((record) => record.event.id)).not.toContain(event.id);
    });

    it('returns a failed event to the queue only after its retry time', async () => {
      // O relay so marca falha no que acabou de reservar: cada evento e reservado antes. Margens
      // largas: o relogio da aplicacao e o do banco nunca sao o mesmo.
      const postponed = anEvent();
      const due = anEvent();
      await platform.outbox.append([postponed, due]);
      await claimAll(platform.outbox);

      await platform.outbox.markFailed(postponed.id, new Date(Date.now() + 600_000), 'Boom');
      await platform.outbox.markFailed(due.id, new Date(Date.now() - 600_000), 'Boom');
      const claimed = await claimAll(platform.outbox);

      expect(claimed.map((record) => record.event.id)).not.toContain(postponed.id);
      expect(claimed.find((record) => record.event.id === due.id)?.attempts).toBe(2);
    });

    it('purges only what was published before the cutoff', async () => {
      // O que execucoes anteriores publicaram e ja passou do corte sai antes: so o do teste conta.
      await platform.outbox.purgePublished(new Date(Date.now() - 60_000));
      const published = anEvent();
      await platform.outbox.append([published]);
      await claimAll(platform.outbox);
      await platform.outbox.markPublished(published.id);

      expect(await platform.outbox.purgePublished(new Date(Date.now() - 60_000))).toBe(0);
      expect(await platform.outbox.purgePublished(new Date(Date.now() + 60_000))).toBeGreaterThan(
        0,
      );
    });

    it('remembers an idempotency key only when the unit of work commits', async () => {
      const kept = `kept-${randomUUID()}`;
      const discarded = `discarded-${randomUUID()}`;

      await platform.unitOfWork.run(() => platform.idempotency.remember(kept, { value: 1 }));
      await expect(
        platform.unitOfWork.run(async () => {
          await platform.idempotency.remember(discarded, { value: 2 });
          throw new RollbackSignal('rollback');
        }),
      ).rejects.toThrow(RollbackSignal);

      expect(await platform.idempotency.find(kept)).toEqual({ value: 1 });
      expect(await platform.idempotency.find(discarded)).toBeUndefined();
    });

    it('keeps the first outcome when a key is remembered twice', async () => {
      const key = `twice-${randomUUID()}`;
      await platform.idempotency.remember(key, { value: 'first' });
      await platform.idempotency.remember(key, { value: 'second' });

      expect(await platform.idempotency.find(key)).toEqual({ value: 'first' });
    });

    it('runs only one holder of a lock at a time, and frees it afterwards', async () => {
      const key = `lock-${randomUUID()}`;
      let inner: unknown;

      const outer = await platform.lock.runExclusive(key, 60_000, async () => {
        inner = await platform.lock.runExclusive(key, 60_000, () => Promise.resolve('inner'));
        return 'outer';
      });
      const after = await platform.lock.runExclusive(key, 60_000, () => Promise.resolve('after'));

      expect(outer).toEqual({ acquired: true, value: 'outer' });
      expect(inner).toEqual({ acquired: false });
      expect(after).toEqual({ acquired: true, value: 'after' });
    });

    it('frees the lock when the work fails', async () => {
      const key = `failing-${randomUUID()}`;

      await expect(
        platform.lock.runExclusive(key, 60_000, () => Promise.reject(new Error('work failed'))),
      ).rejects.toThrow('work failed');

      expect(await platform.lock.runExclusive(key, 60_000, () => Promise.resolve(1))).toEqual({
        acquired: true,
        value: 1,
      });
    });
  });
}
