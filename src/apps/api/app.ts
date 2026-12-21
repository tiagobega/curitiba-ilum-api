import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { Logger } from '../../core/contracts/logger.js';
import type { Readiness } from '../../core/contracts/readiness.js';
import type { AuthenticationVerifier } from '../../core/contracts/authentication-verifier.js';
import type { AuthenticatedPrincipal } from '../../core/contracts/authenticated-principal.js';
import {
  ApplicationError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../core/errors/application-error.js';
import { ruleOf } from './authorization.js';
import { statusOf } from './error-status.js';
import { API_DESCRIPTION, enrichDocument, type OpenApiCatalog } from './openapi.js';
import { withCorrelationId } from '../../infrastructure/observability/correlation-context.js';
import {
  annotateCorrelation,
  recordRequest,
} from '../../infrastructure/observability/telemetry.js';
import type { Environment } from '../../infrastructure/config/environment.js';
import { registerHealthRoutes } from './routes/health.js';

export interface HttpDependencies {
  authentication?: AuthenticationVerifier;
  /** Login do /docs em HOMOLOG e PROD, separado do das rotas (ADR 0037). Sem ele, o /docs e 403. */
  docsAuthentication?: AuthenticationVerifier | undefined;
  environment: Environment;
  logger: Logger;
  readiness: Readiness;
  shutdown: () => Promise<void>;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthenticatedPrincipal;
  }
}

/**
 * O /docs nao e rota de modulo e nao passa pelo contrato de autorizacao delas. E a unica excecao, e
 * cresce-la e uma decisao visivel em code review.
 *
 * Fora de ambiente publicado ele e aberto. Em HOMOLOG e PROD ele entrega toda a superficie da API,
 * entao exige o login proprio do /docs (ADR 0037): Basic, que o navegador sabe pedir. A credencial
 * das rotas nao abre o /docs, e a do /docs nao abre rota nenhuma.
 */
function isDocumentation(pathname: string): boolean {
  return pathname === '/docs' || pathname.startsWith('/docs/');
}

/** 401 do /docs: so ele leva `WWW-Authenticate`, que nas rotas abriria o login por cima do cliente. */
export class DocsAuthenticationRequiredError extends UnauthorizedError {
  override readonly code = 'DOCS_AUTHENTICATION_REQUIRED';
}

async function authorizeDocumentation(
  authorization: string | undefined,
  dependencies: HttpDependencies,
): Promise<void> {
  const { STAGE } = dependencies.environment;
  if (STAGE !== 'PROD' && STAGE !== 'HOMOLOG') return;
  if (!dependencies.docsAuthentication) {
    // Negado, nunca aberto: sem login configurado, o /docs publicado nao existe para ninguem.
    throw new ForbiddenError('API documentation requires DOCS_USER and DOCS_PASSWORD_SHA256.');
  }
  try {
    await dependencies.docsAuthentication.verify(authorization ? { authorization } : {});
  } catch (error) {
    throw new DocsAuthenticationRequiredError('Authentication required.', { cause: error });
  }
}

/** O codigo publico dos erros que o proprio Fastify lanca sobre a requisicao, por status. */
const FASTIFY_CLIENT_ERROR_CODES: Partial<Record<number, string>> = {
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
};

/**
 * Erro do Fastify sobre a requisicao (corpo acima do limite, media type sem parser, corpo vazio) e do
 * cliente. O parser de JSON do fastify-raw-body, que substitui o do Fastify, marca JSON invalido e
 * corpo vazio com `statusCode` 400 e sem `code`: os dois entram aqui tambem.
 */
function isFastifyClientError(error: unknown): error is Error & { statusCode: number } {
  if (!(error instanceof Error)) return false;
  const { code, statusCode } = error as { code?: unknown; statusCode?: unknown };
  const rejectedByJsonParser =
    code === undefined &&
    statusCode === 400 &&
    (error instanceof SyntaxError || error.message.startsWith('Body cannot be empty'));
  return (
    (rejectedByJsonParser || (typeof code === 'string' && code.startsWith('FST_ERR_CTP_'))) &&
    typeof statusCode === 'number' &&
    statusCode >= 400 &&
    statusCode < 500
  );
}

function trustedProxies(value: string): string[] | false {
  const proxies = value
    .split(',')
    .map((proxy) => proxy.trim())
    .filter((proxy) => proxy !== '');
  return proxies.length > 0 ? proxies : false;
}

export async function buildHttpApplication(
  dependencies: HttpDependencies,
): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: dependencies.environment.MAX_REQUEST_BODY_BYTES,
    requestIdHeader: false,
    // So os proxies listados definem o IP do cliente; sem lista, vale o IP da conexao.
    trustProxy: trustedProxies(dependencies.environment.TRUST_PROXY),
    genReqId: (request) => {
      const incoming = request.headers['x-request-id'];
      if (
        typeof incoming === 'string' &&
        incoming.length <= 128 &&
        /^[A-Za-z0-9._:-]+$/.test(incoming)
      ) {
        return incoming;
      }
      return randomUUID();
    },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Antes de qualquer plugin: cada rota fica com o tratador em vigor quando e registrada. Registrado
  // depois do swagger-ui, o erro do /docs caia no tratador padrao do Fastify, como 500 e sem
  // `WWW-Authenticate`, e o navegador nunca pedia o login (issue #79 da factory).
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApplicationError) {
      const status = statusOf(error);
      if (error instanceof DocsAuthenticationRequiredError) {
        void reply.header('www-authenticate', 'Basic realm="docs", charset="UTF-8"');
      }
      if (status >= 500) {
        dependencies.logger.error('http.request.failed', {
          requestId: request.id,
          errorName: error.name,
          code: error.code,
        });
      }
      return reply.status(status).send({
        code: error.code,
        message: error.message,
        request_id: request.id,
      });
    }

    // Erro de schema (Fastify/Zod) e do cliente, nao do servidor: sobrescrever o handler
    // padrao sem checar isso faria toda falha de validacao virar 500.
    if (error instanceof Error && 'validation' in error && error.validation) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: error.message,
        request_id: request.id,
      });
    }

    // Sem isto, corpo grande demais, media type errado e JSON ilegivel viravam 500, e o cliente
    // repetiria uma requisicao que nunca vai passar.
    if (isFastifyClientError(error)) {
      return reply.status(error.statusCode).send({
        code: FASTIFY_CLIENT_ERROR_CODES[error.statusCode] ?? 'BAD_REQUEST',
        message: error.message,
        request_id: request.id,
      });
    }

    dependencies.logger.error('http.request.failed', {
      requestId: request.id,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    return reply.status(500).send({
      code: 'INTERNAL_ERROR',
      message: 'Unexpected error',
      request_id: request.id,
    });
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  const allowedOrigins = dependencies.environment.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
  // Sem origem configurada, nenhuma origem cruzada e aceita. Um default permissivo aqui seria
  // invisivel ate virar incidente.
  await app.register(cors, { origin: allowedOrigins.length > 0 ? allowedOrigins : false });
  await app.register(rateLimit, {
    max: dependencies.environment.RATE_LIMIT_MAX,
    timeWindow: dependencies.environment.RATE_LIMIT_WINDOW_MS,
    // O limite e por instancia, entao a chave e o chamador, nao a rota. Sem IP (upgrade de
    // WebSocket injetado, socket ja fechado), o chamador cai num balde comum em vez de virar 500.
    keyGenerator: (request) => request.ip || 'unknown',
    // O plugin lanca o que este builder devolve. Um objeto simples caia no handler central como erro
    // desconhecido e virava 500; o erro do core sai como 429 no mesmo corpo de todos os erros.
    errorResponseBuilder: () => new TooManyRequestsError('Rate limit exceeded.'),
  });

  const openApiCatalog: OpenApiCatalog = new Map();
  app.decorate('openApiCatalog', openApiCatalog);
  await app.register(swagger, {
    openapi: {
      info: { title: 'Curitiba Ilum API', version: '0.1.0', description: API_DESCRIPTION },
      // Atras de um proxy que remove um prefixo (ex.: /api), o "try it" do /docs precisa da URL
      // publica; sem ela, chama a raiz do proxy.
      ...(dependencies.environment.OPENAPI_SERVER_URL === undefined
        ? {}
        : { servers: [{ url: dependencies.environment.OPENAPI_SERVER_URL }] }),
    },
    transform: jsonSchemaTransform,
    // O esquema de seguranca e o da autenticacao escolhida: o documento nao oferece credencial que
    // o backend recusa.
    transformObject: (documentObject) =>
      'openapiObject' in documentObject
        ? enrichDocument(documentObject.openapiObject, openApiCatalog, 'basicAuth')
        : documentObject.swaggerObject,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  // Precisa vir antes de qualquer hook que registre log ou publique mensagem: e aqui que a
  // correlacao entra no contexto e passa a ser herdada por tudo que o request iniciar.
  app.addHook('onRequest', (request, _reply, done) => {
    const correlationId = request.id;
    annotateCorrelation(correlationId);
    withCorrelationId(correlationId, done);
  });

  app.addHook('onRequest', async (request) => {
    dependencies.logger.info('http.request.started', {
      requestId: request.id,
      method: request.method,
      path: request.routeOptions.url,
    });
    const pathname = request.url.split('?', 1)[0] ?? request.url;
    if (isDocumentation(pathname) && ruleOf(request) === undefined) {
      await authorizeDocumentation(request.headers.authorization, dependencies);
      return;
    }
    const rule = ruleOf(request);
    if (!rule) {
      // Negacao por omissao: a rota existe mas ninguem decidiu quem pode chama-la.
      throw new ForbiddenError('Route does not declare an authorization rule.');
    }
    if (rule.public) return;
    if (!dependencies.authentication) {
      throw new ForbiddenError(
        'Route requires authorization but this service has no authentication configured.',
      );
    }
    try {
      const authorization = request.headers.authorization;
      const apiKey = request.headers['x-api-key'] as string | undefined;
      request.user = await dependencies.authentication.verify({
        ...(authorization ? { authorization } : {}),
        ...(apiKey ? { apiKey } : {}),
      });
    } catch (error) {
      throw new UnauthorizedError('Authentication required.', { cause: error });
    }
    rule.authorize(request.user);
  });

  app.addHook('onSend', async (request, reply, payload) => {
    void reply.header('x-request-id', request.id);
    return payload;
  });

  app.addHook('onResponse', async (request, reply) => {
    // Rota normalizada, nunca a URL concreta: /pedidos/:id e uma serie, /pedidos/123 seriam milhoes.
    recordRequest(
      request.routeOptions.url ?? 'unmatched',
      request.method,
      reply.statusCode,
      reply.elapsedTime,
    );
    dependencies.logger.info('http.request.completed', {
      requestId: request.id,
      method: request.method,
      path: request.routeOptions.url,
      statusCode: reply.statusCode,
      durationMs: reply.elapsedTime,
    });
  });

  app.addHook('onClose', async () => dependencies.shutdown());

  registerHealthRoutes(app, dependencies.environment.STAGE, dependencies.readiness);
  return app;
}
