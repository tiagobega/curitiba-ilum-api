import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  listStreetsQuery,
  listStreetsResponse,
  toListStreetsInput,
  toListStreetsResponse,
} from './list-streets.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listStreetsController(usecases: Pick<PavementUseCases, 'listStreets'>) {
  return defineRoute({
    name: 'pavement.list-streets',
    method: 'GET',
    path: '/v1/pavement/streets',
    authorization: AUTHENTICATED,
    summary:
      'Lista os logradouros do mês, com a extensão em cada faixa e a posição entre os mais críticos.',
    description:
      'Uma linha por logradouro no recorte: extensão em cada faixa, % em Ruim + Péssimo e posição no ' +
      'ranking de ruas mais críticas (RF-EG-05, RF-VG-06). Vem ordenada pelo ranking; em empate, a via ' +
      'mais extensa primeiro. search busca por parte do nome, sem caixa nem acento (RF-COM-06), e top ' +
      'devolve só as primeiras posições. Sem paginação, até PAVEMENT_SEGMENTS_MAX_ROWS linhas (ADR 0004).',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, extensão mínima maior que a máxima, ou recorte acima do teto de linhas.',
    },
    tags: ['pavement'],
    schema: { query: listStreetsQuery, response: { 200: listStreetsResponse } },
    async handle(request) {
      const output = await usecases.listStreets.execute(toListStreetsInput(request.query));
      return { status: 200, body: toListStreetsResponse(output) };
    },
  });
}
