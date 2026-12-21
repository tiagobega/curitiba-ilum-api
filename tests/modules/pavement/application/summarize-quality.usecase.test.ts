import { PavementQualityRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { SummarizeQualityUseCase } from '../../../../src/modules/pavement/application/summarize-quality.usecase.js';
import {
  NoPavementDataError,
  ReferenceMonthNotAvailableError,
} from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { NO_FILTER } from '../../../../src/modules/pavement/domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { ValidationError } from '../../../../src/core/errors/application-error.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const clockAt = (iso: string) => ({ now: () => new Date(iso) });
const useCase = (now = '2026-12-21T12:00:00-03:00') =>
  new SummarizeQualityUseCase(
    new PavementQualityRepositoryMemory(fixtureMemoryData()),
    clockAt(now),
  );

describe('SummarizeQualityUseCase', () => {
  it('opens on the last consolidated month and compares with the month before', async () => {
    const summary = await useCase().execute({ filter: NO_FILTER });

    expect(summary.month.toString()).toBe('2026-11');
    expect(summary.previousMonth?.toString()).toBe('2026-10');
    expect(summary.evaluatedMeters).toBe(250);
    expect(summary.evaluatedMetersChangePct).toBe(0);
    // Outubro: Rua A Ruim (100) + Rua B Pessimo (100) = 80% critica. Novembro: so Rua B = 40%.
    expect(summary.groups.critical.sharePct).toBe(40);
    expect(summary.groups.critical.sharePctChangePp).toBe(-40);
    expect(summary.groups.positive.sharePctChangePp).toBe(40);
  });

  it('applies the filter to both months', async () => {
    const summary = await useCase().execute({
      filter: { ...NO_FILTER, administrativeDivisionIds: [11] },
    });
    expect(summary.evaluatedMeters).toBe(110);
    expect(summary.bands.good.meters).toBe(60);
    expect(summary.groups.critical.sharePctChangePp).toBeCloseTo(0 - (60 / 110) * 100, 10);
  });

  it('has no comparison when the month before has no data', async () => {
    const summary = await useCase().execute({
      month: ReferenceMonth.parse('2026-08'),
      filter: NO_FILTER,
    });
    expect(summary.previousMonth).toBeNull();
    expect(summary.evaluatedMeters).toBe(100);
    expect(summary.groups.positive.sharePctChangePp).toBeNull();
  });

  it('refuses a month without data', async () => {
    await expect(
      useCase().execute({ month: ReferenceMonth.parse('2026-09'), filter: NO_FILTER }),
    ).rejects.toBeInstanceOf(ReferenceMonthNotAvailableError);
  });

  it('refuses a city without any data', async () => {
    const empty = new SummarizeQualityUseCase(
      new PavementQualityRepositoryMemory(),
      clockAt('2026-12-21T12:00:00Z'),
    );
    await expect(empty.execute({ filter: NO_FILTER })).rejects.toBeInstanceOf(NoPavementDataError);
  });

  it('refuses an incoherent street length range before reading anything', async () => {
    await expect(
      useCase().execute({ filter: { ...NO_FILTER, streetLengthMin: 10, streetLengthMax: 1 } }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
