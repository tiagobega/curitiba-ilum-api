/**
 * Idempotencia: o mesmo pedido, repetido, produz o mesmo efeito uma vez so.
 *
 * Serve aos dois lados que recebem repeticao. Na borda HTTP, um POST reenviado com a mesma
 * `Idempotency-Key` devolve o resultado guardado da primeira vez. No worker, a mesma mensagem ou o
 * mesmo evento entregue de novo (a entrega e pelo menos uma vez) e confirmado sem executar.
 *
 * O contrato vive no core porque a decisao e do caso de uso: a chave precisa ser gravada na mesma
 * unidade de trabalho da mudanca de estado, ou a garantia e so aparente.
 */
export interface IdempotencyStore {
  /** O resultado ja registrado para a chave, quando existir. */
  find(key: string): Promise<IdempotentOutcome | undefined>;
  /**
   * Registra o resultado da primeira execucao.
   *
   * Deve participar da unidade de trabalho da mudanca de estado. Gravar depois do commit abre uma
   * janela em que a operacao aconteceu e a chave nao existe, e a repeticao duplica assim mesmo.
   */
  remember(key: string, outcome: IdempotentOutcome): Promise<void>;
}

/** O que precisa ser devolvido de novo numa repeticao. Para o worker, basta `{ value: null }`. */
export interface IdempotentOutcome {
  readonly value: unknown;
}
