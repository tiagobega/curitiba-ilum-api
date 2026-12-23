import { testEnvironment } from '../../support/test-environment.js';

const READ_ONLY = '?options=-c%20default_transaction_read_only%3Don';

describe('database URLs', () => {
  it('accepts the service without the source database: only the job needs it', () => {
    expect(testEnvironment().SOURCE_DATABASE_URL).toBeUndefined();
  });

  it('requires the source session to be read-only', () => {
    const url = 'postgresql://reader@origin/geodata';
    expect(testEnvironment({ SOURCE_DATABASE_URL: url + READ_ONLY }).SOURCE_DATABASE_URL).toBe(
      url + READ_ONLY,
    );
    expect(() => testEnvironment({ SOURCE_DATABASE_URL: url })).toThrow(/read_only/);
  });

  it('refuses the old setup, with the source in DATABASE_URL', () => {
    expect(() =>
      testEnvironment({ DATABASE_URL: `postgresql://reader@origin/geodata${READ_ONLY}` }),
    ).toThrow(/SOURCE_DATABASE_URL/);
  });
});
