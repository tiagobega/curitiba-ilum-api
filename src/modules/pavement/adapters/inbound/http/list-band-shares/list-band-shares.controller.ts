import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { toQualityFilterInput } from '../common/quality-filter.dto.js';
import {
  listBandSharesQuery,
  listBandSharesResponse,
  toListBandSharesResponse,
} from './list-band-shares.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listBandSharesController(usecases: Pick<PavementUseCases, 'summarizeQuality'>) {
  return defineRoute({
    name: 'pavement.list-band-shares',
    method: 'GET',
    path: '/v1/pavement/bands',
    authorization: AUTHENTICATED,
    summary: 'Lista a extensão e o % de cada faixa de qualidade no recorte.',
    description:
      'Uma linha por faixa (Ótimo a Péssimo), com metros, % da extensão avaliada e variação em p.p. ' +
      'contra o mês anterior (RF-VG-05, RN-06, RN-07): alimenta a distribuição por faixa. As cinco ' +
      'linhas somam a extensão avaliada. Percentuais com 1 casa e metros inteiros (RN-12).',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, ou extensão mínima maior que a máxima.',
    },
    tags: ['pavement'],
    schema: { query: listBandSharesQuery, response: { 200: listBandSharesResponse } },
    async handle(request) {
      const output = await usecases.summarizeQuality.execute(toQualityFilterInput(request.query));
      return { status: 200, body: toListBandSharesResponse(output) };
    },
  });
}
