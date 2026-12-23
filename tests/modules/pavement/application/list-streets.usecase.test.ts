import {
  PavementQualityRepositoryMemory,
  type MemoryPavementData,
} from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListStreetsUseCase } from '../../../../src/modules/pavement/application/list-streets.usecase.js';
import {
  NoPavementDataError,
  ReferenceMonthNotAvailableError,
  TooManyStreetRowsError,
} from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const useCase = (data: MemoryPavementData = fixtureMemoryData(), maxRows = 100) =>
  new ListStreetsUseCase(new PavementQualityRepositoryMemory(data), clock, maxRows);

describe('ListStreetsUseCase', () => {
  it('ranks the streets of the default month', async () => {
    const { month, streets } = await useCase().execute({ filter: {} });
    expect(month.toString()).toBe('2026-11');
    expect(streets.map(({ street, criticalRank }) => [street, criticalRank])).toEqual([
      ['Rua B', 1],
      ['Rua A', 2],
      ['Rua C', 3],
    ]);
  });

  it('keeps the position in the whole cut when searching, and stops at top', async () => {
    const found = await useCase().execute({ filter: {}, search: 'rua c' });
    expect(found.streets.map(({ criticalRank }) => criticalRank)).toEqual([3]);
    const top = await useCase().execute({ filter: {}, top: 2 });
    expect(top.streets.map(({ street }) => street)).toEqual(['Rua B', 'Rua A']);
  });

  it('refuses a month without data, a city without data and a cut above the ceiling', async () => {
    await expect(
      useCase().execute({ month: ReferenceMonth.parse('2026-09'), filter: {} }),
    ).rejects.toBeInstanceOf(ReferenceMonthNotAvailableError);
    await expect(
      useCase({ segments: [], divisions: [] }).execute({ filter: {} }),
    ).rejects.toBeInstanceOf(NoPavementDataError);
    await expect(useCase(undefined, 2).execute({ filter: {} })).rejects.toBeInstanceOf(
      TooManyStreetRowsError,
    );
  });
});
