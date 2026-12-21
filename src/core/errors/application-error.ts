/**
 * A hierarquia de erros da aplicacao.
 *
 * O erro diz o que deu errado em vocabulario de negocio e nunca carrega status HTTP: o mesmo erro e
 * lancado por um caso de uso que a api, o worker e o job chamam, e cada servico traduz a categoria
 * para o proprio canal (status HTTP, retry ou DLQ, codigo de saida). Ver ADR 0019 da factory.
 *
 * Erro de modulo estende uma das categorias abaixo e pode trocar o `code` por um mais especifico:
 *
 *   export class OsAlreadyIngestedError extends ConflictError {
 *     override readonly code = 'OS_ALREADY_INGESTED';
 *   }
 */
export abstract class ApplicationError extends Error {
  abstract readonly code: string;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Entrada que viola uma regra de negocio. Repetir nao adianta. */
export class ValidationError extends ApplicationError {
  readonly code: string = 'VALIDATION_ERROR';
}

/** O recurso pedido nao existe. */
export class NotFoundError extends ApplicationError {
  readonly code: string = 'NOT_FOUND';
}

/** O estado atual nao permite a operacao: duplicidade, transicao invalida, versao antiga. */
export class ConflictError extends ApplicationError {
  readonly code: string = 'CONFLICT';
}

/** Quem chama nao se identificou. */
export class UnauthorizedError extends ApplicationError {
  readonly code: string = 'UNAUTHORIZED';
}

/** Quem chama se identificou e nao pode fazer isto. */
export class ForbiddenError extends ApplicationError {
  readonly code: string = 'FORBIDDEN';
}

/** Limite de uso atingido. Repetir depois pode funcionar. */
export class TooManyRequestsError extends ApplicationError {
  readonly code: string = 'TOO_MANY_REQUESTS';
}

/** Uma dependencia (banco, fila, API externa) falhou de forma transitoria. Repetir pode funcionar. */
export class DependencyUnavailableError extends ApplicationError {
  readonly code: string = 'DEPENDENCY_UNAVAILABLE';
}

/** Categoria que vale repetir: a falha e do momento, nao da entrada. */
export function isTransient(error: unknown): boolean {
  return error instanceof DependencyUnavailableError || error instanceof TooManyRequestsError;
}
