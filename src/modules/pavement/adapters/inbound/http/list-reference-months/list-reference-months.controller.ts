import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  listReferenceMonthsQuery,
  listReferenceMonthsResponse,
  toListReferenceMonthsResponse,
} from './list-reference-months.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listReferenceMonthsController(
  usecases: Pick<PavementUseCases, 'listReferenceMonths'>,
) {
  return defineRoute({
    name: 'pavement.list-reference-months',
    method: 'GET',
    path: '/v1/pavement/months',
    authorization: AUTHENTICATED,
    summary: 'Lista os meses de referência com dados.',
    description:
      'Uma linha por mês com dados de qualidade do pavimento, do mais recente para o mais antigo, ' +
      'e o mês em que o painel abre (RN-04: o último consolidado, no dia 3 do mês seguinte). São as ' +
      'opções do filtro month das outras rotas. Não é paginada: um mês por linha.',
    tags: ['pavement'],
    schema: { query: listReferenceMonthsQuery, response: { 200: listReferenceMonthsResponse } },
    async handle() {
      const output = await usecases.listReferenceMonths.execute();
      return { status: 200, body: toListReferenceMonthsResponse(output) };
    },
  });
}
