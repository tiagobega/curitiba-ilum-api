import { PavementQualityRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListDivisionExtentsUseCase } from '../../../../src/modules/pavement/application/list-division-extents.usecase.js';
import {
  ReferenceMonthNotAvailableError,
  TooManyExtentRowsError,
  UnknownDivisionError,
} from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const useCase = (maxRows = 100) =>
  new ListDivisionExtentsUseCase(new PavementQualityRepositoryMemory(fixtureMemoryData()), maxRows);

describe('ListDivisionExtentsUseCase', () => {
  it('lists every month by default: the whole history', async () => {
    const rows = await useCase().execute({ filter: {} });
    expect([...new Set(rows.map(({ month }) => month.toString()))]).toEqual([
      '2026-08',
      '2026-10',
      '2026-11',
    ]);
  });

  it('narrows to one month and to divisions by name', async () => {
    const rows = await useCase().execute({
      month: ReferenceMonth.parse('2026-10'),
      filter: { administrativeDivision: 'centro' },
    });
    expect(rows.map(({ band, meters }) => [band, meters])).toEqual([
      ['poor', 40],
      ['very_poor', 100],
    ]);
  });

  it('accepts a cut at the ceiling and refuses one above it', async () => {
    await expect(useCase(10).execute({ filter: {} })).resolves.toHaveLength(10);
    await expect(useCase(9).execute({ filter: {} })).rejects.toBeInstanceOf(TooManyExtentRowsError);
  });

  it('refuses unknown months and divisions', async () => {
    await expect(
      useCase().execute({ month: ReferenceMonth.parse('2026-09'), filter: {} }),
    ).rejects.toBeInstanceOf(ReferenceMonthNotAvailableError);
    await expect(
      useCase().execute({ filter: { regionalDivision: 'Nenhuma' } }),
    ).rejects.toBeInstanceOf(UnknownDivisionError);
  });
});
