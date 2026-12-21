import { createEvent } from '../../../src/core/contracts/event-bus.js';
import {
  InMemoryEventBus,
  OutboxEventBus,
  RoutingEventBus,
} from '../../../src/infrastructure/events/event-buses.js';
import { EventDispatcher } from '../../../src/infrastructure/events/event-dispatcher.js';
import { MemoryOutboxStore } from '../../../src/infrastructure/memory/memory-outbox-store.js';
import { MemoryUnitOfWork } from '../../../src/infrastructure/memory/memory-unit-of-work.js';
import { withCorrelationId } from '../../../src/infrastructure/observability/correlation-context.js';

const ports = {
  ids: { generate: () => 'event-1' },
  clock: { now: () => new Date('2026-10-02T12:00:00.000Z') },
};
const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const created = createEvent(
  { name: 'orders.order-created', version: 1, payload: { id: 7 } },
  ports,
);

describe('createEvent', () => {
  it('stamps id and instant from the ports', () => {
    expect(created).toEqual({
      id: 'event-1',
      name: 'orders.order-created',
      version: 1,
      occurredAt: '2026-10-02T12:00:00.000Z',
      payload: { id: 7 },
    });
  });

  it('refuses a name outside <module>.<fact> and a version below one', () => {
    expect(() => createEvent({ name: 'PedidoCriado', version: 1, payload: {} }, ports)).toThrow(
      /module/,
    );
    expect(() => createEvent({ name: 'orders.created', version: 0, payload: {} }, ports)).toThrow(
      /version/,
    );
  });
});

describe('OutboxEventBus', () => {
  it('writes the event in the same unit of work as the state', async () => {
    const unitOfWork = new MemoryUnitOfWork();
    const outbox = new MemoryOutboxStore(unitOfWork);
    const bus = new OutboxEventBus(outbox, unitOfWork);

    await expect(
      withCorrelationId('flow-1', () =>
        unitOfWork.run(async () => {
          await bus.publish(created);
          throw new Error('state write failed');
        }),
      ),
    ).rejects.toThrow('state write failed');
    expect(outbox.pending()).toEqual([]);

    await withCorrelationId('flow-1', () => unitOfWork.run(() => bus.publish(created)));
    expect(outbox.pending()).toEqual([{ ...created, correlationId: 'flow-1' }]);
  });

  it('refuses to publish outside a correlated flow without an explicit correlation', async () => {
    const unitOfWork = new MemoryUnitOfWork();
    const bus = new OutboxEventBus(new MemoryOutboxStore(unitOfWork), unitOfWork);

    await expect(bus.publish(created)).rejects.toThrow(/correlationId/);
    await expect(bus.publish({ ...created, correlationId: 'explicit' })).resolves.toBeUndefined();
  });

  it('starts immediate delivery only after commit and never after rollback', async () => {
    const unitOfWork = new MemoryUnitOfWork();
    const outbox = new MemoryOutboxStore(unitOfWork);
    const delivered: string[] = [];
    const bus = new OutboxEventBus(outbox, unitOfWork, () => {
      delivered.push(outbox.pending()[0]?.id ?? 'missing');
      return Promise.resolve();
    });

    await expect(
      withCorrelationId('rollback', () =>
        unitOfWork.run(async () => {
          await bus.publish(created);
          expect(delivered).toEqual([]);
          throw new Error('rollback');
        }),
      ),
    ).rejects.toThrow('rollback');
    expect(delivered).toEqual([]);

    await withCorrelationId('committed', () =>
      unitOfWork.run(async () => {
        await bus.publish(created);
        expect(delivered).toEqual([]);
      }),
    );
    expect(delivered).toEqual([created.id]);
  });
});

describe('InMemoryEventBus', () => {
  it('delivers after the commit, and not at all on rollback', async () => {
    const unitOfWork = new MemoryUnitOfWork();
    const dispatcher = new EventDispatcher();
    const received: string[] = [];
    dispatcher.subscribe('orders.order-created', (event) => {
      received.push(event.correlationId);
      return Promise.resolve();
    });
    const bus = new InMemoryEventBus(dispatcher, logger);

    await withCorrelationId('rolled-back', () =>
      unitOfWork
        .run(async () => {
          await bus.publish(created);
          expect(received).toEqual([]);
          throw new Error('failed');
        })
        .catch(() => undefined),
    );
    await withCorrelationId('committed', () => unitOfWork.run(() => bus.publish(created)));

    expect(received).toEqual(['committed']);
  });

  it('logs a failing subscriber without failing the publisher', async () => {
    const dispatcher = new EventDispatcher();
    dispatcher.subscribe('orders.order-created', () => Promise.reject(new Error('subscriber')));
    const bus = new InMemoryEventBus(dispatcher, logger);

    await expect(withCorrelationId('flow', () => bus.publish(created))).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      'event.delivery_failed',
      expect.objectContaining({ eventName: 'orders.order-created' }),
    );
  });
});

describe('RoutingEventBus', () => {
  it('sends listed events to their bus and everything else to the fallback', async () => {
    const durable = { publish: vi.fn(() => Promise.resolve()) };
    const local = { publish: vi.fn(() => Promise.resolve()) };
    const other = { ...created, name: 'orders.cache-warmed' };
    const bus = new RoutingEventBus(durable, new Map([['orders.cache-warmed', local]]));

    await bus.publish(created, other);

    expect(durable.publish).toHaveBeenCalledWith(created);
    expect(local.publish).toHaveBeenCalledWith(other);
  });
});

describe('EventDispatcher', () => {
  it('reaches every subscriber and reports the failures together', async () => {
    const dispatcher = new EventDispatcher();
    const reached: string[] = [];
    dispatcher.subscribe('orders.order-created', () => {
      reached.push('first');
      return Promise.reject(new Error('first failed'));
    });
    dispatcher.subscribe('orders.order-created', () => {
      reached.push('second');
      return Promise.resolve();
    });

    await expect(dispatcher.dispatch({ ...created, correlationId: 'flow' })).rejects.toBeInstanceOf(
      AggregateError,
    );
    expect(reached).toEqual(['first', 'second']);
    expect(dispatcher.subscribers('orders.order-created')).toBe(2);
    expect(dispatcher.subscribers('nobody.listens')).toBe(0);
  });
});
