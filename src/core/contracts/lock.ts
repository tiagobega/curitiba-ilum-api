/**
 * Exclusao mutua entre execucoes, inclusive em processos diferentes.
 *
 * O caso tipico e o job agendado que comeca de novo antes de a execucao anterior terminar. O lock
 * tem prazo (`ttlMs`): se o dono morrer sem liberar, ele expira e outro pode assumir.
 */
export interface Lock {
  /**
   * Executa `work` se conseguir o lock de `key`; senao, nao executa nada.
   * Libera o lock ao terminar, com sucesso ou com erro.
   */
  runExclusive<T>(key: string, ttlMs: number, work: () => Promise<T>): Promise<LockOutcome<T>>;
}

export type LockOutcome<T> =
  { readonly acquired: true; readonly value: T } | { readonly acquired: false };
