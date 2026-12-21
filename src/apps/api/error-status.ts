import {
  ConflictError,
  DependencyUnavailableError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
  type ApplicationError,
} from '../../core/errors/application-error.js';

/**
 * A traducao de erro para HTTP mora no servico api, nao no erro (ADR 0019). O mesmo erro, lancado
 * pelo mesmo caso de uso, vira status aqui, retry ou DLQ no worker e codigo de saida no job.
 */
const STATUS_BY_CATEGORY: readonly (readonly [abstract new (...args: never[]) => Error, number])[] =
  [
    [ValidationError, 422],
    [NotFoundError, 404],
    [ConflictError, 409],
    [UnauthorizedError, 401],
    [ForbiddenError, 403],
    [TooManyRequestsError, 429],
    [DependencyUnavailableError, 503],
  ];

/** O status de um erro da aplicacao. Erro de modulo fora das categorias vira 500. */
export function statusOf(error: ApplicationError): number {
  for (const [category, status] of STATUS_BY_CATEGORY) {
    if (error instanceof category) return status;
  }
  return 500;
}
