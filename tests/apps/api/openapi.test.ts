import { readFileSync } from 'node:fs';
import {
  buildOpenApiDocument,
  renderOpenApiHtml,
  serializeOpenApi,
} from '../../support/openapi-document.js';

interface Operation {
  summary?: string;
  description?: string;
  responses?: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
}

const REGENERATE =
  'Run `pnpm openapi:generate` and commit docs/openapi.json and docs/openapi.html.';

function committed(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    throw new Error(`${path} is missing. ${REGENERATE}`);
  }
}

/**
 * Deriva do OpenAPI (ADR 0037 da factory): o documento commitado e o que o codigo descreve. Quem
 * muda rota ou schema roda `pnpm openapi:generate` e commita os dois arquivos na mesma PR.
 */
describe('OpenAPI document', () => {
  let document: Record<string, unknown>;

  beforeAll(async () => {
    document = await buildOpenApiDocument();
  });

  it('matches the committed docs/openapi.json and docs/openapi.html', () => {
    expect(committed('docs/openapi.json'), REGENERATE).toBe(serializeOpenApi(document));
    expect(committed('docs/openapi.html'), REGENERATE).toBe(renderOpenApiHtml(document));
  });

  it('leaves the process environment untouched', async () => {
    // Regressao: o ambiente de teste sobrava no processo, e os testes de integracao que rodavam
    // depois liam a DATABASE_URL falsa. Sentinelas: uma variavel com outro valor e uma ausente, que
    // o construtor sobrescreve e cria.
    const stage = process.env.STAGE;
    const serviceName = process.env.SERVICE_NAME;
    process.env.STAGE = 'DEV';
    Reflect.deleteProperty(process.env, 'SERVICE_NAME');
    try {
      await buildOpenApiDocument();

      expect(process.env.STAGE).toBe('DEV');
      expect(process.env.SERVICE_NAME).toBeUndefined();
    } finally {
      if (stage === undefined) Reflect.deleteProperty(process.env, 'STAGE');
      else process.env.STAGE = stage;
      if (serviceName !== undefined) process.env.SERVICE_NAME = serviceName;
    }
  });

  it('describes every operation and documents its errors in the single error format', () => {
    const paths = document.paths as Record<string, Record<string, Operation>>;
    const problems: string[] = [];
    for (const [path, operations] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        const where = `${method.toUpperCase()} ${path}`;
        if (!operation.summary?.trim()) problems.push(`${where}: no summary`);
        if (!operation.description?.trim()) problems.push(`${where}: no description`);
        if (path.startsWith('/health/')) continue;
        const errors = operation.responses?.['500']?.content?.['application/json']?.schema?.$ref;
        if (errors !== '#/components/schemas/ErrorResponse') {
          problems.push(`${where}: errors are not documented`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
