import { MemoryLock } from '../../../../src/infrastructure/memory/memory-lock.js';
import { PavementSourceRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-source.repository.memory.js';
import { PavementSummaryRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-summary.repository.memory.js';
import { RefreshSummaryUseCase } from '../../../../src/modules/pavement/application/refresh-summary.usecase.js';
import {
  MonthLoadMismatchError,
  ReferenceMonthNotAvailableError,
  RefreshInProgressError,
} from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

function setup() {
  const source = new PavementSourceRepositoryMemory(fixtureMemoryData());
  const summary = new PavementSummaryRepositoryMemory();
  const unitOfWork = { run: <T>(work: () => Promise<T>) => work() };
  return {
    source,
    summary,
    useCase: new RefreshSummaryUseCase(source, summary, unitOfWork, new MemoryLock()),
  };
}

describe('RefreshSummaryUseCase', () => {
  it('loads the whole history the first time and nothing the second', async () => {
    const { useCase } = setup();
    const first = await useCase.execute();
    expect(first.loaded.map(String)).toEqual(['2026-11', '2026-10', '2026-08']);
    expect(await useCase.execute()).toEqual({ loaded: [], empty: [], upToDate: 3 });
  });

  it('reloads only the month corrected at the source', async () => {
    const { source, useCase } = setup();
    await useCase.execute();
    source.data = {
      ...source.data,
      segments: source.data.segments.map((segment) =>
        segment.month === '2026-10' ? { ...segment, band: 'good' as const } : segment,
      ),
    };
    const output = await useCase.execute();
    expect(output.loaded.map(String)).toEqual(['2026-10']);
    expect(output.upToDate).toBe(2);
  });

  it('reloads a month, or all of them, on request', async () => {
    const { useCase } = setup();
    await useCase.execute();
    const month = ReferenceMonth.parse('2026-08');
    expect((await useCase.execute({ month })).loaded.map(String)).toEqual(['2026-08']);
    expect((await useCase.execute({ all: true })).loaded).toHaveLength(3);
    await expect(
      useCase.execute({ month: ReferenceMonth.parse('2026-09') }),
    ).rejects.toBeInstanceOf(ReferenceMonthNotAvailableError);
  });

  it('keeps what it has when the source month comes empty', async () => {
    const { source, summary, useCase } = setup();
    await useCase.execute();
    source.data = {
      ...source.data,
      segments: source.data.segments.map((segment) => ({ ...segment, stretches: [] })),
    };
    const output = await useCase.execute();
    expect(output.loaded).toEqual([]);
    expect(output.empty).toHaveLength(3);
    expect(await summary.measureLoadedMeters(ReferenceMonth.parse('2026-11'))).toBe(250);
  });

  it('fails when the sum does not match the source', async () => {
    const { source, useCase } = setup();
    vi.spyOn(source, 'measureEvaluatedMeters').mockResolvedValue(9999);
    await expect(useCase.execute()).rejects.toBeInstanceOf(MonthLoadMismatchError);
  });

  it('refuses a second refresh while one is running, and accepts it afterwards', async () => {
    const { useCase } = setup();
    const running = useCase.execute();
    await expect(useCase.execute()).rejects.toBeInstanceOf(RefreshInProgressError);
    await running;
    expect((await useCase.execute()).upToDate).toBe(3);
  });

  it('stops between months when interrupted', async () => {
    const { useCase } = setup();
    const output = await useCase.execute({ signal: AbortSignal.abort() });
    expect(output.loaded).toEqual([]);
  });
});
