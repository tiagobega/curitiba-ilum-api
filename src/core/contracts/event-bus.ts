import type { Clock } from './clock.js';
import type { IdGenerator } from './id-generator.js';

/**
 * Um fato que um modulo anuncia. Ver ADR 0018 da factory.
 *
 * O nome e `<modulo>.<fato-no-passado>` (`conecta.os-enriched`). A versao sobe quando o payload
 * muda de forma incompativel. O payload carrega tipos simples, nunca a entidade.
 */
export interface DomainEvent<Payload extends EventPayload = EventPayload> {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly occurredAt: string;
  /** Omitido, o barramento usa a correlacao do fluxo em andamento. */
  readonly correlationId?: string;
  readonly causationId?: string;
  readonly payload: Payload;
}

export type EventPayload = Readonly<Record<string, unknown>>;

/**
 * Publica eventos. O modulo publica sempre do mesmo jeito; quem decide se o evento passa pelo
 * outbox (duravel) ou e entregue em memoria e o composition root. Ver ADR 0020.
 */
export interface EventBus {
  publish(...events: readonly DomainEvent[]): Promise<void>;
}

/** `<modulo>.<fato>`, em kebab-case dos dois lados. */
export const EVENT_NAME_PATTERN = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;

export interface EventDescription<Payload extends EventPayload> {
  readonly name: string;
  readonly version: number;
  readonly payload: Payload;
  readonly causationId?: string;
}

/** Cria um evento com identificador e instante vindos das portas, para o teste controlar os dois. */
export function createEvent<Payload extends EventPayload>(
  description: EventDescription<Payload>,
  ports: { readonly ids: IdGenerator; readonly clock: Clock },
): DomainEvent<Payload> {
  if (!EVENT_NAME_PATTERN.test(description.name)) {
    throw new Error(`Event name must be <module>.<fact-in-the-past>: ${description.name}`);
  }
  if (!Number.isInteger(description.version) || description.version < 1) {
    throw new Error(`Event version must be a positive integer: ${description.name}`);
  }
  return {
    id: ports.ids.generate(),
    name: description.name,
    version: description.version,
    occurredAt: ports.clock.now().toISOString(),
    ...(description.causationId === undefined ? {} : { causationId: description.causationId }),
    payload: description.payload,
  };
}
