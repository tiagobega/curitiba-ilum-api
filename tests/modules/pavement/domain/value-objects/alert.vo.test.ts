import {
  divisionWorseningAlerts,
  sharpWorseningAlerts,
} from '../../../../../src/modules/pavement/domain/value-objects/alert.vo.js';
import type { Division } from '../../../../../src/modules/pavement/domain/entities/division.entity.js';
import type { QualityBand } from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';

const row = (street: string, previousBand: QualityBand, band: QualityBand, meters: number) => ({
  street,
  streetMeters: 1000,
  previousBand,
  band,
  meters,
});

describe('sharpWorseningAlerts', () => {
  it('raises one alert per street, whatever the extent, and ignores one-band drops', () => {
    const alerts = sharpWorseningAlerts([
      row('A', 'good', 'poor', 10),
      row('B', 'excellent', 'fair', 40),
      row('B', 'good', 'very_poor', 60),
      row('C', 'good', 'fair', 900),
      row('D', 'very_poor', 'good', 900),
    ]);
    expect(alerts.map(({ street, meters }) => [street, meters])).toEqual([
      ['B', 100],
      ['A', 10],
    ]);
    expect(alerts[0]?.changes.map(({ to }) => to)).toEqual(['very_poor', 'fair']);
  });
});

describe('divisionWorseningAlerts', () => {
  const division = (name: string): Division => ({
    system: 'regional',
    id: 1,
    name,
    nickname: null,
    level: 1,
    levelName: null,
    parentId: null,
  });
  const trend = (name: string, pcts: readonly (number | null)[], evaluatedMeters = 1000) => ({
    division: division(name),
    parentName: null,
    months: pcts.map((criticalPct) => ({ evaluatedMeters, criticalMeters: 0, criticalPct })),
  });

  it('needs three rises in a row, as the panel shows them, over at least 1 km', () => {
    const alerts = divisionWorseningAlerts([
      trend('Rising', [10, 11, 12, 13.04]),
      trend('Rising faster', [10, 20, 30, 40]),
      trend('Flat on screen', [10, 11, 12.01, 12.04]),
      trend('Dropped once', [10, 12, 11, 13]),
      trend('Too few months', [10, 11, 12]),
      trend('Month without data', [10, null, 12, 13]),
      trend('Too short', [10, 11, 12, 13], 999),
    ]);
    expect(alerts.map((alert) => alert.division)).toEqual(['Rising faster', 'Rising']);
    expect(alerts[1]?.criticalPcts).toEqual([10, 11, 12, 13]);
    expect(alerts[1]?.increasePp).toBe(3);
  });
});
