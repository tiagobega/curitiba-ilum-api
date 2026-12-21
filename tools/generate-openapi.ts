// Grava docs/openapi.json e docs/openapi.html a partir das rotas (ADR 0037 da factory).
// Rode depois de mudar rota ou schema e commite os dois arquivos: o teste de deriva compara.
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  buildOpenApiDocument,
  renderOpenApiHtml,
  serializeOpenApi,
} from '../tests/support/openapi-document.js';

const document = await buildOpenApiDocument();
mkdirSync('docs', { recursive: true });
writeFileSync('docs/openapi.json', serializeOpenApi(document));
writeFileSync('docs/openapi.html', renderOpenApiHtml(document));
console.log('docs/openapi.json e docs/openapi.html atualizados.');
