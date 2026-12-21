import type { BandExtents } from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';
import { qualityIndicators } from '../../../../../src/modules/pavement/domain/value-objects/quality-indicator.vo.js';
import { summarizeQuality } from '../../../../../src/modules/pavement/domain/value-objects/quality-summary.vo.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const NOVEMBER = ReferenceMonth.parse('2026-11');
const OCTOBER = ReferenceMonth.parse('2026-10');
const extents = (values: Partial<BandExtents>): BandExtents => ({
  excellent: 0,
  good: 0,
  fair: 0,
  poor: 0,
  very_poor: 0,
  ...values,
});

describe('qualityIndicators', () => {
  it('lists the summary cards in order, with units', () => {
    const rows = qualityIndicators(
      summarizeQuality(
        { month: NOVEMBER, extents: extents({ good: 50, fair: 25, poor: 25 }) },
        null,
      ),
    );
    expect(
      rows.map(({ indicator, value, unit, meters }) => [indicator, value, unit, meters]),
    ).toEqual([
      ['evaluated_meters', 100, 'm', 100],
      ['positive_share', 50, '%', 50],
      ['fair_share', 25, '%', 25],
      ['critical_share', 25, '%', 25],
    ]);
    expect(rows.every(({ change, assessment }) => change === null && assessment === null)).toBe(
      true,
    );
  });

  it('reads a rise in the critical share as worse and in the positive share as better', () => {
    // Outubro: 30% critica. Novembro: 28% critica (-2 p.p.), positiva de 70% para 72%.
    const rows = qualityIndicators(
      summarizeQuality(
        { month: NOVEMBER, extents: extents({ good: 72, poor: 28 }) },
        { month: OCTOBER, extents: extents({ good: 70, poor: 30 }) },
      ),
    );
    const byKey = Object.fromEntries(rows.map((row) => [row.indicator, row]));
    expect(byKey.critical_share).toMatchObject({ changeUnit: 'p.p.', assessment: 'improved' });
    expect(byKey.critical_share?.change).toBeCloseTo(-2, 10);
    expect(byKey.positive_share?.assessment).toBe('improved');
    expect(byKey.fair_share?.assessment).toBe('neutral');
    expect(byKey.evaluated_meters).toMatchObject({
      change: 0,
      changeUnit: '%',
      assessment: 'neutral',
    });
  });

  it('calls worse a rise in the critical share', () => {
    const rows = qualityIndicators(
      summarizeQuality(
        { month: NOVEMBER, extents: extents({ good: 60, poor: 40 }) },
        { month: OCTOBER, extents: extents({ good: 70, poor: 30 }) },
      ),
    );
    expect(rows.find(({ indicator }) => indicator === 'critical_share')?.assessment).toBe(
      'worsened',
    );
    expect(rows.find(({ indicator }) => indicator === 'positive_share')?.assessment).toBe(
      'worsened',
    );
  });

  it('calls unchanged what shows as 0.0 p.p.', () => {
    // 1/3 contra 333/1000: diferenca de 0,03 p.p., exibida como 0,0.
    const rows = qualityIndicators(
      summarizeQuality(
        { month: NOVEMBER, extents: extents({ good: 2, poor: 1 }) },
        { month: OCTOBER, extents: extents({ good: 667, poor: 333 }) },
      ),
    );
    expect(rows.find(({ indicator }) => indicator === 'critical_share')?.assessment).toBe(
      'unchanged',
    );
  });
});
