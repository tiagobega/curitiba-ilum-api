import { ValidationError } from '../../../../../src/core/errors/application-error.js';
import { UnknownDivisionError } from '../../../../../src/modules/pavement/domain/errors/pavement.errors.js';
import {
  assertValidFilter,
  NO_FILTER,
  normalizeDivisionName,
  resolveFilterByName,
} from '../../../../../src/modules/pavement/domain/value-objects/quality-filter.vo.js';
import { FIXTURE_DIVISIONS } from '../../pavement-fixture.js';

const divisions = {
  administrative: FIXTURE_DIVISIONS.filter(({ system }) => system === 'administrative'),
  regional: FIXTURE_DIVISIONS.filter(({ system }) => system === 'regional'),
};

describe('assertValidFilter', () => {
  it('accepts an open or a coherent street length range', () => {
    expect(assertValidFilter(NO_FILTER)).toBe(NO_FILTER);
    const range = { ...NO_FILTER, streetLengthMin: 100, streetLengthMax: 100 };
    expect(assertValidFilter(range)).toBe(range);
  });

  it('refuses a minimum above the maximum', () => {
    expect(() =>
      assertValidFilter({ ...NO_FILTER, streetLengthMin: 500, streetLengthMax: 100 }),
    ).toThrow(ValidationError);
  });
});

describe('resolveFilterByName', () => {
  it('compares names without case, accents or repeated spaces', () => {
    expect(normalizeDivisionName('  Água   Verde ')).toBe('AGUA VERDE');
  });

  it('turns names into the ids of the matching divisions, per system', () => {
    expect(
      resolveFilterByName(
        { administrativeDivision: 'BOM RETIRO', regionalDivision: 'matriz', street: 'Rua A' },
        divisions,
      ),
    ).toEqual({
      administrativeDivisionIds: [11],
      regionalDivisionIds: [20],
      street: 'Rua A',
    });
  });

  it('leaves a system without a name unfiltered and keeps the street length', () => {
    expect(resolveFilterByName({ streetLengthMin: 1, streetLengthMax: 9 }, divisions)).toEqual({
      ...NO_FILTER,
      streetLengthMin: 1,
      streetLengthMax: 9,
    });
  });

  it('refuses a name from the other system', () => {
    expect(() => resolveFilterByName({ regionalDivision: 'Centro' }, divisions)).toThrow(
      UnknownDivisionError,
    );
  });
});
