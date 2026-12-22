import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { toQualityFilterInput } from '../common/quality-filter.dto.js';
import {
  listSegmentPiecesQuery,
  listSegmentPiecesResponse,
  toListSegmentPiecesResponse,
} from './list-segment-pieces.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listSegmentPiecesController(usecases: Pick<PavementUseCases, 'listSegmentPieces'>) {
  return defineRoute({
    name: 'pavement.list-segment-pieces',
    method: 'GET',
    path: '/v1/pavement/segments',
    authorization: AUTHENTICATED,
    summary: 'Lista os segmentos do mês, um por divisão, com a faixa de qualidade.',
    description:
      'Uma linha por parte de segmento de 100 m em cada par de divisões (administrativa e ' +
      'regional), no mês de referência: faixa, extensão, logradouro e divisões. É a base para o ' +
      'painel somar e filtrar no navegador (cartões, distribuição, filtros por bairro, regional, ' +
      'logradouro e extensão). O mês inteiro sai numa resposta só, sem paginação, até ' +
      'PAVEMENT_SEGMENTS_MAX_ROWS linhas; os filtros da rota reduzem o recorte no servidor.',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, extensão mínima maior que a máxima, ou recorte acima do teto de linhas.',
    },
    tags: ['pavement'],
    schema: { query: listSegmentPiecesQuery, response: { 200: listSegmentPiecesResponse } },
    async handle(request) {
      const output = await usecases.listSegmentPieces.execute(toQualityFilterInput(request.query));
      return { status: 200, body: toListSegmentPiecesResponse(output) };
    },
  });
}
