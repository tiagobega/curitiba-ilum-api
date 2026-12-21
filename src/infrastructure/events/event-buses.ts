import type { DomainEvent, EventBus } from '../../core/contracts/event-bus.js';
import type { Logger } from '../../core/contracts/logger.js';
import type { OutboxStore } from '../../core/contracts/outbox.js';
import type { UnitOfWork } from '../../core/contracts/unit-of-work.js';
import { runAfterCommit } from '../transactions/transaction-scope.js';
import type { EventDispatcher } from './event-dispatcher.js';
import { withResolvedCorrelation } from './resolve-correlation.js';

/**
 * Entrega duravel: grava o evento no outbox, dentro da unidade de trabalho em andamento. Fora de uma
 * unidade, abre uma so para o evento. O relay entrega depois (ADR 0020).
 */
export class OutboxEventBus implements EventBus {
  constructor(
    private readonly outbox: OutboxStore,
    private readonly unitOfWork: UnitOfWork,
    private readonly afterCommit?: () => Promise<void>,
  ) {}

  async publish(...events: readonly DomainEvent[]): Promise<void> {
    const resolved = events.map(withResolvedCorrelation);
    await this.unitOfWork.run(async () => {
      await this.outbox.append(resolved);
      if (resolved.length > 0 && this.afterCommit !== undefined) {
        runAfterCommit(this.afterCommit);
      }
    });
  }
}

/**
 * Entrega em memoria, so para reacao local e nao critica (ADR 0018): depois do commit da unidade em
 * andamento, ou na hora fora dela. Se o processo cair antes, o evento se perde. Falha de assinante e
 * registrada e nao desfaz nada.
 */
export class InMemoryEventBus implements EventBus {
  constructor(
    private readonly dispatcher: EventDispatcher,
    private readonly logger: Logger,
  ) {}

  async publish(...events: readonly DomainEvent[]): Promise<void> {
    for (const event of events.map(withResolvedCorrelation)) {
      const deliver = async () => {
        try {
          await this.dispatcher.dispatch(event);
        } catch (error) {
          this.logger.error('event.delivery_failed', {
            eventId: event.id,
            eventName: event.name,
            correlationId: event.correlationId,
            errorName: error instanceof Error ? error.name : 'UnknownError',
          });
        }
      };
      if (!runAfterCommit(deliver)) await deliver();
    }
  }
}

/**
 * Escolhe a entrega por nome de evento. O padrao e o outbox; o composition root lista os eventos
 * que podem ser entregues so em memoria.
 */
export class RoutingEventBus implements EventBus {
  constructor(
    private readonly fallback: EventBus,
    private readonly routes: ReadonlyMap<string, EventBus>,
  ) {}

  async publish(...events: readonly DomainEvent[]): Promise<void> {
    const groups = new Map<EventBus, DomainEvent[]>();
    for (const event of events) {
      const bus = this.routes.get(event.name) ?? this.fallback;
      groups.set(bus, [...(groups.get(bus) ?? []), event]);
    }
    for (const [bus, grouped] of groups) await bus.publish(...grouped);
  }
}
