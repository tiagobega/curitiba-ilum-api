import {
  isRepeatedMeasurement,
  type SegmentPiece,
} from '../../../../../src/modules/pavement/domain/entities/segment-piece.entity.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const piece = (measuredOn: string | null): SegmentPiece => ({
  segmentId: '1-1',
  osmId: 1,
  street: 'Rua A',
  administrativeDivision: null,
  regionalDivision: null,
  band: 'good',
  meters: 100,
  streetMeters: 100,
  month: ReferenceMonth.parse('2026-11'),
  measuredOn,
});

describe('isRepeatedMeasurement', () => {
  it('is repeated when the measurement is from an earlier month (RN-05)', () => {
    expect(isRepeatedMeasurement(piece('2026-08-01'))).toBe(true);
    expect(isRepeatedMeasurement(piece('2026-10-31'))).toBe(true);
  });

  it('is not repeated when measured within the month, or without a measurement date', () => {
    expect(isRepeatedMeasurement(piece('2026-11-01'))).toBe(false);
    expect(isRepeatedMeasurement(piece('2026-11-20'))).toBe(false);
    expect(isRepeatedMeasurement(piece(null))).toBe(false);
  });
});
