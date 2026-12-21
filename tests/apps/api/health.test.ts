import { z } from 'zod';
import { buildHttpApplication } from '../../../src/apps/api/app.js';
import { defineRoute } from '../../../src/apps/api/http-route.js';
import { registerHttpRoutes } from '../../../src/apps/api/register-routes.js';
import {
  ConflictError,
  DependencyUnavailableError,
  NotFoundError,
  ValidationError,
} from '../../../src/core/errors/application-error.js';
import { AUTHENTICATED, PUBLIC } from '../../../src/apps/api/authorization.js';
import { ConsoleLogger } from '../../../src/infrastructure/observability/console-logger.js';
import { ReadinessService } from '../../../src/infrastructure/observability/readiness.js';
import { testEnvironment } from '../../support/test-environment.js';

const operationalDependencies = {
  readiness: new ReadinessService(),
  shutdown: () => Promise.resolve(),
  logger: new ConsoleLogger('test'),
};

describe('api service', () => {
  it('reports liveness without consulting external dependencies', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      environment: testEnvironment(),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'request-123' },
    });
    const readiness = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', stage: 'TEST' });
    expect(response.headers['x-request-id']).toBe('request-123');
    expect(readiness.statusCode).toBe(200);
    expect(readiness.json()).toEqual({ status: 'ready', stage: 'TEST', checks: [] });
    await app.close();
  });

  it('rate limits the real client behind a listed proxy and never trusts anyone else', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      environment: testEnvironment({ RATE_LIMIT_MAX: '1', TRUST_PROXY: '10.0.0.1' }),
    });
    const viaProxy = (client: string) =>
      app.inject({
        method: 'GET',
        url: '/health/live',
        remoteAddress: '10.0.0.1',
        headers: { 'x-forwarded-for': client },
      });
    const direct = (spoofed: string) =>
      app.inject({
        method: 'GET',
        url: '/health/live',
        remoteAddress: '198.51.100.9',
        headers: { 'x-forwarded-for': spoofed },
      });

    // Atras do proxy listado, cada cliente tem o proprio balde.
    expect((await viaProxy('203.0.113.1')).statusCode).toBe(200);
    expect((await viaProxy('203.0.113.2')).statusCode).toBe(200);
    const limited = await viaProxy('203.0.113.1');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      request_id: limited.headers['x-request-id'],
    });

    // Fora da lista, o X-Forwarded-For e ignorado: trocar o header nao abre um balde novo.
    expect((await direct('192.0.2.1')).statusCode).toBe(200);
    expect((await direct('192.0.2.2')).statusCode).toBe(429);
    await app.close();
  });

  it('applies a route rate limit in place of the global one', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      environment: testEnvironment({ RATE_LIMIT_MAX: '3' }),
    });
    const ok = (name: string, path: string, rateLimit?: { max: number; windowMs: number }) =>
      defineRoute({
        name,
        method: 'POST',
        path,
        authorization: PUBLIC,
        ...(rateLimit === undefined ? {} : { rateLimit }),
        schema: { response: { 200: z.object({}) } },
        handle: () => Promise.resolve({ status: 200, body: {} }),
      });
    registerHttpRoutes(app, [
      ok('test.limited', '/limited', { max: 1, windowMs: 60_000 }),
      ok('test.global', '/global'),
    ]);
    const call = (path: string) =>
      app.inject({ method: 'POST', url: path, remoteAddress: '203.0.113.7' });
    const status = async (path: string) => (await call(path)).statusCode;

    // A rota com limite proprio corta na segunda chamada do mesmo IP.
    expect(await status('/limited')).toBe(200);
    const limited = await call('/limited');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    // A rota sem limite proprio segue o global (3), num balde separado do da outra.
    expect(await status('/global')).toBe(200);
    expect(await status('/global')).toBe(200);
    expect(await status('/global')).toBe(200);
    expect(await status('/global')).toBe(429);
    await app.close();
  });

  it('reports not ready without leaking probe failure details', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      readiness: new ReadinessService([
        { name: 'database', check: () => Promise.reject(new Error('private database detail')) },
      ]),
      environment: testEnvironment(),
    });

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      status: 'not_ready',
      stage: 'TEST',
      checks: [{ name: 'database', status: 'down' }],
    });
    expect(response.body).not.toContain('private database detail');
    await app.close();
  });

  it('translates each error category in the api, not in the error', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      environment: testEnvironment(),
    });
    const failing = (path: string, error: Error) =>
      defineRoute({
        name: `test.${path}`,
        method: 'GET',
        path: `/${path}`,
        authorization: PUBLIC,
        schema: { response: { 200: z.object({}) } },
        handle: () => Promise.reject(error),
      });
    registerHttpRoutes(app, [
      failing('validation', new ValidationError('invalid')),
      failing('missing', new NotFoundError('missing')),
      failing('conflict', new ConflictError('duplicated')),
      failing('dependency', new DependencyUnavailableError('down')),
      failing('unexpected', new Error('private detail')),
    ]);

    const status = async (path: string) => (await app.inject({ url: `/${path}` })).statusCode;
    expect(await status('validation')).toBe(422);
    expect(await status('missing')).toBe(404);
    expect(await status('conflict')).toBe(409);
    expect(await status('dependency')).toBe(503);
    const unexpected = await app.inject({ url: '/unexpected' });
    expect(unexpected.statusCode).toBe(500);
    expect(unexpected.body).not.toContain('private detail');
    expect(unexpected.json()).toMatchObject({ code: 'INTERNAL_ERROR' });
    await app.close();
  });

  it('validates module routes with their DTOs and answers with snake_case bodies', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      environment: testEnvironment(),
    });
    registerHttpRoutes(app, [
      defineRoute({
        name: 'test.echo',
        method: 'GET',
        path: '/echo/:id',
        authorization: PUBLIC,
        schema: {
          params: z.object({ id: z.coerce.number().int().positive() }),
          response: { 200: z.object({ echoed_id: z.number() }) },
        },
        handle: (request) =>
          Promise.resolve({ status: 200, body: { echoed_id: request.params.id } }),
      }),
    ]);

    const ok = await app.inject({ url: '/echo/7' });
    const invalid = await app.inject({ url: '/echo/abc' });

    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ echoed_id: 7 });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
    await app.close();
  });
  it('answers client errors from the framework as 4xx, never as 500', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      environment: testEnvironment({ MAX_REQUEST_BODY_BYTES: '1024' }),
    });
    registerHttpRoutes(app, [
      defineRoute({
        name: 'test.create',
        method: 'POST',
        path: '/items',
        authorization: PUBLIC,
        schema: {
          body: z.object({ name: z.string() }),
          response: { 201: z.object({ name: z.string() }) },
        },
        handle: (request) => Promise.resolve({ status: 201, body: { name: request.body.name } }),
      }),
    ]);
    const post = (body: string, contentType = 'application/json') =>
      app.inject({ method: 'POST', url: '/items', body, headers: { 'content-type': contentType } });

    const broken = await post('{"name":');
    const empty = await post('');
    const tooLarge = await post(JSON.stringify({ name: 'x'.repeat(2_000) }));
    const unsupported = await post('<name/>', 'application/xml');

    // O parser de JSON do fastify-raw-body marca JSON ilegivel e corpo vazio sem `code`: sem
    // tratamento, os dois caiam no 500.
    expect(broken.statusCode).toBe(400);
    expect(broken.json()).toMatchObject({ code: 'BAD_REQUEST' });
    expect(empty.statusCode).toBe(400);
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    expect(unsupported.statusCode).toBe(415);
    expect(unsupported.json()).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
    await app.close();
  });

  it('requires authentication outside the exact public route set', async () => {
    const app = await buildHttpApplication({
      ...operationalDependencies,
      authentication: {
        verify: () => Promise.reject(new Error('private authentication detail')),
      },
      environment: testEnvironment(),
    });

    app.get('/needs-credential', { config: { authorization: AUTHENTICATED } }, () => ({
      ok: true,
    }));
    // Rota registrada sem declarar autorizacao: ninguem decidiu quem pode chama-la.
    app.get('/undeclared', () => ({ ok: true }));

    const unauthenticated = await app.inject({ method: 'GET', url: '/needs-credential' });
    const undeclared = await app.inject({ method: 'GET', url: '/undeclared' });
    const lookalike = await app.inject({ method: 'GET', url: '/health/live-evil' });

    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticated.json()).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(unauthenticated.body).not.toContain('private authentication detail');
    // Negacao por omissao: esquecer de declarar nao abre a rota, fecha.
    expect(undeclared.statusCode).toBe(403);
    expect(undeclared.json()).toMatchObject({ code: 'FORBIDDEN' });
    // Caminho que apenas se parece com um publico nao herda a liberacao.
    expect(lookalike.statusCode).toBe(403);
    await app.close();
  });
});
