import type { Logger } from '../../../../../core/contracts/logger.js';
import type { PavementUseCases } from '../../../pavement.module.js';
import { refreshSummaryJob } from './refresh-summary/refresh-summary.job.js';
// intelicity:entry-imports

/** Os jobs do modulo, uma linha por entrada (ADR 0016). */
export function pavementJobs(usecases: PavementUseCases, logger: Logger) {
  return [
    refreshSummaryJob(usecases, logger),
    // intelicity:entries
  ];
}
