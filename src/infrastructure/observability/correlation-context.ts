import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Correlacao de negocio, propagada por contexto para nao depender de alguem lembrar de passa-la.
 *
 * Nao confundir com o `traceId` do OpenTelemetry: aquele e tecnico e nasce a cada request; este
 * identifica a intencao que originou o fluxo e pode atravessar sistemas que nao falam OpenTelemetry.
 */
const storage = new AsyncLocalStorage<string>();

/** Executa `operation` com a correlacao ativa. Tudo que ela iniciar herda o mesmo identificador. */
export function withCorrelationId<T>(correlationId: string, operation: () => T): T {
  return storage.run(correlationId, operation);
}

/** Correlacao ativa, ou `undefined` fora de um fluxo correlacionado. */
export function currentCorrelationId(): string | undefined {
  return storage.getStore();
}

/**
 * A entrada de modulo em execucao (`<modulo>.<entrada>`, ADR 0019). O logger a inclui em toda linha
 * emitida durante a execucao, inclusive as dos casos de uso, que nao sabem de onde foram chamados.
 */
const entryStorage = new AsyncLocalStorage<string>();

export function withEntry<T>(entry: string, operation: () => T): T {
  return entryStorage.run(entry, operation);
}

export function currentEntry(): string | undefined {
  return entryStorage.getStore();
}
