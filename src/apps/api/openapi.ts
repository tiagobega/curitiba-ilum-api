import type { AuthorizationRule } from './authorization.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** As rotas dos modulos, para o OpenAPI. Preenchido por `registerHttpRoutes`. */
    openApiCatalog: OpenApiCatalog;
  }
}

/**
 * OpenAPI completo a partir das rotas (ADR 0037 da factory).
 *
 * O Fastify ja documenta corpo, parametros e resposta de sucesso. O que falta e o que quem integra
 * precisa para tratar falha: o esquema de seguranca, o texto de autorizacao, as respostas de erro
 * no formato unico e se vale repetir. Os erros nao entram no `schema.response` da rota porque ali
 * eles passariam pela serializacao: entram no documento, depois de montado.
 */

/** O que a documentacao precisa de cada rota alem do que o Fastify ja guarda. */
export interface DocumentedRoute {
  readonly authorization: AuthorizationRule;
  readonly hasInput: boolean;
  readonly signed: boolean;
  readonly errors: Readonly<Record<number, string>>;
}

/** Chave: metodo em minusculas e caminho no formato do OpenAPI (`get /v1/x/{id}`). */
export type OpenApiCatalog = Map<string, DocumentedRoute>;

export type SecurityScheme = 'bearerAuth' | 'basicAuth' | 'apiKey';

export function catalogKey(method: string, path: string): string {
  return `${method.toLowerCase()} ${path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')}`;
}

const SECURITY_SCHEMES: Readonly<Record<SecurityScheme, Record<string, string>>> = {
  bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
  basicAuth: { type: 'http', scheme: 'basic' },
  apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
};

// Texto para quem integra: o que o status quer dizer e se uma nova tentativa muda alguma coisa.
const COMMON_ERRORS = {
  400: 'Requisição fora do schema (corpo, parâmetros ou cabeçalhos). Não repita sem corrigir.',
  401: 'Credencial ausente, expirada ou inválida. Repita só com uma credencial válida.',
  403: 'Credencial válida, sem permissão para esta rota. Uma nova tentativa não muda o resultado.',
  429: 'Limite de requisições excedido. Repita depois do tempo indicado em Retry-After.',
  500: 'Erro inesperado no servidor. Repita só se a operação for idempotente.',
} as const;

const SIGNATURE_ERROR =
  'Assinatura do webhook ausente, inválida ou fora da janela. Não repita a mesma entrega.';

export const API_DESCRIPTION = [
  '## Erros',
  '',
  'Toda resposta de erro tem o mesmo corpo: `code` (estável, é o contrato), `message` (em inglês, ' +
    'para depuração, não é contrato) e `request_id` (informe ao pedir suporte; também vai no ' +
    'cabeçalho `x-request-id`).',
  '',
  '## Quando repetir',
  '',
  '400, 403, 404 e 422 não mudam com uma nova tentativa. 401 pede outra credencial. 429 e 503 ' +
    'podem ser repetidos depois de esperar. 500 só deve ser repetido quando a operação é idempotente.',
  '',
  '## Try it out',
  '',
  'O "Try it out" desta página chama a API de verdade, com a credencial que você informar.',
].join('\n');

const ERROR_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['code', 'message', 'request_id'],
  properties: {
    code: { type: 'string', description: 'Código estável do erro. É o contrato.' },
    message: {
      type: 'string',
      description: 'Descrição em inglês, para depuração. Não é contrato.',
    },
    request_id: { type: 'string', description: 'Identificador da requisição, para suporte.' },
  },
};

export function authorizationText(rule: AuthorizationRule): string {
  if (rule.public) return '**Autorização:** pública, dispensa credencial.';
  if (rule.description === 'authenticated') return '**Autorização:** qualquer credencial válida.';
  return `**Autorização:** credencial válida com ${rule.description}.`;
}

function errorsOf(route: DocumentedRoute): Record<number, string> {
  return {
    ...(route.hasInput ? { 400: COMMON_ERRORS[400] } : {}),
    ...(route.signed ? { 401: SIGNATURE_ERROR } : {}),
    ...(route.authorization.public ? {} : { 401: COMMON_ERRORS[401], 403: COMMON_ERRORS[403] }),
    429: COMMON_ERRORS[429],
    500: COMMON_ERRORS[500],
    ...route.errors,
  };
}

interface Operation {
  description?: string;
  responses?: Record<string, unknown>;
  security?: Record<string, string[]>[];
}

interface Document {
  paths?: Record<string, Record<string, Operation>>;
  components?: Record<string, Record<string, unknown>>;
}

/** Acrescenta ao documento do Fastify o que ele nao sabe das rotas do catalogo. */
export function enrichDocument<T extends object>(
  document: T,
  catalog: OpenApiCatalog,
  scheme: SecurityScheme | undefined,
): T {
  const target = document as Document;
  for (const [path, operations] of Object.entries(target.paths ?? {})) {
    for (const [method, operation] of Object.entries(operations)) {
      const route = catalog.get(`${method} ${path}`);
      if (route === undefined) continue;
      const authorization = authorizationText(route.authorization);
      operation.description =
        operation.description === undefined
          ? authorization
          : `${operation.description}\n\n${authorization}`;
      operation.responses ??= {};
      for (const [status, description] of Object.entries(errorsOf(route))) {
        operation.responses[status] ??= {
          description,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
          },
        };
      }
      if (!route.authorization.public && scheme !== undefined) {
        operation.security = [{ [scheme]: [] }];
      }
    }
  }
  target.components = {
    ...target.components,
    schemas: { ...target.components?.schemas, ErrorResponse: ERROR_RESPONSE_SCHEMA },
    ...(scheme === undefined
      ? {}
      : {
          securitySchemes: {
            ...target.components?.securitySchemes,
            [scheme]: SECURITY_SCHEMES[scheme],
          },
        }),
  };
  return document;
}
