import type { DomainEvent } from './event-bus.js';

/**
 * Onde os eventos esperam a entrega. Ver ADR 0020 da factory.
 *
 * `append` precisa participar da unidade de trabalho em andamento: o evento so pode existir se o
 * estado que o gerou existir. O resto e usado pelo relay da plataforma, nunca por modulo.
 */
export interface OutboxStore {
  append(events: readonly OutboxEvent[]): Promise<void>;
  /**
   * Reserva ate `limit` eventos pendentes cujo horario de tentativa ja chegou. Dois relays nunca
   * recebem o mesmo evento enquanto a reserva (`leaseMs`) valer.
   */
  claim(limit: number, leaseMs: number): Promise<readonly OutboxRecord[]>;
  markPublished(id: string): Promise<void>;
  /** Devolve o evento para a fila de pendentes, com a proxima tentativa em `retryAt`. */
  markFailed(id: string, retryAt: Date, reason: string): Promise<void>;
  /** Apaga os publicados antes de `before`. Devolve quantos apagou. */
  purgePublished(before: Date): Promise<number>;
}

/** O evento como o outbox o guarda: com a correlacao ja resolvida. */
export type OutboxEvent = DomainEvent & { readonly correlationId: string };

export interface OutboxRecord {
  readonly event: OutboxEvent;
  readonly attempts: number;
}
