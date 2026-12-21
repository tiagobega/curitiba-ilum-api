import type { OutboxEvent } from '../../../src/core/contracts/outbox.js';
import {
  OutboxRelay,
  startPurgeLoop,
  startRelayLoop,
} from '../../../src/infrastructure/events/outbox-relay.js';
import { MemoryOutboxStore } from '../../../src/infrastructure/memory/memory-outbox-store.js';
import { MemoryUnitOfWork } from '../../../src/infrastructure/memory/memory-unit-of-work.js';
import { anEvent } from '../../support/platform-contract.js';

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const settings = { batchSize: 2, leaseMs: 30_000, retryDelayMs: 1_000, maxRetryDelayMs: 4_000 };

function setup(deliver: (event: OutboxEvent) => Promise<void>) {
  let now = new Date('2026-10-02T12:00:00.000Z').getTime();
  const clock = { now: () => new Date(now) };
  const store = new MemoryOutboxStore(new MemoryUnitOfWork(), clock);
  const relay = new OutboxRelay(store, { deliver }, logger, settings, clock);
  return {
    store,
    relay,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('OutboxRelay', () => {
  it('delivers pending events in batches until the outbox is empty', async () => {
    const delivered: string[] = [];
    const { store, relay } = setup((event) => {
      delivered.push(event.id);
      return Promise.resolve();
    });
    const events = [anEvent(), anEvent(), anEvent()];
    await store.append(events);

    expect(await relay.drainAll()).toBe(3);
    expect(delivered).toEqual(events.map((event) => event.id));
    expect(store.pending()).toEqual([]);
  });

  it('retries a failed delivery later, with a growing and capped delay', async () => {
    let failing = true;
    const { store, relay, advance } = setup(() =>
      failing ? Promise.reject(new Error('broker down')) : Promise.resolve(),
    );
    await store.append([anEvent()]);

    expect(await relay.drainOnce()).toBe(0);
    expect(logger.warn).toHaveBeenCalledWith(
      'outbox.delivery_failed',
      expect.objectContaining({ attempts: 1, nextAttemptInMs: 1_000 }),
    );
    expect(await relay.drainOnce()).toBe(0); // ainda dentro do atraso
    advance(1_000);
    expect(await relay.drainOnce()).toBe(0);
    expect(logger.warn).toHaveBeenLastCalledWith(
      'outbox.delivery_failed',
      expect.objectContaining({ attempts: 2, nextAttemptInMs: 2_000 }),
    );
    advance(10_000);
    failing = false;
    expect(await relay.drainOnce()).toBe(1);
    expect(store.pending()).toEqual([]);
  });

  it('purges what was published before the retention window', async () => {
    const { store, relay, advance } = setup(() => Promise.resolve());
    await store.append([anEvent()]);
    await relay.drainAll();

    expect(await relay.purge(7)).toBe(0);
    advance(8 * 86_400_000);
    expect(await relay.purge(7)).toBe(1);
  });

  it('uses the relay reservation after commit without waiting past the request budget', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const delivered: string[] = [];
    const { store, relay } = setup(async (event) => {
      await gate;
      delivered.push(event.id);
    });
    const event = anEvent();
    await store.append([event]);

    await relay.deliverImmediately(1);
    expect(store.pending()).toHaveLength(1);
    release?.();
    await vi.waitFor(() => {
      expect(delivered).toEqual([event.id]);
    });
    await vi.waitFor(() => {
      expect(store.pending()).toEqual([]);
    });
  });
});

describe('startRelayLoop', () => {
  it('keeps draining on an interval and stops cleanly', async () => {
    const delivered: string[] = [];
    const { store, relay } = setup((event) => {
      delivered.push(event.id);
      return Promise.resolve();
    });
    const event = anEvent();
    await store.append([event]);

    const loop = startRelayLoop(relay, 10, logger);
    await vi.waitFor(() => {
      expect(delivered).toEqual([event.id]);
    });
    await loop.stop();
  });
});

describe('startPurgeLoop', () => {
  it('purges published records at boot and stops cleanly', async () => {
    const { store, relay, advance } = setup(() => Promise.resolve());
    await store.append([anEvent()]);
    await relay.drainAll();
    advance(8 * 86_400_000);

    const loop = startPurgeLoop(relay, 7, logger);
    await vi.waitFor(() => {
      expect(logger.info).toHaveBeenCalledWith('outbox.purged', { removed: 1 });
    });
    await loop.stop();
  });
});
