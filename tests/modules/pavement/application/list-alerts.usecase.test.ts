import {
  PavementQualityRepositoryMemory,
  type MemoryPavementData,
} from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListAlertsUseCase } from '../../../../src/modules/pavement/application/list-alerts.usecase.js';
import { TooManyStreetRowsError } from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const useCase = (data: MemoryPavementData = fixtureMemoryData(), maxRows = 100) =>
  new ListAlertsUseCase(new PavementQualityRepositoryMemory(data), clock, maxRows);

/** Matriz com 1 km e a parcela critica subindo de 10% em agosto para 40% em novembro. */
function risingCity(months = ['2026-08', '2026-09', '2026-10', '2026-11']): MemoryPavementData {
  return {
    divisions: fixtureMemoryData().divisions,
    segments: months.flatMap((month, index) =>
      Array.from({ length: 10 }, (_, segment) => ({
        osmId: 7,
        segmentId: segment,
        month,
        band: segment <= index ? ('poor' as const) : ('excellent' as const),
        street: 'Rua Nova',
        stretches: [{ length: 100, administrativeDivisionId: 12, regionalDivisionId: 20 }],
      })),
    ),
  };
}

describe('ListAlertsUseCase', () => {
  it('lists street alerts first and then the divisions that keep getting worse', async () => {
    const { month, alerts } = await useCase(risingCity()).execute({
      system: 'regional',
      filter: {},
    });
    expect(month.toString()).toBe('2026-11');
    expect(alerts).toEqual([
      expect.objectContaining({ type: 'sharp_worsening', street: 'Rua Nova', meters: 100 }),
      {
        type: 'division_continuous_worsening',
        division: 'Matriz',
        criticalPcts: [10, 20, 30, 40],
        increasePp: 30,
      },
    ]);
  });

  it('does not call it continuous when a month is missing', async () => {
    const gap = risingCity(['2026-07', '2026-08', '2026-10', '2026-11']);
    const { alerts } = await useCase(gap).execute({ system: 'regional', filter: {} });
    expect(alerts.map(({ type }) => type)).toEqual(['sharp_worsening']);
  });

  it('answers no alert when nothing got worse or there is nothing to compare', async () => {
    const quiet = await useCase().execute({ system: 'administrative', filter: {} });
    expect(quiet.alerts).toEqual([]);
    const first = await useCase().execute({
      system: 'regional',
      month: ReferenceMonth.parse('2026-08'),
      filter: {},
    });
    expect(first.alerts).toEqual([]);
  });

  it('refuses a cut above the ceiling', async () => {
    await expect(
      useCase(undefined, 2).execute({ system: 'regional', filter: {} }),
    ).rejects.toBeInstanceOf(TooManyStreetRowsError);
  });
});
