import { PavementQualityRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListDivisionsUseCase } from '../../../../src/modules/pavement/application/list-divisions.usecase.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

describe('ListDivisionsUseCase', () => {
  const useCase = new ListDivisionsUseCase(
    new PavementQualityRepositoryMemory(fixtureMemoryData()),
  );

  it('orders from the broadest level to the most detailed, then by name', async () => {
    const divisions = await useCase.execute({ system: 'administrative' });
    expect(divisions.map(({ name }) => name)).toEqual(['Cidade', 'Bom Retiro', 'Centro']);
  });

  it('lists only the requested system', async () => {
    const divisions = await useCase.execute({ system: 'regional' });
    expect(divisions.map(({ name }) => name)).toEqual(['Boa Vista', 'Matriz']);
  });
});
