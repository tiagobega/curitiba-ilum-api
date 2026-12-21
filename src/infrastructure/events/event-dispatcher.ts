import type { OutboxEvent } from '../../core/contracts/outbox.js';
import type { EventTransport } from './outbox-relay.js';

export type EventHandler = (event: OutboxEvent) => Promise<void>;

/**
 * Entrega eventos aos assinantes do mesmo processo.
 *
 * E o transporte do relay quando o backend nao tem broker, e o da entrega em memoria. O worker que
 * assina um evento se inscreve aqui pelo nome do evento (ADR 0019).
 */
export class EventDispatcher {
  private readonly handlers = new Map<string, EventHandler[]>();

  subscribe(eventName: string, handler: EventHandler): void {
    const current = this.handlers.get(eventName) ?? [];
    this.handlers.set(eventName, [...current, handler]);
  }

  /** Quantos assinantes o evento tem neste processo. */
  subscribers(eventName: string): number {
    return this.handlers.get(eventName)?.length ?? 0;
  }

  /**
   * Entrega a todos os assinantes. Se algum falhar, os outros continuam e a falha e relancada no
   * fim: o relay agenda nova tentativa, e os assinantes que ja tinham processado reconhecem a
   * repeticao pela idempotencia.
   */
  async dispatch(event: OutboxEvent): Promise<void> {
    const handlers = this.handlers.get(event.name) ?? [];
    const results = await Promise.allSettled(handlers.map((handler) => handler(event)));
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length > 0) {
      throw new AggregateError(
        failures.map((failure) => failure.reason as unknown),
        `${String(failures.length)} subscriber(s) of ${event.name} failed`,
      );
    }
  }
}

/** Transporte do relay sem broker: entrega aos assinantes do processo que roda o relay. */
export class LocalEventTransport implements EventTransport {
  constructor(private readonly dispatcher: EventDispatcher) {}

  deliver(event: OutboxEvent): Promise<void> {
    return this.dispatcher.dispatch(event);
  }
}
