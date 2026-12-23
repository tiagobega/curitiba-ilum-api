import { z } from 'zod';
import { parseJobArguments } from '../../../src/apps/job/job-arguments.js';
import { defineJob } from '../../../src/apps/job/job-definition.js';
import { exitCodeOf, runJob } from '../../../src/apps/job/job-runner.js';
import { MemoryLock } from '../../../src/infrastructure/memory/memory-lock.js';

function dependencies(lock = new MemoryLock()) {
  // Mocks soltos, nao metodos de Logger: assim `expect(logger.error)` nao perde o `this`.
  const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return {
    logger,
    lock,
    runId: 'run-1',
    correlationId: 'run-1',
    signal: new AbortController().signal,
  };
}

const reprocess = (run: (args: { since: string; limit: number }) => Promise<void>) =>
  defineJob({
    name: 'conecta.reprocess-errors',
    schedule: '0 3 * * *',
    args: z.object({
      since: z.iso.date(),
      limit: z.coerce.number().int().positive().default(100),
    }),
    run,
  });

describe('job runner', () => {
  it('validates the arguments with the DTO and runs the job', async () => {
    const received: unknown[] = [];
    const job = reprocess((args) => {
      received.push(args);
      return Promise.resolve();
    });

    const outcome = await runJob(job, { since: '2026-10-01' }, dependencies());

    expect(outcome).toBe('success');
    expect(received).toEqual([{ since: '2026-10-01', limit: 100 }]);
    expect(exitCodeOf(outcome)).toBe(0);
  });

  it('fails before running anything when the arguments are invalid', async () => {
    const run = vi.fn(() => Promise.resolve());
    const deps = dependencies();

    const outcome = await runJob(reprocess(run), { since: 'yesterday' }, deps);

    expect(outcome).toBe('failure');
    expect(run).not.toHaveBeenCalled();
    expect(deps.logger.error).toHaveBeenCalledWith('job.invalid_arguments', expect.anything());
    expect(exitCodeOf(outcome)).toBe(1);
  });

  it('skips, with success, when another run holds the lock', async () => {
    const lock = new MemoryLock();
    const run = vi.fn(() => Promise.resolve());
    const job = reprocess(run);

    const outcome = await lock.runExclusive('job:conecta.reprocess-errors', 60_000, () =>
      runJob(job, { since: '2026-10-01' }, dependencies(lock)),
    );

    expect(outcome).toEqual({ acquired: true, value: 'skipped' });
    expect(run).not.toHaveBeenCalled();
    expect(exitCodeOf('skipped')).toBe(0);
  });

  it('reports a failure without throwing, so the process chooses the exit code', async () => {
    const deps = dependencies();

    const outcome = await runJob(
      reprocess(() => Promise.reject(new Error('database down'))),
      { since: '2026-10-01' },
      deps,
    );

    expect(outcome).toBe('failure');
    expect(deps.logger.error).toHaveBeenCalledWith(
      'job.failed',
      expect.objectContaining({ errorName: 'Error' }),
    );
  });
});

describe('job arguments', () => {
  it('reads --name=value and --flag, in snake_case', () => {
    expect(parseJobArguments(['--since=2026-10-01', '--dry-run', '--max-items=5'])).toEqual({
      since: '2026-10-01',
      dry_run: true,
      max_items: '5',
    });
  });

  it('refuses anything else', () => {
    expect(() => parseJobArguments(['since=2026-10-01'])).toThrow(/Invalid job argument/);
  });
});
