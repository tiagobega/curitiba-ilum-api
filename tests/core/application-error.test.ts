import {
  type ApplicationError,
  ConflictError,
  DependencyUnavailableError,
  ForbiddenError,
  isTransient,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../../src/core/errors/application-error.js';

class OsAlreadyIngestedError extends ConflictError {
  override readonly code = 'OS_ALREADY_INGESTED';
}

describe('ApplicationError', () => {
  it('exposes a stable code and never a transport status', () => {
    const error = new ValidationError('invalid input');

    expect(error.code).toBe('VALIDATION_ERROR');
    expect('statusCode' in error).toBe(false);
  });

  // Tipado: sem isto, o TypeScript infere a tabela pela primeira linha e trata todo erro como NotFoundError.
  it.each<[ApplicationError, string]>([
    [new NotFoundError('missing'), 'NOT_FOUND'],
    [new ConflictError('duplicated'), 'CONFLICT'],
    [new UnauthorizedError('no credential'), 'UNAUTHORIZED'],
    [new ForbiddenError('not allowed'), 'FORBIDDEN'],
    [new TooManyRequestsError('slow down'), 'TOO_MANY_REQUESTS'],
    [new DependencyUnavailableError('database down'), 'DEPENDENCY_UNAVAILABLE'],
  ])('names each category', (error, code) => {
    expect(error.code).toBe(code);
    expect(error.name).toBe(error.constructor.name);
  });

  it('lets a module error narrow the code and keep the category', () => {
    const error = new OsAlreadyIngestedError('OS 1 already ingested');

    expect(error).toBeInstanceOf(ConflictError);
    expect(error.code).toBe('OS_ALREADY_INGESTED');
  });

  it('marks only failures of the moment as transient', () => {
    expect(isTransient(new DependencyUnavailableError('down'))).toBe(true);
    expect(isTransient(new TooManyRequestsError('slow'))).toBe(true);
    expect(isTransient(new ValidationError('bad'))).toBe(false);
    expect(isTransient(new Error('unknown'))).toBe(false);
  });
});
