import { defineJob } from '../../../../../../apps/job/job-definition.js';
import type { Logger } from '../../../../../../core/contracts/logger.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { refreshSummaryArgs, toRefreshSummaryInput } from './refresh-summary.dto.js';

/**
 * A carga do resumo mensal (ADR 0005). Roda todo dia e so grava o que mudou na origem: o atraso ou a
 * correcao de um mes entra sozinho na execucao seguinte.
 */
export function refreshSummaryJob(
  usecases: Pick<PavementUseCases, 'refreshSummary'>,
  logger: Logger,
) {
  return defineJob({
    name: 'pavement.refresh-summary',
    schedule: '30 8 * * *',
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
