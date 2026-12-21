import type { DomainEvent } from '../../core/contracts/event-bus.js';
import type { OutboxEvent } from '../../core/contracts/outbox.js';
import { currentCorrelationId } from '../observability/correlation-context.js';

/**
 * Fixa a correlacao do evento. Sem correlacao explicita, herda a do fluxo em andamento (request,
 * mensagem, job); fora de qualquer fluxo, publicar exige informar a correlacao.
 */
export function withResolvedCorrelation(event: DomainEvent): OutboxEvent {
  const correlationId = event.correlationId ?? currentCorrelationId();
  if (correlationId === undefined) {
    throw new Error(
      `Publishing ${event.name} outside a correlated flow requires an explicit correlationId.`,
    );
  }
  return { ...event, correlationId };
}
