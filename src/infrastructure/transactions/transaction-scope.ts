import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * O escopo de uma unidade de trabalho, compartilhado por todas as engines.
 *
 * Cada engine guarda a propria transacao (cliente do pool, conexao, sessao) no proprio contexto.
 * Este escopo guarda o que e comum: o que deve acontecer so depois do commit, como a entrega em
 * memoria de um evento (ADR 0020). Se a transacao for desfeita, nada disso roda.
 */
type AfterCommit = () => Promise<void> | void;

interface Scope {
  readonly afterCommit: AfterCommit[];
}

const storage = new AsyncLocalStorage<Scope>();
const execution = new AsyncLocalStorage<AbortSignal>();

/** O serviço instala o cancelamento; as transações abertas pelo handler o herdam. */
export function withExecutionSignal<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return execution.run(signal, work);
}

export function currentExecutionSignal(): AbortSignal | undefined {
  return execution.getStore();
}

/** Interrompe antes do trabalho e antes de devolver o controle à confirmação da engine. */
export async function withCancellation<T>(
  work: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const result = await (signal === undefined ? work() : withExecutionSignal(signal, work));
  signal?.throwIfAborted();
  return result;
}

/** Ha uma unidade de trabalho em andamento neste fluxo? */
export function insideTransaction(): boolean {
  return storage.getStore() !== undefined;
}

/**
 * Agenda `callback` para depois do commit da unidade em andamento. Fora de uma unidade, devolve
 * `false` e nao agenda nada: quem chamou decide executar na hora.
 */
export function runAfterCommit(callback: AfterCommit): boolean {
  const scope = storage.getStore();
  if (scope === undefined) return false;
  scope.afterCommit.push(callback);
  return true;
}

/**
 * Executa `transaction` como a unidade de trabalho mais externa. A engine passa a funcao que abre,
 * executa e confirma a propria transacao; os callbacks pos-commit rodam so se ela terminar sem erro.
 * Uma falha num callback pos-commit nao desfaz nada (o commit ja aconteceu) e vai para `onError`.
 */
export async function runTransactionScope<T>(
  transaction: () => Promise<T>,
  onError: (error: unknown) => void,
): Promise<T> {
  const scope: Scope = { afterCommit: [] };
  const result = await storage.run(scope, transaction);
  for (const callback of scope.afterCommit) {
    try {
      await callback();
    } catch (error) {
      onError(error);
    }
  }
  return result;
}
