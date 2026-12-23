import { summarizeBandChanges } from '../../../../../src/modules/pavement/domain/value-objects/band-change.vo.js';
import type { QualityBand } from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';

const row = (
  street: string,
  previousBand: QualityBand | null,
  band: QualityBand,
  meters: number,
) => ({
  street,
  streetMeters: 1000,
  previousBand,
  band,
  meters,
});

describe('summarizeBandChanges', () => {
  it('counts only jumps of two bands or more, over the extent with a band in both months', () => {
    const summary = summarizeBandChanges([
      row('A', 'good', 'fair', 100),
      row('A', 'good', 'poor', 200),
      row('B', 'excellent', 'very_poor', 300),
      row('C', 'very_poor', 'fair', 100),
      row('D', 'good', 'good', 300),
      row('E', null, 'very_poor', 5000),
    ]);
    expect(summary).toEqual({
      comparableMeters: 1000,
      worsenedMeters: 500,
      worsenedPct: 50,
      improvedMeters: 100,
      improvedPct: 10,
      changes: [
        { direction: 'worsened', street: 'B', from: 'excellent', to: 'very_poor', meters: 300 },
        { direction: 'worsened', street: 'A', from: 'good', to: 'poor', meters: 200 },
        { direction: 'improved', street: 'C', from: 'very_poor', to: 'fair', meters: 100 },
      ],
    });
  });

  it('has no percentage without anything to compare', () => {
    expect(summarizeBandChanges([row('E', null, 'poor', 10)])).toMatchObject({
      comparableMeters: 0,
      worsenedPct: null,
      improvedPct: null,
      changes: [],
    });
  });
});
