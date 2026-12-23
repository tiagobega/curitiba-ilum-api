import type { z } from 'zod';

/**
 * O contrato de um job de modulo (ADR 0019 da factory).
 *
 * Job e execucao que termina: um cron, um reprocessamento, um backfill. O horario fica declarado
 * aqui, mas quem dispara e sempre algo de fora (cron do host, tarefa agendada, EventBridge). Nenhum
 * processo da factory roda um scheduler interno.
 */
export interface JobContext {
  /** O nome da entrada, `<modulo>.<entrada>`. */
  readonly entry: string;
  readonly runId: string;
  readonly correlationId: string;
  /** Abortado quando o processo recebe SIGTERM: termine o lote atual e saia. */
  readonly signal: AbortSignal;
}

export interface JobDefinition<Args = unknown> {
  /** `<modulo>.<entrada>`, unico no backend. */
  readonly name: string;
  /** Expressao cron de quando o job deve rodar. So documenta: `list:jobs` a imprime para o deploy. */
  readonly schedule?: string;
  /**
   * O DTO dos argumentos (`--since=2026-10-01 --limit=100`). Argumentos invalidos encerram com
   * erro antes de executar qualquer coisa.
   */
  readonly args?: z.ZodType<Args>;
  /** Por quanto tempo o lock vale. Padrao: 15 minutos. Ajuste para o tempo maximo esperado do job. */
  readonly lockTtlMs?: number;
  /** Valida e traduz: chama um caso de uso e mais nada. */
  run(args: Args, context: JobContext): Promise<void>;
}

export function defineJob<Args>(definition: JobDefinition<Args>): JobDefinition<Args> {
  return definition;
}
