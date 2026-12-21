import { PavementQualityRepositoryMemory } from '../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { DescribePavementPanelUseCase } from '../../../../src/modules/pavement/application/describe-pavement-panel.usecase.js';
import { fixtureMemoryData } from '../pavement-fixture.js';

describe('DescribePavementPanelUseCase', () => {
  const describePanel = (iso: string, data = fixtureMemoryData()) =>
    new DescribePavementPanelUseCase(new PavementQualityRepositoryMemory(data), {
      now: () => new Date(iso),
    }).execute();

  it('lists months newest first and picks the default month (RN-04)', async () => {
    const panel = await describePanel('2026-12-02T12:00:00-03:00');
    expect(panel.referenceMonths.map(String)).toEqual(['2026-11', '2026-10', '2026-08']);
    expect(panel.defaultMonth?.toString()).toBe('2026-10');
  });

  it('describes bands, division levels and the datasets this city lacks', async () => {
    const panel = await describePanel('2026-12-21T12:00:00-03:00');
    expect(panel.defaultMonth?.toString()).toBe('2026-11');
    expect(panel.bands.map(({ band }) => band)).toEqual([
      'excellent',
      'good',
      'fair',
      'poor',
      'very_poor',
    ]);
    expect(panel.bands[0]?.label).toBe('Ótimo');
    expect(panel.divisionSystems).toEqual([
      {
        system: 'administrative',
        levels: [
          { level: 1, name: 'Município' },
          { level: 2, name: 'Bairro' },
        ],
      },
      { system: 'regional', levels: [{ level: 1, name: 'Regional' }] },
    ]);
    expect(panel.datasets).toEqual({
      fleetTime: false,
      detections: false,
      resurfacing: false,
      roadClass: false,
    });
  });

  it('takes a level name from any division that has one', async () => {
    const data = fixtureMemoryData();
    const panel = await describePanel('2026-12-21T12:00:00Z', {
      ...data,
      divisions: data.divisions.map((division) =>
        division.id === 11 ? { ...division, levelName: null } : division,
      ),
    });
    expect(panel.divisionSystems[0]?.levels).toContainEqual({ level: 2, name: 'Bairro' });
  });

  it('has no default month without data', async () => {
    const panel = await describePanel('2026-12-21T12:00:00Z', { segments: [], divisions: [] });
    expect(panel.referenceMonths).toEqual([]);
    expect(panel.defaultMonth).toBeNull();
  });
});
