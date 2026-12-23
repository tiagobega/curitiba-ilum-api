import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  listBandChangesQuery,
  listBandChangesResponse,
  toListBandChangesInput,
  toListBandChangesResponse,
} from './list-band-changes.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listBandChangesController(usecases: Pick<PavementUseCases, 'listBandChanges'>) {
  return defineRoute({
    name: 'pavement.list-band-changes',
    method: 'GET',
    path: '/v1/pavement/band-changes',
    authorization: AUTHENTICATED,
    summary: 'Lista o que mudou duas faixas ou mais desde o mês anterior, por logradouro.',
    description:
      'Uma linha por logradouro e transição de faixa (ex.: Bom para Ruim), só com saltos de dois níveis ' +
      'ou mais (RN-17, RF-VG-15). O topo traz o total que piorou e o que melhorou, em metros e em % da ' +
      'extensão com faixa nos dois meses. Sem mês anterior com dados, a lista vem vazia. Sem paginação ' +
      '(ADR 0004).',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, extensão mínima maior que a máxima, ou recorte acima do teto de linhas.',
    },
    tags: ['pavement'],
    schema: { query: listBandChangesQuery, response: { 200: listBandChangesResponse } },
    async handle(request) {
      const output = await usecases.listBandChanges.execute(toListBandChangesInput(request.query));
      return { status: 200, body: toListBandChangesResponse(output) };
    },
  });
}
