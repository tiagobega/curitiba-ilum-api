import {
  PavementQualityRepositoryMemory,
  type MemoryPavementData,
} from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListDivisionChangesUseCase } from '../../../../src/modules/pavement/application/list-division-changes.usecase.js';
import { UnknownDivisionLevelError } from '../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import { ReferenceMonth } from '../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const useCase = (data: MemoryPavementData = fixtureMemoryData()) =>
  new ListDivisionChangesUseCase(new PavementQualityRepositoryMemory(data), clock);

describe('ListDivisionChangesUseCase', () => {
  it('lists each division from the biggest improvement to the biggest worsening', async () => {
    const { changes } = await useCase().execute({ system: 'administrative', filter: {} });
    expect(
      changes.map((item) => [
        item.division.name,
        item.parentName,
        item.evaluatedMeters,
        Math.round(item.changePp ?? 0),
        item.assessment,
      ]),
    ).toEqual([
      ['Bom Retiro', 'Cidade', 110, -55, 'improved'],
      ['Centro', 'Cidade', 140, -29, 'improved'],
    ]);
  });

  it('answers another level and the regional system', async () => {
    const city = await useCase().execute({ system: 'administrative', level: 1, filter: {} });
    expect(city.changes.map(({ division }) => division.name)).toEqual(['Cidade']);
    const regional = await useCase().execute({ system: 'regional', filter: {} });
    expect(regional.changes.map(({ division, assessment }) => [division.name, assessment])).toEqual(
      [
        ['Matriz', 'improved'],
        ['Boa Vista', 'unchanged'],
      ],
    );
  });

  it('has no change without a previous month, and no rows without divisions', async () => {
    const october = await useCase().execute({
      system: 'regional',
      month: ReferenceMonth.parse('2026-10'),
      filter: {},
    });
    expect(october.previousMonth).toBeNull();
    expect(october.changes.map(({ changePp, assessment }) => [changePp, assessment])).toEqual([
      [null, null],
      [null, null],
    ]);
    const none = useCase({ ...fixtureMemoryData(), divisions: [] });
    expect((await none.execute({ system: 'regional', filter: {} })).changes).toEqual([]);
  });

  it('refuses a level the system does not have', async () => {
    await expect(
      useCase().execute({ system: 'regional', level: 9, filter: {} }),
    ).rejects.toBeInstanceOf(UnknownDivisionLevelError);
  });
});
