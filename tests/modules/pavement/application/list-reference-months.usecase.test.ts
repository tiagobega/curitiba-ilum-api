import { PavementQualityRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { ListReferenceMonthsUseCase } from '../../../../src/modules/pavement/application/list-reference-months.usecase.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

describe('ListReferenceMonthsUseCase', () => {
  const listAt = (iso: string, data = fixtureMemoryData()) =>
    new ListReferenceMonthsUseCase(new PavementQualityRepositoryMemory(data), {
      now: () => new Date(iso),
    }).execute();

  it('lists months newest first and picks the default month (RN-04)', async () => {
    const before = await listAt('2026-12-02T12:00:00-03:00');
    expect(before.months.map(String)).toEqual(['2026-11', '2026-10', '2026-08']);
    expect(before.defaultMonth?.toString()).toBe('2026-10');

    const after = await listAt('2026-12-03T12:00:00-03:00');
    expect(after.defaultMonth?.toString()).toBe('2026-11');
  });

  it('has no default month without data', async () => {
    const output = await listAt('2026-12-21T12:00:00Z', { segments: [], divisions: [] });
    expect(output.months).toEqual([]);
    expect(output.defaultMonth).toBeNull();
  });
});
