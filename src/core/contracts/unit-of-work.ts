/**
 * Delimita o que e atomico. Ver ADR 0020 da factory.
 *
 * A transacao e ambiente: a implementacao a guarda no contexto da execucao, e os adapters de saida
 * da mesma engine a usam sozinhos. A porta do repositorio nao ganha parametro de transacao e o
 * dominio continua sem saber que transacao existe.
 *
 *   await this.unitOfWork.run(async () => {
 *     await this.osRepository.save(os);
 *     await this.eventBus.publish(osIngerida); // grava no outbox, na mesma transacao
 *   });
 *
 * Uma unidade dentro de outra reaproveita a de fora. Uma excecao desfaz tudo e e relancada.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>, options?: ExecutionOptions): Promise<T>;
}

/** Cancelamento interno, fora dos contratos de transporte e dos dados de negócio. */
export interface ExecutionOptions {
  readonly signal?: AbortSignal | undefined;
}
