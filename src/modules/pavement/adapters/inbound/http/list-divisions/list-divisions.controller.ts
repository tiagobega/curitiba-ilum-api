import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  listDivisionsQuery,
  listDivisionsResponse,
  toListDivisionsResponse,
} from './list-divisions.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listDivisionsController(usecases: Pick<PavementUseCases, 'listDivisions'>) {
  return defineRoute({
    name: 'pavement.list-divisions',
    method: 'GET',
    path: '/v1/pavement/divisions',
    authorization: AUTHENTICATED,
    summary: 'Lista as divisões espaciais da cidade.',
    description:
      'Uma linha por divisão do sistema usada pelos segmentos da cidade, com as ancestrais. O campo ' +
      'name é a opção dos filtros administrative_division e regional_division; parent_name monta a ' +
      'cascata (RF-COM-03). Não é paginada: o tamanho é limitado pela geografia da cidade.',
    tags: ['pavement'],
    schema: { query: listDivisionsQuery, response: { 200: listDivisionsResponse } },
    async handle(request) {
      const output = await usecases.listDivisions.execute({ system: request.query.system });
      return { status: 200, body: toListDivisionsResponse(request.query.system, output) };
    },
  });
}
