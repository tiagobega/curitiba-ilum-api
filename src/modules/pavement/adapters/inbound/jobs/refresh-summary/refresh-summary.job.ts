import { defineJob } from '../../../../../../apps/job/job-definition.js';
import type { Logger } from '../../../../../../core/contracts/logger.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { refreshSummaryArgs, toRefreshSummaryInput } from './refresh-summary.dto.js';

/**
 * A atualizacao pela linha de comando: a primeira carga e a recarga forcada. Sem horario, porque quem
 * decide atualizar e o usuario, pela rota (ADR 0006).
 */
export function refreshSummaryJob(
  usecases: Pick<PavementUseCases, 'refreshSummary'>,
  logger: Logger,
) {
  return defineJob({
    name: 'pavement.refresh-summary',
    args: refreshSummaryArgs,
    // A primeira carga traz o historico inteiro.
    lockTtlMs: 2 * 60 * 60_000,
    async run(args, { signal }) {
      const report = await usecases.refreshSummary.execute(toRefreshSummaryInput(args, signal));
      logger.info('pavement.summary_refreshed', {
        loaded: report.loaded.map(String),
        upToDate: report.upToDate,
      });
      if (report.empty.length > 0) {
        logger.warn('pavement.source_month_empty', { months: report.empty.map(String) });
      }
    },
  });
}
