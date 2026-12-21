import type { z } from 'zod';
import type { AuthenticatedPrincipal } from '../../core/contracts/authenticated-principal.js';
import type { AuthorizationRule } from './authorization.js';

/**
 * O contrato de uma rota HTTP de modulo (ADR 0019 da factory).
 *
 * O modulo declara caminho, autorizacao, DTOs e o que fazer; o servico api cuida do Fastify,
 * da autenticacao, do rate limit, da traducao de erro e do OpenAPI. A rota nao conhece o framework.
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface HttpRouteSchema {
  readonly params?: z.ZodType;
  readonly query?: z.ZodType;
  readonly body?: z.ZodType;
  readonly headers?: z.ZodType;
  /** Toda resposta declarada, por status. Resposta fora do schema e erro do servidor. */
  readonly response: Readonly<Record<number, z.ZodType>>;
}

type Parsed<T> = T extends z.ZodType ? z.output<T> : undefined;

export interface HttpRequest<Schema extends HttpRouteSchema = HttpRouteSchema> {
  readonly params: Parsed<Schema['params']>;
  readonly query: Parsed<Schema['query']>;
  readonly body: Parsed<Schema['body']>;
  readonly headers: Parsed<Schema['headers']>;
  /** Quem chamou, quando a rota nao e publica. */
  readonly principal?: AuthenticatedPrincipal;
  readonly requestId: string;
}

export interface HttpResponse {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface HttpRoute<Schema extends HttpRouteSchema = HttpRouteSchema> {
  /** `<modulo>.<entrada>`, unico no backend; vai para o log de cada request. */
  readonly name: string;
  readonly method: HttpMethod;
  /** Caminho absoluto, com a versao: `/v1/solicitacoes/:id`. */
  readonly path: string;
  /** Obrigatoria. Rota deliberadamente aberta declara `PUBLIC`. */
  readonly authorization: AuthorizationRule;
  /**
   * `webhook`: a rota so executa com assinatura HMAC valida de `<timestamp>.<corpo cru>`
   * (`x-webhook-signature` e `x-webhook-timestamp`), dentro da janela de aceitacao (ADR 0024).
   * A autorizacao de uma rota assinada costuma ser `PUBLIC`: quem autentica e a assinatura.
   */
  readonly signature?: 'webhook';
  /**
   * Limite proprio da rota, por IP, no lugar do global (`RATE_LIMIT_MAX`). Para a rota publica que
   * escreve: sem credencial, o limite e uma das poucas barreiras. Como o global, vale por instancia.
   */
  readonly rateLimit?: { readonly max: number; readonly windowMs: number };
  /** Uma linha, no imperativo: vira o titulo da operacao no /docs. */
  readonly summary?: string;
  /**
   * O que a rota faz para quem chama: regra de negocio, efeito colateral, quando repetir. O texto de
   * autorizacao e acrescentado sozinho. O teste do OpenAPI reprova rota sem resumo ou descricao.
   */
  readonly description?: string;
  /**
   * Erros proprios da rota, por status, com o que significam aqui (`404: 'Solicitacao nao existe.'`).
   * Os comuns (400, 401, 403, 429, 500) entram sozinhos no OpenAPI, conforme a rota.
   */
  readonly errors?: Readonly<Record<number, string>>;
  readonly tags?: readonly string[];
  readonly schema: Schema;
  /** Valida e traduz: chama um caso de uso e monta a resposta. */
  handle(request: HttpRequest<Schema>): Promise<HttpResponse>;
}

export function defineRoute<Schema extends HttpRouteSchema>(
  route: HttpRoute<Schema>,
): HttpRoute<Schema> {
  return route;
}
