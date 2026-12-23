import { refreshSummaryArgs } from '../../../../../../src/modules/pavement/adapters/inbound/jobs/refresh-summary/refresh-summary.dto.js';
import { refreshSummaryJob } from '../../../../../../src/modules/pavement/adapters/inbound/jobs/refresh-summary/refresh-summary.job.js';
import type { RefreshSummaryUseCase } from '../../../../../../src/modules/pavement/application/refresh-summary.usecase.js';
import { ReferenceMonth } from '../../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const { signal } = new AbortController();
const context = {
  entry: 'pavement.refresh-summary',
  runId: 'run',
  correlationId: 'correlation',
  signal,
};

describe('pavement.refresh-summary', () => {
  it('passes the arguments on and logs what was loaded and what came empty', async () => {
    const month = ReferenceMonth.parse('2026-11');
    const execute = vi.fn().mockResolvedValue({ loaded: [month], empty: [month], upToDate: 2 });
    const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const job = refreshSummaryJob(
      { refreshSummary: { execute } as unknown as RefreshSummaryUseCase },
      logger,
    );
    await job.run(refreshSummaryArgs.parse({ month: '2026-11' }), context);
    expect(execute).toHaveBeenCalledWith({ month, signal });
    expect(logger.info).toHaveBeenCalledWith('pavement.summary_refreshed', {
      loaded: ['2026-11'],
      upToDate: 2,
    });
    expect(logger.warn).toHaveBeenCalledWith('pavement.source_month_empty', {
      months: ['2026-11'],
    });
    await job.run(refreshSummaryArgs.parse({ all: true }), context);
    expect(execute).toHaveBeenLastCalledWith({ all: true, signal });
  });

  it('refuses invalid or conflicting arguments', () => {
    expect(refreshSummaryArgs.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(refreshSummaryArgs.safeParse({ month: '2026-11', all: true }).success).toBe(false);
    expect(refreshSummaryArgs.safeParse({ since: '2026-11' }).success).toBe(false);
  });
});
