import { buildHttpApplication } from '../../src/apps/api/app.js';
import { registerHttpRoutes } from '../../src/apps/api/register-routes.js';
import { createContainer } from '../../src/composition/container.js';
import { collectEntries } from '../../src/composition/entries.js';
import { createModules } from '../../src/composition/modules.js';
import { testEnvironmentValues } from './test-environment.js';

/**
 * O OpenAPI que o codigo descreve hoje (ADR 0037 da factory): o mesmo app da api, com as rotas de
 * todos os modulos, montado com o ambiente de teste. Nenhuma conexao e aberta: so as rotas importam.
 *
 * `pnpm openapi:generate` grava o resultado em `docs/`; o teste de deriva compara com o que esta la.
 */
export async function buildOpenApiDocument(): Promise<Record<string, unknown>> {
  // O ambiente de teste vale so durante a montagem: os testes de integracao que rodam depois no
  // mesmo processo leem DATABASE_URL e companhia, e passariam a apontar para o banco falso.
  const original = { ...process.env };
  Object.assign(process.env, testEnvironmentValues());
  try {
    return await documentOf();
  } finally {
    for (const name of Object.keys(process.env)) {
      if (!(name in original)) Reflect.deleteProperty(process.env, name);
    }
    Object.assign(process.env, original);
  }
}

async function documentOf(): Promise<Record<string, unknown>> {
  const container = createContainer();
  const modules = createModules(container);
  const app = await buildHttpApplication(container);
  registerHttpRoutes(
    app,
    collectEntries(
      modules.map((module) => module.http),
      'HTTP route',
    ),
  );
  await app.ready();
  const document = app.swagger() as Record<string, unknown>;
  await app.close();
  return document;
}

export function serializeOpenApi(document: Record<string, unknown>): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

// Redoc 2 e UMD e aceita SRI no <script>. O 3 virou modulo ES, e a integridade de um `import` so vale
// com import map, que navegador mais antigo ignora. Versao exata: trocar e decisao, nao deriva.
const REDOC_URL = 'https://cdn.jsdelivr.net/npm/redoc@2.5.4/bundles/redoc.standalone.js';
const REDOC_INTEGRITY = 'sha384-w447zOpYfw/1Tv/5AK9NfHTlQIqE3RVR6KY62jCyy9zNDgO64cMwGGP1Fj0zJVf5';

/** O documento para abrir no navegador, sem servidor: o OpenAPI vai embutido na pagina. */
export function renderOpenApiHtml(document: Record<string, unknown>): string {
  const info = document.info as { title?: string } | undefined;
  const title = (info?.title ?? 'API').replace(/[<>&"]/g, '');
  // `<` escapado: um texto do documento com `</script>` nao pode fechar a tag e virar HTML.
  const spec = JSON.stringify(document).replace(/</g, '\\u003c');
  return [
    '<!doctype html>',
    '<html lang="pt-BR">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${title}</title>`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '</head>',
    '<body>',
    '<div id="redoc"></div>',
    `<script src="${REDOC_URL}" integrity="${REDOC_INTEGRITY}" crossorigin="anonymous"></script>`,
    `<script>Redoc.init(${spec}, {}, document.getElementById('redoc'));</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
