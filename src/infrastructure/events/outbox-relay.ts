import type { Clock } from '../../core/contracts/clock.js';
import type { Logger } from '../../core/contracts/logger.js';
import type { OutboxEvent, OutboxStore } from '../../core/contracts/outbox.js';

/** Para onde o relay entrega: o broker, ou os assinantes do proprio processo. */
export interface EventTransport {
  deliver(event: OutboxEvent): Promise<void>;
}

export interface OutboxRelaySettings {
  readonly batchSize: number;
  readonly leaseMs: number;
  /** Atraso da primeira nova tentativa; dobra a cada falha, ate `maxRetryDelayMs`. */
  readonly retryDelayMs: number;
  readonly maxRetryDelayMs: number;
}

const systemClock: Clock = { now: () => new Date() };

/**
 * Le o outbox e entrega. Roda como o worker da plataforma `platform.outbox-relay` (ADR 0020).
 *
 * A entrega e pelo menos uma vez: se o processo cair entre entregar e marcar, o evento sai de novo.
 * Quem assina e idempotente (ADR 0018).
 */
export class OutboxRelay {
  private immediate: Promise<void> | undefined;

  constructor(
    private readonly store: OutboxStore,
    private readonly transport: EventTransport,
    private readonly logger: Logger,
    private readonly settings: OutboxRelaySettings,
    private readonly clock: Clock = systemClock,
  ) {}

  /** Entrega um lote. Devolve quantos eventos foram publicados. */
  async drainOnce(): Promise<number> {
    const records = await this.store.claim(this.settings.batchSize, this.settings.leaseMs);
    let published = 0;
    for (const { event, attempts } of records) {
      try {
        await this.transport.deliver(event);
        await this.store.markPublished(event.id);
        published += 1;
      } catch (error) {
        const delay = Math.min(
          this.settings.retryDelayMs * 2 ** Math.max(attempts - 1, 0),
          this.settings.maxRetryDelayMs,
        );
        const reason = error instanceof Error ? error.name : 'UnknownError';
        await this.store.markFailed(event.id, new Date(this.clock.now().getTime() + delay), reason);
        this.logger.warn('outbox.delivery_failed', {
          eventId: event.id,
          eventName: event.name,
          correlationId: event.correlationId,
          attempts,
          nextAttemptInMs: delay,
          errorName: reason,
        });
      }
    }
    return published;
  }

  /** Entrega lotes ate o outbox nao ter mais nada pronto. */
  async drainAll(): Promise<number> {
    let total = 0;
    for (;;) {
      const published = await this.drainOnce();
      total += published;
      if (published < this.settings.batchSize) return total;
    }
  }

  /** Tenta entregar logo apos o commit, sem prender o request alem do prazo. */
  async deliverImmediately(waitMs: number): Promise<void> {
    this.immediate ??= this.drainOnce()
      .then(() => undefined)
      .catch((error: unknown) => {
        this.logger.warn('outbox.immediate_failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      })
      .finally(() => {
        this.immediate = undefined;
      });
    const current = this.immediate;
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        current,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, waitMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Apaga os publicados ha mais de `retentionDays`. */
  async purge(retentionDays: number): Promise<number> {
    const before = new Date(this.clock.now().getTime() - retentionDays * 86_400_000);
    return this.store.purgePublished(before);
  }
}

export interface RelayLoop {
  stop(): Promise<void>;
}

/**
 * Roda o relay na API quando ela e dona da entrega (SQS ou backend sem worker).
 */
export function startRelayLoop(relay: OutboxRelay, everyMs: number, logger: Logger): RelayLoop {
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  let stopping = false;
  const tick = () => {
    if (stopping) return;
    current = relay
      .drainAll()
      .then(() => undefined)
      .catch((error: unknown) => {
        logger.error('outbox.relay_failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      })
      .finally(() => {
        if (!stopping) timer = setTimeout(tick, everyMs);
      });
  };
  tick();
  return {
    async stop() {
      stopping = true;
      clearTimeout(timer);
      await current;
    },
  };
}

/** No perfil SQS a API tambem e dona do expurgo; nao exige um processo job separado. */
export function startPurgeLoop(
  relay: OutboxRelay,
  retentionDays: number,
  logger: Logger,
  everyMs = 86_400_000,
): RelayLoop {
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  let stopping = false;
  const tick = () => {
    if (stopping) return;
    current = relay
      .purge(retentionDays)
      .then((removed) => {
        logger.info('outbox.purged', { removed });
      })
      .catch((error: unknown) => {
        logger.error('outbox.purge_failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      })
      .finally(() => {
        if (!stopping) timer = setTimeout(tick, everyMs);
      });
  };
  tick();
  return {
    async stop() {
      stopping = true;
      clearTimeout(timer);
      await current;
    },
  };
}
