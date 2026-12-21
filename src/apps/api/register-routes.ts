import { errorCodes, type FastifyInstance, type FastifyRequest } from 'fastify';
import { UnauthorizedError } from '../../core/errors/application-error.js';
import { withEntry } from '../../infrastructure/observability/correlation-context.js';
import type { HttpRoute } from './http-route.js';
import { catalogKey } from './openapi.js';
import {
  DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
  hasValidWebhookSignature,
} from './webhook-signature.js';

export interface RouteRegistrationOptions {
  /** Segredo das rotas `signature: 'webhook'`. Sem ele, uma rota assinada impede o boot. */
  readonly webhookSigningSecret?: string;
  /** Idade maxima de uma entrega assinada, em segundos (`WEBHOOK_TOLERANCE_SECONDS`). */
  readonly webhookToleranceSeconds?: number;
  /** Relogio da verificacao; os testes passam um fixo. */
  readonly now?: () => number;
}

export class InvalidWebhookSignatureError extends UnauthorizedError {
  override readonly code = 'INVALID_WEBHOOK_SIGNATURE';
}

function rawBodyOf(request: FastifyRequest): string | Buffer | undefined {
  return (request as FastifyRequest & { rawBody?: string | Buffer }).rawBody;
}

/**
 * Rota assinada so aceita JSON. O fastify-raw-body le o corpo cru no preParsing, e com outro media
 * type (text/plain, por exemplo) o stream chega em texto e ele lanca um TypeError fora da cadeia de
 * erro do Fastify: o request fica pendurado e o erro sobe como excecao nao tratada. Recusar antes,
 * no onRequest, e 415.
 */
function nonJsonError(request: FastifyRequest): Error | undefined {
  const contentType = headerValue(request.headers['content-type']) ?? '';
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mediaType === 'application/json') return undefined;
  return new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE(mediaType === '' ? 'none' : mediaType);
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Pluga as rotas declaradas pelos modulos no Fastify. A rota continua sem conhecer o framework: ela
 * recebe os dados ja validados pelos DTOs e devolve status, corpo e cabecalhos.
 */
export function registerHttpRoutes(
  app: FastifyInstance,
  routes: readonly HttpRoute[],
  options: RouteRegistrationOptions = {},
): void {
  const seen = new Set<string>();
  for (const route of routes) {
    const key = `${route.method} ${route.path}`;
    if (seen.has(key)) throw new Error(`Duplicate HTTP route ${key} (${route.name})`);
    seen.add(key);
    const secret = options.webhookSigningSecret;
    if (route.signature === 'webhook' && secret === undefined) {
      throw new Error(
        `Route ${route.name} requires a webhook signature, but WEBHOOK_SIGNING_SECRET is not set.`,
      );
    }

    app.route({
      method: route.method,
      url: route.path,
      config: {
        authorization: route.authorization,
        ...(route.signature === 'webhook' ? { rawBody: true } : {}),
        ...(route.rateLimit === undefined
          ? {}
          : { rateLimit: { max: route.rateLimit.max, timeWindow: route.rateLimit.windowMs } }),
      },
      ...(route.signature === 'webhook'
        ? {
            onRequest: (
              request: FastifyRequest,
              _reply: unknown,
              done: (error?: Error) => void,
            ) => {
              done(nonJsonError(request));
            },
          }
        : {}),
      schema: {
        ...(route.schema.params === undefined ? {} : { params: route.schema.params }),
        ...(route.schema.query === undefined ? {} : { querystring: route.schema.query }),
        ...(route.schema.body === undefined ? {} : { body: route.schema.body }),
        ...(route.schema.headers === undefined ? {} : { headers: route.schema.headers }),
        response: route.schema.response,
        ...(route.summary === undefined ? {} : { summary: route.summary }),
        ...(route.description === undefined ? {} : { description: route.description }),
        ...(route.tags === undefined ? {} : { tags: [...route.tags] }),
      },
      handler: async (request, reply) => {
        if (route.signature === 'webhook' && secret !== undefined) {
          const raw = rawBodyOf(request);
          const delivery = {
            rawBody: raw ?? '',
            signature: headerValue(request.headers['x-webhook-signature']),
            timestamp: headerValue(request.headers['x-webhook-timestamp']),
          };
          const verification = {
            secret,
            nowMs: (options.now ?? Date.now)(),
            toleranceSeconds: options.webhookToleranceSeconds ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
          };
          if (raw === undefined || !hasValidWebhookSignature(delivery, verification)) {
            throw new InvalidWebhookSignatureError('Invalid webhook signature.');
          }
        }
        const response = await withEntry(route.name, () =>
          route.handle({
            params: request.params,
            query: request.query,
            body: request.body,
            headers: request.headers,
            ...(request.user === undefined ? {} : { principal: request.user }),
            requestId: request.id,
          }),
        );
        for (const [name, value] of Object.entries(response.headers ?? {})) {
          void reply.header(name, value);
        }
        return reply.status(response.status).send(response.body);
      },
    });
    // O que o OpenAPI precisa e o Fastify nao guarda: autorizacao e erros da rota (ADR 0037).
    if (app.hasDecorator('openApiCatalog')) {
      app.openApiCatalog.set(catalogKey(route.method, route.path), {
        authorization: route.authorization,
        hasInput:
          route.schema.params !== undefined ||
          route.schema.query !== undefined ||
          route.schema.body !== undefined ||
          route.schema.headers !== undefined,
        signed: route.signature === 'webhook',
        errors: route.errors ?? {},
      });
    }
  }
}
