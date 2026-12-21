import { ValidationError } from '../../../../../src/core/errors/application-error.js';
import {
  defaultReferenceMonth,
  ReferenceMonth,
} from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const months = (...values: string[]) => values.map((value) => ReferenceMonth.parse(value));

describe('ReferenceMonth', () => {
  it('parses YYYY-MM and refuses anything else', () => {
    expect(ReferenceMonth.parse('2026-01').toString()).toBe('2026-01');
    expect(ReferenceMonth.parse('2026-11').firstDay()).toBe('2026-11-01');
    for (const value of ['2026-13', '2026-1', '26-01', '2026-00', '']) {
      expect(() => ReferenceMonth.parse(value)).toThrow(ValidationError);
    }
  });

  it('steps back across the year boundary', () => {
    expect(ReferenceMonth.parse('2026-01').previous().toString()).toBe('2025-12');
    expect(ReferenceMonth.parse('2026-03').previous().toString()).toBe('2026-02');
  });

  it('compares months', () => {
    const december = ReferenceMonth.parse('2025-12');
    const january = ReferenceMonth.parse('2026-01');
    expect(december.compare(january)).toBeLessThan(0);
    expect(january.compare(december)).toBeGreaterThan(0);
    expect(december.equals(ReferenceMonth.parse('2025-12'))).toBe(true);
  });

  it('consolidates a month on the 3rd of the next one, in Sao Paulo time (RN-04)', () => {
    // 1 e 2 de outubro: ainda agosto. De 3 de outubro em diante: setembro.
    expect(String(ReferenceMonth.lastConsolidatedAt(new Date('2026-10-02T12:00:00-03:00')))).toBe(
      '2026-08',
    );
    expect(String(ReferenceMonth.lastConsolidatedAt(new Date('2026-10-03T00:30:00-03:00')))).toBe(
      '2026-09',
    );
    // 3 de outubro 01:00 UTC ainda e 2 de outubro em Sao Paulo.
    expect(String(ReferenceMonth.lastConsolidatedAt(new Date('2026-10-03T01:00:00Z')))).toBe(
      '2026-08',
    );
    expect(String(ReferenceMonth.lastConsolidatedAt(new Date('2027-01-05T12:00:00-03:00')))).toBe(
      '2026-12',
    );
  });
});

describe('defaultReferenceMonth', () => {
  const available = months('2026-09', '2026-11', '2026-10');

  it('is the latest month with data that is already consolidated', () => {
    expect(String(defaultReferenceMonth(available, new Date('2026-12-02T12:00:00-03:00')))).toBe(
      '2026-10',
    );
    expect(String(defaultReferenceMonth(available, new Date('2026-12-03T12:00:00-03:00')))).toBe(
      '2026-11',
    );
  });

  it('skips a consolidated month without data', () => {
    expect(
      String(defaultReferenceMonth(months('2026-06', '2026-08'), new Date('2026-10-10T12:00:00Z'))),
    ).toBe('2026-08');
  });

  it('falls back to the latest month when none is consolidated, and to none without data', () => {
    expect(
      String(defaultReferenceMonth(months('2026-12'), new Date('2026-12-10T12:00:00-03:00'))),
    ).toBe('2026-12');
    expect(defaultReferenceMonth([], new Date())).toBeNull();
  });
});
