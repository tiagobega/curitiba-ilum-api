import { createHash } from 'node:crypto';
import { z } from 'zod';
import { buildHttpApplication } from '../../../src/apps/api/app.js';
import { AUTHENTICATED } from '../../../src/apps/api/authorization.js';
import { defineRoute } from '../../../src/apps/api/http-route.js';
import { registerHttpRoutes } from '../../../src/apps/api/register-routes.js';
import type { AuthenticationVerifier } from '../../../src/core/contracts/authentication-verifier.js';
import { DocsBasicAuthenticationVerifier } from '../../../src/infrastructure/auth/docs/verifier.js';
import { ConsoleLogger } from '../../../src/infrastructure/observability/console-logger.js';
import { ReadinessService } from '../../../src/infrastructure/observability/readiness.js';
import { testEnvironment } from '../../support/test-environment.js';

const operational = {
  readiness: new ReadinessService(),
  shutdown: () => Promise.resolve(),
  logger: new ConsoleLogger('test'),
};
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const basic = (user: string, password: string) =>
  `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
// A credencial das rotas aceita qualquer coisa: se ela abrisse o /docs, o teste veria.
const routeAuthentication: AuthenticationVerifier = {
  verify: () => Promise.resolve({ subject: 'route-user', groups: [], scopes: new Set<string>() }),
};

async function application(stage: string, withDocsLogin: boolean) {
  const app = await buildHttpApplication({
    ...operational,
    environment: testEnvironment({ STAGE: stage }),
    authentication: routeAuthentication,
    ...(withDocsLogin
      ? { docsAuthentication: new DocsBasicAuthenticationVerifier('docs', [sha256('s3nha')]) }
      : {}),
  });
  registerHttpRoutes(app, [
    defineRoute({
      name: 'test.private',
      method: 'GET',
      path: '/v1/private',
      authorization: AUTHENTICATED,
      schema: { response: { 200: z.object({ ok: z.boolean() }) } },
      handle: () => Promise.resolve({ status: 200, body: { ok: true } }),
    }),
  ]);
  return app;
}

/** Issue #79 e ADR 0037 da factory: o /docs publicado pede o login proprio, e so ele. */
describe('API documentation access', () => {
  it('stays open outside published stages', async () => {
    const app = await application('DEV', false);

    expect((await app.inject({ method: 'GET', url: '/docs/json' })).statusCode).toBe(200);
    await app.close();
  });

  it.each(['PROD', 'HOMOLOG'])(
    'is denied in %s when the docs login is not configured',
    async (stage) => {
      const app = await application(stage, false);

      const response = await app.inject({ method: 'GET', url: '/docs' });

      expect(response.statusCode).toBe(403);
      expect(response.headers['www-authenticate']).toBeUndefined();
      await app.close();
    },
  );

  it('asks the browser for the docs login instead of failing with 500', async () => {
    const app = await application('PROD', true);

    const response = await app.inject({ method: 'GET', url: '/docs' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Basic realm="docs", charset="UTF-8"');
    expect(response.json()).toMatchObject({ code: 'DOCS_AUTHENTICATION_REQUIRED' });
    await app.close();
  });

  it('opens with the docs login and not with the route credential', async () => {
    const app = await application('PROD', true);

    const withDocsLogin = await app.inject({
      method: 'GET',
      url: '/docs/json',
      headers: { authorization: basic('docs', 's3nha') },
    });
    const withRouteCredential = await app.inject({
      method: 'GET',
      url: '/docs/json',
      headers: { authorization: 'Bearer route-token', 'x-api-key': 'route-key' },
    });
    const withWrongPassword = await app.inject({
      method: 'GET',
      url: '/docs/json',
      headers: { authorization: basic('docs', 'errada') },
    });

    expect(withDocsLogin.statusCode).toBe(200);
    expect(withRouteCredential.statusCode).toBe(401);
    expect(withWrongPassword.statusCode).toBe(401);
    await app.close();
  });

  it('keeps WWW-Authenticate off the routes, where it would pop a login over the client', async () => {
    const app = await buildHttpApplication({
      ...operational,
      environment: testEnvironment({ STAGE: 'PROD' }),
      authentication: { verify: () => Promise.reject(new Error('no credential')) },
    });
    registerHttpRoutes(app, [
      defineRoute({
        name: 'test.private',
        method: 'GET',
        path: '/v1/private',
        authorization: AUTHENTICATED,
        schema: { response: { 200: z.object({ ok: z.boolean() }) } },
        handle: () => Promise.resolve({ status: 200, body: { ok: true } }),
      }),
    ]);

    const response = await app.inject({ method: 'GET', url: '/v1/private' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBeUndefined();
    await app.close();
  });
});
