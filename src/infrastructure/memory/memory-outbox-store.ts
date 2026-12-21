import type { OutboxEvent, OutboxRecord, OutboxStore } from '../../core/contracts/outbox.js';
import type { Clock } from '../../core/contracts/clock.js';
import type { MemoryUnitOfWork } from './memory-unit-of-work.js';

interface Row {
  event: OutboxEvent;
  attempts: number;
  availableAt: number;
  leasedUntil: number;
  publishedAt: number | undefined;
}

const systemClock: Clock = { now: () => new Date() };

/** Outbox em memoria, com a mesma semantica do relacional: participa da unidade de trabalho. */
export class MemoryOutboxStore implements OutboxStore {
  private readonly rows = new Map<string, Row>();

  constructor(
    private readonly unitOfWork: MemoryUnitOfWork,
    private readonly clock: Clock = systemClock,
  ) {}

  append(events: readonly OutboxEvent[]): Promise<void> {
    this.unitOfWork.enlist(() => {
      for (const event of events) {
        this.rows.set(event.id, {
          event,
          attempts: 0,
          availableAt: 0,
          leasedUntil: 0,
          publishedAt: undefined,
        });
      }
    });
    return Promise.resolve();
  }

  claim(limit: number, leaseMs: number): Promise<readonly OutboxRecord[]> {
    const now = this.clock.now().getTime();
    const claimed: OutboxRecord[] = [];
    for (const row of this.rows.values()) {
      if (claimed.length >= limit) break;
      if (row.publishedAt !== undefined || row.availableAt > now || row.leasedUntil > now) continue;
      row.leasedUntil = now + leaseMs;
      row.attempts += 1;
      claimed.push({ event: row.event, attempts: row.attempts });
    }
    return Promise.resolve(claimed);
  }

  markPublished(id: string): Promise<void> {
    const row = this.rows.get(id);
    if (row) row.publishedAt = this.clock.now().getTime();
    return Promise.resolve();
  }

  markFailed(id: string, retryAt: Date, _reason: string): Promise<void> {
    const row = this.rows.get(id);
    if (row) {
      row.availableAt = retryAt.getTime();
      row.leasedUntil = 0;
    }
    return Promise.resolve();
  }

  purgePublished(before: Date): Promise<number> {
    let removed = 0;
    for (const [id, row] of this.rows) {
      if (row.publishedAt !== undefined && row.publishedAt < before.getTime()) {
        this.rows.delete(id);
        removed += 1;
      }
    }
    return Promise.resolve(removed);
  }

  /** Para testes: os eventos ainda nao publicados. */
  pending(): readonly OutboxEvent[] {
    return [...this.rows.values()]
      .filter((row) => row.publishedAt === undefined)
      .map((row) => row.event);
  }
}
