import { UnknownDivisionLevelError } from '../../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import {
  divisionTrends,
  resolveDivisionLevel,
} from '../../../../../src/modules/pavement/domain/value-objects/division-trend.vo.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';
import { FIXTURE_DIVISIONS } from '../../pavement-fixture.js';

const administrative = FIXTURE_DIVISIONS.filter(({ system }) => system === 'administrative');
const month = ReferenceMonth.parse('2026-11');

describe('resolveDivisionLevel', () => {
  it('defaults to the highest level that compares more than one division', () => {
    expect(resolveDivisionLevel('administrative', administrative, undefined)).toBe(2);
    expect(resolveDivisionLevel('administrative', administrative.slice(0, 1), undefined)).toBe(1);
    expect(resolveDivisionLevel('administrative', [], undefined)).toBeNull();
  });

  it('refuses a level the city does not have', () => {
    expect(resolveDivisionLevel('administrative', administrative, 1)).toBe(1);
    expect(() => resolveDivisionLevel('administrative', administrative, 7)).toThrow(
      UnknownDivisionLevelError,
    );
  });
});

describe('divisionTrends', () => {
  const extents = [
    { month, divisionId: 11, band: 'poor' as const, meters: 30 },
    { month, divisionId: 12, band: 'good' as const, meters: 70 },
    { month, divisionId: null, band: 'poor' as const, meters: 500 },
  ];

  it('rolls the stretches up to the ancestor at the level', () => {
    const [city, ...rest] = divisionTrends(extents, administrative, 1, [month]);
    expect(rest).toEqual([]);
    expect(city?.division.name).toBe('Cidade');
    expect(city?.months).toEqual([{ evaluatedMeters: 100, criticalMeters: 30, criticalPct: 30 }]);
  });

  it('answers zero extent and no share for a month without data, and ignores other months', () => {
    const trends = divisionTrends(extents, administrative, 2, [month.previous()]);
    expect(trends).toEqual([]);
    const [first] = divisionTrends(extents, administrative, 2, [month.previous(), month]);
    expect(first).toMatchObject({ parentName: 'Cidade' });
    expect(first?.months[0]).toEqual({ evaluatedMeters: 0, criticalMeters: 0, criticalPct: null });
  });

  it('survives a cycle in the hierarchy', () => {
    const loop = administrative.map((item) => (item.id === 10 ? { ...item, parentId: 11 } : item));
    expect(divisionTrends(extents, loop, 9, [month])).toEqual([]);
  });
});
