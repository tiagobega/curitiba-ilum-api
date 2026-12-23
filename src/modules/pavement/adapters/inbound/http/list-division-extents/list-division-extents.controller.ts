import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { toQualityFilterInput } from '../common/quality-filter.dto.js';
import {
  listDivisionExtentsQuery,
  listDivisionExtentsResponse,
  toListDivisionExtentsResponse,
} from './list-division-extents.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listDivisionExtentsController(
  usecases: Pick<PavementUseCases, 'listDivisionExtents'>,
) {
  return defineRoute({
    name: 'pavement.list-division-extents',
    method: 'GET',
    path: '/v1/pavement/extents',
    authorization: AUTHENTICATED,
    summary: 'Lista a extensão de cada faixa por mês e divisão.',
    description:
      'Uma linha por mês, par de divisões (administrativa e regional) e faixa de qualidade, com a ' +
      'extensão em metros, o agrupamento (RN-03) e a cor. É a base da Visão geral: o painel soma e ' +
      'filtra no navegador os cartões, a distribuição por faixa, a evolução mês a mês (RF-VG-07) e ' +
      'o recorte por região. Sem month, devolve todos os meses até o mês padrão (RN-04); sem ' +
      'paginação, até ' +
      'PAVEMENT_SEGMENTS_MAX_ROWS linhas (ADR 0003).',
    errors: {
      404: 'O mês pedido não tem dados.',
      422: 'Divisão que a cidade não tem, extensão mínima maior que a máxima, ou recorte acima do teto de linhas.',
    },
    tags: ['pavement'],
    schema: { query: listDivisionExtentsQuery, response: { 200: listDivisionExtentsResponse } },
    async handle(request) {
      const output = await usecases.listDivisionExtents.execute(
        toQualityFilterInput(request.query),
      );
      return { status: 200, body: toListDivisionExtentsResponse(output) };
    },
  });
}
