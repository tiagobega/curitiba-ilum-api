import { ValidationError } from '../../../../../src/core/errors/application-error.js';
import {
  assertValidFilter,
  NO_FILTER,
} from '../../../../../src/modules/pavement/domain/value-objects/quality-filter.vo.js';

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
