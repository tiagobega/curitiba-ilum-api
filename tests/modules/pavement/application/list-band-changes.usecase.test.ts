import {
  PavementQualityRepositoryMemory,
  type MemoryPavementData,
} from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListBandChangesUseCase } from '../../../../src/modules/pavement/application/list-band-changes.usecase.js';
import {
  TooManyStreetRowsError,
  UnknownDivisionError,
} from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const useCase = (data: MemoryPavementData = fixtureMemoryData(), maxRows = 100) =>
  new ListBandChangesUseCase(new PavementQualityRepositoryMemory(data), clock, maxRows);

describe('ListBandChangesUseCase', () => {
  it('compares with the month right before', async () => {
    const output = await useCase().execute({ filter: { administrativeDivision: 'centro' } });
    expect(output.previousMonth?.toString()).toBe('2026-10');
    expect(output).toMatchObject({ comparableMeters: 140, worsenedMeters: 0, improvedMeters: 40 });
    expect(output.changes).toEqual([
      { direction: 'improved', street: 'Rua A', from: 'poor', to: 'good', meters: 40 },
    ]);
  });

  it('has nothing to compare when the previous month has no data', async () => {
    const output = await useCase().execute({ month: ReferenceMonth.parse('2026-10'), filter: {} });
    expect(output).toMatchObject({
      previousMonth: null,
      comparableMeters: null,
      worsenedMeters: null,
      improvedMeters: null,
      changes: [],
    });
  });

  it('refuses an unknown division and a cut above the ceiling', async () => {
    await expect(
      useCase().execute({ filter: { regionalDivision: 'Nenhuma' } }),
    ).rejects.toBeInstanceOf(UnknownDivisionError);
    await expect(useCase(undefined, 2).execute({ filter: {} })).rejects.toBeInstanceOf(
      TooManyStreetRowsError,
    );
  });
});
