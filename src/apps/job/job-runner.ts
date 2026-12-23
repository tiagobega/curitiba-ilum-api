import type { Lock } from '../../core/contracts/lock.js';
import type { Logger } from '../../core/contracts/logger.js';
import {
  withCorrelationId,
  withEntry,
} from '../../infrastructure/observability/correlation-context.js';
import {
  annotateCorrelation,
  annotateEntry,
  recordEntry,
} from '../../infrastructure/observability/telemetry.js';
import type { JobDefinition } from './job-definition.js';

export interface JobRunDependencies {
  readonly logger: Logger;
  readonly lock: Lock;
  readonly runId: string;
  readonly correlationId: string;
  readonly signal: AbortSignal;
}

export type JobOutcome = 'success' | 'skipped' | 'failure';

const DEFAULT_LOCK_TTL_MS = 15 * 60_000;

/**
 * Executa um job sob o lock `job:<nome>` (ADR 0019): uma segunda execucao que comeca enquanto a
 * primeira roda termina sem fazer nada, registra `job.skipped` e sai com sucesso.
 *
 * Devolve o resultado em vez de lancar, para o processo escolher o codigo de saida.
 */
export function runJob(
  definition: JobDefinition,
  rawArgs: Readonly<Record<string, unknown>>,
  dependencies: JobRunDependencies,
): Promise<JobOutcome> {
  const { logger } = dependencies;
  return withEntry(definition.name, () =>
    withCorrelationId(dependencies.correlationId, async () => {
      annotateEntry(definition.name);
      annotateCorrelation(dependencies.correlationId);
      const context = { runId: dependencies.runId };
      const started = performance.now();

      let args: unknown = undefined;
      if (definition.args) {
        const parsed = definition.args.safeParse(rawArgs);
        if (!parsed.success) {
          logger.error('job.invalid_arguments', { ...context, issues: parsed.error.issues });
          recordEntry(definition.name, 'job', 'failure', performance.now() - started);
          return 'failure';
        }
        args = parsed.data;
      }

      logger.info('job.started', context);
      try {
        const outcome = await dependencies.lock.runExclusive(
          `job:${definition.name}`,
          definition.lockTtlMs ?? DEFAULT_LOCK_TTL_MS,
          () =>
            definition.run(args, {
              entry: definition.name,
              runId: dependencies.runId,
              correlationId: dependencies.correlationId,
              signal: dependencies.signal,
            }),
        );
        const durationMs = performance.now() - started;
        if (!outcome.acquired) {
          recordEntry(definition.name, 'job', 'skipped', durationMs);
          logger.warn('job.skipped', { ...context, reason: 'another run holds the lock' });
          return 'skipped';
        }
        recordEntry(definition.name, 'job', 'success', durationMs);
        logger.info('job.completed', { ...context, durationMs });
        return 'success';
      } catch (error) {
        const durationMs = performance.now() - started;
        recordEntry(definition.name, 'job', 'failure', durationMs);
        logger.error('job.failed', {
          ...context,
          durationMs,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        return 'failure';
      }
    }),
  );
}

/** 0 para sucesso e para execucao pulada; 1 para falha. */
export function exitCodeOf(outcome: JobOutcome): number {
  return outcome === 'failure' ? 1 : 0;
}
