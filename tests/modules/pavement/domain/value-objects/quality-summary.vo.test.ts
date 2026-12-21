import type { BandExtents } from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';
import { summarizeQuality } from '../../../../../src/modules/pavement/domain/value-objects/quality-summary.vo.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const NOVEMBER = ReferenceMonth.parse('2026-11');
const OCTOBER = ReferenceMonth.parse('2026-10');

function extents(values: Partial<BandExtents>): BandExtents {
  return { excellent: 0, good: 0, fair: 0, poor: 0, very_poor: 0, ...values };
}

describe('summarizeQuality', () => {
  it('shares every band over the evaluated extent of the cut (RN-06)', () => {
    const summary = summarizeQuality(
      { month: NOVEMBER, extents: extents({ good: 100, very_poor: 100 }) },
      null,
    );
    expect(summary.evaluatedMeters).toBe(200);
    expect(summary.bands.good).toEqual({ meters: 100, sharePct: 50, sharePctChangePp: null });
    expect(summary.bands.fair).toEqual({ meters: 0, sharePct: 0, sharePctChangePp: null });
    expect(summary.groups.positive).toEqual({ meters: 100, sharePct: 50, sharePctChangePp: null });
    expect(summary.groups.critical).toEqual({ meters: 100, sharePct: 50, sharePctChangePp: null });
  });

  it('keeps the five bands adding up to 100% and to the evaluated extent (RF-COM-01)', () => {
    const summary = summarizeQuality(
      {
        month: NOVEMBER,
        extents: extents({ excellent: 13, good: 7, fair: 29, poor: 3, very_poor: 1 }),
      },
      null,
    );
    const bands = Object.values(summary.bands);
    expect(bands.reduce((sum, band) => sum + band.meters, 0)).toBe(summary.evaluatedMeters);
    expect(bands.reduce((sum, band) => sum + (band.sharePct ?? 0), 0)).toBeCloseTo(100, 10);
  });

  it('expresses meters change in % and share change in p.p. (RN-07)', () => {
    // Critica: 30% em outubro, 28% em novembro = -2 p.p.
    const summary = summarizeQuality(
      { month: NOVEMBER, extents: extents({ good: 720, very_poor: 280 }) },
      { month: OCTOBER, extents: extents({ good: 560, poor: 240 }) },
    );
    expect(summary.previousMonth?.toString()).toBe('2026-10');
    expect(summary.evaluatedMetersChangePct).toBeCloseTo(25, 10);
    expect(summary.groups.critical.sharePctChangePp).toBeCloseTo(-2, 10);
    expect(summary.groups.positive.sharePctChangePp).toBeCloseTo(2, 10);
    expect(summary.groups.fair.sharePctChangePp).toBe(0);
  });

  it('leaves changes null, never zero, when the previous month has nothing to compare', () => {
    const summary = summarizeQuality(
      { month: NOVEMBER, extents: extents({ good: 100 }) },
      { month: OCTOBER, extents: extents({}) },
    );
    expect(summary.previousMonth?.toString()).toBe('2026-10');
    expect(summary.evaluatedMetersChangePct).toBeNull();
    expect(summary.groups.positive.sharePctChangePp).toBeNull();
  });

  it('has no shares when nothing was evaluated in the cut', () => {
    const summary = summarizeQuality(
      { month: NOVEMBER, extents: extents({}) },
      { month: OCTOBER, extents: extents({ good: 100 }) },
    );
    expect(summary.evaluatedMeters).toBe(0);
    expect(summary.evaluatedMetersChangePct).toBe(-100);
    expect(summary.bands.good.sharePct).toBeNull();
    expect(summary.groups.positive.sharePctChangePp).toBeNull();
  });
});
