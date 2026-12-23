import {
  monthsToLoad,
  sameExtent,
} from '../../../../../src/modules/pavement/domain/value-objects/month-version.vo.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const version = (month: string, fingerprint: string) => ({
  month: ReferenceMonth.parse(month),
  fingerprint,
});

describe('monthsToLoad', () => {
  it('picks new and changed months, the most recent first', () => {
    const source = [version('2026-09', 'a'), version('2026-10', 'b2'), version('2026-11', 'c')];
    const loaded = [version('2026-09', 'a'), version('2026-10', 'b1')];
    expect(monthsToLoad(source, loaded).map(({ month }) => month.toString())).toEqual([
      '2026-11',
      '2026-10',
    ]);
  });
});

describe('sameExtent', () => {
  it('tolerates only floating point noise', () => {
    expect(sameExtent(1000, 1000.4)).toBe(true);
    expect(sameExtent(1000, 990)).toBe(false);
  });
});
