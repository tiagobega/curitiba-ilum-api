import { PavementQualityRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListSegmentPiecesUseCase } from '../../../../src/modules/pavement/application/list-segment-pieces.usecase.js';
import {
  NoPavementDataError,
  ReferenceMonthNotAvailableError,
  TooManySegmentsError,
  UnknownDivisionError,
} from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const useCase = (maxPieces = 100, data = fixtureMemoryData()) =>
  new ListSegmentPiecesUseCase(new PavementQualityRepositoryMemory(data), clock, maxPieces);

describe('ListSegmentPiecesUseCase', () => {
  it('lists the pieces of the default month', async () => {
    const output = await useCase().execute({ filter: {} });
    expect(output.month.toString()).toBe('2026-11');
    expect(output.pieces).toHaveLength(4);
    expect(output.pieces.reduce((sum, { meters }) => sum + meters, 0)).toBe(250);
  });

  it('narrows the cut by division name', async () => {
    const output = await useCase().execute({
      month: ReferenceMonth.parse('2026-10'),
      filter: { regionalDivision: 'boa vista' },
    });
    expect(output.pieces.map(({ segmentId, band }) => [segmentId, band])).toEqual([
      ['2-1', 'very_poor'],
    ]);
  });

  it('accepts a cut exactly at the ceiling', async () => {
    await expect(useCase(4).execute({ filter: {} })).resolves.toMatchObject({
      pieces: { length: 4 },
    });
  });

  it('refuses a cut above the ceiling instead of cutting rows', async () => {
    await expect(useCase(3).execute({ filter: {} })).rejects.toBeInstanceOf(TooManySegmentsError);
  });

  it('refuses unknown divisions, months without data and cities without data', async () => {
    await expect(
      useCase().execute({ filter: { administrativeDivision: 'Lugar Nenhum' } }),
    ).rejects.toBeInstanceOf(UnknownDivisionError);
    await expect(
      useCase().execute({ month: ReferenceMonth.parse('2026-09'), filter: {} }),
    ).rejects.toBeInstanceOf(ReferenceMonthNotAvailableError);
    await expect(
      useCase(100, { segments: [], divisions: [] }).execute({ filter: {} }),
    ).rejects.toBeInstanceOf(NoPavementDataError);
  });
});
